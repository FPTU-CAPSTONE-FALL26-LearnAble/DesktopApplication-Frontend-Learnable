import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { isBuiltin } from "node:module";

const normalize = (value) => value.replaceAll("\\", "/");
const featureDeps = {
  "exam-day": ["auth", "device-check", "a11y-profile"],
  "exam-taking": ["a11y-profile"],
  auth: [], "device-check": [], "a11y-profile": [],
};
function owner(file) {
  if (file.startsWith("src/shared/domain/")) return "domain";
  if (file.startsWith("src/shared/contracts/")) return "contracts";
  if (file.startsWith("src/main/")) return "main";
  if (file.startsWith("src/preload/")) return "preload";
  const feature = /^src\/renderer\/features\/([^/]+)\//.exec(file);
  if (feature) return `feature:${feature[1]}`;
  const renderer = /^src\/renderer\/([^/]+)\//.exec(file);
  return renderer ? `renderer:${renderer[1]}` : "renderer:bootstrap";
}
function allowed(from, to) {
  if (from === to) return true;
  if (from === "domain") return false;
  if (from === "contracts") return to === "domain";
  if (from === "main" || from === "preload") return ["domain", "contracts"].includes(to);
  if (to === "main" || to === "preload") return false;
  if (["domain", "contracts"].includes(to)) return true;
  if (from === "renderer:types") return to === "renderer:types";
  if (from === "renderer:shared") return to === "renderer:shared";
  if (from === "renderer:lib") return ["renderer:types", "renderer:shared"].includes(to);
  if (from === "renderer:api") return ["renderer:lib", "renderer:types"].includes(to);
  if (from.startsWith("feature:")) {
    if (to.startsWith("feature:")) return (featureDeps[from.slice(8)] ?? []).includes(to.slice(8));
    return ["renderer:lib", "renderer:api", "renderer:types", "renderer:shared"].includes(to);
  }
  if (["renderer:app", "renderer:bootstrap", "renderer:mocks", "renderer:test"].includes(from)) return true;
  return false;
}
function imports(source, file) {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const result = [];
  function add(node, specifier) {
    const line = ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1;
    result.push({ specifier: specifier && ts.isStringLiteralLike(specifier) ? specifier.text : null, line });
  }
  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier) add(node, node.moduleSpecifier);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      add(node, node.arguments[0]);
    } else if (ts.isImportTypeNode(node)) {
      add(node, ts.isLiteralTypeNode(node.argument) ? node.argument.literal : null);
    } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "require") {
      add(node, node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return result;
}

// The exam service has no enrollment, exam-session or WebSocket routes. Exam-session calls survive only
// in the module that sends them to the development fixture issuer.
const retiredRoutes = [{ route: "/exam-enrollments" }, { route: "/exam-sessions", allowedIn: "src/renderer/api/exam.ts" }];
function retiredUses(source, file) {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const result = [];
  const line = (node) => ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1;
  function visit(node) {
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      if (node.text === "WebSocket") result.push({ line: line(node), message: "retired WebSocket client" });
      for (const { route, allowedIn } of retiredRoutes) {
        if (node.text.includes(route) && file !== allowedIn) result.push({ line: line(node), message: `retired route ${route}` });
      }
    } else if (ts.isIdentifier(node) && node.text === "WebSocket") {
      result.push({ line: line(node), message: "retired WebSocket client" });
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return result;
}

/** Analyze a virtual or real source tree; fixtures exercise the same resolver as CLI. */
export function checkSources(input, extraFiles = []) {
  const sources = new Map([...input].map(([file, code]) => [normalize(file), code]));
  const files = new Set([...sources.keys(), ...extraFiles.map(normalize)]);
  const errors = [];
  const graph = new Map();
  const isTest = (file) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(file);
  for (const [file, code] of sources) {
    const from = owner(file);
    if (!isTest(file)) for (const { line, message } of retiredUses(code, file)) errors.push(`${file}:${line}: ${message}`);
    for (const { specifier, line } of imports(code, file)) {
      const report = (message) => errors.push(`${file}:${line}: ${message}`);
      if (specifier === null) { report("nonliteral import cannot be checked"); continue; }
      let base;
      if (specifier.startsWith("@shared/")) base = `src/shared/${specifier.slice(8)}`;
      else if (specifier.startsWith("@/")) base = `src/renderer/${specifier.slice(2)}`;
      else if (specifier.startsWith(".")) base = path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier));
      else {
        if (from === "domain" || (from === "contracts" && specifier !== "zod") ||
            (from === "preload" && !isTest(file) && specifier !== "electron") ||
            (from.startsWith("renderer:") || from.startsWith("feature:")) &&
            (specifier === "electron" || specifier.startsWith("electron/") || isBuiltin(specifier))) {
          // Vitest imports in shared tests do not enter production dependency graphs.
          if (!(isTest(file) && ["vitest", "@testing-library/react"].includes(specifier))) report(`external dependency forbidden: ${specifier}`);
        }
        continue;
      }
      const target = [base, `${base}.ts`, `${base}.tsx`, `${base}.d.ts`, `${base}/index.ts`, `${base}/index.tsx`].find((candidate) => files.has(candidate));
      if (!target) { report(`unresolved first-party import: ${specifier}`); continue; }
      const to = owner(target);
      if (!allowed(from, to) && !(isTest(file) && to === "renderer:mocks" && from.startsWith("renderer:"))) report(`forbidden dependency ${from} -> ${to} (${specifier})`);
      if (to.startsWith("feature:") && from !== to && target !== `src/renderer/features/${to.slice(8)}/index.ts`) report(`consume feature public API: ${specifier}`);
      if (!isTest(file) && !isTest(target) && from !== to) {
        if (!graph.has(from)) graph.set(from, new Set());
        graph.get(from).add(to);
      }
    }
  }
  const active = new Set();
  const done = new Set();
  function visit(current, chain) {
    if (active.has(current)) { errors.push(`package cycle: ${[...chain, current].join(" -> ")}`); return; }
    if (done.has(current)) return;
    active.add(current);
    for (const next of graph.get(current) ?? []) visit(next, [...chain, current]);
    active.delete(current); done.add(current);
  }
  for (const current of graph.keys()) visit(current, []);
  return errors;
}

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(file) : [file];
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  // src/renderer/public holds files served as they are (e.g. the MediaPipe runtime), not app source.
  const files = walk(path.join(root, "src")).map((file) => normalize(path.relative(root, file)))
    .filter((file) => !file.startsWith("src/renderer/public/"));
  const sources = new Map(files.filter((file) => /\.[cm]?[jt]sx?$/.test(file)).map((file) => [file, fs.readFileSync(path.join(root, file), "utf8")]));
  const errors = checkSources(sources, files);
  if (errors.length) { console.error(errors.join("\n")); process.exitCode = 1; }
  else console.log(`Package boundaries passed (${sources.size} source files).`);
}
