// The stand-in overlay: a countdown card where a real ad would play.
// Used on the open web build and in local development.

import type { AdProvider } from './types';
import { showAd } from '../kiln/screens';

export const standin: AdProvider = {
  note: 'Ads in this build are stand-ins. No ad network is connected.',
  async init() { /* nothing to set up */ },
  reward: () => new Promise((done) => showAd('reward', () => done('rewarded'))),
  break: () => new Promise((done) => showAd('break', () => done())),
  rewardOffered: () => true,
  privacyOptionsRequired: () => false,
  async showPrivacyOptions() { /* none */ },
  gameplay() { /* none */ },
  loaded() { /* none */ },
  happytime() { /* none */ },
};
