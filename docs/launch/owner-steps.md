# What is left for you

The code, the builds and the text are ready on the `soft-launch` branch. These steps need you: each one creates an account, accepts terms, pays, or publishes, so none were done for you.

## Google Play and AdMob (Truck Buddies LLC)

1. **Play Console app.** Create the app as Truck Buddies LLC: name "Signal Jewelry: One-Tap Puzzle", game, free. Use package `com.truckbuddiesllc.signaljewelry` on the first upload; it cannot be changed later.
2. **Payments profile.** Set up the Truck Buddies merchant (payments) profile in Play Console. Play will not let you create the Remove ads product without it.
3. **Remove ads product.** Create a one-time product with id `remove_ads`, price US$2.99. Play only offers in-app products after a build that includes billing has been uploaded, so upload the first internal-testing bundle (step 7) before this. Text is in play-listing.md.
4. **AdMob.** In the Truck Buddies AdMob account, add the Android app (it can be added before it is live, then linked to Play once it is). Make two ad units: a Rewarded unit ("Stoke") and an Interstitial unit ("Between orders"). Then:
   - put the two unit ids in `.env.android` (copy `.env.android.example`);
   - put the AdMob app id in `android/app/src/main/res/values/strings.xml` (`admob_app_id`);
   - in AdMob's Privacy and messaging, create the GDPR consent message for this app (the game shows it on first launch where required).
   Until these are set, every build shows Google's test ads and earns nothing. That is the safe default.
5. **trucksbuddies.com.** When you are ready, publish the page from `privacy-policy.html` (fill in the date and the postal address) and upload `app-ads.txt` to the site root with your AdMob publisher id. Use https://trucksbuddies.com as the developer website on the Play listing, because AdMob looks for app-ads.txt there. Nothing on the site has been touched.
6. **Signing key.** Make an upload key for this app (Android Studio, Generate Signed Bundle, or keytool) and keep it off Git. Then build with `SJ_KEYSTORE`, `SJ_STORE_PASSWORD` and `SJ_KEY_ALIAS` set: `npm run android:aab`. Enroll in Play App Signing on the first upload.
7. **Build on your laptop.** This workspace has no Android SDK, so the app was not compiled here. You need JDK 21, Android SDK platform 37 and Node 24 (the Capacitor 9 command line needs it). Run `npm ci`, then `npm run android:apk` for a test APK and `npm run android:aab` for Play. Replace Capacitor's default launcher icon before release.
8. **App content forms.** Ads: yes. Target audience: 13 and over, not Families. Content rating questionnaire, Data safety (my mapping is in play-listing.md), privacy policy URL from step 5.
9. **Store graphics.** 512 px icon, 1024 x 500 feature graphic, 2 to 8 real phone screenshots.
10. **Test, then release.** Internal testing first, then check Play's pre-launch report: ads load, the consent form shows in an EEA test (AdMob's debug geography), Remove ads buys and restores with a licence tester account, Back works, the save survives a restart. Then the soft launch to all countries.

## CrazyGames

11. **Developer account** on the CrazyGames developer portal (personal or Truck Buddies, your choice).
12. **Submit** `signal-jewelry-crazygames.zip` with the text and covers in crazygames.md. Check the desktop frame first.

## Before any of this goes out

Say yes and I can do the parts that need no account, such as making the store graphics or the icon. Submitting anything stays with you.
