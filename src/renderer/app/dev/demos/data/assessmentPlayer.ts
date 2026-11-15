import type { MatchTarget } from "@/shared/ui/patterns/exam/MatchingQuestion";
import type { PlayerQuestion } from "@/shared/ui/patterns/exam/assessment-player-types";
import economistPortrait from "@/app/dev/demos/assets/economist-portrait.png";

function matchTargets(labels: string[]): MatchTarget[] {
  return labels.map((label, index) => ({
    id: `target-${index}`,
    label,
    x: 8 + index * 29,
    y: 20 + (index % 2) * 42,
  }));
}

export const assessmentPlayerTitle = "HE MC, MR, T/F, Inline";

export const assessmentPlayerCandidate = {
  id: "[CANDIDATE ID]",
  name: "[CANDIDATE NAME]",
};

export const assessmentPlayerQuestions: PlayerQuestion[] = [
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
