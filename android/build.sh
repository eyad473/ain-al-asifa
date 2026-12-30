#!/usr/bin/env bash
# Builds a signed APK straight from the SDK tools. Usage: android/build.sh
# Needs a JDK, zip, ANDROID_HOME (platform 35, build-tools 35.0.0) and android/signing/{key.jks,key.properties}.
set -euo pipefail
cd "$(dirname "$0")/.."
SDK="${ANDROID_HOME:?set ANDROID_HOME}"; BT="$SDK/build-tools/35.0.0"; JAR="$SDK/platforms/android-35/android.jar"
KEY="${KEY_DIR:-android/signing}"; OUT="${OUT:-release/android}"; W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
NAME="${VERSION:-$(node -p "require('./package.json').version")}"
IFS=. read -r MA MI PA <<<"$NAME"; CODE=$((MA * 10000 + MI * 100 + PA))
URL="${UPDATE_URL:-https://raw.githubusercontent.com/eyad473/ain-al-asifa/app-updates/}"
[[ -f "$KEY/key.jks" && -f "$KEY/key.properties" ]] || { echo "مفتاح التوقيع غير موجود في $KEY. من دونه لا يقبل أندرويد التحديث فوق النسخة المثبتة." >&2; exit 1; }

npm run build --silent
mkdir -p "$W/assets" "$W/res/drawable-nodpi" "$W/res/values" "$W/gen" "$W/cls" "$OUT"
cp -r dist "$W/assets/www"; rm "$W/assets/www/sw.js"
cp -r android/res/. "$W/res/"; cp public/icons/maskable-512.png "$W/res/drawable-nodpi/icon_full.png"
cat > "$W/res/values/build.xml" <<X
<resources><string name="update_url" translatable="false">$URL</string><bool name="cleartext">$([[ $URL == http://* ]] && echo true || echo false)</bool></resources>
X
"$BT/aapt2" compile --dir "$W/res" -o "$W/res.zip"
"$BT/aapt2" link -o "$W/a.apk" -I "$JAR" --manifest android/AndroidManifest.xml -A "$W/assets" --java "$W/gen" \
  --min-sdk-version 26 --target-sdk-version 35 --version-code "$CODE" --version-name "$NAME" "$W/res.zip"
javac -nowarn -encoding UTF-8 --release 17 -cp "$JAR" -d "$W/cls" $(find android/src "$W/gen" -name '*.java')
"$BT/d8" --release --min-api 26 --lib "$JAR" --output "$W" $(find "$W/cls" -name '*.class')
(cd "$W" && zip -qj a.apk classes.dex)
"$BT/zipalign" -f 4 "$W/a.apk" "$W/b.apk"
# Passwords come from the file, never from the command line.
"$BT/apksigner" sign --ks "$KEY/key.jks" --ks-key-alias game --ks-pass "file:$KEY/key.properties" --out "$OUT/ain-al-asifa.apk" "$W/b.apk"
"$BT/apksigner" verify --print-certs "$OUT/ain-al-asifa.apk" | grep SHA-256
rm -f "$OUT/ain-al-asifa.apk.idsig"
printf '{"code":%d,"name":"%s","file":"ain-al-asifa.apk","sha256":"%s"}\n' "$CODE" "$NAME" "$(sha256sum "$OUT/ain-al-asifa.apk" | cut -d' ' -f1)" > "$OUT/version.json"
ls -l "$OUT"; cat "$OUT/version.json"
