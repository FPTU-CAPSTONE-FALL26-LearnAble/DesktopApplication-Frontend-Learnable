/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import * as React from "react"
import { cn } from "@/shared/ui/cn"

/** `size="exam"`: body text size at every width with relaxed leading, on a card fill. */
function Textarea({
  className,
  variant = "default",
  size = "default",
  ...props
}: React.ComponentProps<"textarea"> & {
  variant?: "default" | "narration-overlay"
  size?: "default" | "exam"
}) {
  return (
    <textarea
      data-slot="textarea"
      data-size={size}
      className={cn(
        "flex field-sizing-content min-h-16 w-full rounded-md border border-input bg-transparent px-2.5 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        size === "exam" ? "bg-card leading-relaxed" : "md:text-sm",
        variant === "narration-overlay" && "px-3 py-3 font-sans text-base leading-7 text-transparent caret-foreground selection:bg-accent selection:text-transparent dark:bg-transparent",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
