#!/usr/bin/env bash
# Installs the APK on the running emulator, opens it and waits for the calculator to show an EMI.
set -euo pipefail
app=com.badafinance.smartemi.test
mkdir -p android-shot
adb install "$1"
adb logcat -c
adb shell am start -W -n "$app/com.badafinance.smartemi.MainActivity"
for _ in $(seq 24); do
  sleep 5
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 || continue
  adb shell cat /sdcard/ui.xml > android-shot/ui.xml
  if grep -q 'What will this loan really cost' android-shot/ui.xml && grep -q '₹' android-shot/ui.xml; then
    adb exec-out screencap -p > android-shot/app.png
    adb shell pidof "$app"
    echo "The calculator opened."
    exit 0
  fi
done
adb exec-out screencap -p > android-shot/app.png || true
adb logcat -d | grep -iE 'AndroidRuntime|chromium|Capacitor' | tail -60 || true
echo "The calculator did not appear within 2 minutes." >&2
exit 1
