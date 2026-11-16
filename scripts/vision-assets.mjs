/**
 * Puts the MediaPipe files the exam window needs into src/renderer/public/mediapipe/, so the app serves them itself.
 * The exam window's resource policy blocks every other host, CDNs included.
 *
 *   node scripts/vision-assets.mjs
 *
 * The wasm runtime is copied from node_modules (same version as the JS API). The two models are downloaded once from
 * Google's MediaPipe model storage and checked against the size and MD5 Google publishes for them; a file already in
 * place that matches is kept. The folder is gitignored and rebuilt by `npm run dev` and `npm run build`.
 */
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEST = path.join(ROOT, "src", "renderer", "public", "mediapipe");
const WASM_SOURCE = path.join(ROOT, "node_modules", "@mediapipe", "tasks-vision", "wasm");
const STORAGE = "https://storage.googleapis.com/mediapipe-models";

/** Size and base64 MD5 as Google's storage reports them (x-goog-stored-content-length, x-goog-hash md5). */
const MODELS = [
  {
    file: "gesture_recognizer.task",
    url: `${STORAGE}/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task`,
    size: 8373440,
    md5: "Tb9IXEcyB2URAKGJU0PzWg==",
  },
  {
    file: "blaze_face_short_range.tflite",
    url: `${STORAGE}/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite`,
    size: 229746,
    md5: "o91uwxclKQdwuXzsDL+UyQ==",
  },
];

const md5 = (bytes) => createHash("md5").update(bytes).digest("base64");
const valid = (bytes, model) => bytes.length === model.size && md5(bytes) === model.md5;

mkdirSync(path.join(DEST, "wasm"), { recursive: true });
for (const file of readdirSync(WASM_SOURCE)) copyFileSync(path.join(WASM_SOURCE, file), path.join(DEST, "wasm", file));

for (const model of MODELS) {
  const target = path.join(DEST, model.file);
  if (existsSync(target) && valid(readFileSync(target), model)) continue;
  console.log(`[vision-assets] downloading ${model.file}`);
  const response = await fetch(model.url);
  if (!response.ok) throw new Error(`${model.file}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!valid(bytes, model)) throw new Error(`${model.file}: size or MD5 does not match the pinned model; not saved`);
  writeFileSync(target, bytes);
}
console.log(`[vision-assets] MediaPipe files ready in ${path.relative(ROOT, DEST)}`);
