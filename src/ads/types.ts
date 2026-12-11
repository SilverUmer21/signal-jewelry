// One shape for every place the game can run: the stand-in overlay on the
// open web build, AdMob in the Android app and the CrazyGames SDK on its portal.

/** What happened when the player asked for a rewarded ad. */
export type RewardResult =
  | 'rewarded'      // watched to the end: grant the reward
  | 'free'          // the portal has ads switched off for this game: grant it without an ad
  | 'skipped'       // closed early: no reward
  | 'unavailable';  // nothing to show right now: no reward, say so

export interface AdHooks {
  /** An ad started: stop game audio. */
  adStart(): void;
  /** The ad ended: put game audio back. */
  adEnd(): void;
}

export interface AdProvider {
  /** One line for the settings sheet about where ads come from. */
  readonly note: string;
  init(hooks: AdHooks): Promise<void>;
  /** Plays a rewarded ad. */
  reward(): Promise<RewardResult>;
  /** Plays a between-orders ad when one is ready. Always resolves, ad or not. */
  break(): Promise<void>;
  /** False when this player can't get rewarded ads at all, so the game offers no ad button. */
  rewardOffered(): boolean;
  /** True when the consent rules say the player must be able to reopen their privacy choices. */
  privacyOptionsRequired(): boolean;
  showPrivacyOptions(): Promise<void>;
  /** Portal signals: the player is (or isn't) actively playing. */
  gameplay(on: boolean): void;
  /** Loading finished and the first screen is up. */
  loaded(): void;
  /** A happy moment, such as a first three-star order. */
  happytime(): void;
}
