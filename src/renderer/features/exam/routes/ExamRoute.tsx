import { useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router";
import { ExamShell } from "@/shared/ui/patterns/exam/ExamShell";
import { QuestionCard } from "@/shared/ui/patterns/exam/QuestionCard";
import { AnswerOptionList } from "@/shared/ui/patterns/exam/AnswerOptionList";
import { Button } from "@/shared/ui/primitives/button";
import { Card, CardTitle } from "@/shared/ui/primitives/card";
import { useRouteAnnouncer } from "@/shared/a11y/useRouteAnnouncer";
import { announce } from "@/shared/a11y/announcer";
import { vi } from "@/shared/strings/vi";
import type { ExamSession } from "@/api/exam";
import { useTestDayState } from "@/features/test-day/store/testDayStore";
import { logProctoringEvent } from "@/api/proctoring";
import {
  useSessionQuestions,
  useSubmitExam,
} from "@/features/exam/api/useExamSession";
import { useAutoSave } from "@/features/exam/hooks/useAutoSave";
import { useExamTimer } from "@/features/exam/hooks/useExamTimer";
import { useGestureInput } from "@/features/exam/hooks/useGestureInput";
import { useProctoring } from "@/features/exam/hooks/useProctoring";
import { ExamTimer } from "@/features/exam/components/ExamTimer";
import { GestureIndicator } from "@/features/exam/components/GestureIndicator";
import { ProctoringConsent } from "@/features/exam/components/ProctoringConsent";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
} from "@/shared/ui/primitives";

/** SCR-03 — FR-03, FR-04, FR-05, FR-06, FR-30. Cùng ExamShell với SCR-04 web. */
export function ExamRoute() {
  const { sessionId } = useParams<"sessionId">();
  const location = useLocation();
  // TD-05 → máy test-day giữ phiên vừa bắt đầu; `location.state` còn cho demo.
  // TODO(P5): nạp lại phiên dở từ server khi chỉ có sessionId (UC-18).
  const flowSession = useTestDayState((s) => s.context.session);
  const session =
    (location.state as { session?: ExamSession } | null)?.session ??
    (flowSession?.sessionId === sessionId ? flowSession : undefined);

  if (!sessionId || !session) {
    // Vào thẳng URL không qua đăng nhập (hot reload…) — quay lại luồng chuẩn.
    return (
      <main id="main" className="flex flex-col items-start gap-4 p-6">
        <p role="alert">{vi.errors.unauthorized}</p>
        <Button asChild variant="secondary">
          <Link to="/dang-nhap">{vi.auth.title}</Link>
        </Button>
      </main>
    );
  }
  return <ExamFlow sessionId={sessionId} session={session} />;
}

type Step = "consent" | "exam" | "submitted";

function ExamFlow({
  sessionId,
  session,
}: {
  sessionId: string;
  session: ExamSession;
}) {
  const [step, setStep] = useState<Step>("consent");
  const [declined, setDeclined] = useState(false);

  useRouteAnnouncer(vi.exam.pageTitle(session.examName), session.examName);

  if (step === "consent") {
    return (
      <ProctoringConsent
        declined={declined}
        onAccept={() => {
          void logProctoringEvent({
            sessionId,
            type: "consent-given",
            at: new Date().toISOString(),
          }).catch(() => {});
          window.learnable?.examStarted();
          setStep("exam");
        }}
        onDecline={() => setDeclined(true)}
      />
    );
  }

  if (step === "submitted") {
    return (
      <main
        id="main"
        className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center p-6"
      >
        <Card className="flex flex-col gap-4">
          <CardTitle>
            <h1 tabIndex={-1}>{vi.announce.examSubmitted}</h1>
          </CardTitle>
          <p>{session.examName}</p>
        </Card>
      </main>
    );
  }

  return (
    <ExamScreen
      sessionId={sessionId}
      session={session}
      onSubmitted={() => setStep("submitted")}
    />
  );
}

