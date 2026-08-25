# Privacy Policy for Slice PDF Studio

**Effective date:** August 17, 2026

**App:** Slice PDF Studio  
**Package ID:** `com.pdfsplitter.app`  
**Publisher:** [Your Name or Company]  
**Contact:** [your-email@example.com]

---

## 1. Overview

Slice PDF Studio is a privacy-first PDF toolkit. It runs entirely on your device. We do not operate a backend server for PDF processing, and we do not ask you to create an account.

This Privacy Policy explains what information the app handles, how it is used, and what choices you have.

---

## 2. Information We Do Not Collect

Slice PDF Studio itself does **not** collect, transmit, store, or share:

- The PDFs, images, or documents you open, edit, convert, compress, merge, split, sign, scan, or OCR.
- The text you extract or annotate.
- Your name, email address, phone number, or any other personal identifiers.
- Your device identifiers, advertising IDs, or precise location.
- Analytics, crash logs, or usage statistics sent to remote servers.

Core file processing happens locally on your device using the app’s bundled WebView and JavaScript libraries.

### Third-party SDK

The document-scanning feature uses **Google Play Services ML Kit Document Scanner** (`com.google.android.gms:play-services-mlkit-document-scanner`). This SDK is provided by Google and runs on your device. It may rely on Google Play Services infrastructure and is subject to [Google’s Privacy Policy](https://policies.google.com/privacy). We do not send your scans to our own servers.

---

## 3. Local Processing

When you use Slice PDF Studio, your files are processed entirely on your phone or tablet:

- **PDF operations** (merge, split, compress, convert, edit, sign, organize, crop, repair, metadata) are performed locally using libraries such as `pdf-lib`, `pdfjs-dist`, `mammoth`, `xlsx`, `docx`, `pptxgenjs`, and `tesseract.js`.
- **OCR (text recognition)** runs locally using bundled language models. No image or text is sent to any recognition server.
- **Output files** are saved to your device through the Android share sheet or system file picker. The app does not upload them anywhere.

The app does not use cloud processing services.

---

## 4. Permissions

The app requests only the minimum permissions required to function:

| Permission | Purpose |
|---|---|
| **Camera** | Used only when you choose to scan a document. Camera frames are processed locally and are not uploaded. |
| **Internet** | Used only to load the initial web assets in the Capacitor WebView. No personal data is transmitted. |

The app does **not** request broad storage, contacts, location, microphone, or phone permissions.

On Android 13+, the app does not request `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`, `READ_EXTERNAL_STORAGE`, or `WRITE_EXTERNAL_STORAGE`. Files are imported through the system file picker or shared into the app, and outputs are produced through the system share sheet.

---

## 5. Fonts and Third-Party Resources

Slice PDF Studio uses self-hosted fonts (Inter, Space Grotesk, JetBrains Mono) bundled with the app. It does **not** load fonts, scripts, or other resources from Google or other third-party servers at runtime.

---

## 6. Data Retention

Because no personal data is collected or transmitted, we have no data to retain. Temporary working files may be stored in the app’s private cache directory while you use a feature and are removed by the system over time. You can also clear the app’s storage at any time via Android Settings.

---

## 7. Children’s Privacy

Slice PDF Studio is not directed at children under the age of 13. We do not knowingly collect personal information from children. If you believe a child has provided personal information, please contact us and we will assist with deletion.

---

## 8. Security

All PDF processing and storage happens within the app’s sandbox on your device. Output files are shared through Android’s standard share sheet, which means the destination app (email, cloud storage, messaging) handles the file according to its own privacy policy.

---

## 9. Your Rights

Because the app processes everything locally and does not collect personal data, there is no remote account data to access, correct, or delete. You maintain full control over your files on your device.

---

## 10. Changes to This Policy

We may update this Privacy Policy from time to time. Changes will be posted to this page with a revised effective date. Continued use of the app after changes means you accept the updated policy.

---

## 11. Contact Us

If you have questions or concerns about this Privacy Policy or the app’s privacy practices, contact us at:

**Email:** [your-email@example.com]  
**Website:** [https://your-github-username.github.io/your-repo-name]

---

*Slice PDF Studio — your files stay on your device.*
