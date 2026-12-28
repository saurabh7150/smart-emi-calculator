#!/usr/bin/env bash
# Installs the APK on the running emulator, opens it and checks that the calculator shows an EMI.
set -euo pipefail
app=com.badafinance.smartemi.test
mkdir -p android-shot
adb install "$1"
adb logcat -c
adb shell am start -W -n "$app/com.badafinance.smartemi.MainActivity"
pid=$(adb shell pidof "$app" | tr -d '\r')
# The test build lets us look inside its web view.
adb forward tcp:9222 "localabstract:webview_devtools_remote_$pid"
if node .github/scripts/read-app.mjs && [ -n "$(adb shell pidof "$app")" ]; then
  sleep 2
  adb exec-out screencap -p > android-shot/app.png
  echo "The calculator opened."
  exit 0
fi
adb exec-out screencap -p > android-shot/app.png || true
echo "--- what is on the screen"
adb shell uiautomator dump /sdcard/ui.xml || true
adb shell cat /sdcard/ui.xml | grep -oE ' (text|package)="[^"]+"' | sort -u | head -60 || true
echo "--- app log"
adb logcat -d --pid="$pid" | tail -120 || true
echo "The calculator did not appear." >&2
exit 1
