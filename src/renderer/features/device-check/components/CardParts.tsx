import { createContext } from "react";

/**
 * true khi device check nằm trong khung test-day (TD-04): nút chính (và các nút
 * trả lời / hẹn giờ) đã ở footer (quy tắc S-4 "một nút chính, không đổi chỗ")
 * nên các nút đó trong nội dung ẩn đi.
 */
export const EmbeddedContext = createContext(false);
