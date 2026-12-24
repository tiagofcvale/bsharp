import { fireEvent, render, screen } from '@testing-library/react';
import App from '@/App';

describe('App Shell & 4-Tab Navigation (Phase 5 & 6)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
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
});
