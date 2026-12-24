import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { CircleAlert, Camera } from "lucide-react";
import { matchFace } from "@/api/auth";
import {
  FACE_TICKET_USABLE_MS,
  canRetryFaceSignIn,
  faceSignInReducer,
  initialFaceSignInState,
  retryWhileBusy,
  shouldFocusEmailOnFailure,
  signInWithFace,
} from "@/features/auth";
import { announce } from "@/shared/a11y/announcer";
import { cues } from "@/lib/audio/cues";
import {
  captureFaceFrames,
  listFaceCameras,
  type FaceCameraOption,
} from "@/lib/vision/faceCapture";
import {
  framingCueForTransition,
  initialPacerState,
  stepInstructionPacer,
  type FramingStatus,
} from "@/lib/vision/framing";
import { Button } from "@/shared/ui/primitives/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/primitives/select";
import { useServerBusyNotice } from "../hooks/useServerBusyNotice";
import { FaceConfirmCard } from "./FaceConfirmCard";
import { StatusBanner } from "./StatusBanner";
import { failureFromApi, messageForFailure } from "./faceSignInMessages";
import { testDay } from "@/strings";

const tf = testDay.faceSignIn;

/** An answer that comes sooner is spoken alone: NVDA would read an urgent refusal first and "Checking" after it. */
const MATCHING_ANNOUNCE_DELAY_MS = 400;

export interface FaceSignInPanelProps {
  disabled?: boolean;
  onUsePassword: () => void;
  onSignedIn: (result: "signed-in" | "password-change-required") => void;
  onSigningInChange?: (signingIn: boolean) => void;
  onUnavailable?: () => void;
  autoFocusStart?: boolean;
}

