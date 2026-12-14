import type { PlayerQuestion } from "@/shared/ui/patterns/exam/assessment-player-types";
import {
  cachedPlantUmlRenderer,
  type PlantUmlRenderer,
  type PlantUmlRenderResult,
} from "@/shared/ui/patterns/exam/plantUmlRender";

export const plantUmlWorkspaceTitle = "SWR302 practice: requirements modelling";

const useCase: PlayerQuestion = {
  id: "uml-use-case",
  kind: "essay",
  title: "PlantUML diagram",
  essay: { format: "PlantUml" },
  prompt: [
    "**Use cases for a campus library**",
    "",
    "Students search the catalogue, borrow a copy and return it. A librarian records each return.",
    "Borrowing always checks that the student's membership is active.",
    "",
    "Write a PlantUML use-case diagram with:",
    "",
    "- the actors Student and Librarian",
    "- the use cases Search catalogue, Borrow copy, Return copy and Check membership",
    "- Check membership included by Borrow copy",
  ].join("\n"),
};

const sequence: PlayerQuestion = {
  id: "uml-sequence",
  kind: "essay",
  title: "PlantUML diagram",
  essay: { format: "PlantUml" },
  prompt: [
    "**Sequence for paying a reservation**",
    "",
    "A guest pays for a room reservation. The booking service asks the payment gateway to charge the card,",
    "then confirms the reservation to the guest.",
    "",
    "Write a PlantUML sequence diagram with the participants Guest, BookingService and PaymentGateway.",
  ].join("\n"),
};

const choice: PlayerQuestion = {
  id: "uml-choice",
  kind: "single",
  title: "Multiple choice",
  prompt: "Which diagram shows how an object's state changes over its life?",
  options: ["Use-case diagram", "State diagram", "Class diagram", "Deployment diagram"],
};

const essay: PlayerQuestion = {
  id: "uml-essay",
  kind: "essay",
  title: "Essay",
  essay: { format: "Text" },
  prompt: "Explain in your own words when an include relationship is better than an extend relationship.",
};

export const plantUmlWorkspaceQuestions: PlayerQuestion[] = [useCase, sequence, choice, essay];
export const firstPlantUmlQuestionId = useCase.id;

export const plantUmlStarterAnswers: Record<string, string> = {
  [useCase.id]: [
    "@startuml",
    "left to right direction",
    "actor Student",
    "actor Librarian",
    "Student --> (Search catalogue)",
    "Student --> (Borrow copy)",
    "Librarian --> (Return copy)",
    "(Borrow copy) ..> (Check membership) : <<include>>",
    "@enduml",
  ].join("\n"),
};

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Stand-in for a PlantUML server so the demo works offline. It checks a few
 * syntax rules and draws the named elements and their links as a simple
 * figure; it is not PlantUML's real layout.
 */
export function drawDemoDiagram(source: string): PlantUmlRenderResult {
  const lines = source.split("\n");
  const first = lines.findIndex((line) => line.trim() !== "");
  if (first === -1 || lines[first].trim() !== "@startuml") {
    return { status: "error", line: Math.max(first, 0) + 1, message: "Start the diagram with @startuml." };
  }
  const end = lines.findIndex((line) => line.trim() === "@enduml");
  if (end === -1) return { status: "error", line: lines.length, message: "End the diagram with @enduml." };

  const nodes: string[] = [];
  const links: { from: string; to: string; label: string; dashed: boolean }[] = [];
  const node = (raw: string) => {
    const name = raw.trim().replace(/^\((.*)\)$/, "$1").replace(/^"(.*)"$/, "$1");
    if (name && !nodes.includes(name)) nodes.push(name);
    return name;
  };
  for (let index = first + 1; index < end; index += 1) {
    const line = lines[index].trim();
    if (!line || line.startsWith("'") || /^(left to right|top to bottom) direction$/.test(line)) continue;
    const declared = /^(actor|participant|class|usecase|state|entity|database)\s+(.+)$/.exec(line);
    if (declared) {
      node(declared[2]);
      continue;
    }
    const link = /^(.+?)\s*(-+>|\.+>|<-+|<\.+)\s*(.*?)(?:\s*:\s*(.*))?$/.exec(line);
    if (link) {
      if (!link[3].trim()) return { status: "error", line: index + 1, message: "Syntax Error? The link has no target." };
      const backwards = link[2].startsWith("<");
      const [from, to] = backwards ? [link[3], link[1]] : [link[1], link[3]];
      links.push({ from: node(from), to: node(to), label: link[4]?.trim() ?? "", dashed: link[2].includes(".") });
      continue;
    }
    return { status: "error", line: index + 1, message: "Syntax Error?" };
  }

  const boxWidth = 170;
  const gap = 40;
  const width = Math.max(1, nodes.length) * (boxWidth + gap) + gap;
  const centre = (name: string) => gap + nodes.indexOf(name) * (boxWidth + gap) + boxWidth / 2;
  const height = 110 + links.length * 46;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Segoe UI, Arial, sans-serif" font-size="14">`,
    `<defs><marker id="arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="black"/></marker></defs>`,
    `<rect width="100%" height="100%" fill="white"/>`,
  ];
  nodes.forEach((name) => {
    const x = centre(name);
    parts.push(
      `<line x1="${x}" y1="64" x2="${x}" y2="${height - 10}" stroke="gray" stroke-dasharray="4 4"/>`,
      `<rect x="${x - boxWidth / 2}" y="16" width="${boxWidth}" height="48" rx="8" fill="lavender" stroke="black"/>`,
      `<text x="${x}" y="45" text-anchor="middle" fill="black">${escape(name)}</text>`,
    );
  });
  links.forEach((link, index) => {
    const y = 100 + index * 46;
    const [x1, x2] = [centre(link.from), centre(link.to)];
    const self = x1 === x2;
    parts.push(
      self
        ? `<path d="M${x1} ${y - 10} h40 v20 h-40" fill="none" stroke="black" marker-end="url(#arrow)"${link.dashed ? ' stroke-dasharray="6 4"' : ""}/>`
        : `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="black" stroke-width="1.5" marker-end="url(#arrow)"${link.dashed ? ' stroke-dasharray="6 4"' : ""}/>`,
    );
    if (link.label) {
      parts.push(
        `<text x="${self ? x1 + 46 : (x1 + x2) / 2}" y="${y - 8}" text-anchor="${self ? "start" : "middle"}" fill="black">${escape(link.label)}</text>`,
      );
    }
  });
  parts.push("</svg>");
  return { status: "ok", svg: new Blob([parts.join("")], { type: "image/svg+xml" }) };
}

const demoRenderer: PlantUmlRenderer = (source, signal) =>
  new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => resolve(drawDemoDiagram(source)), 350);
    signal.addEventListener("abort", () => {
      window.clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    });
  });

/** Offline stand-in renderer; same questions as web /demo/plantuml-workspace. */
export const renderDemoPlantUml: PlantUmlRenderer =
  cachedPlantUmlRenderer(demoRenderer);
