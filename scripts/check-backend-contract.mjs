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
  attempt: { provider: "DesktopAttemptContract", output: "LEARNABLE_ATTEMPT_CONTRACT_OUTPUT", input: "LEARNABLE_ATTEMPT_CONTRACT_CASES", tests: ["src/renderer/api/submission.test.ts", "src/renderer/features/exam-taking/machine/backendSubmission.test.ts", "src/renderer/features/exam-taking/persistence/backendSubmissionStorage.test.ts", "src/renderer/api/attempt.test.ts", "src/renderer/api/answer.test.ts", "src/renderer/features/exam-taking/machine/attemptAnswers.test.ts", "src/renderer/features/exam-taking/persistence/backendAnswerStorage.test.ts", "src/renderer/features/exam-day/machine/attemptEntry.test.ts", "src/renderer/features/exam-day/runtimeAttempt.test.ts", "src/renderer/features/exam-taking/routes/BackendAttemptRoute.test.tsx", "src/renderer/features/exam-taking/routes/BackendAttemptRoute.clear.test.tsx", "src/renderer/features/exam-taking/routes/BackendAttemptRoute.multiple.test.tsx", "src/main/lockdown/admission-source.contract.test.ts", "src/renderer/features/exam-day/routes/StartRefusals.integration.test.tsx"] },
  entry: { provider: "DesktopEntryContract", output: "LEARNABLE_ENTRY_CONTRACT_OUTPUT", input: "LEARNABLE_ENTRY_CONTRACT_CASES", tests: ["src/main/preflight/schedule-source.contract.test.ts", "src/renderer/api/entryStatus.test.ts", "src/renderer/features/exam-day/machine/entryStatus.test.ts", "src/renderer/features/exam-day/routes/EntryStatus.integration.test.tsx"] },
  auth: { provider: "DesktopAuthContractTests", output: "LEARNABLE_AUTH_CONTRACT_OUTPUT", input: "LEARNABLE_AUTH_CONTRACT_CASES", tests: ["src/renderer/api/auth.test.ts", "src/renderer/features/exam-day/routes/SignInRoute.integration.test.tsx"] },
  session: { provider: "DesktopSessionContractTests", output: "LEARNABLE_SESSION_CONTRACT_OUTPUT", input: "LEARNABLE_SESSION_CONTRACT_CASES", tests: ["src/main/session", "src/renderer/features/exam-taking/routes/BackendAttemptRoute.renewal.test.tsx", "src/renderer/mocks/providerParity.test.ts"] },
  password: { provider: "DesktopPasswordChangeContractTests", output: "LEARNABLE_PASSWORD_CONTRACT_OUTPUT", input: "LEARNABLE_PASSWORD_CONTRACT_CASES", tests: ["src/renderer/features/exam-day/routes/ChangePassword.integration.test.tsx", "src/renderer/features/exam-day/routes/SignInRoute.integration.test.tsx", "src/renderer/mocks/providerParity.test.ts"] },
  preferences: { provider: "DesktopPreferencesContractTests", output: "LEARNABLE_PREFERENCES_CONTRACT_OUTPUT", input: "LEARNABLE_PREFERENCES_CONTRACT_CASES", tests: ["src/renderer/features/exam-day/routes/StudentPreferences.integration.test.tsx", "src/renderer/mocks/providerParity.test.ts"] },
  gestures: { provider: "DesktopGestureConfigurationContractTests", output: "LEARNABLE_GESTURE_CONTRACT_OUTPUT", input: "LEARNABLE_GESTURE_CONTRACT_CASES", tests: ["src/renderer/features/exam-day/routes/GestureConfiguration.integration.test.tsx", "src/renderer/lib/gesture/gate.test.ts", "src/renderer/mocks/providerParity.test.ts"] },
  schedules: { provider: "DesktopScheduleContractTests", output: "LEARNABLE_SCHEDULE_CONTRACT_OUTPUT", input: "LEARNABLE_SCHEDULE_CONTRACT_CASES", tests: ["src/renderer/api/schedules.test.ts", "src/renderer/features/exam-day/routes/Schedules.integration.test.tsx"] },
};
const selected = contract === "all" ? Object.entries(definitions) : [[contract, definitions[contract]]];
if (selected.some(([, definition]) => !definition)) throw new Error("Expected all, auth, session, password, preferences, gestures, schedules, entry or attempt contract");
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
    // An additive change (unknown field) must be tolerated; any other drift must be rejected (ADR 0012).
    const source = readFileSync(inputs.LEARNABLE_ATTEMPT_CONTRACT_CASES, "utf8");
    const addField = value => {
      if (Array.isArray(value)) value.forEach(addField);
      else if (value && typeof value === "object") { for (const nested of Object.values(value)) addField(nested); value.addedByBackend = "ignored"; }
    };
    const probes = { response: false, route: false, enum: false, "unknown-field": true };
    for (const [drift, tolerated] of Object.entries(probes)) {
      const changed = JSON.parse(source);
      for (const wire of changed.cases.filter(c => ["created", "single-created"].includes(c.name))) {
        if (drift === "route") wire.path += "/incompatible";
        else {
          const body = JSON.parse(wire.response);
          if (drift === "response") body.data.durationMinutes = "incompatible";
          if (drift === "enum") body.data.status = "Paused";
          if (drift === "unknown-field") addField(body.data);
          wire.response = JSON.stringify(body);
        }
      }
      const cases = path.join(temporary, `${drift}.json`), report = path.join(temporary, `${drift}.results.json`);
      writeFileSync(cases, JSON.stringify(changed));
      const result = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "src/renderer/api/attempt.test.ts", "src/renderer/mocks/providerParity.test.ts", "--reporter=json", `--outputFile=${report}`], {
        cwd: desktop, env: { ...process.env, ...inputs, LEARNABLE_ATTEMPT_CONTRACT_CASES: cases }, encoding: "utf8",
      });
      if (result.error) throw result.error;
      if (result.status !== (tolerated ? 0 : 1) || !existsSync(report))
        throw new Error(`Drift probe ${drift} did not produce the expected test ${tolerated ? "success" : "failure"}. ${result.stderr}`);
      const results = JSON.parse(readFileSync(report, "utf8")).testResults;
      for (const file of ["api/attempt.test.ts", "mocks/providerParity.test.ts"]) {
        const ran = results.find(test => test.name.replaceAll("\\", "/").endsWith(file));
        const failed = ran?.assertionResults.some(assertion => assertion.status === "failed");
        if (!ran || failed === tolerated) throw new Error(`${file} ${tolerated ? "rejected compatible" : "failed to detect incompatible"} provider ${drift}.`);
      }
      console.log(`Drift probe passed: consumer and simulated wire checks ${tolerated ? "tolerated" : "rejected"} provider ${drift}.`);
    }

    /**
     * Runs one drift probe on a disposable copy of a fresh provider export. `expect` maps each test file (path suffix)
     * to true (must detect the drift), false (must stay green) or null (not judged); the run must fail exactly when a
     * file is expected to.
     */
    const probe = ({ contract: name, input, source, drift, mutate, tests, expect: expected }) => {
      const changed = JSON.parse(source);
      mutate(changed);
      const cases = path.join(temporary, `${name}-${drift}.json`), report = path.join(temporary, `${name}-${drift}.results.json`);
      writeFileSync(cases, JSON.stringify(changed));
      const rejects = Object.values(expected).includes(true);
      const result = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", ...tests, "--reporter=json", `--outputFile=${report}`], {
        cwd: desktop, env: { ...process.env, ...inputs, [input]: cases }, encoding: "utf8",
      });
      if (result.error) throw result.error;
      if (result.status !== (rejects ? 1 : 0) || !existsSync(report)) throw new Error(`${name} drift probe ${drift} did not ${rejects ? "fail" : "pass"}. ${result.stderr}`);
      const results = JSON.parse(readFileSync(report, "utf8")).testResults;
      for (const [file, mustFail] of Object.entries(expected)) {
        const ran = results.find(test => test.name.replaceAll("\\", "/").endsWith(file));
        const failed = ran?.assertionResults.some(assertion => assertion.status === "failed");
        if (!ran || (mustFail === true && !failed) || (mustFail === false && failed))
          throw new Error(`${file} ${mustFail ? "failed to detect incompatible" : "rejected compatible"} ${name} ${drift}.`);
      }
      console.log(`Drift probe passed: ${name} checks ${rejects ? "rejected" : "tolerated"} provider ${drift}.`);
    };
    const editResponse = (wire, edit) => { const body = JSON.parse(wire.response); edit(body); wire.response = JSON.stringify(body); };
    const addUnknownField = changed => {
      for (const wire of changed.cases.filter(c => c.response !== "")) editResponse(wire, body => {
        body.addedByBackend = "ignored";
        if (body.data) body.data.addedByBackend = "ignored";
      });
    };

    // The session export gets the same treatment: a moved renewal route or a renewal without a refresh token must be
    // rejected by the simulated wire, and the missing refresh token also by main's sign-in session.
    const sessionSource = readFileSync(inputs.LEARNABLE_SESSION_CONTRACT_CASES, "utf8");
    for (const drift of ["route", "response"]) probe({
      contract: "session", input: "LEARNABLE_SESSION_CONTRACT_CASES", source: sessionSource, drift,
      mutate: changed => {
        const wire = changed.cases.find(c => c.name === "renewal");
        if (drift === "route") wire.path = "/auth/renew";
        else editResponse(wire, body => { delete body.data.refreshToken; });
      },
      tests: ["src/main/session/sign-in-session.test.ts", "src/renderer/mocks/providerParity.test.ts"],
      expect: { "mocks/providerParity.test.ts": true, "session/sign-in-session.test.ts": drift === "response" ? true : null },
    });

    // A moved change-password route, or a wrong-current-password refusal without its stable code, must be rejected by
    // the change-password screen's replay and by the simulated wire; an unknown field is tolerated.
    const passwordSource = readFileSync(inputs.LEARNABLE_PASSWORD_CONTRACT_CASES, "utf8");
    for (const drift of ["route", "response", "unknown-field"]) probe({
      contract: "password-change", input: "LEARNABLE_PASSWORD_CONTRACT_CASES", source: passwordSource, drift,
      mutate: changed => {
        if (drift === "route") for (const wire of changed.cases.filter(c => c.path === "/auth/change-password")) wire.path = "/auth/password";
        else if (drift === "response") editResponse(changed.cases.find(c => c.name === "change-rejected-current"), body => { body.errors = null; });
        else addUnknownField(changed);
      },
      tests: ["src/renderer/features/exam-day/routes/ChangePassword.integration.test.tsx", "src/renderer/mocks/providerParity.test.ts"],
      expect: {
        "mocks/providerParity.test.ts": drift !== "unknown-field",
        "routes/ChangePassword.integration.test.tsx": drift === "response" ? true : drift === "unknown-field" ? false : null,
      },
    });

    // A moved entry-status route or a missing absent announcement is rejected; an unknown field is tolerated;
    // an unrecognised entry state is caught by simulator parity while main's review still refuses it as ineligible.
    const entrySource = readFileSync(inputs.LEARNABLE_ENTRY_CONTRACT_CASES, "utf8");
    for (const drift of ["route", "response", "unknown-field", "unknown-state"]) probe({
      contract: "entry", input: "LEARNABLE_ENTRY_CONTRACT_CASES", source: entrySource, drift,
      mutate: changed => {
        if (drift === "route") for (const wire of changed.cases) wire.path = wire.path.replace("/entry-status", "/entry");
        else if (drift === "response") editResponse(changed.cases.find(c => c.name === "absent"), body => { delete body.data.announcementText; });
        else if (drift === "unknown-state") editResponse(changed.cases.find(c => c.name === "absent"), body => { body.data.state = "IdentityPending"; });
        else addUnknownField(changed);
      },
      tests: ["src/main/preflight/schedule-source.contract.test.ts", "src/renderer/mocks/providerParity.test.ts"],
      expect: {
        "mocks/providerParity.test.ts": drift !== "unknown-field",
        "preflight/schedule-source.contract.test.ts": drift === "route" || drift === "response",
      },
    });

    // A moved preferences route or a renamed preference must be rejected by the sign-in replay (which then falls back
    // to defaults and says so) and by the simulated wire; an unknown field is tolerated.
    const preferencesSource = readFileSync(inputs.LEARNABLE_PREFERENCES_CONTRACT_CASES, "utf8");
    for (const drift of ["route", "response", "unknown-field"]) probe({
      contract: "preferences", input: "LEARNABLE_PREFERENCES_CONTRACT_CASES", source: preferencesSource, drift,
      mutate: changed => {
        if (drift === "route") for (const wire of changed.cases.filter(c => c.path.includes("/preferences"))) wire.path = wire.path.replace("/studentprofiles/", "/students/");
        else if (drift === "response") for (const wire of changed.cases.filter(c => c.name.startsWith("preferences") && c.status === 200)) editResponse(wire, body => { body.data.textSize = body.data.fontSize; delete body.data.fontSize; });
        else addUnknownField(changed);
      },
      tests: ["src/renderer/features/exam-day/routes/StudentPreferences.integration.test.tsx", "src/renderer/mocks/providerParity.test.ts"],
      expect: {
        "mocks/providerParity.test.ts": drift !== "unknown-field",
        "routes/StudentPreferences.integration.test.tsx": drift === "response" ? true : drift === "unknown-field" ? false : null,
      },
    });

    // A moved configuration route or a renamed setting must be rejected by the device check's replay (which then falls
    // back to the built-in gesture settings and says so) and by the simulated wire; an unknown field is tolerated.
    const gestureSource = readFileSync(inputs.LEARNABLE_GESTURE_CONTRACT_CASES, "utf8");
    for (const drift of ["route", "response", "unknown-field"]) probe({
      contract: "gestures", input: "LEARNABLE_GESTURE_CONTRACT_CASES", source: gestureSource, drift,
      mutate: changed => {
        if (drift === "route") for (const wire of changed.cases.filter(c => c.path.startsWith("/gesture-configurations/"))) wire.path = "/gestures/current";
        else if (drift === "response") for (const wire of changed.cases.filter(c => c.name.startsWith("configuration-") && c.status === 200)) editResponse(wire, body => { body.data.enabled = body.data.isEnabled; delete body.data.isEnabled; });
        else addUnknownField(changed);
      },
      tests: ["src/renderer/features/exam-day/routes/GestureConfiguration.integration.test.tsx", "src/renderer/mocks/providerParity.test.ts"],
      expect: {
        "mocks/providerParity.test.ts": drift !== "unknown-field",
        "routes/GestureConfiguration.integration.test.tsx": drift !== "unknown-field",
      },
    });
  }
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
