# Slice PDF

Slice PDF is a privacy-first PDF splitting PWA. Files are processed entirely in the browser; no PDF is uploaded to an application server.

## Run locally

```bash
npm install
npm run dev
```

Use `npm run check` before deployment. The production output is created in `dist/` with `npm run build`.

## Included functionality

- Upload multiple PDFs and switch between them
- Render pages locally with PDF.js
- Add or remove split points; split at a fixed interval
- Create PDF outputs locally with PDF-lib
- Download individual results or a ZIP archive
- Installable PWA with offline static-asset caching

## Web deployment

Deploy the `dist/` directory to any HTTPS static host, such as Cloudflare Pages, Netlify, Vercel, or GitHub Pages. Confirm that the deployed origin serves `/manifest.webmanifest` and `/sw.js` over HTTPS.

## Play Store (Capacitor Android app)

This project ships a real Capacitor 8 Android app in `android/`. The web bundle is embedded locally, so no Trusted Web Activity (TWA), no `assetlinks.json`, and no public HTTPS domain are required for the Android build itself.

To prepare a release:

```bash
npm run build
npx cap sync android
npx cap copy android   # if needed
```

Then open `android/` in Android Studio or run:

```bash
cd android
./gradlew assembleRelease   # signed APK, requires keystore setup
./gradlew bundleRelease     # signed AAB for Play Console
```

A release keystore must be configured before Play Console upload. Create `android/app/keystore.properties` with your keystore path and credentials (see `playstore/README.md` for details). Keep keystore passwords private and backed up.
