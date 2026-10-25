import { useId } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  Button,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/shared/ui/primitives";
import type { DeviceInfo } from "../machine/types";
import { deviceCheck as t } from "../strings";

/**
 * Chọn camera / loa: `<Select>` có nhãn + hai nút trước/sau (Ctrl+← / Ctrl+→).
 * Mỗi phím tắt đều có control thật (BR-09); nút icon có accessible name riêng.
 */
export function DeviceSelectRow({
  label,
  devices,
  index,
  defaultSuffix,
  onSelect,
  onPrev,
  onNext,
}: {
  label: string;
  devices: DeviceInfo[];
  index: number;
  defaultSuffix: string;
  onSelect: (index: number) => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  const selectId = useId();
  const current = devices[index];
  const optionText = (d: DeviceInfo, i: number): string =>
    t.ui.device.option(
      d.label,
      i + 1,
      devices.length,
      i === 0 ? defaultSuffix : undefined,
    );

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <Label htmlFor={selectId} className="text-base font-semibold">
        {label}
      </Label>
      <Select
        value={current?.deviceId ?? ""}
        onValueChange={(id) =>
          onSelect(devices.findIndex((d) => d.deviceId === id))
        }
      >
        {/* Hiển thị nhãn do ta kiểm soát (SelectValue có thể trống khi chưa mở). */}
        <SelectTrigger
          id={selectId}
          className="h-[3.25em] min-w-[17.5em] flex-1 rounded-xl px-[1em] text-base"
        >
          <span className="truncate">
            {current ? optionText(current, index) : ""}
          </span>
        </SelectTrigger>
        <SelectContent>
          {devices.map((d, i) => (
            <SelectItem
              key={d.deviceId}
              value={d.deviceId}
              className="text-base"
            >
              {optionText(d, i)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="icon-xl"
          onClick={onPrev}
          aria-label={t.ui.device.prev(label)}
          aria-keyshortcuts="Control+ArrowLeft"
        >
          <ChevronLeft aria-hidden />
        </Button>
        <Button
          variant="outline"
          size="icon-xl"
          onClick={onNext}
          aria-label={t.ui.device.next(label)}
          aria-keyshortcuts="Control+ArrowRight"
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </div>
  );
}
