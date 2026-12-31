import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
    expect(screen.getByText('Current balance')).toBeInTheDocument();
    expect(screen.getAllByText('Safe-to-Spend').length).toBeGreaterThanOrEqual(1);

    // Switch horizon preset from 14d to 30d
    fireEvent.click(screen.getByRole('button', { name: '30 days' }));
    expect(screen.getAllByText(/30 days/i).length).toBeGreaterThanOrEqual(1);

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

    // Open Settings modal from top navbar gear icon
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByText('Backup Portability & Demo Mode')).toBeInTheDocument();
  });

  it('mounts all 4 tabs side by side in the horizontal carousel and updates active panel on tab switch', () => {
    render(<App />);

    const track = screen.getByTestId('tab-carousel-track');
    expect(track).toBeInTheDocument();

    const forecastPanel = document.querySelector('[data-tab-panel="forecast"]');
    const simulatorPanel = document.querySelector('[data-tab-panel="simulator"]');
    const catalogPanel = document.querySelector('[data-tab-panel="catalog"]');
    const settingsPanel = document.querySelector('[data-tab-panel="settings"]');

    expect(forecastPanel).toHaveAttribute('aria-hidden', 'false');
    expect(simulatorPanel).toHaveAttribute('aria-hidden', 'true');
    expect(catalogPanel).toHaveAttribute('aria-hidden', 'true');
    expect(settingsPanel).toHaveAttribute('aria-hidden', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Catalog' }));
    expect(forecastPanel).toHaveAttribute('aria-hidden', 'true');
    expect(catalogPanel).toHaveAttribute('aria-hidden', 'false');

    // Modals opened from non-Forecast tabs must portal into document.body (outside the transformed carousel track)
    fireEvent.click(screen.getByRole('button', { name: 'Add Manual Item' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.parentElement).toBe(document.body);
    expect(track.contains(dialog)).toBe(false);
  });

  it('allows toggling Reduced Motion in Settings and persists it on the document', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    const toggle = screen.getByRole('switch', { name: 'Reduce animations' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(document.documentElement.dataset.reducedMotion).toBeUndefined();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(document.documentElement.dataset.reducedMotion).toBe('true');
    expect(window.localStorage.getItem('bsharp-reduced-motion')).toBe('true');
  });

  it('intercepts mobile Back button (popstate) to close modals first, then return to Forecast without exiting', async () => {
    render(<App />);

    // Navigate to Catalog and open Settings modal
    fireEvent.click(screen.getByRole('button', { name: 'Catalog' }));
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByRole('dialog', { name: 'Settings' })).toBeInTheDocument();

    // First Back press closes the Settings modal
    fireEvent(window, new PopStateEvent('popstate'));
    await waitFor(
      () => {
        expect(
          screen.queryByRole('dialog', { name: 'Settings' }),
        ).not.toBeInTheDocument();
      },
      { timeout: 4000 },
    );
    expect(
      document.querySelector('[data-tab-panel="catalog"]'),
    ).toHaveAttribute('aria-hidden', 'false');

    // Second Back press returns from Catalog to Forecast
    fireEvent(window, new PopStateEvent('popstate'));
    expect(
      document.querySelector('[data-tab-panel="forecast"]'),
    ).toHaveAttribute('aria-hidden', 'false');

    // Guard state remains armed on Forecast so PWA never drops to a black screen
    expect(window.history.state).toEqual({ bsharpGuard: true });
  });
});
