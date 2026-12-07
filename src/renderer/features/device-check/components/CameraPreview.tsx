import { useEffect, useRef } from "react";
import { deviceCheck as t } from "@/strings";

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
      className="relative m-0 flex aspect-[4/3] w-full items-end justify-center overflow-hidden rounded-lg bg-foreground"
    >
      {stream ? (
        <video
          ref={videoRef}
          muted
          playsInline
          aria-hidden
          className="absolute inset-0 size-full -scale-x-100 object-cover"
        />
      ) : null}
    </figure>
  );
}
