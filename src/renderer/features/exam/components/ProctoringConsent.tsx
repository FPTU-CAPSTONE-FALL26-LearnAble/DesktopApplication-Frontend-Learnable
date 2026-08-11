import { Card, CardTitle } from "@/shared/ui/primitives/Card";
import { Button } from "@/shared/ui/primitives/Button";
import { vi } from "@/shared/strings/vi";

/**
 * RULE-08: đồng thuận giám sát TRƯỚC khi vào thi. Không phải dialog — đây là
 * cả một bước chặn, focus tự nhiên theo luồng trang, từ chối có lối ra rõ ràng.
 */
export function ProctoringConsent({
  declined,
  onAccept,
  onDecline,
}: {
  declined: boolean;
  onAccept: () => void;
  onDecline: () => void;
}) {
  return (
    <main id="main" className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center p-6">
      <Card className="flex flex-col gap-4">
        <CardTitle>
          <h1 tabIndex={-1}>{vi.exam.proctoring.consentTitle}</h1>
        </CardTitle>
        <p>{vi.exam.proctoring.consentBody}</p>
        {declined ? (
          <p role="alert" className="rounded-[var(--radius)] bg-[var(--color-warning-bg)] p-3 text-[var(--color-warning-text)]">
            {vi.exam.proctoring.declined}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Button onClick={onAccept}>{vi.exam.proctoring.consentAccept}</Button>
          <Button variant="secondary" onClick={onDecline}>
            {vi.exam.proctoring.consentDecline}
          </Button>
        </div>
      </Card>
    </main>
  );
}
