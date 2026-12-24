import { fireEvent, render, screen } from '@testing-library/react';
import { buildDemoSnapshot } from '@/db/demoData';
import type { ShopSession } from '@/domain/models';
import { ShopModeView } from './ShopModeView';

describe('ShopModeView (Phase 8 — US-08)', () => {
  it('renders Sticky Financial HUD, triggers Buzz warning at >=85% trip limit, and opens Checkout', () => {
    const demo = buildDemoSnapshot('2026-12-24');
    const activeSession: ShopSession = {
      id: 'active',
      status: 'active',
      linkedBasketId: 'demo-basket-weekend',
      tripLimitCents: 3000, // €30.00 limit
      items: [
        {
          id: 'cart-1',
          name: 'Extra Virgin Olive Oil 75cl',
          barcode: '5601009988776',
          quantity: 2,
          unitPriceCents: 1300, // €26.00 = 86.7% of €30.00 limit -> Buzz Zone warning!
          addedAt: '2026-12-24T12:00:00Z',
        },
      ],
      startedAt: '2026-12-24T12:00:00Z',
      updatedAt: '2026-12-24T12:00:00Z',
    };

    render(
      <ShopModeView
        today="2026-12-24"
        horizonEndDate="2027-01-06"
        wallet={demo.wallet}
        session={activeSession}
        recurringRules={demo.recurringRules}
        baskets={demo.baskets}
        plannedItems={demo.plannedItems}
        catalogItems={demo.catalogItems}
        theme="light"
        onToggleTheme={vi.fn()}
        onMinimize={vi.fn()}
      />,
    );

    expect(screen.getByText('Live Shop Mode')).toBeInTheDocument();
    expect(screen.getByText('Buzz Zone')).toBeInTheDocument();
    expect(
      screen.getByText(/Approaching Trip Limit \(>= 85% used\)/i),
    ).toBeInTheDocument();
    // €645.00 wallet - €26.00 cart = €619.00 Wallet Left
    expect(screen.getByText('€619.00')).toBeInTheDocument();

    // Open Checkout modal
    fireEvent.click(screen.getByRole('button', { name: /Checkout/i }));
    expect(
      screen.getByRole('dialog', { name: 'Finish Shopping Session' }),
    ).toBeInTheDocument();
  });

  it('triggers navigator.vibrate haptic Buzz pulse when cart escalates from safe to critical', () => {
    const vibrateSpy = vi.fn();
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: vibrateSpy,
    });

    const demo = buildDemoSnapshot('2026-12-24');
    const safeSession: ShopSession = {
      id: 'active',
      status: 'active',
      tripLimitCents: 2000,
      items: [
        {
          id: 'cart-1',
          name: 'Milk',
          quantity: 1,
          unitPriceCents: 100,
          addedAt: '2026-12-24T12:00:00Z',
        },
      ],
      startedAt: '2026-12-24T12:00:00Z',
      updatedAt: '2026-12-24T12:00:00Z',
    };

    const { rerender } = render(
      <ShopModeView
        today="2026-12-24"
        horizonEndDate="2027-01-06"
        wallet={demo.wallet}
        session={safeSession}
        recurringRules={demo.recurringRules}
        baskets={demo.baskets}
        plannedItems={demo.plannedItems}
        catalogItems={demo.catalogItems}
        theme="light"
        onToggleTheme={vi.fn()}
        onMinimize={vi.fn()}
      />,
    );

    expect(vibrateSpy).not.toHaveBeenCalled();

    // Escalate cart beyond the €20.00 Trip Limit -> Sting Alert + haptic vibration!
    const criticalSession: ShopSession = {
      ...safeSession,
      items: [
        {
          id: 'cart-1',
          name: 'Steak',
          quantity: 1,
          unitPriceCents: 2500,
          addedAt: '2026-12-24T12:01:00Z',
        },
      ],
    };

    rerender(
      <ShopModeView
        today="2026-12-24"
        horizonEndDate="2027-01-06"
        wallet={demo.wallet}
        session={criticalSession}
        recurringRules={demo.recurringRules}
        baskets={demo.baskets}
        plannedItems={demo.plannedItems}
        catalogItems={demo.catalogItems}
        theme="light"
        onToggleTheme={vi.fn()}
        onMinimize={vi.fn()}
      />,
    );

    expect(screen.getByText('Sting Alert')).toBeInTheDocument();
    expect(vibrateSpy).toHaveBeenCalledWith([60, 40, 60]);
  });
});
