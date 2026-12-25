#!/usr/bin/env bash
# Settings that have to live in the generated iOS project rather than in capacitor.config.json.
#
# `ios/` is NOT committed — CI regenerates it with `npx cap add ios` on every run, so anything
# hand-edited in Xcode would be lost. This script is where those edits live instead. Run it after
# `cap add`/`cap sync` and before archiving. Idempotent: safe to run over an existing project.
set -euo pipefail

PLIST="ios/App/App/Info.plist"
PB=/usr/libexec/PlistBuddy
[ -f "$PLIST" ] || { echo "no $PLIST — run 'npx cap add ios' first"; exit 1; }

# Bundle ID comes from capacitor.config.json so there is exactly one source of truth for it.
APP_ID=$(node -p "require('./capacitor.config.json').appId")

# ── ESI deep link ────────────────────────────────────────────────────────────
# The iOS half of the OAuth callback. Android declares this as an intent-filter in its manifest
# (scheme "eveauth-visviva", host "auth-callback"); iOS needs the scheme in CFBundleURLTypes or the
# redirect from login.eveonline.com has nowhere to land and the login silently never completes.
# Must match ESI_NATIVE_CALLBACK_URL in src/esi-config.js AND a Callback URL registered on the
# ESI application itself.
SCHEME=$(node -p "require('fs').readFileSync('src/esi-config.js','utf8').match(/ESI_NATIVE_CALLBACK_URL\s*=\s*'([a-z][a-z0-9+.-]*):/i)[1]")

$PB -c "Delete :CFBundleURLTypes" "$PLIST" 2>/dev/null || true
$PB -c "Add :CFBundleURLTypes array" "$PLIST"
$PB -c "Add :CFBundleURLTypes:0 dict" "$PLIST"
$PB -c "Add :CFBundleURLTypes:0:CFBundleURLName string $APP_ID" "$PLIST"
$PB -c "Add :CFBundleURLTypes:0:CFBundleURLSchemes array" "$PLIST"
$PB -c "Add :CFBundleURLTypes:0:CFBundleURLSchemes:0 string $SCHEME" "$PLIST"

# ── iPhone only ──────────────────────────────────────────────────────────────
# Capacitor generates a universal (1,2) app, which is incompatible with the portrait lock below:
# App Store Connect rejects any iPad-capable bundle whose iPad orientation key does not list all
# four orientations (error 90474, "you need to include all of the ... orientations to support iPad
# multitasking"). UIRequiresFullScreen used to exempt you from that; it is ignored as of the iOS 26
# SDK, which is what CI builds against — so keeping portrait means not shipping for iPad.
#
# Little is lost: every layout here is a single narrow column, so an iPad build was a stretched
# phone app rather than a tablet one. Revisit if the app ever grows a wide layout.
PBXPROJ="ios/App/App.xcodeproj/project.pbxproj"
sed -i '' 's/TARGETED_DEVICE_FAMILY = "[^"]*";/TARGETED_DEVICE_FAMILY = "1";/g' "$PBXPROJ"
# Fail loudly rather than silently archiving a universal build: if Capacitor ever renames or drops
# the setting, the sed is a no-op and the failure would otherwise surface 15 minutes later inside
# Apple's validator, having burned a build number.
grep -q 'TARGETED_DEVICE_FAMILY = "1";' "$PBXPROJ" || {
  echo "TARGETED_DEVICE_FAMILY not found in $PBXPROJ — the iPhone-only patch did not apply"; exit 1; }

# ── Orientation lock ─────────────────────────────────────────────────────────
# Every layout in the app is built for one narrow column — the fit list, the sticky resource strip,
# the bottom sheets — so a landscape rotation gives a stretched, unusable screen rather than a wider
# one. Android does this with android:screenOrientation in its manifest.
#
# The ~ipad variant is DELETED, not set to portrait: a portrait-only iPad key is precisely what
# Apple's validator rejects, and with an iPhone-only target it would be dead weight anyway.
$PB -c "Delete :UISupportedInterfaceOrientations~ipad" "$PLIST" 2>/dev/null || true
$PB -c "Delete :UISupportedInterfaceOrientations" "$PLIST" 2>/dev/null || true
$PB -c "Add :UISupportedInterfaceOrientations array" "$PLIST"
$PB -c "Add :UISupportedInterfaceOrientations:0 string UIInterfaceOrientationPortrait" "$PLIST"

