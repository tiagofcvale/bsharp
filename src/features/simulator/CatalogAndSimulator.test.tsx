import { fireEvent, render, screen } from '@testing-library/react';
import { buildDemoSnapshot } from '@/db/demoData';
import { computeForecast, resolveHorizonEndDate } from '@/engine/forecast';
import { CatalogView } from '@/features/catalog';
import { SimulatorView } from '@/features/simulator';

describe('CatalogView & SimulatorView (Phase 7 — US-05, US-06, US-07)', () => {
  it('searches local catalog items, displays price-change deltas, and opens history sheet', () => {
    const demo = buildDemoSnapshot('2026-12-24');

    render(
      <CatalogView
        today="2026-12-24"
        catalogItems={demo.catalogItems}
        baskets={demo.baskets}
      />,
    );

    expect(screen.getByText('Semi-Skimmed Milk 1L')).toBeInTheDocument();
    expect(screen.getByText('Extra Virgin Olive Oil 75cl')).toBeInTheDocument();

    // Instant search filters down by product name or EAN
    const searchInput = screen.getByLabelText('Search local catalog');
    fireEvent.change(searchInput, { target: { value: 'Olive Oil' } });
    expect(screen.getByText('Extra Virgin Olive Oil 75cl')).toBeInTheDocument();
    expect(screen.queryByText('Semi-Skimmed Milk 1L')).not.toBeInTheDocument();

    // Open Price History sheet
    fireEvent.click(
      screen.getByRole('button', {
        name: /Price history for Extra Virgin Olive Oil 75cl/i,
      }),
    );
    expect(
      screen.getByRole('dialog', { name: /Price History · Extra Virgin Olive Oil 75cl/i }),
    ).toBeInTheDocument();
  });

  it('renders What-If baskets, standalone planned items, and opens purchase reconciliation dialog', () => {
    const demo = buildDemoSnapshot('2026-12-24');
    const forecast = computeForecast({
      currentBalanceCents: demo.wallet.currentBalanceCents,
      safetyBufferCents: demo.wallet.safetyBufferCents,
      startDate: '2026-12-24',
      endDate: resolveHorizonEndDate('2026-12-24', '14d'),
      recurringRules: demo.recurringRules,
      baskets: demo.baskets,
      plannedItems: demo.plannedItems,
    });

    render(
      <SimulatorView
        today="2026-12-24"
        baskets={demo.baskets}
        plannedItems={demo.plannedItems}
        catalogItems={demo.catalogItems}
        forecast={forecast}
      />,
    );

    expect(screen.getByText('Weekend Supermarket Run')).toBeInTheDocument();
    expect(screen.getByText('Running Shoes (What-If Test)')).toBeInTheDocument();

    // Open Mark Purchased reconciliation dialog
    fireEvent.click(screen.getByRole('button', { name: /Mark Purchased/i }));
    expect(
      screen.getByRole('dialog', {
        name: /Mark "Weekend Supermarket Run" as Purchased/i,
      }),
    ).toBeInTheDocument();
  });
});
