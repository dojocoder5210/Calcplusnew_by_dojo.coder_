#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$PWD/tools/sdk}}"
export JAVA_HOME="${JAVA_HOME:-$PWD/tools/jdk}"
bt="${BUILD_TOOLS_VERSION:-android-37.0}"
export PATH="$JAVA_HOME/bin:$sdk/build-tools/$bt:$PATH"
jar="$sdk/platforms/${ANDROID_PLATFORM:-android-37.0}/android.jar"
[[ -r "$jar" ]] || { echo "Не найден $jar. Проверьте ANDROID_HOME и ANDROID_PLATFORM." >&2; exit 1; }
for tool in java javac d8 aapt2 zip zipalign; do
  command -v "$tool" >/dev/null || { echo "Не найден $tool. Проверьте JDK и BUILD_TOOLS_VERSION." >&2; exit 1; }
done
rm -rf build/classes build/dex
mkdir -p build/{classes,dex} dist
javac --release 11 -classpath "$jar" -d build/classes src/MainActivity.java
d8 --min-api 34 --lib "$jar" --output build/dex build/classes/com/dojo/calc/*.class
aapt2 compile --dir src/res -o build/res.zip
aapt2 link -I "$jar" --manifest src/AndroidManifest.xml -A src/assets -o build/base.apk build/res.zip
(cd build/dex && zip -q ../base.apk classes.dex)
zipalign -f -p 4 build/base.apk build/aligned.apk
if [[ ${1:-} == --sign ]]; then
  : "${KEYSTORE:?Укажите KEYSTORE}" "${STORE_PASS_FILE:?Укажите STORE_PASS_FILE}" "${KEY_ALIAS:?Укажите KEY_ALIAS}"
  [[ -s "$KEYSTORE" && -s "$STORE_PASS_FILE" ]] || { echo "Ключ или файл пароля отсутствует" >&2; exit 1; }
  apk=dist/CalcPlus-3.1.0.apk
  apksigner sign --ks "$KEYSTORE" --ks-pass "file:$STORE_PASS_FILE" --ks-key-alias "$KEY_ALIAS" --v4-signing-enabled false --out "$apk" build/aligned.apk
  apksigner verify --verbose --print-certs "$apk"
else
  apk=dist/CalcPlus-3.1.0-unsigned.apk
  cp build/aligned.apk "$apk"
fi
zipalign -c -p 4 "$apk"
aapt2 dump badging "$apk" | sed -n "1,15p"
echo "$apk"
