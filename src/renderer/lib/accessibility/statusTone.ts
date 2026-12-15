export type StatusTone = "info" | "success" | "warning" | "danger";

/**
 * Fill and text colours of each status tone, from the theme tokens, so a banner follows every contrast theme. Shared
 * by the test-day `StatusBanner` and the app-level exam bars (connection, suspension, sign-in again, blocked resource).
 */
export const statusToneClass: Record<StatusTone, string> = {
  info: "bg-info text-info-foreground",
  success: "bg-success text-success-foreground",
  warning: "bg-warning text-warning-foreground",
  // No error fill token yet: tint the background with the error red. The text is the error red moved a quarter of the
  // way to the page's own text colour: the plain token on its tint was 4.0:1 in the light theme (WCAG 1.4.3 needs 4.5).
  danger:
    "bg-[color-mix(in_srgb,var(--destructive)_10%,var(--background))] text-[color-mix(in_srgb,var(--destructive)_75%,var(--foreground))]",
};
