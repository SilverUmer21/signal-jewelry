// The CrazyGames portal, through their SDK v3. The script tag is added to the
// page only in the crazygames build (see vite.config.ts).
//
// Their rules this follows: only SDK ads; a reward only after adFinished;
// game audio muted only once an ad has started; play carries on after any
// ad error; adblock players are never blocked; and on a Basic Launch, where
// ads are switched off, the game runs as if they were not there.

import type { AdHooks, AdProvider, RewardResult } from './types';

interface AdCallbacks { adStarted(): void; adFinished(): void; adError(e: { code?: string } | undefined): void }
interface CrazySDK {
  init(): Promise<void>;
  environment: 'uninitialized' | 'local' | 'crazygames' | 'disabled';
  ad: { requestAd(type: 'midgame' | 'rewarded', cb: AdCallbacks): void; hasAdblock(): Promise<boolean> };
  game: { gameplayStart(): void; gameplayStop(): void; loadingStart(): void; loadingStop(): void; happytime(): void };
}
declare global { interface Window { CrazyGames?: { SDK: CrazySDK } } }

let hooks: AdHooks = { adStart() {}, adEnd() {} };
let sdk: CrazySDK | null = null;
let adblock = false;
let playing = false;
let ready: Promise<void> = Promise.resolve();

function play(type: 'midgame' | 'rewarded'): Promise<string> {
  return new Promise((done) => {
    let started = false;
    try {
      sdk!.ad.requestAd(type, {
        adStarted: () => { started = true; hooks.adStart(); },
        adFinished: () => { if (started) hooks.adEnd(); done('finished'); },
        adError: (e) => { if (started) hooks.adEnd(); done(e?.code ?? 'other'); },
      });
    } catch { done('other'); }
  });
}

export const crazygames: AdProvider = {
  note: 'Ads by CrazyGames.',

  init(h) {
    hooks = h;
    ready = (async () => {
      const s = window.CrazyGames?.SDK;
      if (!s) return;
      try { await s.init(); } catch { return; }
      if (s.environment === 'disabled' || s.environment === 'uninitialized') return;
      sdk = s;
      try { sdk.game.loadingStart(); } catch { /* fine */ }
      try { adblock = await sdk.ad.hasAdblock(); } catch { adblock = false; }
    })();
    return ready;
  },

  async reward(): Promise<RewardResult> {
    if (!sdk) return 'free';
    const r = await play('rewarded');
    if (r === 'finished') return 'rewarded';
    if (r === 'adsDisabled') return 'free';
    return 'unavailable';
  },

  async break() {
    if (!sdk) return;
    await play('midgame');   // a cooldown or no fill is fine: carry on
  },

  rewardOffered: () => !adblock,
  privacyOptionsRequired: () => false,
  async showPrivacyOptions() { /* the portal handles consent */ },

  gameplay(on) {
    if (!sdk || on === playing) return;
    playing = on;
    try { if (on) sdk.game.gameplayStart(); else sdk.game.gameplayStop(); } catch { /* fine */ }
  },
  loaded() { void ready.then(() => { try { sdk?.game.loadingStop(); } catch { /* fine */ } }); },
  happytime() { try { sdk?.game.happytime(); } catch { /* fine */ } },
};
