import { useEffect, useRef } from "react";
import { CameraOff } from "lucide-react";
import type { CameraErrorReason } from "../machine/types";
import { deviceCheck as t } from "../strings";

/**
 * Khung xem camera tỉ lệ 4:3 (canvas). Có `stream` → phát hình thật (muted,
 * ẩn khỏi screen reader — kết quả đã có ở danh sách check). Không có stream →
 * hình bóng người làm placeholder. Khung nét đứt là KHUNG CANH, không bám theo
 * người: PersonDetector hiện chỉ đếm số người, chưa trả bounding box.
 */
export function CameraPreview({ stream }: { stream?: MediaStream | null }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = stream ?? null;
    // play() trả Promise trên Chromium; jsdom (test) không cài đặt → trả undefined.
    if (stream) video.play()?.catch(() => {});
    return () => {
      video.srcObject = null;
    };
  }, [stream]);

  return (
    <figure
      role="img"
      aria-label={t.ui.camera.previewLabel}
      className="relative m-0 flex aspect-[4/3] w-[480px] max-w-full items-end justify-center self-center overflow-hidden rounded-xl bg-foreground"
    >
      {stream ? (
        <video
          ref={videoRef}
          muted
          playsInline
          aria-hidden
          className="absolute inset-0 size-full -scale-x-100 object-cover"
        />
      ) : (
        <svg
          aria-hidden
          width="300"
          height="270"
          viewBox="0 0 300 270"
          className="fill-current text-muted-foreground"
        >
          <circle cx="150" cy="92" r="62" />
          <path d="M20 270c0-76 58-118 130-118s130 42 130 118z" />
        </svg>
      )}
      <div
        aria-hidden
        className="absolute top-7 left-1/2 h-[290px] max-h-[80%] w-[280px] max-w-[60%] -translate-x-1/2 rounded-xl border-2 border-dashed border-success"
      />
      <span
        aria-hidden
        className="absolute top-3 left-[calc(50%-140px)] rounded-md bg-success px-2.5 py-0.5 text-sm font-semibold text-success-foreground"
      >
        {t.ui.camera.personLabel(1)}
      </span>
      <span
        aria-hidden
        className="absolute top-4 left-4 flex items-center gap-2 rounded-full bg-foreground/70 px-2.5 py-1 text-sm font-semibold text-background"
      >
        <span className="size-2 rounded-full bg-primary" />
        {t.ui.camera.live}
      </span>
    </figure>
  );
}

/** Khung 4:3 nhỏ cho màn lỗi camera: không có hình, chú thích theo lý do. */
export function CameraErrorPreview({
  reason,
}: {
  reason: CameraErrorReason | null;
}) {
  return (
    <figure className="m-0 flex aspect-[4/3] w-80 max-w-full flex-col items-center justify-center gap-3 self-center rounded-xl bg-foreground text-background">
      <CameraOff aria-hidden className="size-12" strokeWidth={1.75} />
      <figcaption className="text-lg font-semibold">
        {t.ui.cameraError.noImageCaption[reason ?? "no-image"]}
      </figcaption>
    </figure>
  );
}
