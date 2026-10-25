import { useEffect, useRef } from "react";
import { CameraOff } from "lucide-react";
import type { CameraErrorReason } from "../machine/types";
import { deviceCheck as t } from "../strings";

/**
 * Khung xem camera tỉ lệ 4:3 (canvas). Có `stream` → phát hình thật (muted,
 * ẩn khỏi screen reader — kết quả đã có ở danh sách check). Không có stream →
 * hình bóng người làm placeholder.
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
    <figure className="m-0 flex aspect-[4/3] w-[20em] max-w-full flex-col items-center justify-center gap-[0.75em] self-center rounded-xl bg-foreground p-[1em] text-center text-base text-background">
      <CameraOff aria-hidden className="size-[3em]" strokeWidth={1.75} />
      <figcaption className="text-base font-semibold">
        {t.ui.cameraError.noImageCaption[reason ?? "no-image"]}
      </figcaption>
    </figure>
  );
}
