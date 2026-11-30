// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { checkPlantUmlServer, createPlantUmlServerRender } from "./render";

describe("checkPlantUmlServer", () => {
  it("is off without a problem when unset", () => {
    expect(checkPlantUmlServer("  ")).toEqual({ ok: false, problem: null });
  });
  it("accepts HTTPS and builds the /svg endpoint", () => {
    expect(checkPlantUmlServer("https://plantuml.example.app/")).toEqual({ ok: true, endpoint: "https://plantuml.example.app/svg" });
  });
  it("refuses HTTP unless the host is on the development allowlist", () => {
    expect(checkPlantUmlServer("http://127.0.0.1:8081").ok).toBe(false);
    expect(checkPlantUmlServer("http://127.0.0.1:8081", ["127.0.0.1:8081"])).toEqual({ ok: true, endpoint: "http://127.0.0.1:8081/svg" });
  });
  it.each(["plantuml.example.app", "https://user:pw@plantuml.example.app", "https://plantuml.example.app/?x=1", "file:///C:/x"])(
    "reports a problem for %s", (value) => {
      const check = checkPlantUmlServer(value);
      expect(check.ok).toBe(false);
      expect(!check.ok && check.problem).toMatch(/VITE_PLANTUML_URL/);
    });
});

const svgResponse = (body: string, headers: Record<string, string> = {}) =>
  new Response(body, { status: 200, headers: { "Content-Type": "image/svg+xml;charset=utf-8", ...headers } });

describe("createPlantUmlServerRender", () => {
  it("posts the source as text, without credentials or redirects, and returns the SVG", async () => {
    const doFetch = vi.fn(async () => svgResponse("<svg/>"));
    const render = createPlantUmlServerRender("https://p.example/svg", doFetch as unknown as typeof fetch);
    await expect(render("@startuml\nA -> B\n@enduml")).resolves.toEqual({ status: "ok", svg: "<svg/>" });
    expect(doFetch).toHaveBeenCalledWith("https://p.example/svg", expect.objectContaining({
      method: "POST", body: "@startuml\nA -> B\n@enduml", redirect: "error", credentials: "omit",
    }));
  });

  it("turns a 400 into a syntax error with a 1-based line", async () => {
    const doFetch = async () => new Response("", { status: 400, headers: { "X-PlantUML-Diagram-Error": " Syntax Error? ", "X-PlantUML-Diagram-Error-Line": "2" } });
    const render = createPlantUmlServerRender("https://p.example/svg", doFetch as unknown as typeof fetch);
    await expect(render("x")).resolves.toEqual({ status: "error", line: 3, message: "Syntax Error?" });
  });

  it.each([
    ["a network failure", async () => { throw new TypeError("offline"); }],
    ["a server error", async () => new Response("", { status: 503 })],
    ["a non-SVG answer", async () => new Response("<html/>", { status: 200, headers: { "Content-Type": "text/html" } })],
    ["an oversized answer", async () => svgResponse("<svg/>", { "Content-Length": String(3 * 1024 * 1024) })],
  ])("is unavailable on %s", async (_name, doFetch) => {
    const render = createPlantUmlServerRender("https://p.example/svg", doFetch as unknown as typeof fetch);
    await expect(render("x")).resolves.toEqual({ status: "unavailable" });
  });
});
