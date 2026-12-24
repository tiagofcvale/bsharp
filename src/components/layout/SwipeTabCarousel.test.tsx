import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { SwipeTabCarousel } from './SwipeTabCarousel';
import { resolveNextSlideIndex } from './swipeCarouselMath';

describe('resolveNextSlideIndex', () => {
  const width = 400; // 25% threshold = 100px

  it('advances to next slide when dragged left beyond 25% of width', () => {
    expect(resolveNextSlideIndex(0, 4, -105, -100, width)).toBe(1);
    expect(resolveNextSlideIndex(2, 4, -120, 0, width)).toBe(3);
  });

  it('goes to previous slide when dragged right beyond 25% of width', () => {
    expect(resolveNextSlideIndex(2, 4, 110, 50, width)).toBe(1);
    expect(resolveNextSlideIndex(1, 4, 150, 0, width)).toBe(0);
  });

  it('snaps on fast flick velocity (> 450 px/s) even with short distance', () => {
    expect(resolveNextSlideIndex(0, 4, -30, -500, width)).toBe(1);
    expect(resolveNextSlideIndex(2, 4, 25, 520, width)).toBe(1);
  });

  it('stays on current slide when neither distance nor velocity threshold is met', () => {
    expect(resolveNextSlideIndex(1, 4, -80, -200, width)).toBe(1);
    expect(resolveNextSlideIndex(1, 4, 70, 250, width)).toBe(1);
  });

  it('clamps at first (0) and last (3) slides', () => {
    expect(resolveNextSlideIndex(0, 4, 180, 700, width)).toBe(0);
    expect(resolveNextSlideIndex(3, 4, -180, -700, width)).toBe(3);
  });
});

describe('SwipeTabCarousel', () => {
  const slides = [
    {
      id: 'forecast',
      content: (
        <div>
          <h2>Forecast Slide</h2>
          <div className="recharts-wrapper">
            <span data-testid="chart-point">Chart</span>
          </div>
          <input data-testid="text-input" aria-label="Amount" />
        </div>
      ),
    },
    { id: 'simulator', content: <h2>Simulator Slide</h2> },
    { id: 'catalog', content: <h2>Catalog Slide</h2> },
    { id: 'settings', content: <h2>Recurring Slide</h2> },
  ];

  it('renders all 4 slides in a horizontal flex track and marks only active slide accessible', () => {
    render(
      <SwipeTabCarousel
        slides={slides}
        activeIndex={1}
        onChangeIndex={vi.fn()}
      />,
    );

    const panels = document.querySelectorAll('[data-tab-panel]');
    expect(panels).toHaveLength(4);
    expect(panels[0]).toHaveAttribute('aria-hidden', 'true');
    expect(panels[1]).toHaveAttribute('aria-hidden', 'false');
    expect(panels[2]).toHaveAttribute('aria-hidden', 'true');
    expect(panels[3]).toHaveAttribute('aria-hidden', 'true');

    expect(
      screen.getByRole('heading', { name: 'Simulator Slide' }),
    ).toBeInTheDocument();
  });

  it('stops pointerdown propagation from charts and inputs so drag does not hijack interaction', () => {
    const parentPointerDown = vi.fn();
    render(
      <div onPointerDown={parentPointerDown}>
        <SwipeTabCarousel
          slides={slides}
          activeIndex={0}
          onChangeIndex={vi.fn()}
        />
      </div>,
    );

    fireEvent.pointerDown(screen.getByTestId('chart-point'));
    fireEvent.pointerDown(screen.getByTestId('text-input'));
    expect(parentPointerDown).not.toHaveBeenCalled();

    // Non-interactive content propagates normally to the draggable track
    fireEvent.pointerDown(screen.getByRole('heading', { name: 'Forecast Slide' }));
    expect(parentPointerDown).toHaveBeenCalledTimes(1);
  });
});
