/**
 * What the one-screen device check says, worked out from state alone. Changes that happen together are said
 * together, in the order the student meets them (camera, microphone, speakers): the shared announcer replaces
 * whatever it was saying, so separate messages a moment apart would cut each other off.
 */
import { deviceCheck } from "@/strings";
import type { GestureSetup } from "@shared/domain/gestures";
import type { MachineState } from "./types";

export interface Speech {
  text: string;
  assertive: boolean;
  /** The test sound starts with this message (a new question, or a new output). */
  playSound: boolean;
}

/** What to say on the change from `prev` to `next`; null when nothing is worth saying. */
export function describeChange(prev: MachineState, next: MachineState, gestures: GestureSetup | undefined): Speech | null {
  const { camera, mic, speaker } = next;
  const said: string[] = [];
  let assertive = false;
  let playSound = false;

  const cameraSettled = prev.camera.status === "checking" && camera.status !== "checking";
  const chosenCamera = camera.devices[camera.index];
  if (camera.status === "checking" && camera.index !== prev.camera.index && chosenCamera) {
    said.push(deviceCheck.deviceSwitch(chosenCamera.label, camera.index + 1, camera.devices.length), deviceCheck.checkingCamera);
  } else if (camera.status === "checking" && prev.camera.status !== "checking") {
    said.push(deviceCheck.checkingCamera);
  }
  if (cameraSettled && camera.status === "ok") said.push(deviceCheck.cameraResult(camera.gestureAvailable, gestures));
  if (cameraSettled && camera.status === "failed" && camera.reason) {
    said.push(deviceCheck.cameraError(camera.reason, camera.rule));
    assertive = true;
  }
  if (prev.camera.status === "failed" && camera.status === "skipped") said.push(deviceCheck.cameraSkipped(camera.rule));

  const chosenMic = mic.devices[mic.index];
  if (mic.index !== prev.mic.index && mic.status === "listening" && chosenMic) {
    said.push(deviceCheck.deviceSwitch(chosenMic.label, mic.index + 1, mic.devices.length), deviceCheck.sayName);
  } else if (mic.status !== prev.mic.status) {
    if (mic.status === "listening") said.push(deviceCheck.sayName);
    if (mic.status === "ok") said.push(deviceCheck.micOk);
    if (mic.status === "quiet") said.push(deviceCheck.micQuiet);
  }
  // A missing microphone or output is said once the camera has settled, so it never interrupts the camera check.
  const missing = (now: boolean, before: boolean) => now && camera.status !== "checking" && (cameraSettled || !before);
  if (missing(mic.status === "none", prev.mic.status === "none")) said.push(deviceCheck.micNone);
  if (missing(speaker.status === "none", prev.speaker.status === "none")) {
    said.push(deviceCheck.noOutput);
    assertive = true;
  }

  const output = speaker.devices[speaker.index];
  // Compared by device, so listing the outputs again (the same ones) does not ask again.
  const newOutput = output?.deviceId !== prev.speaker.devices[prev.speaker.index]?.deviceId;
  if (speaker.status === "asking" && output && (prev.speaker.status !== "asking" || newOutput)) {
    if (speaker.tried.length !== prev.speaker.tried.length && speaker.tried.length >= speaker.devices.length)
      said.push(deviceCheck.allOutputsTried(speaker.devices.length));
    said.push(deviceCheck.soundQuestion(output.label));
    playSound = true;
  }

  return said.length || playSound ? { text: said.join(" "), assertive, playSound } : null;
}

/** Ctrl+5: where the check stands, device by device. */
export function describeState({ camera, mic, speaker }: MachineState, gestures: GestureSetup | undefined): string {
  const cameraLine = {
    checking: deviceCheck.checkingCamera,
    ok: deviceCheck.cameraResult(camera.gestureAvailable, gestures),
    skipped: deviceCheck.cameraSkipped(camera.rule),
    failed: camera.reason ? deviceCheck.cameraError(camera.reason, camera.rule) : "",
  }[camera.status];
  const micLine = {
    listening: deviceCheck.sayName,
    ok: deviceCheck.micOk,
    quiet: deviceCheck.micQuiet,
    none: deviceCheck.micNone,
    waiting: "",
    unchecked: "",
  }[mic.status];
  const speakerLine = {
    asking: deviceCheck.soundQuestion(speaker.devices[speaker.index]?.label),
    none: deviceCheck.noOutput,
    waiting: "",
  }[speaker.status];
  return [cameraLine, micLine, speakerLine].filter(Boolean).join(" ");
}
