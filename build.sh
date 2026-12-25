#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
for asset in css/all.min.css webfonts/fa-{light-300,solid-900}.woff{,2}; do
    if [[ ! -s "src/assets/wfonts/$asset" ]]; then
        echo "Отсутствует src/assets/wfonts/$asset. См. раздел «Иконки» в README.md." >&2
        exit 1
    fi
done
export JAVA_HOME="$PWD/tools/jdk" PATH="$PWD/tools/jdk/bin:$PWD/tools/sdk/build-tools/android-37.0:$PATH"
export JAVA_TOOL_OPTIONS="-XX:-UseContainerSupport"
jar="$PWD/tools/sdk/platforms/android-37.0/android.jar"
mkdir -p build/{classes,dex} dist
javac --release 11 -classpath "$jar" -d build/classes src/MainActivity.java
d8 --min-api 34 --lib "$jar" --output build/dex build/classes/com/dojo/calc/*.class
aapt2 compile --dir src/res -o build/res.zip
aapt2 link -I "$jar" --manifest src/AndroidManifest.xml -A src/assets -o build/base.apk build/res.zip
(cd build/dex && zip -q ../base.apk classes.dex)
zipalign -f -p 4 build/base.apk build/aligned.apk
(
umask 077
mkdir -p signing
if [ ! -e signing/calc.p12 ] && [ ! -e signing/password ]; then
 python3 -c 'import secrets;print(secrets.token_hex(32))' > signing/password
 keytool -genkeypair -keystore signing/calc.p12 -storetype PKCS12 -storepass:file signing/password -alias calcplus -keyalg RSA -keysize 3072 -validity 12000 -dname "CN=CalcPlus Android"
fi
)
apksigner sign --ks signing/calc.p12 --ks-pass file:signing/password --ks-key-alias calcplus --v4-signing-enabled false --out dist/CalcPlus.apk build/aligned.apk
apksigner verify --verbose --print-certs dist/CalcPlus.apk
aapt2 dump badging dist/CalcPlus.apk | sed -n "1,15p"
