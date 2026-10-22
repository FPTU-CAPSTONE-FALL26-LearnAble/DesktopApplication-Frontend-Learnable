/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { QuestionFrame, type QuestionFrameProps } from "./QuestionFrame";
export function CompositeQuestion({ children, ...props }: Omit<QuestionFrameProps, "children"> & { children: React.ReactNode }) { return <QuestionFrame {...props}><div className="space-y-6">{children}</div></QuestionFrame>; }