export function FaceSignInPanel({
  disabled = false,
  onUsePassword,
  onSignedIn,
  onSigningInChange,
  onUnavailable,
  autoFocusStart = false,
}: FaceSignInPanelProps) {
  const [state, dispatch] = useReducer(faceSignInReducer, initialFaceSignInState);
  const [cameras, setCameras] = useState<FaceCameraOption[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>("");
  const [framingStatus, setFramingStatus] = useState<FramingStatus | null>(null);

  const { serverBusy, showBusy, clearBusy } = useServerBusyNotice();

  const startButtonRef = useRef<HTMLButtonElement>(null);
  const retryButtonRef = useRef<HTMLButtonElement>(null);
  const confirmHeadingRef = useRef<HTMLHeadingElement>(null);
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const pacerRef = useRef(initialPacerState());
  const prevFramingRef = useRef<FramingStatus | null>(null);
  const lastInFrameCueRef = useRef<number | null>(null);
  const runIdRef = useRef(0);

  runIdRef.current = state.runId;

  useEffect(() => {
    onSigningInChange?.(state.phase === "signing-in");
  }, [state.phase, onSigningInChange]);

  useEffect(() => {
    if (!autoFocusStart || state.phase !== "idle" || state.unavailable) return;
    // Run after the route's heading-focus effect so "Sign in with face" is the first stop.
    const timer = window.setTimeout(() => {
      startButtonRef.current?.focus();
    }, 50);
    return () => window.clearTimeout(timer);
  }, [autoFocusStart, state.phase, state.unavailable]);

  useEffect(() => {
    if (state.unavailable) onUnavailable?.();
  }, [state.unavailable, onUnavailable]);

  // Cancel any active camera/match work on unmount.
  useEffect(() => () => { abortRef.current?.abort(); }, []);

  // Move focus when entering confirming or failed states.
  useEffect(() => {
    if (state.phase === "confirming") {
      confirmHeadingRef.current?.focus();
    } else if (state.phase === "failed") {
      cues.play("error");
      const msg = messageForFailure(state.failure);
      announce(msg, { assertive: true });
      if (shouldFocusEmailOnFailure(state)) {
        onUsePassword();
      } else if (canRetryFaceSignIn(state)) {
        retryButtonRef.current?.focus();
      }
    }
  }, [state.phase, state.failure, state.failures, state.unavailable, onUsePassword]);

  // Ticket expiry timer while confirming.
  useEffect(() => {
    if (state.phase !== "confirming" || !state.match) return;
    const runId = state.runId;
    const timer = window.setTimeout(() => {
      dispatch({ type: "TICKET_EXPIRED", runId });
    }, FACE_TICKET_USABLE_MS);
    return () => window.clearTimeout(timer);
  }, [state.phase, state.match, state.runId]);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setFramingStatus(null);
    pacerRef.current = initialPacerState();
    prevFramingRef.current = null;
    lastInFrameCueRef.current = null;
    clearBusy();
    dispatch({ type: "CANCEL" });
    window.setTimeout(() => startButtonRef.current?.focus(), 0);
  }, [clearBusy]);

  // Esc cancels from opening through confirming.
  useEffect(() => {
    const active =
      state.phase === "opening" ||
      state.phase === "framing" ||
      state.phase === "matching" ||
      state.phase === "confirming";
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        cancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [state.phase, cancel]);

  const startCapture = useCallback(
    async (cameraIdOverride?: string) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      pacerRef.current = initialPacerState();
      prevFramingRef.current = null;
      lastInFrameCueRef.current = null;
      setFramingStatus(null);
      clearBusy();

      const nextRunId = runIdRef.current + 1;
      dispatch({ type: "START" });
      // Empty the last refusal: NVDA says nothing when the same words replace themselves.
      announce("", { assertive: true });
      announce(tf.opening);

      let chosenId = cameraIdOverride ?? selectedCameraId;
      try {
        const list = await listFaceCameras();
        if (controller.signal.aborted) return;
        setCameras(list);
        if (!chosenId || !list.some((c) => c.deviceId === chosenId)) {
          chosenId = list[0]?.deviceId ?? "";
          setSelectedCameraId(chosenId);
        }
        if (list.length === 0) {
          dispatch({ type: "FAILED", runId: nextRunId, reason: "camera-open" });
          return;
        }
      } catch {
        if (!controller.signal.aborted) {
          dispatch({ type: "FAILED", runId: nextRunId, reason: "camera-open" });
        }
        return;
      }

      const result = await captureFaceFrames({
        deviceId: chosenId || undefined,
        signal: controller.signal,
        previewVideo: previewVideoRef.current,
        onStatus: (phase) => {
          if (phase === "framing") dispatch({ type: "CAMERA_OPENED", runId: nextRunId });
        },
        onFraming: (status, nowMs) => {
          setFramingStatus(status);
          const cueStep = framingCueForTransition(
            prevFramingRef.current,
            status,
            nowMs,
            lastInFrameCueRef.current,
          );
          prevFramingRef.current = status;
          lastInFrameCueRef.current = cueStep.lastInFrameCueAt;
          if (cueStep.cue) cues.play(cueStep.cue);
          const stepped = stepInstructionPacer(pacerRef.current, status, nowMs);
          pacerRef.current = stepped.state;
          if (stepped.speak) announce(tf.framing[stepped.speak]);
        },
      });

      if (controller.signal.aborted || result.kind === "cancelled") return;
      if (result.kind === "timeout") {
        dispatch({ type: "FAILED", runId: nextRunId, reason: "framing-timeout" });
        return;
      }
      if (result.kind === "camera-error") {
        dispatch({ type: "FAILED", runId: nextRunId, reason: "camera-open" });
        return;
      }

      cues.play("ready");
      dispatch({ type: "FRAMES_CAPTURED", runId: nextRunId });
      const matchingTimer = window.setTimeout(() => {
        if (!controller.signal.aborted) announce(tf.matching);
      }, MATCHING_ANNOUNCE_DELAY_MS);

      try {
        const matched = await retryWhileBusy(() => matchFace(result.frames, controller.signal), {
          signal: controller.signal,
          onBusy: () => {
            window.clearTimeout(matchingTimer);
            showBusy();
          },
        });
        if (controller.signal.aborted) return;
        clearBusy();
        dispatch({ type: "MATCHED", runId: nextRunId, match: matched });
      } catch (error) {
        if (controller.signal.aborted) return;
        clearBusy();
        dispatch({ type: "FAILED", runId: nextRunId, reason: failureFromApi(error) });
      } finally {
        window.clearTimeout(matchingTimer);
        result.release();
      }
    },
    [selectedCameraId, clearBusy, showBusy],
  );

  const handleConfirmYes = useCallback(async () => {
    if (!state.match) return;
    const { ticket } = state.match;
    const runId = state.runId;
    dispatch({ type: "CONFIRM_YES" });
    announce(tf.signingIn);
    try {
      // A refusal for being busy leaves the ticket unused, so the same one is sent again.
      const result = await retryWhileBusy(() => signInWithFace(ticket), {
        signal: abortRef.current?.signal,
        onBusy: showBusy,
      });
      clearBusy();
      cues.play("saved");
      dispatch({ type: "SIGN_IN_SUCCEEDED", runId });
      onSignedIn(result);
    } catch (error) {
      clearBusy();
      dispatch({ type: "FAILED", runId, reason: failureFromApi(error) });
    }
  }, [state.match, state.runId, onSignedIn, clearBusy, showBusy]);

  const handleConfirmNo = useCallback(() => {
    dispatch({ type: "CONFIRM_NO" });
    onUsePassword();
  }, [onUsePassword]);

  const active =
    state.phase === "opening" ||
    state.phase === "framing" ||
    state.phase === "matching";
  const showRetry = canRetryFaceSignIn(state);

  if (state.unavailable) return null;

  return (
    <div className="flex flex-col gap-4" data-testid="face-sign-in-panel">
      {state.phase === "idle" ? (
        <Button
          ref={startButtonRef}
          aria-describedby="face-sign-in-notice"
          type="button"
          size="lg"
          disabled={disabled}
          onClick={() => void startCapture()}
          className="w-full"
        >
          <Camera className="size-4" aria-hidden="true" />
          {tf.button}
        </Button>
      ) : null}

      {active ? (
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="m-0 text-base font-medium">
              {state.phase === "opening"
                ? tf.opening
                : state.phase === "matching"
                  ? serverBusy ? tf.busy : tf.matching
                  : framingStatus
                    ? tf.framing[framingStatus]
                    : tf.opening}
            </p>
            <Button type="button" variant="outline" onClick={cancel}>
              {tf.cancel}
            </Button>
          </div>

          {state.phase === "framing" && cameras.length > 1 ? (
            <div className="flex flex-col gap-1.5 max-w-xs">
              <label htmlFor="face-camera-select" className="text-sm font-medium">
                {tf.cameraLabel}
              </label>
              <Select
                value={selectedCameraId}
                onValueChange={(value) => {
                  setSelectedCameraId(value);
                  void startCapture(value);
                }}
              >
                <SelectTrigger id="face-camera-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {cameras.map((cam) => (
                      <SelectItem key={cam.deviceId} value={cam.deviceId}>
                        {cam.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <video
            ref={previewVideoRef}
            muted
            playsInline
            aria-hidden="true"
            tabIndex={-1}
            className="mx-auto aspect-[4/3] w-full max-w-sm rounded-md border border-border bg-black object-cover"
          />
        </div>
      ) : null}

      {state.phase === "confirming" && state.match ? (
        <FaceConfirmCard
          match={state.match}
          headingRef={confirmHeadingRef}
          onYes={() => void handleConfirmYes()}
          onNo={handleConfirmNo}
        />
      ) : null}

      {state.phase === "signing-in" ? (
        <p className="m-0 text-base font-medium">{serverBusy ? tf.busy : tf.signingIn}</p>
      ) : null}

      {state.phase === "failed" ? (
        <div className="flex flex-col gap-3">
          <StatusBanner tone="danger" icon={<CircleAlert />}>
            {testDay.common.errorPrefix} {messageForFailure(state.failure)}
          </StatusBanner>
          <div className="flex flex-wrap gap-3">
            {showRetry ? (
              <Button
                ref={retryButtonRef}
                type="button"
                onClick={() => void startCapture()}
              >
                {testDay.common.retry}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
