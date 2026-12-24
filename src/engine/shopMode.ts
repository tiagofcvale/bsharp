import type { ISODateString } from '@/domain/dates';
import type {
  Basket,
  PlannedItem,
  RecurringRule,
  RiskLevel,
  ShopCartItem,
  ShopSession,
  WalletSettings,
} from '@/domain/models';
import { assertIntegerCents, multiplyCents, type Cents } from '@/domain/money';
import { computeForecast, type ForecastResult } from './forecast';

export type ShopAlertReason =
  | 'near-trip-limit'
  | 'exceeded-trip-limit'
  | 'wallet-below-safety-buffer'
  | 'negative-wallet-balance'
  | 'horizon-below-safety-buffer'
  | 'negative-horizon-trough';

export interface EvaluateShopModeInput {
  wallet: WalletSettings;
  session: Pick<ShopSession, 'linkedBasketId' | 'tripLimitCents' | 'items'>;
  startDate: ISODateString;
  endDate: ISODateString;
  recurringRules: readonly RecurringRule[];
  baskets: readonly Basket[];
  plannedItems: readonly PlannedItem[];
}

export interface ShopModeEvaluation {
  cartTotalCents: Cents;
  itemCount: number;
  postPurchaseBalanceCents: Cents;
  tripLimitCents?: Cents;
  remainingTripLimitCents?: Cents;
  tripLimitPercent?: number;
  forecast: ForecastResult;
  alertLevel: RiskLevel;
  alertReasons: ShopAlertReason[];
}

const RISK_SEVERITY: Record<RiskLevel, number> = {
  safe: 0,
  warning: 1,
  critical: 2,
};

export function calculateShopCartTotalCents(items: readonly ShopCartItem[]): Cents {
  let total = 0;
  for (const item of items) {
    total += multiplyCents(item.unitPriceCents, item.quantity);
  }
  return assertIntegerCents(total, 'shopCartTotalCents');
}

/**
 * Returns `true` when adding/updating an item escalates the Shop Mode alert severity
 * (`safe -> warning`, `safe -> critical`, or `warning -> critical`), used to trigger
 * tactile "Buzz" feedback (`navigator.vibrate`) per DESIGN.md & US-08.
 */
export function shouldTriggerBuzzAlert(
  previousLevel: RiskLevel,
  nextLevel: RiskLevel,
): boolean {
  return RISK_SEVERITY[nextLevel] > RISK_SEVERITY[previousLevel];
}

/**
 * Evaluates live in-store cart totals, post-purchase wallet balance, updated horizon
 * forecast (excluding any linked planned basket to prevent double-counting), and
 * threshold alerts (US-08).
 */
export function evaluateShopMode(input: EvaluateShopModeInput): ShopModeEvaluation {
  const {
    wallet,
    session,
    startDate,
    endDate,
    recurringRules,
    baskets,
    plannedItems,
  } = input;

  assertIntegerCents(wallet.currentBalanceCents, 'wallet.currentBalanceCents');
  assertIntegerCents(wallet.safetyBufferCents, 'wallet.safetyBufferCents');

  const cartTotalCents = calculateShopCartTotalCents(session.items);
  const itemCount = session.items.reduce((sum, item) => sum + item.quantity, 0);
  const postPurchaseBalanceCents = assertIntegerCents(
    wallet.currentBalanceCents - cartTotalCents,
    'postPurchaseBalanceCents',
  );

  const excludedBasketIds = session.linkedBasketId
    ? new Set<string>([session.linkedBasketId])
    : undefined;

  const forecast = computeForecast({
    currentBalanceCents: postPurchaseBalanceCents,
    safetyBufferCents: wallet.safetyBufferCents,
    startDate,
    endDate,
    recurringRules,
    baskets,
    plannedItems,
    excludedBasketIds,
  });

  const alertReasons: ShopAlertReason[] = [];
  let hasCritical = false;
  let hasWarning = false;

  const tripLimitCents = session.tripLimitCents;
  let remainingTripLimitCents: Cents | undefined;
  let tripLimitPercent: number | undefined;

  if (tripLimitCents !== undefined) {
    assertIntegerCents(tripLimitCents, 'session.tripLimitCents');
    remainingTripLimitCents = tripLimitCents - cartTotalCents;

    if (tripLimitCents > 0) {
      tripLimitPercent = Math.round((cartTotalCents / tripLimitCents) * 1000) / 10;

      if (cartTotalCents > tripLimitCents) {
        alertReasons.push('exceeded-trip-limit');
        hasCritical = true;
      } else if (cartTotalCents * 100 >= tripLimitCents * 85) {
        // Exact integer math for >= 85% warning threshold (US-08)
        alertReasons.push('near-trip-limit');
        hasWarning = true;
      }
    } else if (cartTotalCents > 0) {
      alertReasons.push('exceeded-trip-limit');
      hasCritical = true;
    }
  }

  if (postPurchaseBalanceCents < 0) {
    alertReasons.push('negative-wallet-balance');
    hasCritical = true;
  } else if (postPurchaseBalanceCents < wallet.safetyBufferCents) {
    alertReasons.push('wallet-below-safety-buffer');
    hasWarning = true;
  }

  if (forecast.lowestBalanceCents < 0) {
    alertReasons.push('negative-horizon-trough');
    hasCritical = true;
  } else if (forecast.lowestBalanceCents < wallet.safetyBufferCents) {
    alertReasons.push('horizon-below-safety-buffer');
    hasWarning = true;
  }

  const alertLevel: RiskLevel = hasCritical
    ? 'critical'
    : hasWarning
      ? 'warning'
      : 'safe';

  return {
    cartTotalCents,
    itemCount,
    postPurchaseBalanceCents,
    tripLimitCents,
    remainingTripLimitCents,
    tripLimitPercent,
    forecast,
    alertLevel,
    alertReasons,
  };
}
