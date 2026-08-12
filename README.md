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

## Play Store (Trusted Web Activity)

This app is Play Store-ready in architecture, but Android signing and a public HTTPS domain belong to the publisher. Follow [the TWA handoff guide](playstore/README.md) after hosting the app. Replace every `YOUR_DOMAIN` and package ID placeholder before running Bubblewrap.

Do not publish `assetlinks.json` until you have generated the Android signing certificate fingerprint; it establishes the association between your domain and your Android app.
