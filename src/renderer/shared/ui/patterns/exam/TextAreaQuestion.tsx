/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { Textarea } from "@/shared/ui/primitives/textarea";
import { Label } from "@/shared/ui/primitives/label";
import { QuestionFrame, type QuestionFrameProps } from "./QuestionFrame";
export interface TextAreaQuestionProps extends Omit<QuestionFrameProps, "children" | "hasAnswer"> { value: string; onValueChange: (value: string) => void; rows?: number; label?: string; }
export function TextAreaQuestion({ questionNumber, questionCount, stemLang, stem, value, onValueChange, onReset, flagged, onToggleFlag, rows = 8, label = "Write your response", className }: TextAreaQuestionProps) { const inputId = `textarea-answer-${questionNumber}`; return <QuestionFrame questionNumber={questionNumber} questionCount={questionCount} stemLang={stemLang} stem={stem} hasAnswer={value.trim().length > 0} onReset={onReset} flagged={flagged} onToggleFlag={onToggleFlag} className={className}><div className="space-y-2"><Label htmlFor={inputId} size="exam">{label}</Label><Textarea id={inputId} value={value} rows={rows} onChange={(event) => onValueChange(event.target.value)} size="exam" className="resize-y" /><p className="text-right text-base tabular-nums text-muted-foreground">{value.trim() ? value.trim().split(/\s+/).length : 0} words</p></div></QuestionFrame>; }
