# Android / Play Store handoff

This app is built as a real **Capacitor 8** Android app (not a Trusted Web Activity). The web bundle in `dist/` is embedded into the APK/AAB, so no hosted domain or `assetlinks.json` is required for the Android build itself.

## Prerequisites

- A Google Play Console developer account
- Java 17+ and Android SDK tooling
- A release keystore (`.jks` or `.keystore`)

## Build the Android app

1. Build the web bundle:

   ```bash
   npm ci
   npm run build
   ```

2. Sync Capacitor assets:

   ```bash
   npx cap sync android
   ```

3. Create `android/app/keystore.properties` from your release keystore:

    ```properties
    storeFile=my-release-key.keystore
    storePassword=your-store-password
    keyAlias=your-key-alias
    keyPassword=your-key-password
    ```

    Place the keystore file in `android/app/` (it is gitignored). The `release` build type reads this file automatically.

4. Produce a release bundle:

   ```bash
   cd android
   ./gradlew bundleRelease
   ```

5. Upload the `.aab` to Play Console’s internal-testing track first. Test PDF selection, offline app launch, downloads/share, camera/scanner, and the Android back button before submitting to production.

## Required Play Console assets

- App icon: 512×512 PNG
- Feature graphic: 1024×500 PNG
- At least two phone screenshots (PNG/JPG)
- Privacy policy URL. State that files are processed locally and are not uploaded.

`public/icon-512.svg` is the source logo; export it to a 512×512 PNG for Play Console.
