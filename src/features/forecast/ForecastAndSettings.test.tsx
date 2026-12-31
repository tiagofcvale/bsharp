import { fireEvent, render, screen } from '@testing-library/react';
import { buildDemoSnapshot } from '@/db/demoData';
import { computeForecast, resolveHorizonEndDate } from '@/engine/forecast';
import { ForecastView } from './ForecastView';
import { AppSettingsModal, SettingsView } from '@/features/settings';

describe('ForecastView & SettingsView (Phase 6 — US-01..04, US-09)', () => {
  it('renders Forecast headline KPIs, transactions, and opens Transaction & Wallet modals', () => {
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
      <ForecastView
        today="2026-12-24"
        wallet={demo.wallet}
        transactions={demo.transactions}
        forecast={forecast}
        horizonPreset="14d"
        customEndDate="2027-01-06"
        onSelectHorizonPreset={vi.fn()}
        onChangeCustomEndDate={vi.fn()}
        isCleanSlate={false}
      />,
    );

    expect(screen.getByText('€645.00')).toBeInTheDocument();
    expect(screen.getByText('Mid-week Groceries')).toBeInTheDocument();
    expect(screen.getByText('Lowest:')).toBeInTheDocument();

    // Open Add Transaction modal
    fireEvent.click(screen.getByRole('button', { name: /Transaction/i }));
    expect(
      screen.getByRole('dialog', { name: 'Record Actual Transaction' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    // Open Edit Wallet modal
    fireEvent.click(screen.getByRole('button', { name: /Edit Wallet/i }));
    expect(
      screen.getByRole('dialog', { name: 'Wallet & Safety Buffer' }),
    ).toBeInTheDocument();
  });

  it('renders Recurring rules, due horizon settlement actions, and Settings modal Backup/Demo controls', () => {
    const demo = buildDemoSnapshot('2026-12-24');

    render(
      <>
        <SettingsView
          today="2026-12-24"
          horizonEndDate="2027-01-06"
          recurringRules={demo.recurringRules}
        />
        <AppSettingsModal
          isOpen={true}
          onClose={vi.fn()}
          today="2026-12-24"
          recurringRules={demo.recurringRules}
          theme="light"
          onSetTheme={vi.fn()}
          hasExistingData={true}
        />
      </>,
    );

    expect(screen.getAllByText('Apartment Rent & Utilities').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('button', { name: 'Mark Paid' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: 'Mark Received' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export \.json Backup/i })).toBeInTheDocument();

    // Clicking Load Demo Mode when data exists asks for confirmation first (US-09)
    fireEvent.click(screen.getByRole('button', { name: /Load Demo Mode/i }));
    expect(
      screen.getByRole('dialog', { name: 'Load Demo Mode Dataset?' }),
    ).toBeInTheDocument();
  });
});
