/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { describe, expect, it, vi } from "vitest";
import {
  cachedPlantUmlRenderer,
  createPlantUmlServerRenderer,
  type PlantUmlRenderer,
} from "../plantUmlRender";

const signal = () => new AbortController().signal;

function respond(status: number, body = "", headers: Record<string, string> = {}) {
  return vi.fn<typeof fetch>(async () => new Response(body, { status, headers }));
}

describe("createPlantUmlServerRenderer", () => {
  it("posts the source to /svg and returns the SVG", async () => {
    const fetchImpl = respond(200, "<svg/>", { "Content-Type": "image/svg+xml" });
    const render = createPlantUmlServerRenderer("https://uml.test/plantuml/", fetchImpl);
    const result = await render("@startuml\nA -> B\n@enduml", signal());
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://uml.test/plantuml/svg",
      expect.objectContaining({ method: "POST", body: "@startuml\nA -> B\n@enduml" }),
    );
    expect(result.status).toBe("ok");
    if (result.status === "ok") expect(result.svg.size).toBe("<svg/>".length);
  });

  it("reads a syntax error and its line from the headers, counting lines from 1", async () => {
    const render = createPlantUmlServerRenderer(
      "https://uml.test",
      respond(400, "<svg/>", {
        "X-PlantUML-Diagram-Error": "Syntax Error?",
        // PlantUML counts from 0: this is the third line.
        "X-PlantUML-Diagram-Error-Line": "2",
      }),
    );
    expect(await render("@startuml\nA -> \n@enduml", signal())).toEqual({
      status: "error",
      line: 3,
      message: "Syntax Error?",
    });
  });

  it("reports a 400 without readable headers as an error with no line", async () => {
    const render = createPlantUmlServerRenderer("https://uml.test", respond(400));
    expect(await render("x", signal())).toEqual({ status: "error", line: null, message: "" });
  });

  it("is unavailable when the server fails or cannot be reached", async () => {
    expect(await createPlantUmlServerRenderer("https://uml.test", respond(503))("x", signal())).toEqual({
      status: "unavailable",
    });
    const offline = vi.fn<typeof fetch>(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await createPlantUmlServerRenderer("https://uml.test", offline)("x", signal())).toEqual({
      status: "unavailable",
    });
  });

  it("rethrows when the render is aborted", async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      controller.abort();
      throw new DOMException("aborted", "AbortError");
    });
    await expect(
      createPlantUmlServerRenderer("https://uml.test", fetchImpl)("x", controller.signal),
    ).rejects.toThrow("aborted");
  });
});

describe("cachedPlantUmlRenderer", () => {
  it("renders the same source once, but retries when unavailable", async () => {
    const inner = vi.fn<PlantUmlRenderer>(async (source) =>
      source === "down" ? { status: "unavailable" } : { status: "error", line: 1, message: source },
    );
    const render = cachedPlantUmlRenderer(inner);
    await render("a", signal());
    await render("a", signal());
    await render("down", signal());
    await render("down", signal());
    expect(inner.mock.calls.map(([source]) => source)).toEqual(["a", "down", "down"]);
  });

  it("forgets the oldest entry past its size", async () => {
    const inner = vi.fn<PlantUmlRenderer>(async () => ({ status: "error", line: null, message: "" }));
    const render = cachedPlantUmlRenderer(inner, 2);
    for (const source of ["a", "b", "c", "a"]) await render(source, signal());
    expect(inner).toHaveBeenCalledTimes(4);
  });
});
