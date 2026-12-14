import { z } from "zod";
import type { RenewalOutcome, SignInPair } from "@shared/contracts/auth";
import { apiResponseEnvelopeSchema } from "@shared/contracts/http";
import { checkApiRoot } from "../preflight/api-root";
import type { TokenVault } from "../secure-storage/tokenVault";

export interface SignInSession {
  /** A currently valid access token, renewed first when little validity remains. `null` means signed out. */
  token(): Promise<string | null>;
  /**
   * Reports that the exam service refused `token`. Renewed: retry once with the new token. Refused: the sign-in is
   * over. Unreachable: the session is kept as it is and the next request tries renewal again. Held: renewal was
   * refused, but an attempt in progress holds the sign-in until the student signs in again inside the exam.
   */
  refused(token: string): Promise<RenewalOutcome>;
  /** Starts a session from a freshly issued pair, replacing any session held before. */
  signIn(pair: SignInPair): Promise<void>;
  /** Ends the session on this computer (always) and on the exam service (best effort). */
  signOut(): Promise<void>;
}

export interface SignInSessionPorts {
  baseUrl: string; vault: TokenVault; fetch: typeof fetch;
  now?: () => number; timeoutMs?: number;
  /** Hosts a development build may reach over plain HTTP. Always empty in a packaged build. */
  httpHosts?: readonly string[];
  /**
   * Asked whenever renewal is refused, and again while a refused session is held. True: an attempt in progress holds
   * the sign-in (main's lockdown has paused answering for a re-sign-in), so nothing is cleared. False: the session ends.
   */
  holdRefused?: () => boolean;
}

/** What the vault holds. `renewAt` and `expiresAt` are epoch milliseconds; a legacy vault has no refresh token. */
interface Held { accessToken: string; refreshToken: string | null; expiresAt: number; renewAt: number }

const RENEW_BEFORE_MS = 2 * 60_000, MAX_RESPONSE = 65_536;
const heldSchema = z.object({
  v: z.literal(1), accessToken: z.string().min(1), refreshToken: z.string().min(1),
  expiresAt: z.number().finite(), renewAt: z.number().finite(),
});
const renewedSchema = z.object({ accessToken: z.string().min(1), refreshToken: z.string().min(1), accessTokenExpiresAt: z.string().datetime({ offset: true }) });

/** The renewal outcome: a new pair, a definitive refusal of the refresh token, or no usable answer. */
type Renewal = { kind: "renewed"; held: Held } | { kind: "refused" } | { kind: "unreachable" } | { kind: "held" };

/**
 * Main's sign-in session (ADR 0013). It alone holds the refresh token, renews before the access token expires using
 * the expiry the exam service returned, and serializes every operation: the exam service revokes a refresh token the
 * moment it is used, so a rotated token must never be presented twice, and a renewal must never outlive its session.
 */
