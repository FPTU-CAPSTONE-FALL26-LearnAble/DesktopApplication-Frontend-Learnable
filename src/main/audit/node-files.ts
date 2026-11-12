import { appendFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { AuditFiles } from "./store";

/** Audit files live in their own directory, apart from attempt and answer storage. */
export function createNodeAuditFiles(dir: string): AuditFiles {
  const file = (name: string) => path.join(dir, path.basename(name));
  mkdirSync(dir, { recursive: true });
  return {
    list: () => readdirSync(dir).flatMap(name => { try { return [{ name, bytes: statSync(file(name)).size }]; } catch { return []; } }),
    read: name => { try { return readFileSync(file(name), "utf8"); } catch { return undefined; } },
    append: (name, text) => appendFileSync(file(name), text, "utf8"),
    write: (name, text) => writeFileSync(file(name), text, "utf8"),
    remove: name => rmSync(file(name), { force: true }),
  };
}
