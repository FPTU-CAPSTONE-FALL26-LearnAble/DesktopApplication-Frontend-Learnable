import type { PlayerQuestion } from "@/shared/ui/patterns/exam/assessment-player-types";
import economistPortrait from "@/app/dev/demos/assets/economist-portrait.png";
// Copies of the mock backend's recordings (Windows speech) of its question 1 and that question's option A.
import hardwareQuestionClip from "@/app/dev/demos/assets/audio/hardware-question.wav";
import hardwareOptionAClip from "@/app/dev/demos/assets/audio/hardware-option-a.wav";
// Made by the dev backend's text-to-speech (Google Cloud TTS, vi-VN-Wavenet-A), the voice its question audio uses.
import stackQuestionClip from "@/app/dev/demos/assets/audio/stack-question.wav";
import stackOptionAClip from "@/app/dev/demos/assets/audio/stack-option-a.wav";
import stackOptionBClip from "@/app/dev/demos/assets/audio/stack-option-b.wav";
import stackOptionCClip from "@/app/dev/demos/assets/audio/stack-option-c.wav";
import stackOptionDClip from "@/app/dev/demos/assets/audio/stack-option-d.wav";

export const assessmentPlayerTitle = "HE MC, MR, T/F, Inline";

export const assessmentPlayerCandidate = {
  id: "[CANDIDATE ID]",
  name: "[CANDIDATE NAME]",
};

const baseQuestions: PlayerQuestion[] = [
  {
    id: "architecture",
    kind: "single",
    title: "Multiple choice",
    prompt:
      "Which component provides a single entry point for routing requests to multiple backend services?",
    options: [
      "API Gateway",
      "A distributed edge reverse-proxy and request orchestration layer that terminates TLS connections, validates OAuth2/JWT bearer tokens, enforces per-tenant rate limits and circuit breakers, normalizes legacy REST and gRPC payloads, and routes incoming traffic across versioned downstream microservices without exposing internal cluster topology.",
      "A composite multi-column B-tree and partial covering database index maintained automatically by the storage engine to accelerate range scans, foreign-key joins, and analytical aggregations across partitioned tables while trading additional write amplification and background vacuum overhead during peak ingestion windows.",
      "A runtime feature-flag and progressive-delivery evaluation service backed by a strongly consistent configuration store (e.g. https://config.internal.learnable.example.edu/v2/environments/production/namespaces/assessment-player-layout-stress-test-with-an-unbroken-segment-to-verify-word-wrapping) that toggles experimental behaviors per cohort without redeploying application binaries.",
      "An automated synthetic load-testing harness that replays realistic multi-step user journeys from geographically distributed worker nodes, captures p50/p95/p99 latency histograms alongside CPU and memory profiles, and fails the release pipeline whenever error budgets or tail-latency service-level objectives regress beyond configured thresholds.",
    ],
  },
  {
    id: "security",
    kind: "multi",
    title: "Multiple response",
    prompt: "What is special about the year 1776?",
    options: [
      "Adam Smith published The Wealth of Nations in 1776.",
      "Social economics became a separate subject at the University.",
      "Economics was considered to be a separate subject area.",
      "Adam Smith became the first professor of women.",
    ],
    image: {
      src: economistPortrait,
      alt: "An 18th-century economist portrait",
    },
  },
];

/**
 * Recorded like the exam service's audio: the question and option A have clips (the mock backend's own recordings of
 * this text), B–D do not, so Ctrl+Shift+5 shows both the recordings and the computer voice standing in for a missing one.
 */
const recordedQuestion: PlayerQuestion = {
  id: "hardware",
  kind: "single",
  title: "Multiple choice",
  prompt: "Which hardware component is considered the primary input device for alphanumeric text?",
  options: [
    { id: "hardware-a", text: "Keyboard" },
    { id: "hardware-b", text: "Monitor" },
    { id: "hardware-c", text: "Mouse" },
    { id: "hardware-d", text: "Printer" },
  ],
};

/**
 * Fully recorded, like a question the exam service has finished voicing: the question and every option have a clip.
 * The dev backend's voices are Vietnamese only, so the question is in Vietnamese.
 */
const fullyRecordedQuestion: PlayerQuestion = {
  id: "stack",
  kind: "single",
  title: "Multiple choice",
  prompt: "Cấu trúc dữ liệu nào hoạt động theo nguyên tắc vào sau ra trước (LIFO)?",
  options: [
    { id: "stack-a", text: "Hàng đợi (queue)" },
    { id: "stack-b", text: "Ngăn xếp (stack)" },
    { id: "stack-c", text: "Danh sách liên kết đôi" },
    { id: "stack-d", text: "Bảng băm" },
  ],
};

/** Demo recordings by question id, and by `questionId/optionId` for an option. */
export const assessmentPlayerRecordings: Record<string, string> = {
  hardware: hardwareQuestionClip,
  "hardware/hardware-a": hardwareOptionAClip,
  stack: stackQuestionClip,
  "stack/stack-a": stackOptionAClip,
  "stack/stack-b": stackOptionBClip,
  "stack/stack-c": stackOptionCClip,
  "stack/stack-d": stackOptionDClip,
};

const extraQuestions: PlayerQuestion[] = Array.from({ length: 46 }, (_, index) => {
  const number = index + 5;
  return {
    id: `demo-q-${number}`,
    kind: "single",
    title: "Multiple choice",
    prompt: `Sample exam question ${number}: which option best matches the specification?`,
    options: ["Option A", "Option B", "Option C", "Option D"],
  };
});

export const assessmentPlayerQuestions: PlayerQuestion[] = [
  ...baseQuestions,
  recordedQuestion,
  fullyRecordedQuestion,
  ...extraQuestions,
];
