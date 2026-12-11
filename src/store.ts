// The one purchase: Remove ads ($2.99, set in Play Console). Android only.
// It turns off the between-orders ads. The rewarded ad that stokes a cold
// kiln stays, because the player chooses to watch that one.

import { TARGET } from './ads';

/** The product id to create in Play Console as a one-time product. */
export const REMOVE_ADS = 'remove_ads';

export type BuyResult = 'bought' | 'pending' | 'failed';

export interface Store {
  /** The price string from Play, in the player's currency, or null if unknown. */
  price(): Promise<string | null>;
  buy(): Promise<BuyResult>;
  /** Asks Play what this account owns. True when Remove ads is owned. */
  restore(): Promise<boolean>;
}

const owned = (s?: string) => s === 'PURCHASED' || s === '1';

export async function loadStore(): Promise<Store | null> {
  if (TARGET !== 'android') return null;
  try {
    const { NativePurchases, PURCHASE_TYPE } = await import('@capgo/native-purchases');
    const { isBillingSupported } = await NativePurchases.isBillingSupported();
    if (!isBillingSupported) return null;
    return {
      async price() {
        try {
          const { product } = await NativePurchases.getProduct({ productIdentifier: REMOVE_ADS, productType: PURCHASE_TYPE.INAPP });
          return product.priceString || null;
        } catch { return null; }
      },
      async buy() {
        try {
          const t = await NativePurchases.purchaseProduct({ productIdentifier: REMOVE_ADS, productType: PURCHASE_TYPE.INAPP, quantity: 1 });
          if (t.purchaseState && !owned(t.purchaseState)) return 'pending';
          return 'bought';
        } catch { return 'failed'; }
      },
      async restore() {
        try {
          await NativePurchases.restorePurchases();
          const { purchases } = await NativePurchases.getPurchases({ productType: PURCHASE_TYPE.INAPP });
          return purchases.some((p) => p.productIdentifier === REMOVE_ADS && owned(p.purchaseState));
        } catch { return false; }
      },
    };
  } catch { return null; }
}
