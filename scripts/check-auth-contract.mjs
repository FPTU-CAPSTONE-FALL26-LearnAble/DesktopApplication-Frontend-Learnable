import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backend = path.resolve(process.env.LEARNABLE_BACKEND_ROOT ?? path.join(desktop, "../Backend-LearnAble"));
const localSdk = path.resolve(desktop, "../.tools/dotnet/dotnet.exe");
const dotnet = process.env.DOTNET_EXE ?? (existsSync(localSdk) ? localSdk : "dotnet");
const temporary = mkdtempSync(path.join(tmpdir(), "learnable-auth-contract-"));
const cases = path.join(temporary, "auth.provider.json");

function run(command, args, cwd, env) {
  const result = spawnSync(command, args, { cwd, env: { ...process.env, ...env }, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${path.basename(command)} exited ${result.status}`);
}

try {
  run(dotnet, ["test", "tests/LearnAble.Tests/LearnAble.Tests.csproj", "--filter", "FullyQualifiedName~DesktopAuthContractTests", "--verbosity", "quiet"], backend, { LEARNABLE_AUTH_CONTRACT_OUTPUT: cases });
  if (!existsSync(cases)) throw new Error("Backend did not produce contract cases; refusing to use cached fixtures.");
  run(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "src/renderer/api/auth.test.ts", "src/renderer/features/exam-day/routes/SignInRoute.integration.test.tsx"], desktop, { LEARNABLE_AUTH_CONTRACT_CASES: cases });
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
