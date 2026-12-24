# Phone apps

There are three apps. All three are built from the website's own code, so a change
to the website reaches the apps the next time they are built.

| App | Who uses it | Website too? | Android id / iPhone bundle id |
|---|---|---|---|
| **Wahh! Zaika** | customers | yes | `com.wahhzaika.customer` |
| **Wahh! Zaika Rider** | riders | **no**, riders work only in the app | `com.wahhzaika.rider` |
| **Wahh! Zaika Partner** | restaurants, admins, owners | yes | `com.wahhzaika.partner` |

Each app only lets in its own people. A customer who opens the Rider app is told to
use the Wahh! Zaika app, and so on. A rider who logs in on the website sees a
"Download the Rider app" page. The owner can let riders use the website again in
**Owner → Settings → Rider app**, for example if the app has a problem.

Why riders use an app: a website stops sharing location when the phone locks. The Rider
app keeps sharing it while the rider is online. On Android a small "You are online"
notification shows the whole time, because Android requires it.

The Partner app does the same with a "Taking orders" notification, so it can ring for a
new order when another app is open or the screen is off. If a phone still stops it, turn off
battery saving for the app in the phone's settings. The ring is `res/raw/order_ring.wav`.

## Test the apps

### Android (any Android phone)

Every push to `main` builds the three Android apps on GitHub and puts them here:

- Customer: https://github.com/AzkMomin/Food-Delivery-App/releases/download/test-apps/Wahh-Zaika.apk
- Rider: https://github.com/AzkMomin/Food-Delivery-App/releases/download/test-apps/Wahh-Zaika-Rider.apk
- Partner: https://github.com/AzkMomin/Food-Delivery-App/releases/download/test-apps/Wahh-Zaika-Partner.apk

The website's **Get the app** page (`/apps`, linked in the footer) shows the same links.

1. Open the link on the phone and download it.
2. Android asks whether to allow your browser to install apps. Allow it. This is
   normal for test apps that are not on Google Play yet.
3. Open the app and log in. The demo accounts work while demo mode is on.

Later builds install over the earlier one. You don't need to uninstall.

You can follow a build in the repository's **Actions** tab ("Phone apps"). It takes
about 10 minutes. To build again without a code change, open that workflow and press
**Run workflow**.

### iPhone (needs a Mac)

Apple only lets apps onto an iPhone through the App Store, TestFlight or Xcode. Until
you have an Apple Developer account, use Xcode with your free Apple ID:

1. On the Mac, install **Xcode** from the App Store and **Node.js 24** from nodejs.org.
2. Get the code: `git clone https://github.com/AzkMomin/Food-Delivery-App.git`, then
   `cd Food-Delivery-App` and `npm install`.
3. `npm run app -- rider ios` builds the Rider app and opens it in Xcode. Use
   `customer` or `partner` for the other two apps.
4. In Xcode: click **App** in the left list, then **Signing & Capabilities**. Under
   **Team**, choose **Add an account** and sign in with your Apple ID, then pick it.
   If Xcode says the bundle id is taken, change it slightly, e.g. `com.wahhzaika.rider.arham`.
5. Connect the iPhone with a cable, unlock it, and choose it at the top of Xcode.
   Press ▶ (Run).
6. The first time, the iPhone says the developer is not trusted. Open **Settings →
   General → VPN & Device Management**, tap your Apple ID and trust it. On iOS 16 and
   later also turn on **Settings → Privacy & Security → Developer Mode**.

With a free Apple ID the app stops opening after 7 days. Run it from Xcode again to
renew it. A paid Apple Developer account ($99 a year) removes this limit and allows
TestFlight, which installs from a link with no cable.

GitHub also compiles the iPhone apps on every push. That build only checks that they
compile; it can't install anything on a phone.

## Publish in the stores

Create these accounts in your own name or your company's, because the apps will
belong to whoever owns them:

- **Google Play Console**: $25 once. https://play.google.com/console
- **Apple Developer Program**: $99 a year. https://developer.apple.com/programs

Then, for each app:

1. Choose the final name and icon. Run `python3 scripts/make-app-icons.py` after
   changing colours in it.
2. Point the apps at your final website in `mobile/app.config.json` (`apiOrigin`).
3. **Android**: in Android Studio (`npm run app -- rider android`) use **Build →
   Generate Signed App Bundle**. Create your own upload key there and keep it safe
   and private. Never commit it; `.gitignore` blocks `.keystore` and `.jks` files.
   Upload the `.aab` file to Play Console.
4. **iPhone**: in Xcode, **Product → Archive**, then **Distribute App → App Store
   Connect**. Test with TestFlight, then submit for review.
5. Both stores ask for a privacy policy link (use `/policies/privacy` on your site),
   screenshots, and why the Rider app needs location in the background. Use: "Riders
   share their location only while online, so customers can track their order and
   nearby orders can be offered. Going offline stops it."
6. Put the store links in **Owner → Settings → Rider app**, and in
   `shared/constants.ts` (`TEST_APK`) for the Get the app page.

Note: `mobile/test-signing.keystore` signs the test APKs only. Its password is public,
like Android's own debug key, so it must never sign a Play Store build.

## For developers

```
npm run app -- all              build all three apps' pages and copy them into their projects
npm run app -- rider android    the same for one app, then open it in Android Studio
npm run app -- partner ios      ... or in Xcode (Mac only)
```

These commands need Node 24 or newer (the Capacitor tools require it).

On a Mac, work on one iPhone app at a time: `npm run app -- <app> ios` points the shared
plugin packages at that app. If Xcode says "Conflicting identity for capacitor-ios" or
can't find a package, close Xcode and run the command again for the app you want.

- The code knows which app it is in from `VITE_APP_KIND` (`src/lib/platform.ts`).
  `src/App.tsx` leaves out the screens an app does not need.
- Apps keep the login token on the phone (`src/lib/session.ts`) and send it as
  `Authorization: Bearer`, with an `X-App-Kind` header naming the app. The website
  keeps using its cookie. The server checks the header in `server/routes/auth.ts`
  (login) and `server/routes/rider.ts` (rider screens). The header is a gate, not a
  lock: a determined person can fake it. The real protections (location checks, roles,
  owner-only sales) are on the server either way.
- Rider location in the app: `src/features/rider/nativeLocation.ts` and `useRider.ts`,
  using `@capacitor-community/background-geolocation`. The website version uses the
  browser's location instead.
- Android projects: `mobile/<app>/android`. iPhone projects: `mobile/<app>/ios`.
  Location permission text is in each app's `ios/App/App/Info.plist`. The Rider app
  also has background location turned on there (`UIBackgroundModes`).
- Builds: `.github/workflows/phone-apps.yml`.