export function createSignInSession(ports: SignInSessionPorts): SignInSession {
  const now = ports.now ?? Date.now;
  let queue: Promise<unknown> = Promise.resolve();
  /** Access tokens issued within the current session. A refusal of one of them may be retried; of anything else, never. */
  const lineage = new Set<string>();
  /**
   * The exam service refused renewal while an attempt held the sign-in. Its refresh token is dead and is never
   * presented again; the access token is still handed out so requests fail as refused until a fresh sign-in.
   */
  let refusedHeld = false;

  /** One operation at a time. A caller that arrives during a renewal waits for it and then finds its result stored. */
  function serial<T>(operation: () => Promise<T>): Promise<T> {
    const next = queue.then(operation);
    queue = next.catch(() => {});
    return next;
  }
  function hold(pair: Pick<SignInPair, "accessToken" | "refreshToken" | "accessTokenExpiresAt">): Held {
    const expiresAt = Date.parse(pair.accessTokenExpiresAt);
    // Renew two minutes early, or halfway through a lifetime shorter than four minutes.
    const margin = Math.min(RENEW_BEFORE_MS, Math.max(0, (expiresAt - now()) / 2));
    return { accessToken: pair.accessToken, refreshToken: pair.refreshToken, expiresAt, renewAt: expiresAt - margin };
  }
  async function load(): Promise<Held | null> {
    const stored = await ports.vault.read();
    if (stored === null) return null;
    let value: unknown;
    try { value = JSON.parse(stored); } catch { value = undefined; }
    const parsed = heldSchema.safeParse(value);
    let held: Held | null = parsed.success ? parsed.data : null;
    if (!held) {
      // Today's vault holds one bare access token: usable until it expires, then a fresh sign-in.
      const expiresAt = jwtExpiry(stored);
      held = expiresAt === null ? null : { accessToken: stored, refreshToken: null, expiresAt, renewAt: expiresAt };
    }
    if (!held) { await forget(); return null; }
    // After a restart the stored token is the only one this process knows to belong to the session.
    if (lineage.size === 0) lineage.add(held.accessToken);
    return held;
  }
  async function store(held: Held): Promise<void> {
    await ports.vault.write(JSON.stringify({ v: 1, ...held }));
    lineage.add(held.accessToken);
  }
  /** A refused, expired or unreadable session is over on this computer; a fresh sign-in starts the next one. */
  async function forget(): Promise<void> {
    lineage.clear();
    refusedHeld = false;
    await ports.vault.clear();
  }

  async function post(path: string, body: unknown): Promise<Response> {
    const root = checkApiRoot(ports.baseUrl, ports.httpHosts);
    if (!root.ok) throw new Error("config");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ports.timeoutMs ?? 10_000);
    try {
      return await ports.fetch(`${root.root}${path}`, {
        method: "POST", signal: controller.signal, redirect: "error",
        headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body),
      });
    } finally { clearTimeout(timer); }
  }
  async function exchange(refreshToken: string): Promise<Renewal> {
    let response: Response;
    try { response = await post("/auth/refresh-token", { refreshToken }); } catch { return { kind: "unreachable" }; }
    // The exam service answers an unknown, used, expired or revoked refresh token with 401, and only then.
    if (response.status === 401) { await response.body?.cancel().catch(() => {}); return { kind: "refused" }; }
    if (!response.ok) { await response.body?.cancel().catch(() => {}); return { kind: "unreachable" }; }
    try {
      const text = await response.text();
      if (text.length > MAX_RESPONSE) throw new Error("oversized");
      const envelope = apiResponseEnvelopeSchema.parse(JSON.parse(text));
      const pair = renewedSchema.parse(envelope.success ? envelope.data : undefined);
      if (Date.parse(pair.accessTokenExpiresAt) <= now()) throw new Error("expired");
      return { kind: "renewed", held: hold(pair) };
    } catch { return { kind: "unreachable" }; }
  }
  /** Runs inside `serial`. The renewed pair is written the moment it arrives: the used token is already revoked. */
  async function renew(held: Held): Promise<Renewal> {
    // A refused refresh token is never presented again, and a legacy session has none to present.
    if (refusedHeld || !held.refreshToken) return endUnlessHeld();
    const outcome = await exchange(held.refreshToken);
    if (outcome.kind === "renewed") await store(outcome.held);
    if (outcome.kind === "refused") return endUnlessHeld();
    return outcome;
  }
  /** A refused sign-in: held while an attempt holds it, otherwise over on this computer. */
  async function endUnlessHeld(): Promise<Renewal> {
    let hold = false;
    try { hold = ports.holdRefused?.() === true; } catch { hold = false; }
    if (hold) { refusedHeld = true; return { kind: "held" }; }
    await forget();
    return { kind: "refused" };
  }
  /** Best effort: a refresh token the exam service never hears about expires there by itself. */
  async function logout(refreshToken: string): Promise<void> {
    try {
      const response = await post("/auth/logout", { refreshToken });
      await response.body?.cancel().catch(() => {});
    } catch { /* Unreachable: nothing more to do. */ }
  }
  /** Reads what is held, treating an unreadable vault as holding nothing worth keeping. */
  async function loadForReplacement(): Promise<Held | null> {
    try { return await load(); } catch { return null; }
  }

  return {
    token: () => serial(async () => {
      const held = await load();
      if (!held) return null;
      const wasHeld = refusedHeld;
      if (now() < held.renewAt && !refusedHeld) return held.accessToken;
      if (!held.refreshToken && !refusedHeld && now() < held.expiresAt) return held.accessToken;
      const outcome = await renew(held);
      if (outcome.kind === "renewed") return outcome.held.accessToken;
      // Unreachable or held: the held token is offered as it is. A refusal of it comes back through `refused`, which
      // reports the outage or the hold to the caller, and the session stays. A hold that just ended offers it once
      // more, so the request it goes with is refused and the exam window learns the sign-in is over.
      return outcome.kind === "unreachable" || outcome.kind === "held" || wasHeld ? held.accessToken : null;
    }),
    refused: (token) => serial(async (): Promise<RenewalOutcome> => {
      const held = await load();
      if (!held) return { kind: "refused" };
      // Already replaced within this session: retry with the replacement. A token from an earlier session: never.
      if (held.accessToken !== token) return lineage.has(token) ? { kind: "renewed", accessToken: held.accessToken } : { kind: "refused" };
      const outcome = await renew(held);
      return outcome.kind === "renewed" ? { kind: "renewed", accessToken: outcome.held.accessToken } : outcome;
    }),
    async signIn(pair) {
      const replaced = await serial(async () => {
        const previous = await loadForReplacement();
        // A refused refresh token is already dead on the exam service: nothing to log out.
        const deadRefresh = refusedHeld;
        lineage.clear();
        refusedHeld = false;
        await store(hold(pair));
        return !deadRefresh && previous?.refreshToken && previous.refreshToken !== pair.refreshToken ? previous.refreshToken : null;
      });
      // The session this sign-in replaced, including a pair a renewal brought back meanwhile, ends on the exam service.
      if (replaced) await logout(replaced);
    },
    async signOut() {
      const refreshToken = await serial(async () => {
        const held = await loadForReplacement();
        // This computer is signed out first, so an unreachable exam service never leaves the student signed in.
        await forget();
        return held?.refreshToken ?? null;
      });
      if (refreshToken) await logout(refreshToken);
    },
  };
}

/** The `exp` claim of a JWT, read only to time a legacy session; never trusted for anything else. */
function jwtExpiry(token: string): number | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"));
    return typeof payload.exp === "number" && Number.isFinite(payload.exp) ? payload.exp * 1000 : null;
  } catch { return null; }
}
