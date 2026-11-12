import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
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
  policy: { provider: "DesktopPolicyContract", output: "LEARNABLE_POLICY_CONTRACT_OUTPUT", input: "LEARNABLE_POLICY_CONTRACT_CASES", tests: ["src/main/preflight/schedule-policy.test.ts", "src/renderer/api/policy.test.ts", "src/renderer/app/routes/SchedulePolicyRoute.test.tsx"] },
  admission: { provider: "DesktopAdmissionContract", output: "LEARNABLE_ADMISSION_CONTRACT_OUTPUT", input: "LEARNABLE_ADMISSION_CONTRACT_CASES", tests: ["src/renderer/api/admission.contract.test.ts", "src/main/lockdown/admission-contract.test.ts", "src/renderer/api/admission.test.ts", "src/renderer/features/exam-day/runtimeAttempt.test.ts", "src/main/lockdown/schedule-admission.test.ts"] },
  auth: { provider: "DesktopAuthContractTests", output: "LEARNABLE_AUTH_CONTRACT_OUTPUT", input: "LEARNABLE_AUTH_CONTRACT_CASES", tests: ["src/renderer/api/auth.test.ts", "src/renderer/features/exam-day/routes/SignInRoute.integration.test.tsx"] },
  schedules: { provider: "DesktopScheduleContractTests", output: "LEARNABLE_SCHEDULE_CONTRACT_OUTPUT", input: "LEARNABLE_SCHEDULE_CONTRACT_CASES", tests: ["src/renderer/api/schedules.test.ts", "src/renderer/features/exam-day/routes/Schedules.integration.test.tsx"] },
};
const selected = contract === "all" ? Object.entries(definitions) : [[contract, definitions[contract]]];
if (selected.some(([, definition]) => !definition)) throw new Error("Expected all, auth, schedules, entry, policy, admission or attempt contract");
const temporary = mkdtempSync(path.join(tmpdir(), `learnable-${contract}-contract-`));

function run(command, args, cwd, env) {
  const result = spawnSync(command, args, { cwd, env: { ...process.env, ...env }, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${path.basename(command)} exited ${result.status}`);
}

try {
  const exports = Object.fromEntries(selected.map(([name, definition]) => [definition.output, path.join(temporary, `${name}.provider.json`)]));
  const inputs = Object.fromEntries(selected.map(([name, definition]) => [definition.input, path.join(temporary, `${name}.provider.json`)]));
  const filter = selected.map(([, definition]) => `FullyQualifiedName~${definition.provider}`).join("|");
  run(dotnet, ["test", "tests/LearnAble.Tests/LearnAble.Tests.csproj", "-c", "Release", "--filter", filter, "--verbosity", "quiet"], backend, exports);
  for (const cases of Object.values(inputs)) if (!existsSync(cases)) throw new Error(`Backend did not produce ${path.basename(cases)}; refusing to use cached fixtures.`);
  const tests = selected.flatMap(([, definition]) => definition.tests);
  if (contract === "all") tests.push("src/renderer/mocks", "src/renderer/api/testDay.test.ts", "src/renderer/features/exam-day/routes/routes.test.tsx", "src/renderer/features/exam-day/machine/controller.test.ts", "src/renderer/features/exam-taking/components/ExamAssessmentPlayer.test.tsx", "src/renderer/lib/auth/tokenStore.test.ts", "src/main/secure-storage");
  run(process.execPath, ["node_modules/vitest/vitest.mjs", "run", ...tests, "--reporter=dot"], desktop, inputs);
  if (contract === "all") {
    // Deliberate corruption is confined to disposable copies of freshly exported cases.
    // Both the HTTP consumer and simulator parity tests must detect each incompatibility.
    const source = readFileSync(inputs.LEARNABLE_ATTEMPT_CONTRACT_CASES, "utf8");
    for (const drift of ["response", "route"]) {
      const changed = JSON.parse(source);
      for (const wire of changed.cases.filter(c => ["created", "single-created"].includes(c.name))) {
        if (drift === "route") wire.path += "/incompatible";
        else {
          const body = JSON.parse(wire.response);
          body.data.durationMinutes = "incompatible";
          wire.response = JSON.stringify(body);
        }
      }
      const cases = path.join(temporary, `${drift}.json`), report = path.join(temporary, `${drift}.results.json`);
      writeFileSync(cases, JSON.stringify(changed));
      const result = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "src/renderer/api/attempt.test.ts", "src/renderer/mocks/providerParity.test.ts", "--reporter=json", `--outputFile=${report}`], {
        cwd: desktop, env: { ...process.env, ...inputs, LEARNABLE_ATTEMPT_CONTRACT_CASES: cases }, encoding: "utf8",
      });
      if (result.error) throw result.error;
      if (result.status !== 1 || !existsSync(report)) throw new Error(`Drift probe ${drift} did not produce the expected test failure. ${result.stderr}`);
      const failures = JSON.parse(readFileSync(report, "utf8")).testResults;
      for (const file of ["api/attempt.test.ts", "mocks/providerParity.test.ts"]) {
        if (!failures.some(test => test.name.replaceAll("\\", "/").endsWith(file) && test.assertionResults.some(assertion => assertion.status === "failed")))
          throw new Error(`${file} failed to detect incompatible provider ${drift}.`);
      }
      console.log(`Drift probe passed: consumer and simulated wire checks rejected incompatible provider ${drift}.`);
    }
  }
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
