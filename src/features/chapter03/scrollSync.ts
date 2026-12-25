export type RectLike = {
  top: number;
  height: number;
};

/**
 * Compute the scrollTop that centres `targetRect` inside `containerRect`.
 * Pure math so the sync behaviour can be tested without a layout engine.
 */
export function centeredScrollTop(
  currentScrollTop: number,
  containerRect: RectLike,
  targetRect: RectLike,
  padding = 12,
): number {
  const targetTopInContent = currentScrollTop + (targetRect.top - containerRect.top);
  const desired = targetTopInContent - Math.max(padding, (containerRect.height - targetRect.height) / 2);
  return Math.max(0, Math.round(desired));
}

/**
 * Scroll a single column's own scroll container so the selected row is visible.
 * Never scrolls the page or sibling columns; skips silently when layout is unavailable (jsdom).
 */
export function revealInContainer(container: HTMLElement | null, target: HTMLElement | null): void {
  if (!container || !target) return;
  const containerRect = container.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  if (containerRect.height <= 0 || targetRect.height <= 0) return;
  const next = centeredScrollTop(
    container.scrollTop,
    { top: containerRect.top, height: containerRect.height },
    { top: targetRect.top, height: targetRect.height },
  );
  if (next !== container.scrollTop) container.scrollTop = next;
}
