import type { CapacitorConfig } from '@capacitor/cli';

// The Android app. Web files come from `npm run build:android` (dist-android/).
const config: CapacitorConfig = {
  appId: 'com.truckbuddiesllc.signaljewelry',
  appName: 'Signal Jewelry',
  webDir: 'dist-android',
  backgroundColor: '#101924',
  android: {
    // ads and billing need https; nothing in the game loads plain http
    allowMixedContent: false,
  },
};

export default config;
