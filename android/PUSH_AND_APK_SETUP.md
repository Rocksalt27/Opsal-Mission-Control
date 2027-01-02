# Android APK + Push Setup (Day One)

Goal: one signed APK, built from the shared React app with **Capacitor**, installed on Bruce's and Summer's Pixel phones, receiving native push through **Firebase Cloud Messaging (FCM)**. Sideloaded apps can use FCM; no Play Store listing is needed.

> Phase 1 adds `capacitor.config.ts`, package scripts, and frontend push registration. The same web build is what gets wrapped for both Pixels. Deep links use `opsalfamily://`.

## 1. Prerequisites

- Node.js 22+ and npm
- Android Studio (or command-line SDK) with JDK 21
- A Google account for the Firebase project
- Both Pixels on a recent Android version with Google Play services

## 2. Create the Android project from the web app

```bash
npm install
npm install @capacitor/core @capacitor/android @capacitor/push-notifications @capacitor/app @capacitor/haptics
npm install -D @capacitor/cli
npm run build                      # produces the web bundle
npx cap add android
npx cap sync android
```

`capacitor.config.ts` (planned):

```ts
import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.opsal.familyapp",
  appName: "Opsal Family",
  webDir: "dist",
  android: { allowMixedContent: false },
};
export default config;
```

## 3. Firebase / FCM setup

1. In the Firebase console, create a project (e.g., "Opsal Family App").
2. Add an **Android app** with package name `com.opsal.familyapp`.
3. Download `google-services.json` and place it in `android/app/`. (Not a server secret, but keep it out of public repos.)
4. Confirm the Google services Gradle plugin is applied (Capacitor's Android template wires this when the file is present).
5. For the **backend sender**, create a service account key for FCM HTTP v1 and store it only in the backend's secret store. Never bundle it in the APK.

## 4. App-side push registration (planned code outline)

1. On Android 13+, request the `POST_NOTIFICATIONS` runtime permission.
2. Create the five channels from `shared/notifications.ts`: `urgent`, `approvals`, `morning_brief`, `bot_updates`, `gentle_nudge`.
3. Call `PushNotifications.register()`; on the `registration` event, send the token to `POST /devices` with the signed-in owner.
4. Handle `pushNotificationReceived` (foreground) and `pushNotificationActionPerformed` (tap) and route the `deepLink` to the right slot, brief, or approval.
5. Register the `opsalfamily://` scheme in `AndroidManifest.xml` via an intent filter so taps and links open the app.
6. On token refresh, call `PATCH /devices/{deviceId}`. On sign-out, `DELETE /devices/{deviceId}`.

## 5. Create a signing key (once, keep safe)

```bash
keytool -genkeypair -v -keystore opsal-family-release.keystore \
  -alias opsal-family -keyalg RSA -keysize 2048 -validity 10000
```

Store the keystore and its passwords somewhere safe and backed up (for example, a password manager). **Every future update must be signed with the same key**, or Android will refuse to install it over the existing app.

Reference it from `android/key.properties` (git-ignored) and the release `signingConfig` in `android/app/build.gradle`.

## 6. Build the signed APK

```bash
npm run build
npx cap sync android
cd android
./gradlew assembleRelease
# output: android/app/build/outputs/apk/release/app-release.apk
```

Bump `versionCode` in `android/app/build.gradle` for every release so phones accept the update.

## 7. Sideload onto each Pixel

**Option A — from the phone**
1. Copy `app-release.apk` to the phone (USB cable, Google Drive, or Nearby Share).
2. Open the file in the Files app.
3. When prompted, allow **"Install unknown apps"** for that Files/Drive app.
4. Tap **Install**. If Google Play Protect asks, review and choose to install (it may warn because the app is not from the Play Store).

**Option B — via USB (adb)**
```bash
adb devices          # accept the USB debugging prompt on the phone
adb install -r app-release.apk
```

Repeat for the second Pixel. Updates later: install the new APK the same way (`adb install -r`), same signing key.

## 8. First-run checks on each phone

1. Open **Opsal Family**, sign in as Bruce or Summer (each with their own identity).
2. Allow notifications.
3. In Android Settings → Apps → Opsal Family → Notifications, confirm the five channels exist.
4. From the app or API, call `POST /notifications/test`; a push should arrive.
5. Tap the push; it should open the linked module slot.
6. Turn on Battery → **Unrestricted** for the app if pushes arrive late (Pixel battery optimization can delay background delivery).
7. Set quiet hours per person in the app.

## 9. Backend sending (FCM HTTP v1)

- Endpoint: `POST https://fcm.googleapis.com/v1/projects/<project-id>/messages:send` with an OAuth token from the service account.
- Send **data** messages containing the serialized `PushPayload` so the app renders with the right channel.
- Set `android.priority` to `high` for `urgent` and `approvals`, `normal` otherwise; set `collapse_key` from `collapseKey`; set `ttl` from `expiresAt`.
- If FCM returns `UNREGISTERED`, mark the device token invalid and stop sending to it.

## 10. Troubleshooting

| Symptom | Check |
|---|---|
| "App not installed" | Signed with a different key than the installed version, or lower `versionCode` |
| No push token | `google-services.json` missing or package name mismatch; run `npx cap sync android` |
| Push arrives but silent | Channel importance set low on the device, or quiet hours holding it |
| Push delayed | Battery optimization; set app to Unrestricted |
| Tap opens app but not the slot | Deep link scheme not registered or payload missing `deepLink` |
