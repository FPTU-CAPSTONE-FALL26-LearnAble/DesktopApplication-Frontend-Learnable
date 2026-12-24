// Calls the LearnAble API as real accounts. Passwords come from the environment set by run-e2e.ps1 and are never logged.
export class Api {
  constructor(base) { this.base = base.replace(/\/$/, ""); this.accounts = new Map(); this.lastETag = null; }

  add(name, identifier, password) { this.accounts.set(name, { identifier, password, token: null, at: 0 }); }

  async token(name) {
    const a = this.accounts.get(name);
    if (!a) throw new Error(`No account ${name}`);
    if (a.token && Date.now() - a.at < 8 * 60_000) return a.token;
    const res = await fetch(`${this.base}/auth/login`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ identifier: a.identifier, password: a.password }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.status !== 200 || !body.data?.accessToken) throw new Error(`Sign-in failed for ${a.identifier} (HTTP ${res.status}): ${body.message ?? ""}`);
    if (body.data.mustChangePassword) throw new Error(`${a.identifier} must change its password first.`);
    a.token = body.data.accessToken; a.at = Date.now();
    return a.token;
  }

  /** Returns { status, data, body, etag }; throws unless the status is in `ok`. */
  async raw(as, method, path, body, { ifMatch, ok = [200, 201, 202, 204] } = {}) {
    const headers = { authorization: `Bearer ${await this.token(as)}` };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (ifMatch) headers["if-match"] = ifMatch;
    const res = await fetch(`${this.base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    const text = await res.text();
    let json = null; try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
    this.lastETag = res.headers.get("etag");
    const out = { status: res.status, data: json?.data, body: json, etag: this.lastETag };
    if (!ok.includes(res.status)) {
      const err = new Error(`${method} ${path} -> HTTP ${res.status}: ${json?.message ?? ""} ${JSON.stringify(json?.errors ?? "")}`.slice(0, 600));
      err.response = out; throw err;
    }
    return out;
  }

  async call(as, method, path, body, opts) { return (await this.raw(as, method, path, body, opts)).data; }
}
