/**
 * The scale that fits a frame inside a box, never above one: a phone is shown
 * at its true points when there is room, and a desktop is shrunk to fit rather
 * than scrolled.
 *
 * `margin` defaults to nothing because the caller measures a content box that
 * already excludes its own padding; subtracting it again shrank a frame that
 * would have fit exactly.
 */
export function fitScale(
  boxWidth: number,
  boxHeight: number,
  frameWidth: number,
  frameHeight: number,
  margin = 0,
): number {
  if (frameWidth <= 0 || frameHeight <= 0) return 1;
  const usableWidth = Math.max(0, boxWidth - margin * 2);
  const usableHeight = Math.max(0, boxHeight - margin * 2);
  return Math.max(
    0.05,
    Math.min(1, usableWidth / frameWidth, usableHeight / frameHeight),
  );
}
