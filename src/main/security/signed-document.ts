import { createPublicKey, verify } from "node:crypto";
import { envelopeSchema } from "@shared/contracts/preflight";

export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(value);
}

/** Verify shared wire rules; callers retain purpose-specific schemas, scope and time checks. */
export function verifySignedDocument<T>(input: unknown, keys: Readonly<Record<string, string>>, purpose: "exam-policy" | "exam-admission" | "exam-submission" | "exam-status" | "staff-authorization", schema: { parse(value: unknown): T }): T {
  const envelope = envelopeSchema.parse(input);
  const key = Object.hasOwn(keys, envelope.keyId) ? keys[envelope.keyId] : undefined;
  if (!key || Buffer.byteLength(envelope.payload, "utf8") > 24000) throw new Error("Untrusted signed document");
  const publicKey = createPublicKey(key);
  if (publicKey.asymmetricKeyType !== "ed25519" || !verify(null, Buffer.from(`LearnAble/${purpose}/v1\n${envelope.keyId}\n${envelope.payload}`), publicKey, Buffer.from(envelope.signature, "base64"))) throw new Error("Invalid document signature");
  const document = schema.parse(JSON.parse(envelope.payload));
  if (canonical(document) !== envelope.payload) throw new Error("Noncanonical signed document");
  return document;
}
