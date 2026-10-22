/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { RadioGroup, RadioGroupItem } from "@/shared/ui/primitives/radio-group";
import { Label } from "@/shared/ui/primitives/label";
import { announce } from "@/shared/a11y/announcer";
import { vi } from "@/shared/strings/vi";

export interface AnswerOption {
  id: string;
  /** "A", "B", "C"… — đọc trước nội dung để sinh viên khiếm thị định vị nhanh */
  letter: string;
  text: string;
}

export interface AnswerOptionListProps {
  options: AnswerOption[];
  value: string | null;
  onChange: (optionId: string) => void;
  disabled?: boolean;
}

/**
 * Danh sách phương án của một câu hỏi — SCR-03 và SCR-04 dùng chung (FR-07).
 * Chọn đáp án announce NGAY trong handler (NFR-12 ≤ 1s), lạc quan —
 * lưu thất bại thì save queue announce đính chính sau.
 */
export function AnswerOptionList({ options, value, onChange, disabled }: AnswerOptionListProps) {
  return (
    <RadioGroup
      aria-label={vi.exam.answerOptionsLabel}
      value={value ?? ""}
      disabled={disabled}
      onValueChange={(id) => {
        const opt = options.find((o) => o.id === id);
        if (opt) announce(vi.announce.answerSelected(opt.letter));
        onChange(id);
      }}
    >
      {options.map((opt) => (
        <div key={opt.id} className="flex min-h-[44px] items-center gap-3">
          <RadioGroupItem id={`option-${opt.id}`} value={opt.id} />
          <Label htmlFor={`option-${opt.id}`} className="cursor-pointer text-base leading-relaxed">
            {`${opt.letter}. ${opt.text}`}
          </Label>
        </div>
      ))}
    </RadioGroup>
  );
}
