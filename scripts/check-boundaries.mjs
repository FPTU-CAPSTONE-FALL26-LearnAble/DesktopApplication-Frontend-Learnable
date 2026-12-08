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
  if (file.startsWith("src/shared/strings/")) return "strings";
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
  // The desktop copy catalog: plain data any layer may read, needing only domain and contract types.
  if (from === "strings") return ["domain", "contracts"].includes(to);
  if (from === "main" || from === "preload") return ["domain", "contracts", "strings"].includes(to);
  // `@/strings` joins the synced shared catalog with the desktop one.
  if (from === "renderer:strings") return ["renderer:shared", "strings"].includes(to);
  if (to === "main" || to === "preload") return false;
  if (["domain", "contracts"].includes(to)) return true;
  if (from === "renderer:types") return to === "renderer:types";
  if (from === "renderer:shared") return to === "renderer:shared";
  if (from === "renderer:lib") return ["renderer:types", "renderer:shared", "renderer:strings"].includes(to);
  if (from === "renderer:api") return ["renderer:lib", "renderer:types"].includes(to);
  if (from.startsWith("feature:")) {
    if (to.startsWith("feature:")) return (featureDeps[from.slice(8)] ?? []).includes(to.slice(8));
    return ["renderer:lib", "renderer:api", "renderer:types", "renderer:shared", "renderer:strings"].includes(to);
  }
  if (["renderer:app", "renderer:bootstrap", "renderer:mocks", "renderer:test"].includes(from)) return true;
  return false;
}
function imports(source, file) {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const result = [];
  function add(node, specifier, typeOnly = false) {
    const line = ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1;
    result.push({ specifier: specifier && ts.isStringLiteralLike(specifier) ? specifier.text : null, line, typeOnly });
  }
  /** An import or export that brings in types only, and so adds no runtime dependency. */
  function typeOnly(node) {
    if (ts.isExportDeclaration(node)) return node.isTypeOnly;
    const clause = node.importClause;
    if (!clause) return false;
    if (clause.isTypeOnly) return true;
    const named = clause.namedBindings;
    return !clause.name && named !== undefined && ts.isNamedImports(named) && named.elements.length > 0
      && named.elements.every((element) => element.isTypeOnly);
  }
  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier) add(node, node.moduleSpecifier, typeOnly(node));
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      add(node, node.arguments[0]);
    } else if (ts.isImportTypeNode(node)) {
      add(node, ts.isLiteralTypeNode(node.argument) ? node.argument.literal : null, true);
    } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "require") {
      add(node, node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return result;
}

// The exam service has no enrollment, exam-session or WebSocket routes.
const retiredRoutes = [{ route: "/exam-enrollments" }, { route: "/exam-sessions" }];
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

/**
 * Inside exam-taking, the route composes the session, which drives the engines (answers, submission, activity, monitoring,
 * recording) and the
 * presentational parts (player, gestures). Every part may use question-types and the slice's shared root files
 * (strings, the service port, attempt identity). Type-only imports carry no runtime dependency and are exempt.
 */
const EXAM_TAKING = "src/renderer/features/exam-taking/";
const examTakingDeps = {
  route: ["session", "player", "gestures", "shortcuts", "answers", "submission", "activity", "presence", "question-types", "shared"],
  session: ["answers", "submission", "activity", "monitoring", "recording", "presence", "player", "gestures", "question-types", "shared"],
  submission: ["answers", "question-types", "shared"],
  answers: ["question-types", "shared"],
  /** Activity logging: numbers, stores and uploads what the session observes; knows nothing of answers. */
  activity: ["shared"],
  /** Live monitoring heartbeat: tells the Examiner the attempt is still connected; knows nothing of answers. */
  monitoring: ["shared"],
  /** Proctoring camera recording: records and uploads 60 s camera segments; knows nothing of answers. */
  recording: ["shared"],
  /** MSG16: tells the student when the camera no longer sees them; knows nothing of answers. */
  presence: ["shared"],
  player: ["question-types", "shared"],
  gestures: ["player", "question-types", "shared"],
  /** The student's own keyboard shortcuts: they do what the matching gesture does. */
  shortcuts: ["gestures", "player", "question-types", "shared"],
  "question-types": ["shared"],
  shared: [],
};
function examTakingPart(file) {
  if (!file.startsWith(EXAM_TAKING)) return null;
  const rest = file.slice(EXAM_TAKING.length);
  if (!rest.includes("/")) return /^(ExamRoute(\.[^/]*)?\.tsx?|index\.ts)$/.test(rest) ? "route" : "shared";
  return rest.slice(0, rest.indexOf("/"));
}
/**
 * The engines hold no UI at runtime: no React, no shared UI, no accessibility code, and no copy (they publish codes).
 * Types are allowed: the player-side question table speaks the shared player's types.
 */
const ENGINE_PARTS = ["answers", "submission", "activity", "monitoring", "recording", "question-types"];
function engineImportProblem(part, specifier, target) {
  if (!ENGINE_PARTS.includes(part)) return null;
  if (specifier === "react" || specifier.startsWith("react/") || specifier === "react-dom" || specifier.startsWith("react-dom/")) return "React";
  if (target?.startsWith("src/renderer/shared/ui/")) return "shared UI";
  if (target?.startsWith("src/renderer/features/a11y-profile/") || target?.startsWith("src/renderer/lib/accessibility/")) return "accessibility code";
  const copy = target?.startsWith("src/renderer/strings/") || target?.startsWith("src/shared/strings/");
  if (part !== "question-types" && copy) return "copy (publish an error code instead)";
  return null;
}
/** Question types are told apart only inside question-types/, through their rules. */
const QUESTION_TYPE_LITERALS = new Set(["Single", "Multiple", "Coding", "Essay", "single", "multiple", "coding", "essay"]);
function questionTypeComparisons(source, file) {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const result = [];
  const equality = [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken,
    ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken];
  const typeField = (node) => (ts.isPropertyAccessExpression(node) && ["questionType", "kind"].includes(node.name.text))
    || (ts.isIdentifier(node) && ["questionType", "kind"].includes(node.text));
  const typeLiteral = (node) => ts.isStringLiteralLike(node) && QUESTION_TYPE_LITERALS.has(node.text);
  function visit(node) {
    if (ts.isBinaryExpression(node) && equality.includes(node.operatorToken.kind)
      && ((typeField(node.left) && typeLiteral(node.right)) || (typeLiteral(node.left) && typeField(node.right)))) {
      result.push(ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1);
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return result;
}
/**
 * Feature files stay small enough to read whole: over 300 lines is a warning, over 400 an error. Files already past
 * 400 when the limit arrived may not grow; split them when next touched.
 */
const SIZE_WARN = 300;
const SIZE_FAIL = 400;
const OVERSIZED = new Map([
  ["src/renderer/features/exam-day/machine/controller.ts", 412],
]);
/** Size warnings and errors for feature source files (not tests). */
export function checkSizes(sources) {
  const warnings = [];
  const errors = [];
  for (const [rawFile, code] of sources) {
    const file = normalize(rawFile);
    if (!file.startsWith("src/renderer/features/") || /\.(test|spec)\.[cm]?[jt]sx?$/.test(file)) continue;
    const lines = code.split("\n").length - (code.endsWith("\n") ? 1 : 0);
    const limit = OVERSIZED.get(file) ?? SIZE_FAIL;
    if (lines > limit) errors.push(`${file}: ${lines} lines, over the ${limit}-line limit; split it`);
    else if (lines > SIZE_WARN) warnings.push(`${file}: ${lines} lines, over ${SIZE_WARN}`);
  }
  return { warnings, errors };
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
    const part = isTest(file) ? null : examTakingPart(file);
    if (part && part !== "question-types") {
      for (const line of questionTypeComparisons(code, file)) errors.push(`${file}:${line}: compares a question type; ask its rules in question-types/`);
    }
    for (const { specifier, line, typeOnly } of imports(code, file)) {
      const report = (message) => errors.push(`${file}:${line}: ${message}`);
      if (specifier === null) { report("nonliteral import cannot be checked"); continue; }
      let base;
      if (specifier.startsWith("@shared/")) base = `src/shared/${specifier.slice(8)}`;
      else if (specifier.startsWith("@/")) base = `src/renderer/${specifier.slice(2)}`;
      else if (specifier.startsWith(".")) base = path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier));
      else {
        const engine = part && !typeOnly && engineImportProblem(part, specifier, null);
        if (engine) errors.push(`${file}:${line}: ${part}/ is UI-free and may not import ${engine}`);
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
      if (part) {
        const engine = !typeOnly && engineImportProblem(part, specifier, target);
        if (engine) report(`${part}/ is UI-free and may not import ${engine}`);
        const targetPart = examTakingPart(target);
        if (targetPart && targetPart !== part && !typeOnly && !isTest(target) && !examTakingDeps[part].includes(targetPart)) {
          report(`exam-taking ${part}/ may not depend on ${targetPart === "route" ? "the route" : `${targetPart}/`} (${specifier})`);
        }
      }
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
  const sizes = checkSizes(sources);
  if (sizes.warnings.length) console.warn(sizes.warnings.map((warning) => `warning: ${warning}`).join("\n"));
  const errors = [...checkSources(sources, files), ...sizes.errors];
  if (errors.length) { console.error(errors.join("\n")); process.exitCode = 1; }
  else console.log(`Package boundaries passed (${sources.size} source files).`);
}
