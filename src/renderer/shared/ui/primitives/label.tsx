/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import * as React from "react"
import { cn } from "@/shared/ui/cn"
import { Label as LabelPrimitive } from "radix-ui"

/** `size="exam"`: body text size, for labels of exam-size fields. `variant="option"`: shows focus ring when a visually hidden inner control is focused. */
function Label({
  className,
  size = "default",
  variant = "default",
  ...props
}: React.ComponentProps<typeof LabelPrimitive.Root> & {
  size?: "default" | "exam"
  variant?: "default" | "option"
}) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      data-size={size}
      data-variant={variant}
      className={cn(
        // text-sm stays before leading-none: tailwind-merge drops a leading-* that a later text-* size follows.
        "flex items-center gap-2 text-sm leading-none font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        size === "exam" && "text-base",
        variant === "option" && "has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-ring has-[:focus-visible]:outline-offset-2",
        className
      )}
      {...props}
    />
  )
}

export { Label }
