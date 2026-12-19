export { ExamRoute } from "./ExamRoute";
/** Exported for the dev demo routes. */
export { SubmissionReceipt, SubmittedScreen } from "./player/SubmissionReceipt";
export { SubmitConfirmDialog } from "./player/AttemptDialogs";
export { useSubmitKey } from "./shortcuts/useSubmitKey";
export { useControlsKey } from "./shortcuts/useControlsKey";
export { useGestureKey } from "./shortcuts/useGestureKey";
export { playerControls } from "./shortcuts/playerControls";
export { useSummaryKey, useTimeLeftKey } from "./player/useScreenKeys";
export { briefingSummary, reviewSummary } from "./player/screenSummary";
export type { BackendSubmissionState } from "./submission/openBackendSubmission";
/** Gesture controls exported for the assessment player demo route. */
export { GestureCamera } from "./gestures/GestureCamera";
export { GestureIndicator } from "./gestures/GestureIndicator";
export { useGestureInput } from "./gestures/useGestureInput";
export { applyGestureAction, chooseOptionById, readFocusedContent } from "./gestures/actions";
/** Action tones, for the demo routes that drive the shared player themselves. */
export { navigationCue } from "./session/useActionCues";
export { playChoiceCue } from "./session/choiceCue";
/** The presence warnings (MSG16, another person in frame), for their demo route. */
export { usePresenceMonitor } from "./presence/usePresenceMonitor";
export { PresenceNotice } from "./presence/PresenceNotice";
/** Recorded question audio and the Ctrl+Shift+5 read-through, for the assessment player demo route. */
export { QuestionAudioControls, questionAudioActions, useQuestionAudio } from "./player/QuestionAudio";
export { ReadQuestionsAloudSetting } from "./player/ReadQuestionsAloudSetting";
/** The player's saved Text size and the app's Contrast theme, as the exam keeps them. */
export { useExamPlayerView } from "./player/useExamPlayerView";
