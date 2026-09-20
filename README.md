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

### SEO build (important)

Every tool has its own real URL (for example `/merge-pdf`, `/split-pdf`, `/pdf-to-word`).
Those pages are statically prerendered so search engines see full HTML without running
JavaScript. Use the SEO build command for any public deployment:

```bash
npm run build:seo
```

This runs the normal build, then prerenders all routes with Playwright and generates
`robots.txt`, `sitemap.xml`, `404.html` and `og-image.png`. The first run needs a browser:

```bash
npx playwright install chromium
```

If the site is hosted on Cloudflare Pages, keep the build command as `npm run build:seo` and
disable any dashboard "Single Page Application" fallback so unknown URLs return the real
`404.html` instead of a `200` copy of the home page.

## Policies

Public policy pages (also used for payment-provider and Play Console review):

- Terms: https://slicepdf.site/terms
- Privacy: https://slicepdf.site/privacy
- Refunds: https://slicepdf.site/refund
- Cancellation: https://slicepdf.site/cancellation
- Support: https://slicepdf.site/support

The content lives in `src/seo/legal.json` and is prerendered like every other route.

## Play Store (Capacitor Android app)

This project ships a real Capacitor 8 Android app in `android/`. The web bundle is embedded locally, so no Trusted Web Activity (TWA), no `assetlinks.json`, and no public HTTPS domain are required for the Android build itself.

**Privacy policy URL for Play Console:** `https://slicepdf.site/privacy`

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
