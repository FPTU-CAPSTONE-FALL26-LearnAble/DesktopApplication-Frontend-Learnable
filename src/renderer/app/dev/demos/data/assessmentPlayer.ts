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
    options: ["API Gateway", "Database index", "Feature flag", "Load test"],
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
