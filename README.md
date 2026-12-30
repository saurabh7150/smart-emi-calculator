# Bada Finance smart EMI calculator

One codebase for the website, the installable web app and the Android and iOS apps. The web app has no build step: `www/` is what you deploy.

| Path | What it is |
| --- | --- |
| `www/js/config.js` | WhatsApp number, GST on fees, starting rates per loan type |
| `www/js/i18n.js` | All wording, English and Hindi |
| `www/js/engine.js` | Loan maths, no dependencies |
| `www/js/app.js`, `charts.js`, `format.js` | Screens, charts, number formats |
| `tests/` | `npm test` (maths), `npm run test:ui` (browser; run `npx playwright install chromium` once) |
| `android/`, `ios/` | Capacitor projects that wrap `www/` |

## Run it
`npm start`, then open http://localhost:8080

## Put it on badafinance.com
1. Upload the contents of `www/` to a folder on the site, for example `/emi/`. HTTPS is needed for install and offline use.
2. Check `https://www.badafinance.com/emi/` on a phone.
3. Link to it from the menu. To keep the current page address, add this in a Custom HTML block on that page:
   `<iframe src="/emi/" title="EMI calculator" style="width:100%;height:90vh;border:0"></iframe>`

After changing a file in `www/`, raise the number in `CACHE` in `www/sw.js`.

## Automatic builds
Every push runs **Test and build** (see the Actions tab): loan maths tests, browser tests, an Android build, and a check that the app opens on an Android emulator. When a push to `main` passes, it also updates the test app: https://github.com/saurabh7150/smart-emi-calculator/releases/download/test-build/smart-emi-test.apk

The website is hosted on Vercel, which publishes `www/` on every push to `main`. `vercel.json` holds the settings, so importing the repository needs none.

The test app has its own id (`com.badafinance.smartemi.test`). Each build has a new temporary signature, so remove the old test app before installing a newer one.

### Store release
1. Make a signing key once, and keep the file and passwords somewhere safe and private. Never commit them.
   `keytool -genkeypair -v -keystore release.jks -alias smartemi -keyalg RSA -keysize 2048 -validity 10000`
2. In the repository, open Settings > Secrets and variables > Actions and add `ANDROID_KEYSTORE_BASE64` (output of `base64 -w0 release.jks`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`smartemi`) and `ANDROID_KEY_PASSWORD`.
3. Raise `version` in `package.json` (Google Play refuses a version it has already seen), then push a matching tag such as `v1.0.1`. The signed APK and the AAB for Google Play appear under Releases.

## Android and iOS on your own computer
1. `npm install`, then `npm run sync` after any change in `www/`.
2. Android: install Android Studio, `npm run android`, then Build > Generate Signed Bundle.
3. iOS: on a Mac with Xcode, `npm run ios`, choose your team, then Product > Archive.

The app id is `com.badafinance.smartemi`. It cannot be changed after the first store release.

## Privacy
The policy people see is `www/privacy.html`. Keep it, this section and the Google Play data safety form in step.

Inputs and saved loans stay in the browser's local storage. The app sends nothing to a server. On the website, numbers leave the device only when the user taps WhatsApp and sends the message. The Android and iOS apps leave that button out unless `WHATSAPP_IN_APP` in `www/js/config.js` is `true`.
