// Picks the ad provider for this build. VITE builds with --mode android or
// --mode crazygames; anything else gets the stand-in overlay. Each provider
// sits in its own chunk, so the web build carries no AdMob or portal code.

import type { AdProvider } from './types';
import { standin } from './standin';

export type { AdProvider, RewardResult } from './types';

export const TARGET: 'android' | 'crazygames' | 'web' =
  import.meta.env.MODE === 'android' ? 'android' : import.meta.env.MODE === 'crazygames' ? 'crazygames' : 'web';

export async function loadAds(): Promise<AdProvider> {
  try {
    if (TARGET === 'android') return (await import('./admob')).admob;
    if (TARGET === 'crazygames') return (await import('./crazygames')).crazygames;
  } catch { /* fall back to the stand-in */ }
  return standin;
}
