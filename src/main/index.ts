import { app, clipboard, globalShortcut, net, session } from "electron";
import { createDemoRecovery } from "./demo-recovery/coordinator";
import { registerDemoHandlers } from "./demo-recovery/ipc";
import { launchWatchdog } from "./demo-recovery/watchdog";
import path from "node:path";
import { uptime } from "node:os";
import { startDesktopShell } from "./desktop-shell/lifecycle";
import { getMainWindow, getRendererUrl, setRestrictionGuard } from "./desktop-shell/window";
import { createTokenVault } from "./secure-storage/tokenVault";
import { registerTokenHandlers } from "./secure-storage/ipc";
import { createSignInSession } from "./session/sign-in-session";
import { createPreflight } from "./preflight/coordinator";
import { registerPreflightHandlers } from "./preflight/ipc";
import { createScheduleSource } from "./preflight/schedule-source";
import { apiRootProblem, checkApiRoot } from "./preflight/api-root";
import { createLockdown } from "./lockdown/coordinator";
import { createAdmissionSource } from "./lockdown/admission-source";
import { createAuditStore } from "./audit/store";
import { createNodeAuditFiles } from "./audit/node-files";
import { registerCameraAudit } from "./audit/camera";
import { registerLockdownHandlers } from "./lockdown/ipc";
import { acquireWindowControls, claimFocus } from "./lockdown/window-controls";
import { guardSession } from "./navigation/enforcement";
import { createResourcePolicy, type NavigationRules } from "./navigation/resource-policy";
import { createResourceViews, closeViewsWithRestriction } from "./navigation/resource-views";
import { createViewFactory } from "./navigation/view-factory";
import { registerResourceHandlers } from "./navigation/ipc";
import { configurePermissions } from "./desktop-shell/permissions";
import { applySurfaceControls } from "./surfaces/controls";
import { observeSurfaceReadiness } from "./surfaces/readiness";
import { createProcessObserver } from "./processes/observer";
import { createCompanionSource } from "./processes/companion";
import { createVmObserver } from "./vm/observer";
import { createInputObserver, nativeWindowHandle } from "./input/observer";
import { createExamAudioCache } from "./exam-audio/cache";
import { registerExamAudioHandlers } from "./exam-audio/ipc";
import { createShiftImageCache } from "./shift-image/cache";
import { registerShiftImageHandlers } from "./shift-image/ipc";
import { createScreenReaderWatch } from "./screen-reader/watch";
import { registerScreenReaderHandlers } from "./screen-reader/ipc";
import { checkPlantUmlServer, createPlantUmlServerRender } from "./plantuml/render";
import { registerPlantUmlHandlers } from "./plantuml/ipc";
import { createBackendClient } from "./preflight/backend-client";
import { createSegmentUploader } from "./recording/segment-upload";
import { registerRecordingUploadHandlers } from "./recording/ipc";
import { attemptSnapshotSchema } from "@shared/contracts/attempt";
declare const __API_BASE_URL__: string;
declare const __PLANTUML_URL__: string;
declare const __HTTP_API_HOSTS__: Record<string, string[]>;
startDesktopShell(() => {
  // HTTP is never accepted by a packaged build, whatever was compiled in.
  const httpHosts = app.isPackaged ? [] : Object.values(__HTTP_API_HOSTS__).flat();
  const apiCheck = checkApiRoot(__API_BASE_URL__, httpHosts);
  const apiProblem = apiRootProblem(__API_BASE_URL__, { httpHosts });
  if (apiProblem) console.error(`[LearnAble] ${apiProblem} Schedule review, admission, attempt polling and receipt confirmation will be unavailable.`);
  const scheduleApiRules = apiCheck.ok ? [`${apiCheck.root}/`] : [];
  const vault = createTokenVault({ filePath: path.join(app.getPath("userData"), "auth-token.enc") });
  const backend = { baseUrl: __API_BASE_URL__, httpHosts, fetch: ((input, init) => net.fetch(input as string, init)) as typeof fetch };
  // One sign-in session for the exam window and main's own calls alike: main alone holds the refresh token (ADR 0013).
  // A refused renewal is held while an admitted attempt holds the sign-in: answering pauses for a re-sign-in inside
  // the lockdown instead of ending the session (seam audit 08). Only ever asked after the lockdown below exists.
  const signInSession = createSignInSession({ ...backend, vault, holdRefused: () => lockdown.holdRefusedSignIn() });
  const signedInBackend = { ...backend, token: () => signInSession.token(), refused: (token: string) => signInSession.refused(token) };
  registerTokenHandlers(signInSession, getMainWindow, getRendererUrl());
  const policyNow = () => Math.ceil(performance.timeOrigin + performance.now());
  // Fixed install location only: never derived from policy, renderer input or the environment.
  const companion = createCompanionSource({
    executable: () => app.isPackaged ? path.join(process.resourcesPath, "companion/LearnAble.ExamCompanion.exe") : path.join(app.getAppPath(), "out/companion/LearnAble.ExamCompanion.exe"),
  });
  const processes = createProcessObserver(companion, { pollMs: 2000 });
  const vm = createVmObserver(companion);
  const input = createInputObserver(companion, { pollMs: 1000 });
  // Restore any Precision Touchpad gesture backup left behind by a prior power loss or hard kill.
  if (process.platform === "win32") void input.recover();
  const preflight = createPreflight({
    now: policyNow,
    // Main reads the existing backend itself with the stored sign-in; the renderer cannot supply or alter the result.
    schedule: createScheduleSource({ ...signedInBackend, now: policyNow }),
    scheduleApiRules,
    observe: async policy => ({
      ...observeSurfaceReadiness({ platform: process.platform, contentProtection: typeof getMainWindow()?.setContentProtection === "function", clipboardClear: typeof clipboard.clear === "function" }),
      "forbidden-applications": (await processes.assess(policy)).observation,
      "vm-detection": (await vm.assess()).observation,
      "input-restrictions": (await input.assess()).observation,
    }),
  });
  // Preparing the next schedule after a verified submission is where the finished lockdown returns to idle.
  registerPreflightHandlers(preflight, getMainWindow, getRendererUrl(), () => { lockdown.reopenAfterSubmission(); return lockdown.state().phase === "Idle"; });
  const shortcut = "Control+Alt+Shift+F12";
  const demo = createDemoRecovery({
    now: () => Math.floor(uptime() * 1000),
    registerEscape: exit => globalShortcut.register(shortcut, exit) && globalShortcut.isRegistered(shortcut),
    unregisterEscape: () => globalShortcut.unregister(shortcut),
    launch: async (failed, expired, deadline, leaseMs) => {
      const window = getMainWindow();
      if (!window || process.platform !== "win32") throw new Error("Windows watchdog required");
      const watchdog = await launchWatchdog(window.webContents, failed, expired, deadline, leaseMs);
      // Main releases slightly before the independent hard cap to allow normal cleanup.
      const limit = setTimeout(expired, Math.max(0, deadline - uptime() * 1000 - 1000));
      return { release() { clearTimeout(limit); watchdog.release(); } };
    },
  });
  registerDemoHandlers(demo, getMainWindow, getRendererUrl());
  // Audit storage failure leaves the client running without local logging; it never gates recovery or restrictions.
  let audit: ReturnType<typeof createAuditStore> | undefined;
  try { audit = createAuditStore(createNodeAuditFiles(path.join(app.getPath("userData"), "security-audit")), { now: policyNow, monotonicNow: () => Math.floor(uptime() * 1000) }); } catch { audit = undefined; }
  const lockdown = createLockdown({
    audit,
    // Same stored sign-in and API root as the schedule review (ADR 0006): main admits the student to the attempt itself.
    admission: createAdmissionSource(signedInBackend),
    // A re-sign-in main has checked as the admitted candidate replaces the refused session.
    signIn: pair => signInSession.signIn(pair),
    preflight, demo,
    monotonicNow: () => Math.floor(uptime() * 1000),
    now: policyNow,
    processes: (policy, report, lifetimeMs) => processes.start(policy, report, lifetimeMs),
    // Development A/B switch for screen-reader diagnosis: skips the native keyboard hook and its once-a-second probe.
    // Never honoured in a packaged build; the shortcut control then reports as not applied.
    input: async (_policy, handlers, lifetimeMs) => {
      if (!app.isPackaged && process.env.LEARNABLE_DEBUG_NO_INPUT_HOOK === "1") return { applied: false, stop() {} };
      const started = await input.start(handlers, lifetimeMs, nativeWindowHandle(getMainWindow()));
      // Applying the input restrictions restarts Explorer, which takes focus and draws the taskbar over the exam window.
      const window = getMainWindow();
      if (window) claimFocus(window);
      return started;
    },
    surfaces: async (policy, onFailure) => {
      const window = getMainWindow();
      if (!window) throw new Error("Exam window unavailable");
      return applySurfaceControls(policy, {
        clipboard, window, contents: window.webContents, report: kind => lockdown.blockedAction(kind), onFailure, packaged: app.isPackaged,
        debugSwitches: () => ["remote-debugging-port", "remote-debugging-pipe", "inspect", "inspect-brk"].filter(name => app.commandLine.hasSwitch(name)),
      });
    },
    acquire: async (failed, focused, signal) => {
      const window = getMainWindow();
      if (!window) throw new Error("Exam window unavailable");
      return acquireWindowControls(window, failed, focused, signal);
    },
  });
  registerLockdownHandlers(lockdown, getMainWindow, getRendererUrl());
  // Question and option audio of the admitted attempt, downloaded into memory once admitted: the signed links expire
  // 10 minutes after each read, and the restricted exam window cannot reach the storage host itself.
  const audioClient = createBackendClient(signedInBackend);
  // A private in-memory session: no disk cache, no cookies, outside the exam window's request rules (main's own reads).
  // Development only: why a clip was not downloaded or handed over.
  const examAudioLog = app.isPackaged ? undefined : (...parts: unknown[]) => console.log("[exam-audio]", ...parts);
  const audioSession = session.fromPartition("learnable-exam-audio", { cache: false });
  const examAudio = createExamAudioCache({
    now: () => Date.now(),
    // The local mock backend serves its clips over HTTP; `httpHosts` is always empty in a packaged build.
    httpHosts,
    log: examAudioLog,
    download: (url, signal) => audioSession.fetch(url, { signal, redirect: "error", credentials: "omit" }),
    read: async (attemptId, signal) => {
      const token = await audioClient.token();
      if (!token) throw new Error("Signed out");
      return attemptSnapshotSchema.parse(await audioClient.call("GET", `/exam-attempts/${encodeURIComponent(attemptId)}`, token, 8 * 1024 * 1024, signal));
    },
  });
  const admittedAttempt = () => {
    const { phase, admission } = lockdown.state();
    return admission && ["Active", "Suspended"].includes(phase) ? admission.attemptId : null;
  };
  // The examiner's shift image for the player header, downloaded by main for the same reason as the audio.
  const shiftImageLog = app.isPackaged ? undefined : (...parts: unknown[]) => console.log("[shift-image]", ...parts);
  const shiftImage = createShiftImageCache({
    httpHosts,
    log: shiftImageLog,
    download: (url, signal) => audioSession.fetch(url, { signal, redirect: "error", credentials: "omit" }),
    read: async (scheduleId, signal) => {
      const token = await audioClient.token();
      if (!token) throw new Error("Signed out");
      return audioClient.call("GET", `/me/exam-schedules/${encodeURIComponent(scheduleId)}/shift-image`, token, 64 * 1024, signal);
    },
  });
  const admittedSchedule = () => {
    const { phase, admission } = lockdown.state();
    return admission && ["Active", "Suspended"].includes(phase) ? admission.scheduleId : null;
  };
  lockdown.onState(() => {
    const attemptId = admittedAttempt();
    const scheduleId = admittedSchedule();
    if (attemptId) void examAudio.prepare(attemptId);
    if (scheduleId) void shiftImage.get(scheduleId);
    if (!attemptId && ["Idle", "Released"].includes(lockdown.state().phase)) { examAudio.clear(); shiftImage.clear(); }
  });
  // Fixed install location only, like the companion. Windows' screen reader flag first, Chromium's as the fallback.
  const screenReader = createScreenReaderWatch({
    executable: () => process.platform !== "win32" ? null : app.isPackaged
      ? path.join(process.resourcesPath, "screen-reader/LearnAble.ScreenReaderProbe.exe")
      : path.join(app.getAppPath(), "out/screen-reader/LearnAble.ScreenReaderProbe.exe"),
    fallback: () => app.isAccessibilitySupportEnabled(),
    onFallbackChange: listener => app.on("accessibility-support-changed", listener),
    log: app.isPackaged ? undefined : (...parts: unknown[]) => console.log("[screen-reader]", ...parts),
  });
  app.on("will-quit", () => screenReader.stop());
  registerScreenReaderHandlers(screenReader, getMainWindow, getRendererUrl());
  registerExamAudioHandlers(examAudio, admittedAttempt, () => screenReader.active(), getMainWindow, getRendererUrl(), examAudioLog);
  registerShiftImageHandlers(shiftImage, admittedSchedule, getMainWindow, getRendererUrl(), shiftImageLog);
  // PlantUML previews: main sends the answer's source to the configured PlantUML server (the restricted exam window
  // cannot reach it). Without a server configured nothing is sent and the workspace shows no preview.
  const plantUmlServer = checkPlantUmlServer(__PLANTUML_URL__, httpHosts);
  if (!plantUmlServer.ok && plantUmlServer.problem) console.error(`[LearnAble] ${plantUmlServer.problem} PlantUML previews are off.`);
  const plantUmlSession = session.fromPartition("learnable-plantuml", { cache: false });
  registerPlantUmlHandlers(plantUmlServer.ok
    ? createPlantUmlServerRender(plantUmlServer.endpoint, ((input, init) => plantUmlSession.fetch(input as string, init)) as typeof fetch)
    : null, getMainWindow, getRendererUrl());
  // Proctoring camera segments bound for presigned storage: the restricted exam window cannot reach the storage host,
  // so main registers each segment and sends it from a private session to the address the exam service gives.
  const recordingSession = session.fromPartition("learnable-recording-upload", { cache: false });
  registerRecordingUploadHandlers(createSegmentUploader({
    backend: createBackendClient(signedInBackend),
    storageFetch: ((input, init) => recordingSession.fetch(input as string, init)) as typeof fetch,
    httpHosts,
    log: app.isPackaged ? undefined : (...parts: unknown[]) => console.log("[recording]", ...parts),
  }), getMainWindow, getRendererUrl());
  // Camera on and off stay on this computer: recorded in the local audit, bound to whatever attempt main holds.
  registerCameraAudit({
    audit, getWindow: getMainWindow, rendererUrl: getRendererUrl(), now: () => Math.floor(uptime() * 1000),
    bindings: () => {
      const { lockdownId, admission, policyId, policyVersion } = lockdown.state();
      return { lockdownId, sessionId: admission?.sessionId ?? null, attemptId: admission?.attemptId ?? null, policyId, policyVersion };
    },
  });
  // Explicit development-only demo observation: first press raises a simulated forbidden application, the next restores it.
  if (!app.isPackaged) {
    let attached = false;
    globalShortcut.register("Control+Alt+Shift+F11", () => { attached = !attached; lockdown.observe("forbidden-process-detected", attached); });
    app.on("will-quit", () => globalShortcut.unregister("Control+Alt+Shift+F11"));
  }
  // The verified policy's rules are locked for the restriction session and consulted per request in main.
  const restricted = () => !["Idle", "Pre-flight", "Released"].includes(lockdown.state().phase);
  const empty: NavigationRules = { app: [], resources: [], api: [], media: [], authentication: [] };
  let cached: { rules: NavigationRules; policy: ReturnType<typeof createResourcePolicy> } | undefined;
  const resourcePolicy = () => {
    const rules = lockdown.navigation() ?? empty;
    if (cached?.rules !== rules) cached = { rules, policy: createResourcePolicy(rules, { appUrl: getRendererUrl(), allowLoopbackHttp: !app.isPackaged, allowHttpHosts: httpHosts }) };
    return cached.policy;
  };
  // Web clipboard permissions follow the verified policy while restricted; notifications are never granted.
  configurePermissions(() => lockdown.clipboard());
  const report = (kind: Parameters<typeof lockdown.blocked>[0], url: string) => lockdown.blocked(kind, url);
  guardSession(session.defaultSession, { context: "app", restricted, policy: resourcePolicy, report });
  const views = createResourceViews({
    canOpen: () => lockdown.state().phase === "Active",
    policy: resourcePolicy,
    report,
    create: () => {
      const window = getMainWindow();
      if (!window) throw new Error("Exam window unavailable");
      return createViewFactory({ host: window, policy: resourcePolicy, report, onEscape: () => { views.close(); window.webContents.focus(); } })();
    },
  });
  closeViewsWithRestriction(lockdown, views);
  registerResourceHandlers(lockdown, views, getMainWindow, getRendererUrl());
  setRestrictionGuard({
    active: restricted,
    documentLost: () => { const id = lockdown.state().lockdownId; if (id) lockdown.emergencyExit(id); },
    policy: resourcePolicy,
    report,
  });
  app.on("before-quit", () => demo.exit(demo.state().sessionId));
});
