// Records one result per test case to results.json, with screenshots as evidence.
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";

export function createResults(dir) {
  mkdirSync(path.join(dir, "evidence"), { recursive: true });
  const file = path.join(dir, "results.json");
  const results = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const save = () => writeFileSync(file, JSON.stringify(results, null, 2));
  const log = [];
  return {
    results,
    log(line) { const l = `${new Date().toLocaleTimeString()} ${line}`; log.push(l); console.log(l); writeFileSync(path.join(dir, "run.log"), log.join("\n")); },
    async shot(page, name) {
      const p = path.join(dir, "evidence", `${name}.png`);
      await page.screenshot({ path: p }).catch(() => undefined);
      return p;
    },
    /** Runs one test case. `body(check)` calls check(cond, message) for each expected result; any false check fails it. */
    async run(id, title, body) {
      const checks = [], notes = [];
      const check = (ok, what) => { checks.push({ ok: !!ok, what }); this.log(`   ${ok ? "ok  " : "FAIL"} ${what}`); };
      const note = text => { notes.push(text); this.log(`   note: ${text}`); };
      this.log(`>> ${id} ${title}`);
      let error = null;
      try { await body(check, note); } catch (e) { error = e; this.log(`   ERROR ${e.message.split("\n")[0]}`); }
      const status = error ? "Failed" : checks.length && checks.every(c => c.ok) ? "Passed" : "Failed";
      results[id] = { id, title, status, checks, notes, error: error ? error.message.split("\n")[0].slice(0, 400) : null, at: new Date().toISOString() };
      save();
      this.log(`<< ${id} ${status}`);
      return status;
    },
    /** A case that could not run (a precondition failed earlier). */
    skip(id, title, why) { results[id] = { id, title, status: "Pending", checks: [], notes: [why], error: null, at: new Date().toISOString() }; save(); this.log(`-- ${id} not run: ${why}`); },
  };
}
