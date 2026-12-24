import { ApiFailure } from "@/api/client";
import {
  FACE_NOT_CLEAR,
  FACE_NO_MATCH,
  FACE_RATE_LIMITED,
  FACE_TICKET_INVALID,
  FACE_UNAVAILABLE,
} from "@shared/contracts/auth";
import type { FaceFailureReason } from "@/features/auth";
import { testDay } from "@/strings";

const tf = testDay.faceSignIn;

export function failureFromApi(error: unknown): FaceFailureReason {
  if (error instanceof ApiFailure) {
    switch (error.detail.code) {
      case FACE_NOT_CLEAR:
        return "not-clear";
      case FACE_NO_MATCH:
        return "no-match";
      case FACE_TICKET_INVALID:
        return "ticket-invalid";
      case FACE_RATE_LIMITED:
        return "rate-limited";
      case FACE_UNAVAILABLE:
        return "unavailable";
    }
    if (error.detail.status === 503) return "unavailable";
    if (error.detail.status === 429) return "rate-limited";
    if (error.detail.status === 422) return "not-clear";
    if (error.detail.kind === "network") return "network";
    if (error.detail.kind === "unauthorized") return "no-match";
  }
  return "network";
}

export function messageForFailure(reason: FaceFailureReason | null): string {
  switch (reason) {
    case "not-clear":
      return tf.errNotClear;
    case "no-match":
      return tf.errNoMatch;
    case "ticket-invalid":
      return tf.errTicketInvalid;
    case "rate-limited":
      return tf.errRateLimited;
    case "unavailable":
      return tf.errUnavailable;
    case "camera-open":
      return tf.errCameraOpen;
    case "framing-timeout":
      return tf.errFramingTimeout;
    case "network":
    default:
      return testDay.signIn.errNetwork;
  }
}
