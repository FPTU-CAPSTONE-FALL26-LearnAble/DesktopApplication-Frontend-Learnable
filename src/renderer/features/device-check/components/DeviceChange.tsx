import type { ReactNode } from "react";
import { Button, Kbd } from "@/shared/ui/primitives";

/**
 * "Camera: Integrated Camera  [Change camera  Ctrl + 4]". The button (and Ctrl+4)
 * moves to the next device; it is only offered when there is another one.
 */
export function DeviceChange({
  label,
  action,
  count,
  onChange,
}: {
  label: ReactNode;
  action: string;
  count: number;
  onChange: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-base text-muted-foreground">
      <span>{label}</span>
      {count > 1 ? (
        <Button variant="outline" size="lg" onClick={onChange} aria-keyshortcuts="Control+4" className="text-base">
          {action}
          <Kbd size="exam" aria-hidden>Ctrl + 4</Kbd>
        </Button>
      ) : null}
    </div>
  );
}
