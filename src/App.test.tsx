import { fireEvent, render, screen } from '@testing-library/react';
import App from '@/App';

describe('App Shell & 4-Tab Navigation (Phase 5)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  it('starts in Light Mode by default, toggles Dark Mode, and switches across all 4 tabs', () => {
    render(<App />);

    // Default Light Mode ("Beeswax Daylight")
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(screen.getByText('B#')).toBeInTheDocument();
    expect(screen.getByText(/Be sharp with every cent/i)).toBeInTheDocument();

    // Toggle to Dark Mode ("Charcoal Hive")
    const themeBtn = screen.getByRole('button', { name: /Switch to dark theme/i });
    fireEvent.click(themeBtn);
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    // Switch across the 4 bottom navigation tabs
    fireEvent.click(screen.getByRole('button', { name: 'Simulator' }));
    expect(screen.getByText('What-If Shopping Simulator')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Catalog' }));
    expect(screen.getByText('Barcode Scanner & Price Catalog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Recurring' }));
    expect(screen.getByText('Recurring Commitments & Local Data')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Forecast' }));
    expect(screen.getByText(/Projected Ending Balance/i)).toBeInTheDocument();
  });
});
