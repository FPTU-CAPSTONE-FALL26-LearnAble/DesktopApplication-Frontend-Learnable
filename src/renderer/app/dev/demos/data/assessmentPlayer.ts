import type { PlayerQuestion } from "@/shared/ui/patterns/exam/assessment-player-types";
import economistPortrait from "@/app/dev/demos/assets/economist-portrait.png";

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

const extraQuestions: PlayerQuestion[] = Array.from({ length: 48 }, (_, index) => {
  const number = index + 3;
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
  ...extraQuestions,
];