# ── Saving the snapshot card to Photos ───────────────────────────────────────
# The snapshot's Save image button hands a PNG to the share sheet (navigator.share), and iOS only
# lists "Save Image" there for an app that declares this key — without it the sheet offers Files,
# Messages and the rest, and no way into the camera roll. Add-only: it lets the app put images in
# Photos and grants no read access, so it is the narrowest photo permission there is. iOS asks the
# user once, on the first save, with this string.
$PB -c "Delete :NSPhotoLibraryAddUsageDescription" "$PLIST" 2>/dev/null || true
$PB -c "Add :NSPhotoLibraryAddUsageDescription string Axis saves the fit snapshot images you choose to your photo library." "$PLIST"

# ── Scene lifecycle ──────────────────────────────────────────────────────────
# An app built against the iOS 27 SDK MUST use the UIScene lifecycle: UIKit traps at launch
# (_UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption, SIGTRAP) in any app that does
# not. That was 1.30.2's launch crash, the first build on Xcode 27. Capacitor 8's template is still
# app-delegate only (Capacitor 9's adopts scenes), so declare one storyboard-backed window scene.
#
# The delegate class is appended to AppDelegate.swift rather than shipped as its own file: a new
# .swift file would have to be registered in project.pbxproj, and AppDelegate.swift is already
# compiled. Under scenes iOS stops calling application(_:open:options:), so the delegate forwards
# URLs to ApplicationDelegateProxy itself — without that the ESI login's eveauth-visviva:// callback
# never reaches the App plugin's appUrlOpen and the login silently never completes.
$PB -c "Delete :UIApplicationSceneManifest" "$PLIST" 2>/dev/null || true
$PB -c "Add :UIApplicationSceneManifest dict" "$PLIST"
$PB -c "Add :UIApplicationSceneManifest:UIApplicationSupportsMultipleScenes bool false" "$PLIST"
$PB -c "Add :UIApplicationSceneManifest:UISceneConfigurations dict" "$PLIST"
$PB -c "Add :UIApplicationSceneManifest:UISceneConfigurations:UIWindowSceneSessionRoleApplication array" "$PLIST"
SC=":UIApplicationSceneManifest:UISceneConfigurations:UIWindowSceneSessionRoleApplication:0"
$PB -c "Add $SC dict" "$PLIST"
$PB -c "Add $SC:UISceneConfigurationName string Default Configuration" "$PLIST"
$PB -c "Add $SC:UISceneDelegateClassName string \$(PRODUCT_MODULE_NAME).SceneDelegate" "$PLIST"
$PB -c "Add $SC:UISceneStoryboardFile string Main" "$PLIST"

APPDELEGATE="ios/App/App/AppDelegate.swift"
grep -q "class SceneDelegate" "$APPDELEGATE" || cat >> "$APPDELEGATE" <<'SWIFT'

// Added by scripts/patch-ios-project.sh: the iOS 27 SDK requires the scene lifecycle.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        if let url = connectionOptions.urlContexts.first?.url {
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
        }
        if let activity = connectionOptions.userActivities.first {
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: activity, restorationHandler: { _ in })
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        for context in URLContexts {
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: context.url, options: [:])
        }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
    }
}
SWIFT
grep -q "class SceneDelegate" "$APPDELEGATE" || { echo "SceneDelegate not added to $APPDELEGATE"; exit 1; }

# ── Export compliance ────────────────────────────────────────────────────────
# Declaring this up front skips the "does your app use encryption?" prompt on every single upload.
# False is correct here: the app ships no cryptography of its own and only makes ordinary HTTPS
# calls (CCP's image server, Fuzzwork market prices, ESI). Exempt under the standard HTTPS carve-out.
$PB -c "Delete :ITSAppUsesNonExemptEncryption" "$PLIST" 2>/dev/null || true
$PB -c "Add :ITSAppUsesNonExemptEncryption bool false" "$PLIST"

echo "patched $PLIST:"
echo "  bundle id      $APP_ID"
echo "  url scheme     $SCHEME://"
echo "  device family  iPhone only"
echo "  orientation    portrait only"
echo "  encryption     exempt"
echo "  lifecycle      UIScene (one storyboard window scene)"
