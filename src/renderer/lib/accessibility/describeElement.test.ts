import { afterEach, describe, expect, it } from "vitest";
import { describeElement, enteredAreas } from "./describeElement";

const mount = (html: string) => { document.body.innerHTML = html; };
const byId = (id: string) => document.getElementById(id)!;

describe("describeElement", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("names an element by aria-labelledby first, then aria-label, then its own text, and says what it is", () => {
    mount(`<span id="t">Question 2 of 5</span><h2 id="a" aria-labelledby="t" aria-label="ignored">x</h2>
      <button id="b" aria-label="Open options">⋯</button><h1 id="c">Exam <span aria-hidden="true">★</span></h1>`);
    expect(describeElement(byId("a"))).toBe("Question 2 of 5. Heading level 2");
    expect(describeElement(byId("b"))).toBe("Open options. Button");
    expect(describeElement(byId("c"))).toBe("Exam ★. Heading level 1");
  });

  it("reads a radio's label, description and whether it is selected", () => {
    mount(`<label for="r">B. Paris</label><input id="r" type="radio" aria-describedby="d" checked /><span id="d">Saved</span>`);
    expect(describeElement(byId("r"))).toBe("B. Paris. Saved. Selected");
  });

  it("reads a grouped readable block as separate phrases", () => {
    mount(`<div id="tile" data-readable><dt>Room</dt><dd>BE-301</dd></div>
      <div id="banner" data-readable><span aria-hidden="true">!</span><span>Checking</span></div>`);
    expect(describeElement(byId("tile"))).toBe("Room. BE-301");
    expect(describeElement(byId("banner"))).toBe("Checking");
  });

  it("skips aria-hidden content inside a referenced label", () => {
    mount(`<span id="l">Next <span aria-hidden="true">→</span></span><button id="n" aria-labelledby="l"></button>`);
    expect(describeElement(byId("n"))).toBe("Next. Button");
  });

  it("says a control's states and shortcut, and the named areas focus moves into", () => {
    mount(`<form aria-label="Sign-in form"><label for="e">Email</label><input id="e" aria-required="true" aria-invalid="true" />
      <button id="p" aria-pressed="false">Show password</button></form>
      <button id="s" aria-keyshortcuts="Control+Enter" disabled>Sign in</button>`);
    expect(describeElement(byId("e"))).toBe("Email. Edit text. Required. Invalid entry");
    expect(describeElement(byId("p"))).toBe("Show password. Button. Not pressed");
    expect(describeElement(byId("s"))).toBe("Sign in. Button. Unavailable. Shortcut Control + Enter");
    expect(enteredAreas(null, byId("e"))).toEqual(["Sign-in form"]);
    expect(enteredAreas(byId("e"), byId("p"))).toEqual([]);
    expect(enteredAreas(byId("s"), byId("p"))).toEqual(["Sign-in form"]);
  });

  it("reads a switch with its label, shortcut, and on/off state", () => {
    mount(`<label for="g">Gesture input</label><button id="g" role="switch" aria-checked="true" aria-keyshortcuts="Alt+G"></button>
      <label for="r">Read aloud</label><button id="r" role="switch" aria-checked="false"></button>`);
    expect(describeElement(byId("g"))).toBe("Gesture input. Switch. Shortcut Alt + G. On");
    expect(describeElement(byId("r"))).toBe("Read aloud. Switch. Off");
  });
});
