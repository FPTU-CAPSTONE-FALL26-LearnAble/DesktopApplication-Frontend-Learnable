import { afterEach, describe, expect, it } from "vitest";
import { describeElement, enteredAreas, readOn } from "./describeElement";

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
    expect(describeElement(byId("e"))).toBe("Email. Edit text. Blank. Required. Invalid entry");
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

  it("returns empty text for body and html so focus fallback never dumps the whole page", () => {
    mount(`<main><h1>Sign in</h1><p>Enter your details.</p></main>`);
    expect(describeElement(document.body)).toBe("");
    expect(describeElement(document.documentElement)).toBe("");
  });
});

describe("what a control holds and its state", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("reads a field's text, Blank when empty, and only a password's length", () => {
    mount(`<label for="c">Student code</label><input id="c" value="SE1" />
      <label for="e">Note</label><input id="e" />
      <label for="p">Password</label><input id="p" type="password" value="secret" />`);
    expect(describeElement(byId("c"))).toBe("Student code. Edit text. SE1");
    expect(describeElement(byId("e"))).toBe("Note. Edit text. Blank");
    expect(describeElement(byId("p"))).toBe("Password. Password field. 6 characters");
    expect(describeElement(byId("p"))).not.toContain("secret");
  });

  it("gives a long text box's word count instead of its text", () => {
    mount(`<label for="a">Answer</label><textarea id="a"></textarea>`);
    (byId("a") as HTMLTextAreaElement).value = "word ".repeat(40);
    expect(describeElement(byId("a"))).toBe("Answer. Edit text. 40 words");
  });

  it("reads a slider's spoken value, a switch as on or off, and a checkbox as checked", () => {
    mount(`<span id="l">Reading speed</span><span id="s" role="slider" tabindex="0" aria-labelledby="l"
        aria-valuenow="1" aria-valuetext="Normal speed"></span>
      <button id="w" role="switch" aria-checked="true">Action sounds</button>
      <button id="k" role="checkbox" aria-checked="false">Flagged</button>
      <label><input id="n" type="checkbox" checked /> Remember</label>`);
    expect(describeElement(byId("s"))).toBe("Reading speed. Slider. Normal speed");
    expect(describeElement(byId("w"))).toBe("Action sounds. Switch. On");
    expect(describeElement(byId("k"))).toBe("Flagged. Checkbox. Not checked");
    expect(describeElement(byId("n"))).toBe("Remember. Checkbox. Checked");
  });

  it("says which tab is selected and whether a control is expanded", () => {
    mount(`<button id="t1" role="tab" aria-selected="true">My exams</button>
      <button id="t2" role="tab" aria-selected="false">Archive</button>
      <button id="m" aria-expanded="false">More</button>`);
    expect(describeElement(byId("t1"))).toBe("My exams. Tab. Selected");
    expect(describeElement(byId("t2"))).toBe("Archive. Tab");
    expect(describeElement(byId("m"))).toBe("More. Button. Collapsed");
  });

  it("reads a scroll-only panel's text after its name, but not a panel that holds controls", () => {
    mount(`<h2 id="h">Problem</h2>
      <div id="p" role="group" aria-labelledby="h" tabindex="0"><h3>Sum of even numbers</h3><p>Read a whole number n.</p></div>
      <div id="q" role="group" aria-label="Tools" tabindex="0"><button>Run</button></div>`);
    expect(describeElement(byId("p"))).toBe("Problem. Sum of even numbers. Read a whole number n.");
    expect(describeElement(byId("q"))).toBe("Tools");
  });

  it("does not double a full stop after a part that ends a sentence", () => {
    mount(`<button id="b" aria-describedby="d">What do you want to do?</button><span id="d">Opens in your browser.</span>`);
    expect(describeElement(byId("b"))).toBe("What do you want to do? Button. Opens in your browser.");
  });
});

describe("readOn", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("reads the text after a main heading up to the first control, skipping hidden text", () => {
    mount(`<main><h1 id="h" tabindex="-1">Exam submitted</h1>
      <p>Stay at your seat.</p><p hidden>Hidden</p><dl><div data-readable><dt>Room</dt><dd>AL-R302</dd></div></dl>
      <button>Close</button><p>After the button</p></main>`);
    expect(readOn(byId("h"))).toBe("Stay at your seat. Room. AL-R302");
  });

  it("reads on through sub-headings and loose text, stops at the next main heading, and skips live messages", () => {
    mount(`<main><h1 id="h">Exam submitted</h1><p role="status">Submission confirmed.</p><p>50 questions.</p>
      <section><h2>Answers still saving</h2><ul><li>Question 3: accepted.</li></ul></section>
      <section>Stay at your seat.</section><h1>Other</h1><p>Later</p></main>`);
    expect(readOn(byId("h"))).toBe("50 questions. Answers still saving. Question 3: accepted. Stay at your seat.");
  });
});
