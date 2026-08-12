# Android / Play Store handoff

## Prerequisites

- A deployed HTTPS URL such as `https://pdf.example.com`
- A Google Play Console developer account
- Java 17+ and Android SDK tooling
- Bubblewrap: `npm install --global @bubblewrap/cli`

## Build the Android wrapper

1. Deploy this PWA and verify it is installable in Android Chrome.
2. Update `twa-manifest.json` with the real hostname and an unused Android application ID.
3. In this directory, run:

   ```bash
   bubblewrap init --manifest=https://YOUR_DOMAIN/manifest.webmanifest
   bubblewrap build
   ```

4. Bubblewrap creates a signed Android App Bundle (`.aab`) after you configure a keystore. Keep that keystore and its passwords private and backed up.
5. Copy the SHA-256 fingerprint Bubblewrap prints into `assetlinks.json`, then publish it at:

   ```text
   https://YOUR_DOMAIN/.well-known/assetlinks.json
   ```

6. Upload the `.aab` to Play Console’s internal-testing track first. Test PDF selection, offline app launch, downloads, and the Android back button before submitting to production.

## Required Play Console assets

- App icon: 512×512 PNG
- Feature graphic: 1024×500 PNG
- At least two phone screenshots (PNG/JPG)
- Privacy policy URL. State that files are processed locally and are not uploaded.

`public/icon-512.svg` is the source logo; export it to a 512×512 PNG for Play Console.