function ExamScreen({
  sessionId,
  session,
  onSubmitted,
}: {
  sessionId: string;
  session: ExamSession;
  onSubmitted: () => void;
}) {
  const questionsQuery = useSessionQuestions(sessionId);
  const { answers, setAnswer, saveState, rehydrated } = useAutoSave(sessionId);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const submitMutation = useSubmitExam(sessionId);

  useProctoring(sessionId, true);

  const questions = useMemo(
    () => questionsQuery.data ?? [],
    [questionsQuery.data],
  );
  const question = questions[currentIndex];

  const doSubmit = (): void => {
    if (submitMutation.isPending) return;
    submitMutation.mutate(undefined, {
      onSuccess: () => {
        announce(vi.announce.examSubmitted, { assertive: true });
        window.learnable?.examSubmitted();
        onSubmitted();
      },
    });
  };

  // Hết giờ → nộp tự động (FR-03). Đáp án đã nằm an toàn trong IndexedDB + server.
  const { remainingMs } = useExamTimer(session.endsAt, doSubmit);

  const gesture = useGestureInput({
    sessionId,
    onAction: (action) => {
      if (action === "next")
        setCurrentIndex((i) => Math.min(i + 1, questions.length - 1));
      if (action === "prev") setCurrentIndex((i) => Math.max(i - 1, 0));
      if (action === "confirm" && question) {
        // Thumb_Up xoay vòng phương án của câu hiện tại — 3 cử chỉ đủ làm trọn bài.
        const ids = question.options.map((o) => o.id);
        const current = answers[question.id];
        const nextId = ids[(ids.indexOf(current ?? "") + 1) % ids.length];
        const opt = question.options.find((o) => o.id === nextId)!;
        announce(vi.announce.answerSelected(opt.letter));
        setAnswer(question.id, nextId);
      }
    },
  });

  if (questionsQuery.isPending || !rehydrated) {
    return (
      <main id="main" className="p-6">
        <p>{vi.common.loading}</p>
      </main>
    );
  }
  if (questionsQuery.isError || !question) {
    return (
      <main id="main" className="flex flex-col items-start gap-4 p-6">
        <p role="alert">{vi.errors.server}</p>
        <Button variant="secondary" onClick={() => questionsQuery.refetch()}>
          {vi.common.retry}
        </Button>
      </main>
    );
  }

  const answeredCount = Object.keys(answers).length;
  const navState = questions.map((q) => ({
    id: q.id,
    answered: q.id in answers,
    flagged: Boolean(flags[q.id]),
  }));

  return (
    <>
      {/* Video cho MediaPipe — không phải nội dung, ẩn khỏi mọi giác quan trừ pipeline */}
      <video
        ref={gesture.videoRef}
        muted
        playsInline
        aria-hidden
        className="sr-only"
      />
      <ExamShell
        title={session.examName}
        questions={navState}
        currentIndex={currentIndex}
        onNavigate={setCurrentIndex}
        timer={<ExamTimer remainingMs={remainingMs} />}
        saveState={saveState}
        inputModeIndicator={
          <GestureIndicator
            mode={gesture.mode}
            starting={gesture.starting}
            onToggle={gesture.toggle}
          />
        }
        submitAction={
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="destructive">{vi.exam.submit}</Button>
            </DialogTrigger>
            <DialogContent title={vi.exam.submitConfirmTitle}>
              <div className="flex flex-wrap gap-3">
                <span>
                  {vi.exam.submitConfirmBody(answeredCount, questions.length)}
                </span>
                <Button
                  variant="destructive"
                  onClick={doSubmit}
                  disabled={submitMutation.isPending}
                >
                  {vi.exam.submitConfirmYes}
                </Button>
                <DialogClose asChild>
                  <Button variant="secondary">{vi.exam.submitConfirmNo}</Button>
                </DialogClose>
              </div>
            </DialogContent>
          </Dialog>
        }
      >
        <QuestionCard
          index={currentIndex + 1}
          total={questions.length}
          stem={question.stem}
          stemLang={question.stemLang}
          flagged={Boolean(flags[question.id])}
          onToggleFlag={() =>
            setFlags((f) => ({ ...f, [question.id]: !f[question.id] }))
          }
        >
          <AnswerOptionList
            options={question.options}
            value={answers[question.id] ?? null}
            onChange={(optionId) => setAnswer(question.id, optionId)}
          />
        </QuestionCard>
      </ExamShell>
    </>
  );
}
