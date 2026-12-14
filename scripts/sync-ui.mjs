/**
 * Sync một chiều cây UI từ learnable-web (§5).
 *
 *   node scripts/sync-ui.mjs [đường-dẫn-checkout-web]   # copy + ghi .ui-sync.json
 *   node scripts/sync-ui.mjs --check                     # CI: phát hiện sửa tay cục bộ
 *
 * Copy đúng 4 thư mục: shared/ui, shared/a11y, shared/tokens, shared/strings.
 * Mỗi file được thêm header "SYNCED FROM learnable-web" (deterministic — hash ổn định).
 * .ui-sync.json ghi commit nguồn (nếu có git) + SHA-256 của cây đã copy;
 * sync:check tính lại hash và FAIL nếu bản copy đã bị sửa tay — sửa UI thì sửa ở web.
 */
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEST = path.join(ROOT, "src", "renderer", "shared");
const MANIFEST = path.join(ROOT, ".ui-sync.json");
const SYNCED_DIRS = ["ui", "a11y", "tokens", "strings"];

const HEADER_TS = [
  "/* SYNCED FROM learnable-web — do not edit in this repo.",
  "   Edit src/shared/... in learnable-web and run pnpm sync:ui. */",
  "",
].join("\n");

function listFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...listFiles(full));
    else out.push(full);
  }
  return out.sort();
}

function hashTree(dir) {
  const hash = createHash("sha256");
  for (const file of listFiles(dir)) {
    hash.update(path.relative(dir, file).replaceAll("\\", "/"));
    hash.update(readFileSync(file));
  }
  return hash.digest("hex");
}

function gitSha(dir) {
  try {
    return execSync("git rev-parse HEAD", { cwd: dir, stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return null; // checkout không phải git repo — vẫn sync được, chỉ thiếu SHA nguồn
  }
}

function sync(sourceArg) {
  const sourceRoot = path.resolve(ROOT, sourceArg ?? "../Web-Frontend-LearnAble");
  const sourceShared = path.join(sourceRoot, "src", "shared");
  if (!existsSync(sourceShared)) {
    console.error(`✗ Không tìm thấy ${sourceShared} — truyền đường dẫn checkout learnable-web.`);
    process.exit(1);
  }

  rmSync(DEST, { recursive: true, force: true });
  mkdirSync(DEST, { recursive: true });

  for (const dir of SYNCED_DIRS) {
    cpSync(path.join(sourceShared, dir), path.join(DEST, dir), { recursive: true });
  }

  // Header sinh tự động — thêm SAU copy, TRƯỚC hash, nên hash luôn khớp bản trên đĩa.
  for (const file of listFiles(DEST)) {
    if (/\.(tsx?|css)$/.test(file)) {
      // Keep canonical bytes independent of source and script checkout line endings.
      const content = readFileSync(file, "utf8").replace(/\r\n?/g, "\n");
      writeFileSync(file, HEADER_TS + content);
    }
  }

  const manifest = {
    source: "learnable-web",
    sourceCommit: gitSha(sourceRoot),
    syncedDirs: SYNCED_DIRS,
    treeHash: hashTree(DEST),
    syncedAt: new Date().toISOString(),
  };
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n");
  console.log(`✓ Đã sync 4 thư mục từ ${sourceShared}`);
  console.log(`  treeHash: ${manifest.treeHash}`);
  console.log(`  sourceCommit: ${manifest.sourceCommit ?? "(không có git)"}`);
}

function check() {
  if (!existsSync(MANIFEST) || !existsSync(DEST)) {
    console.error("✗ Chưa có .ui-sync.json hoặc src/renderer/shared — chạy pnpm sync:ui trước.");
    process.exit(1);
  }
  const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
  const actual = hashTree(DEST);
  if (actual !== manifest.treeHash) {
    console.error("✗ Cây sync đã bị SỬA TAY trong repo này.");
    console.error(`  hash ghi nhận: ${manifest.treeHash}`);
    console.error(`  hash hiện tại: ${actual}`);
    console.error("  Sửa component thì sửa ở learnable-web rồi chạy pnpm sync:ui — không vá tại chỗ.");
    process.exit(1);
  }
  console.log("✓ Cây sync nguyên vẹn, khớp .ui-sync.json.");
  // Ghi chú: so với learnable-web@main (cảnh báo khi upstream đi trước) cần remote git —
  // bật khi hai repo có remote thật; cơ chế "local edit → fail" ở trên là phần chặn drift.
}

const args = process.argv.slice(2);
if (args.includes("--check")) check();
else sync(args[0]);
