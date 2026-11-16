import { afterEach, describe, expect, it } from "vitest";
import { describeElement } from "./describeElement";

const mount = (html: string) => { document.body.innerHTML = html; };
const byId = (id: string) => document.getElementById(id)!;

describe("describeElement", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("names an element by aria-labelledby first, then aria-label, then its own text", () => {
    mount(`<span id="t">Question 2 of 5</span><h2 id="a" aria-labelledby="t" aria-label="ignored">x</h2>
      <button id="b" aria-label="Open options">⋯</button><h1 id="c">Exam <span aria-hidden="true">★</span></h1>`);
    expect(describeElement(byId("a"))).toBe("Question 2 of 5");
    expect(describeElement(byId("b"))).toBe("Open options");
    expect(describeElement(byId("c"))).toBe("Exam ★");
  });

  it("reads a radio's label, description and whether it is selected", () => {
    mount(`<label for="r">B. Paris</label><input id="r" type="radio" aria-describedby="d" checked /><span id="d">Saved</span>`);
    expect(describeElement(byId("r"))).toBe("B. Paris. Saved. Selected");
  });

  it("skips aria-hidden content inside a referenced label", () => {
    mount(`<span id="l">Next <span aria-hidden="true">→</span></span><button id="n" aria-labelledby="l"></button>`);
    expect(describeElement(byId("n"))).toBe("Next");
  });
});
