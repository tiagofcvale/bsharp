const SWIPE_DISTANCE_RATIO = 0.25;
const SWIPE_VELOCITY_THRESHOLD = 450;

/**
 * Decides the next tab index after a horizontal drag ends based on
 * either crossing 25% of the viewport width or exceeding flick velocity.
 */
export function resolveNextSlideIndex(
  activeIndex: number,
  slideCount: number,
  offsetX: number,
  velocityX: number,
  viewportWidth: number,
): number {
  const distanceThreshold = viewportWidth * SWIPE_DISTANCE_RATIO;

  if (
    offsetX < -distanceThreshold ||
    velocityX < -SWIPE_VELOCITY_THRESHOLD
  ) {
    return Math.min(slideCount - 1, activeIndex + 1);
  }

  if (
    offsetX > distanceThreshold ||
    velocityX > SWIPE_VELOCITY_THRESHOLD
  ) {
    return Math.max(0, activeIndex - 1);
  }

  return activeIndex;
}
