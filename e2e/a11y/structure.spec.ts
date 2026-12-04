/**
 * Phases 1–2: axe rule scan plus the computed accessibility tree (headings, landmarks,
 * name/role on every focusable node) for each screen. Evidence for every screen is written
 * to audit-output/screens/ whether the test passes or not.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { test, expect } from "../fixtures";
import { SCREENS } from "../routes";
import { axSnapshotText, axTree, headingProblems, headings, landmarkProblems, landmarks, nameRoleProblems } from "../lib/ax";
import { formatAxe, isBlocking, runAxe } from "../lib/axe";

const EVIDENCE = "audit-output/screens";

for (const screen of SCREENS) {
  test(`${screen.ref} ${screen.id}: structure and axe`, async ({ appPage, goto }, testInfo) => {
    await goto(screen.route);
    const tree = await axTree(appPage);
    const outline = await axSnapshotText(appPage);
    const findings = await runAxe(appPage, { include: screen.axeScope });

    mkdirSync(EVIDENCE, { recursive: true });
    writeFileSync(`${EVIDENCE}/${screen.id}.ax.txt`, outline);
    writeFileSync(`${EVIDENCE}/${screen.id}.axe.json`, JSON.stringify(findings, null, 2));
    await appPage.screenshot({ path: `${EVIDENCE}/${screen.id}.png` });
    await testInfo.attach("axe.txt", { body: formatAxe(findings), contentType: "text/plain" });

    expect.soft(findings.filter(isBlocking).map(f => `${f.impact} ${f.id} ×${f.nodes.length}`), "serious/critical axe violations").toEqual([]);
    expect.soft(headingProblems(headings(tree)), "heading outline").toEqual([]);
    expect.soft(landmarkProblems(landmarks(tree)), "landmarks").toEqual([]);
    expect.soft(await nameRoleProblems(appPage, tree), "name and role of Tab stops").toEqual([]);
    // Moderate/minor axe findings are recorded, not blocking.
    const minor = findings.filter(f => !isBlocking(f));
    if (minor.length) testInfo.annotations.push({ type: "axe-minor", description: minor.map(f => `${f.impact} ${f.id} ×${f.nodes.length}`).join("; ") });
  });
}
