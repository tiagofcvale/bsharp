import { fireEvent, render, screen } from '@testing-library/react';
import App from '@/App';

describe('App Shell & 4-Tab Navigation (Phase 5 & 6)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
    delete document.documentElement.dataset.reducedMotion;
  });

  it('starts in Light Mode by default, toggles Dark Mode, and navigates across all 4 tabs', () => {
    render(<App />);

    // Default Light Mode ("Beeswax Light") + Forecast Tab KPIs
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(screen.getByRole('img', { name: 'B# Logo' })).toBeInTheDocument();
    expect(screen.getByText('Saldo atual')).toBeInTheDocument();
    expect(screen.getByText('Safe-to-Spend')).toBeInTheDocument();

    // Switch horizon preset from 14d to 30d
    fireEvent.click(screen.getByRole('button', { name: '30 dias' }));
    expect(screen.getAllByText(/30 dias/i).length).toBeGreaterThanOrEqual(1);

    // Toggle to Dark Mode ("Charcoal Hive")
    const themeBtn = screen.getByRole('button', { name: /Switch to dark theme/i });
    fireEvent.click(themeBtn);
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    // Switch across the remaining bottom navigation tabs
    fireEvent.click(screen.getByRole('button', { name: 'Simulator' }));
    expect(
      screen.getByRole('heading', { name: 'Standalone Planned Purchases' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Catalog' }));
    expect(
      screen.getByRole('heading', { name: 'Personal Price Catalog' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Recurring' }));
    expect(screen.getByText('Recurring Commitments')).toBeInTheDocument();
    expect(screen.getByText('Backup Portability & Demo Mode')).toBeInTheDocument();
  });

  it('switches tabs via horizontal finger swipe and clamps at first/last tab', () => {
    render(<App />);
    const main = screen.getByRole('main');

    const swipeHorizontal = (fromX: number, toX: number) => {
      fireEvent.touchStart(main, {
        touches: [{ clientX: fromX, clientY: 200 }],
      });
      fireEvent.touchMove(main, {
        touches: [{ clientX: (fromX + toX) / 2, clientY: 202 }],
      });
      fireEvent.touchEnd(main, {
        changedTouches: [{ clientX: toX, clientY: 204 }],
      });
    };

    // Swiping right on the first tab (Forecast) stays on Forecast
    swipeHorizontal(120, 260);
    expect(screen.getByText('Saldo atual')).toBeInTheDocument();

    // Swipe left -> Simulator
    swipeHorizontal(260, 120);
    expect(
      screen.getByRole('heading', { name: 'Standalone Planned Purchases' }),
    ).toBeInTheDocument();

    // Swipe left -> Catalog
    swipeHorizontal(260, 120);
    expect(
      screen.getByRole('heading', { name: 'Personal Price Catalog' }),
    ).toBeInTheDocument();

    // Swipe left -> Recurring (Settings)
    swipeHorizontal(260, 120);
    expect(screen.getByText('Recurring Commitments')).toBeInTheDocument();

    // Swiping left on the last tab stays on Recurring
    swipeHorizontal(260, 120);
    expect(screen.getByText('Recurring Commitments')).toBeInTheDocument();

    // Swipe right -> back to Catalog
    swipeHorizontal(120, 260);
    expect(
      screen.getByRole('heading', { name: 'Personal Price Catalog' }),
    ).toBeInTheDocument();
  });

  it('allows toggling Reduced Motion in Settings and persists it on the document', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'Recurring' }));
    const toggle = screen.getByRole('switch', { name: 'Reduzir animações' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(document.documentElement.dataset.reducedMotion).toBeUndefined();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(document.documentElement.dataset.reducedMotion).toBe('true');
    expect(window.localStorage.getItem('bsharp-reduced-motion')).toBe('true');
  });
});
