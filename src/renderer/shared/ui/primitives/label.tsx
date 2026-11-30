/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import * as React from "react"
import { cn } from "@/shared/ui/cn"
import { Label as LabelPrimitive } from "radix-ui"

/** `size="exam"`: body text size, for labels of exam-size fields. */
function Label({
  className,
  size = "default",
  ...props
}: React.ComponentProps<typeof LabelPrimitive.Root> & {
  size?: "default" | "exam"
}) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      data-size={size}
      className={cn(
        // text-sm stays before leading-none: tailwind-merge drops a leading-* that a later text-* size follows.
        "flex items-center gap-2 text-sm leading-none font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        size === "exam" && "text-base",
        className
      )}
      {...props}
    />
  )
}

export { Label }
