import { describe, expect, it } from "vitest";
import { drawDemoDiagram, plantUmlStarterAnswers, firstPlantUmlQuestionId } from "./plantUmlWorkspace";

describe("drawDemoDiagram", () => {
  it("draws the starter use-case answer", () => {
    expect(drawDemoDiagram(plantUmlStarterAnswers[firstPlantUmlQuestionId]).status).toBe("ok");
  });

  it("reports the missing start and end lines", () => {
    expect(drawDemoDiagram("actor A")).toMatchObject({ status: "error", line: 1 });
    expect(drawDemoDiagram("@startuml\nactor A")).toMatchObject({ status: "error", line: 2 });
  });

  it("points at a link with no target", () => {
    expect(drawDemoDiagram("@startuml\nactor A\nA -> \n@enduml")).toMatchObject({ status: "error", line: 3 });
  });
});
