import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import {
  useSwipeNavigation,
  type UseSwipeNavigationOptions,
} from './useSwipeNavigation';

function SwipeHarness(props: UseSwipeNavigationOptions) {
  const handlers = useSwipeNavigation(props);
  return (
    <main data-testid="swipe-area" {...handlers}>
      <div data-testid="content">Page content</div>
      <div className="recharts-wrapper">
        <div data-testid="chart-inner">Chart</div>
      </div>
      <div role="dialog" aria-modal="true">
        <div data-testid="dialog-inner">Modal</div>
      </div>
      <input data-testid="text-input" />
      <div data-no-swipe="true" data-testid="opt-out">
        No swipe
      </div>
    </main>
  );
}

function swipe(
  target: Element,
  points: Array<{ x: number; y: number }>,
) {
  const [start, ...rest] = points;
  const end = rest[rest.length - 1] ?? start;
  const moves = rest.slice(0, -1);

  fireEvent.touchStart(target, {
    touches: [{ clientX: start.x, clientY: start.y }],
  });

  for (const pt of moves) {
    fireEvent.touchMove(target, {
      touches: [{ clientX: pt.x, clientY: pt.y }],
    });
  }

  fireEvent.touchEnd(target, {
    changedTouches: [{ clientX: end.x, clientY: end.y }],
  });
}

describe('useSwipeNavigation', () => {
  it('calls onSwipeLeft on a horizontal right-to-left swipe and onSwipeRight on left-to-right', () => {
    const onSwipeLeft = vi.fn();
    const onSwipeRight = vi.fn();

    render(
      <SwipeHarness onSwipeLeft={onSwipeLeft} onSwipeRight={onSwipeRight} />,
    );
    const content = screen.getByTestId('content');

    swipe(content, [
      { x: 260, y: 200 },
      { x: 200, y: 204 },
      { x: 140, y: 206 },
    ]);
    expect(onSwipeLeft).toHaveBeenCalledTimes(1);
    expect(onSwipeRight).not.toHaveBeenCalled();

    swipe(content, [
      { x: 120, y: 200 },
      { x: 180, y: 202 },
      { x: 240, y: 205 },
    ]);
    expect(onSwipeRight).toHaveBeenCalledTimes(1);
  });

  it('ignores vertical scrolling even if the finger drifts horizontally later', () => {
    const onSwipeLeft = vi.fn();
    const onSwipeRight = vi.fn();

    render(
      <SwipeHarness onSwipeLeft={onSwipeLeft} onSwipeRight={onSwipeRight} />,
    );
    const content = screen.getByTestId('content');

    // Starts clearly vertical, then drifts left
    swipe(content, [
      { x: 220, y: 100 },
      { x: 215, y: 140 },
      { x: 130, y: 150 },
    ]);

    expect(onSwipeLeft).not.toHaveBeenCalled();
    expect(onSwipeRight).not.toHaveBeenCalled();
  });

  it('ignores short accidental taps/drags', () => {
    const onSwipeLeft = vi.fn();
    const onSwipeRight = vi.fn();

    render(
      <SwipeHarness onSwipeLeft={onSwipeLeft} onSwipeRight={onSwipeRight} />,
    );
    const content = screen.getByTestId('content');

    swipe(content, [
      { x: 200, y: 200 },
      { x: 185, y: 200 },
    ]);

    expect(onSwipeLeft).not.toHaveBeenCalled();
    expect(onSwipeRight).not.toHaveBeenCalled();
  });

  it('ignores touches starting inside charts, modals, inputs, or data-no-swipe elements', () => {
    const onSwipeLeft = vi.fn();
    render(<SwipeHarness onSwipeLeft={onSwipeLeft} />);

    for (const testId of ['chart-inner', 'dialog-inner', 'text-input', 'opt-out']) {
      swipe(screen.getByTestId(testId), [
        { x: 260, y: 200 },
        { x: 120, y: 200 },
      ]);
    }

    expect(onSwipeLeft).not.toHaveBeenCalled();
  });

  it('ignores edge swipes reserved for OS navigation and multi-touch gestures', () => {
    const onSwipeLeft = vi.fn();
    const onSwipeRight = vi.fn();
    render(
      <SwipeHarness onSwipeLeft={onSwipeLeft} onSwipeRight={onSwipeRight} />,
    );
    const content = screen.getByTestId('content');

    // Starts at x=8 (< 16px edge guard)
    swipe(content, [
      { x: 8, y: 200 },
      { x: 140, y: 200 },
    ]);
    expect(onSwipeRight).not.toHaveBeenCalled();

    // Multi-touch gesture
    fireEvent.touchStart(content, {
      touches: [
        { clientX: 250, clientY: 200 },
        { clientX: 150, clientY: 200 },
      ],
    });
    fireEvent.touchEnd(content, {
      changedTouches: [{ clientX: 120, clientY: 200 }],
    });
    expect(onSwipeLeft).not.toHaveBeenCalled();
  });
});
