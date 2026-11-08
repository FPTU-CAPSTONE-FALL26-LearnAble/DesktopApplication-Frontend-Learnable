import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backend = path.resolve(process.env.LEARNABLE_BACKEND_ROOT ?? path.join(desktop, "../Backend-LearnAble"));
const localSdk = path.resolve(desktop, "../.tools/dotnet/dotnet.exe");
const dotnet = process.env.DOTNET_EXE ?? (existsSync(localSdk) ? localSdk : "dotnet");
const contract = process.argv[2] ?? "auth";
const definitions = {
  attempt: { provider: "DesktopAttemptContract", output: "LEARNABLE_ATTEMPT_CONTRACT_OUTPUT", input: "LEARNABLE_ATTEMPT_CONTRACT_CASES", tests: ["src/renderer/api/submission.test.ts", "src/renderer/features/exam-taking/machine/backendSubmission.test.ts", "src/renderer/features/exam-taking/persistence/backendSubmissionStorage.test.ts", "src/renderer/api/attempt.test.ts", "src/renderer/api/answer.test.ts", "src/renderer/features/exam-taking/machine/attemptAnswers.test.ts", "src/renderer/features/exam-taking/persistence/backendAnswerStorage.test.ts", "src/renderer/features/exam-day/machine/attemptEntry.test.ts", "src/renderer/features/exam-day/runtimeAttempt.test.ts", "src/renderer/features/exam-taking/routes/BackendAttemptRoute.test.tsx"] },
  entry: { provider: "DesktopEntryContract", output: "LEARNABLE_ENTRY_CONTRACT_OUTPUT", input: "LEARNABLE_ENTRY_CONTRACT_CASES", tests: ["src/renderer/api/entryStatus.test.ts", "src/renderer/features/exam-day/machine/entryStatus.test.ts", "src/renderer/features/exam-day/routes/EntryStatus.integration.test.tsx"] },
  auth: { provider: "DesktopAuthContractTests", output: "LEARNABLE_AUTH_CONTRACT_OUTPUT", input: "LEARNABLE_AUTH_CONTRACT_CASES", tests: ["src/renderer/api/auth.test.ts", "src/renderer/features/exam-day/routes/SignInRoute.integration.test.tsx"] },
  schedules: { provider: "DesktopScheduleContractTests", output: "LEARNABLE_SCHEDULE_CONTRACT_OUTPUT", input: "LEARNABLE_SCHEDULE_CONTRACT_CASES", tests: ["src/renderer/api/schedules.test.ts", "src/renderer/features/exam-day/routes/Schedules.integration.test.tsx"] },
};
const definition = definitions[contract];
if (!definition) throw new Error("Expected auth, schedules, entry or attempt contract");
const temporary = mkdtempSync(path.join(tmpdir(), `learnable-${contract}-contract-`));
const cases = path.join(temporary, `${contract}.provider.json`);

function run(command, args, cwd, env) {
  const result = spawnSync(command, args, { cwd, env: { ...process.env, ...env }, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${path.basename(command)} exited ${result.status}`);
}

try {
  run(dotnet, ["test", "tests/LearnAble.Tests/LearnAble.Tests.csproj", "--filter", `FullyQualifiedName~${definition.provider}`, "--verbosity", "quiet"], backend, { [definition.output]: cases });
  if (!existsSync(cases)) throw new Error("Backend did not produce contract cases; refusing to use cached fixtures.");
  run(process.execPath, ["node_modules/vitest/vitest.mjs", "run", ...definition.tests], desktop, { [definition.input]: cases });
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
