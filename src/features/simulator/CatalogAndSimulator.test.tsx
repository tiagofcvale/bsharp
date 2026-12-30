import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as dbModule from '@/db';
import { buildDemoSnapshot } from '@/db/demoData';
import { computeForecast, resolveHorizonEndDate } from '@/engine/forecast';
import { CatalogView } from '@/features/catalog';
import { SimulatorView } from '@/features/simulator';
import * as services from '@/services';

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

  it('discovers products online (PT) from CatalogView and pre-fills CatalogItemModal', async () => {
    const demo = buildDemoSnapshot('2026-12-24');

    const searchSpy = vi
      .spyOn(services, 'searchOpenFoodFactsProducts')
      .mockResolvedValue([
        {
          barcode: '5601099887766',
          name: 'Sumo de Laranja 1L',
          brand: 'Compal',
          category: 'Bebidas',
        },
      ]);
    const resolveSpy = vi
      .spyOn(services, 'resolveProductFromMetadata')
      .mockResolvedValue({
        tier: 'open-apis',
        barcode: '5601099887766',
        name: 'Sumo de Laranja 1L',
        brand: 'Compal',
        category: 'Bebidas',
        suggestedPriceCents: 189,
        suggestedStore: 'Auchan',
        suggestedCountryCode: 'PT',
        suggestedPriceDate: '2026-12-22',
        needsPriceInput: false,
      });

    const upsertSpy = vi
      .spyOn(dbModule, 'upsertCatalogItem')
      .mockResolvedValue({
        id: 'cat-compal',
        barcode: '5601099887766',
        name: 'Sumo de Laranja 1L',
        brand: 'Compal',
        category: 'Bebidas',
        currentPriceCents: 189,
        priceHistory: [{ priceCents: 189, recordedAt: '2026-12-24T10:00:00Z' }],
        createdAt: '2026-12-24T10:00:00Z',
        updatedAt: '2026-12-24T10:00:00Z',
      });

    try {
      render(
        <CatalogView
          today="2026-12-24"
          catalogItems={demo.catalogItems}
          baskets={demo.baskets}
        />,
      );

      fireEvent.click(screen.getByRole('tab', { name: /Online/i }));
      const searchInput = screen.getByLabelText('Search local catalog');
      fireEvent.change(searchInput, { target: { value: 'Compal' } });

      await waitFor(() => {
        expect(screen.getByText('Sumo de Laranja 1L')).toBeInTheDocument();
      });
      expect(searchSpy).toHaveBeenCalledWith('Compal');

      fireEvent.click(
        screen.getByRole('button', {
          name: /Add Sumo de Laranja 1L from Open Food Facts/i,
        }),
      );

      await waitFor(() => {
        expect(
          screen.getByRole('dialog', { name: /Confirm Scanned Product/i }),
        ).toBeInTheDocument();
      });
      expect(resolveSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/Auchan · PT · 2026-12-22/i)).toBeInTheDocument();
      expect(
        screen.queryByText(/Also add directly to What-If Simulator/i),
      ).not.toBeInTheDocument();

      // Confirming & saving from Online search saves and returns to My Catalog with search cleared
      fireEvent.click(screen.getByRole('button', { name: /Confirm & Save/i }));
      await waitFor(() => {
        expect(upsertSpy).toHaveBeenCalledTimes(1);
        expect(
          screen.getByRole('tab', { name: /My Catalog/i }),
        ).toHaveAttribute('aria-selected', 'true');
      });
      expect(searchInput).toHaveValue('');
    } finally {
      searchSpy.mockRestore();
      resolveSpy.mockRestore();
      upsertSpy.mockRestore();
    }
  });

  it('paginates online PT search results 5 per page with previous/next arrows', async () => {
    const demo = buildDemoSnapshot('2026-12-24');
    const sevenProducts = Array.from({ length: 7 }, (_, i) => ({
      barcode: `560100000000${i + 1}`,
      name: `Leite PT ${i + 1}`,
      brand: 'Mimosa',
      category: 'Milks',
    }));

    const searchSpy = vi
      .spyOn(services, 'searchOpenFoodFactsProducts')
      .mockResolvedValue(sevenProducts);

    try {
      render(
        <CatalogView
          today="2026-12-24"
          catalogItems={demo.catalogItems}
          baskets={demo.baskets}
        />,
      );

      // Switch directly to the Online tab and type a query
      fireEvent.click(screen.getByRole('tab', { name: /Online/i }));
      const searchInput = screen.getByLabelText('Search local catalog');
      fireEvent.change(searchInput, { target: { value: 'Leite' } });

      await waitFor(() => {
        expect(screen.getByText('Leite PT 1')).toBeInTheDocument();
      });
      expect(screen.getByText('Leite PT 5')).toBeInTheDocument();
      expect(screen.queryByText('Leite PT 6')).not.toBeInTheDocument();

      const prevBtn = screen.getByRole('button', {
        name: /Previous online search page/i,
      });
      const nextBtn = screen.getByRole('button', {
        name: /Next online search page/i,
      });
      expect(prevBtn).toBeDisabled();
      expect(nextBtn).toBeEnabled();

      fireEvent.click(nextBtn);
      expect(screen.getByText('Leite PT 6')).toBeInTheDocument();
      expect(screen.getByText('Leite PT 7')).toBeInTheDocument();
      expect(screen.queryByText('Leite PT 1')).not.toBeInTheDocument();
      expect(nextBtn).toBeDisabled();
      expect(prevBtn).toBeEnabled();

      fireEvent.click(prevBtn);
      expect(screen.getByText('Leite PT 1')).toBeInTheDocument();
      expect(screen.queryByText('Leite PT 6')).not.toBeInTheDocument();
    } finally {
      searchSpy.mockRestore();
    }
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
