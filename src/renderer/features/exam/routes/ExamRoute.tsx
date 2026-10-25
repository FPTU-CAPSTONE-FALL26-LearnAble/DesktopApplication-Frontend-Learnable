import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router";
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
import type { DeviceResult } from "@/features/test-day/machine/types";
import {
  useExamSessionInfo,
  useSessionQuestions,
  useSubmitExam,
} from "@/features/exam/api/useExamSession";
import { useAutoSave } from "@/features/exam/hooks/useAutoSave";
import { useExamTimer } from "@/features/exam/hooks/useExamTimer";
import { useGestureInput } from "@/features/exam/hooks/useGestureInput";
import { useProctoring } from "@/features/exam/hooks/useProctoring";
import { ExamTimer } from "@/features/exam/components/ExamTimer";
import { GestureIndicator } from "@/features/exam/components/GestureIndicator";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
} from "@/shared/ui/primitives";

/**
 * SCR-23 (SCR-03 cũ) — FR-03, FR-04, FR-05, FR-06, FR-30. Cùng ExamShell với web.
 *
 * Chỉ tới được qua luồng ngày thi (TestDayGuard). Phiên lấy từ máy test-day
 * (vừa bấm Start ở TD-05); nếu chỉ có id — vào lại phiên dở sau crash / tải lại
 * (UC-18) — thì nạp từ server, KHÔNG dựa vào `location.state`.
 */
export function ExamRoute() {
  const { sessionId } = useParams<"sessionId">();
  const flowSession = useTestDayState((s) => s.context.session);
  const deviceResult = useTestDayState((s) => s.context.deviceResult);
  const known = flowSession && flowSession.sessionId === sessionId ? flowSession : undefined;
  const sessionQuery = useExamSessionInfo(sessionId, known);
  const session = known ?? sessionQuery.data;

  if (!sessionId || sessionQuery.isError) {
    return (
      <main id="main" className="flex flex-col items-start gap-4 p-6">
        <p role="alert">{vi.errors.server}</p>
        {sessionId ? (
          <Button variant="secondary" onClick={() => void sessionQuery.refetch()}>
            {vi.common.retry}
          </Button>
        ) : null}
      </main>
    );
  }
  if (!session) {
    return (
      <main id="main" className="p-6">
        <p role="status">{vi.common.loading}</p>
      </main>
    );
  }
  return <ExamFlow sessionId={sessionId} session={session} deviceResult={deviceResult} />;
}

type Step = "exam" | "submitted";

/**
 * Không có bước đồng thuận giám sát ở đây: SV đã chấp nhận chính sách ghi hình
 * khi đăng ký thi (BR-06, SRS 4.2.4 — "no consent step on exam day").
 */
function ExamFlow({
  sessionId,
  session,
  deviceResult,
}: {
  sessionId: string;
  session: ExamSession;
  deviceResult: DeviceResult | null;
}) {
  const [step, setStep] = useState<Step>("exam");

  useRouteAnnouncer(vi.exam.pageTitle(session.examName), session.examName);

  // Báo main process vào thi (khóa kiosk…) — một lần mỗi phiên.
  useEffect(() => {
    window.learnable?.examStarted();
  }, [sessionId]);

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
      deviceResult={deviceResult}
      onSubmitted={() => setStep("submitted")}
    />
  );
}

function ExamScreen({
  sessionId,
  session,
  deviceResult,
  onSubmitted,
}: {
  sessionId: string;
  session: ExamSession;
  /** Kết quả TD-04 của lần chạy này; null khi vào lại phiên dở (UC-18). */
  deviceResult: DeviceResult | null;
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

  // TD-04 báo cử chỉ dùng được → bật sẵn trên đúng camera đã kiểm, khi màn thi
  // đã dựng xong (cần thẻ <video>). Không camera → chỉ bàn phím (TD-04, MSG15).
  const ready = !questionsQuery.isPending && rehydrated;
  const gesture = useGestureInput({
    sessionId,
    cameraDeviceId: deviceResult?.cameraDeviceId ?? null,
    autoStart: ready && Boolean(deviceResult?.cameraOk && deviceResult.gestureAvailable),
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
