/**
 * Where MediaPipe's runtime and models load from: the app's own files (src/renderer/public/mediapipe, filled by
 * scripts/vision-assets.mjs). The exam window allows no other host, so a CDN would leave gestures and person
 * detection unavailable during exams. The VITE_* variables override a file, e.g. to try another model.
 */
const base = `${import.meta.env.BASE_URL}mediapipe`;

export const MEDIAPIPE_WASM_URL: string = import.meta.env.VITE_MEDIAPIPE_WASM_URL ?? `${base}/wasm`;
export const GESTURE_MODEL_URL: string = import.meta.env.VITE_GESTURE_MODEL_URL ?? `${base}/gesture_recognizer.task`;
export const PERSON_MODEL_URL: string = import.meta.env.VITE_PERSON_MODEL_URL ?? `${base}/blaze_face_short_range.tflite`;
