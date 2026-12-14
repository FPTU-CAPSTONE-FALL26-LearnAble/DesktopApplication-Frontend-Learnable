/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import * as React from "react"
import { cn } from "@/shared/ui/cn"

/**
 * `size` replaces the native `size` attribute (character width), which no
 * caller uses; set width with classes instead.
 * `exam`: 44×44 CSS px minimum at 100%, growing with --text-scale; body text
 * size at every width, on a card fill.
 */
function Input({
  className,
  type,
  size = "default",
  ...props
}: Omit<React.ComponentProps<"input">, "size"> & {
  size?: "default" | "exam"
}) {
  return (
    <input
      type={type}
      data-slot="input"
      data-size={size}
      className={cn(
        "w-full min-w-0 rounded-md border border-input-border bg-transparent px-2.5 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        size === "exam"
          ? "h-[calc(2.75rem*var(--text-scale))] border-2 bg-card px-[0.75em]"
          : "h-9 md:text-sm",
        className
      )}
      {...props}
    />
  )
}

export { Input }
