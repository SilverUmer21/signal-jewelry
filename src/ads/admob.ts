// AdMob in the Android app, through @capacitor-community/admob.
//
// Order of things, as Google asks: the consent form (UMP) first, then the SDK,
// then ads. Ad unit ids come from the build environment; without them the
// build uses Google's public test units, so a test build can never earn or
// get the account flagged.

import {
  AdMob, AdmobConsentStatus, InterstitialAdPluginEvents, MaxAdContentRating, RewardAdPluginEvents,
} from '@capacitor-community/admob';
import type { PluginListenerHandle } from '@capacitor/core';
import type { AdHooks, AdProvider, RewardResult } from './types';

const TEST_REWARD = 'ca-app-pub-3940256099942544/5224354917';
const TEST_BREAK = 'ca-app-pub-3940256099942544/1033173712';
const REWARD_ID: string = import.meta.env.VITE_ADMOB_REWARD_ID || TEST_REWARD;
const BREAK_ID: string = import.meta.env.VITE_ADMOB_BREAK_ID || TEST_BREAK;
const TESTING = REWARD_ID === TEST_REWARD || BREAK_ID === TEST_BREAK;

let hooks: AdHooks = { adStart() {}, adEnd() {} };
let ok = false;
let privacyRequired = false;

let rewardReady = false, breakReady = false;
let rewardLoading: Promise<boolean> | null = null;
let breakLoading: Promise<boolean> | null = null;

const wait = (ms: number) => new Promise<false>((r) => setTimeout(() => r(false), ms));

function loadReward(): Promise<boolean> {
  if (rewardReady) return Promise.resolve(true);
  rewardLoading ??= AdMob.prepareRewardVideoAd({ adId: REWARD_ID, isTesting: TESTING })
    .then(() => (rewardReady = true), () => false)
    .finally(() => { rewardLoading = null; });
  return rewardLoading;
}

function loadBreak(): Promise<boolean> {
  if (breakReady) return Promise.resolve(true);
  breakLoading ??= AdMob.prepareInterstitial({ adId: BREAK_ID, isTesting: TESTING })
    .then(() => (breakReady = true), () => false)
    .finally(() => { breakLoading = null; });
  return breakLoading;
}

const drop = (hs: PluginListenerHandle[]) => hs.forEach((h) => void h.remove());

export const admob: AdProvider = {
  note: TESTING ? 'Test ads from Google. This build earns nothing.' : 'Ads by Google AdMob.',

  async init(h) {
    hooks = h;
    try {
      let info = await AdMob.requestConsentInfo();
      if (info.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) info = await AdMob.showConsentForm();
      privacyRequired = info.privacyOptionsRequirementStatus === 'REQUIRED';
      if (!info.canRequestAds) return;
      // The game is for players 13 and over, so ads are capped below Teen.
      await AdMob.initialize({ maxAdContentRating: MaxAdContentRating.ParentalGuidance });
      ok = true;
      void loadReward();
      void loadBreak();
    } catch { /* no ads this session; the game plays on */ }
  },

  async reward(): Promise<RewardResult> {
    if (!ok) return 'unavailable';
    const ready = await Promise.race([loadReward(), wait(8000)]);
    if (!ready) return 'unavailable';
    rewardReady = false;
    let earned = false, shown = false;
    const hs: PluginListenerHandle[] = [];
    try {
      await new Promise<void>((done) => {
        void (async () => {
          hs.push(await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => { earned = true; }));
          hs.push(await AdMob.addListener(RewardAdPluginEvents.Showed, () => { shown = true; hooks.adStart(); }));
          hs.push(await AdMob.addListener(RewardAdPluginEvents.Dismissed, () => done()));
          hs.push(await AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => done()));
          AdMob.showRewardVideoAd().catch(() => done());
        })();
      });
    } finally {
      drop(hs);
      if (shown) hooks.adEnd();
      void loadReward();
    }
    if (earned) return 'rewarded';
    return shown ? 'skipped' : 'unavailable';
  },

  async break() {
    if (!ok) return;
    if (!breakReady) { void loadBreak(); return; }   // never make the player wait for one
    breakReady = false;
    let shown = false;
    const hs: PluginListenerHandle[] = [];
    try {
      await new Promise<void>((done) => {
        void (async () => {
          hs.push(await AdMob.addListener(InterstitialAdPluginEvents.Showed, () => { shown = true; hooks.adStart(); }));
          hs.push(await AdMob.addListener(InterstitialAdPluginEvents.Dismissed, () => done()));
          hs.push(await AdMob.addListener(InterstitialAdPluginEvents.FailedToShow, () => done()));
          AdMob.showInterstitial().catch(() => done());
        })();
      });
    } finally {
      drop(hs);
      if (shown) hooks.adEnd();
      void loadBreak();
    }
  },

  rewardOffered: () => true,
  privacyOptionsRequired: () => privacyRequired,
  async showPrivacyOptions() {
    try {
      await AdMob.showPrivacyOptionsForm();
      const info = await AdMob.requestConsentInfo();
      privacyRequired = info.privacyOptionsRequirementStatus === 'REQUIRED';
    } catch { /* form unavailable */ }
  },
  gameplay() { /* nothing to report */ },
  loaded() { /* nothing to report */ },
  happytime() { /* nothing to report */ },
};
