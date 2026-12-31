# Rebuilding NEXUS 1.1.0-rc1

Use Linux x86-64 with Python 3.11+, Mono (mono-devel including System.Web.Extensions and WinForms), NSIS 3, unzip, and OpenJDK 21. The application directory includes all the release assets. No npm install is needed for a regular build. Use an empty working directory for tool downloads.

## Windows

Download [Microsoft.Web.WebView2 1.0.3405.78](https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3405.78/microsoft.web.webview2.1.0.3405.78.nupkg), verify SHA-256 `d035807b2aaba871e8c014759626f566e96934e6ce6f0587056ee81d5228c373` and unzip into a dedicated directory. Set `WEBVIEW_SDK` to that absolute directory. From this source root run `python3 tools/build.py windows`. This produces `out/NEXUS-Setup-x64.exe` and the installed payload under `out/win`. The installer is unsigned.

## Android

Install Android SDK Platform 35 and Build Tools 35.0.0 using Android Studio or sdkmanager and set ANDROID_HOME. Alternatively extract the following archives into one dedicated directory, and export NEXUS_TOOLS pointing to it. Use the SDK according to its license terms.

- [Platform](https://dl.google.com/android/repository/platform-35_r02.zip) SHA-256 `0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0`
- [Build tools](https://dl.google.com/android/repository/build-tools_r35_linux.zip) SHA-256 `bd3a4966912eb8b30ed0d00b0cda6b6543b949d5ffe00bea54c04c81e1561d88`

Generate your own private key once, outside the repository. Keep a protected backup of both files. These commands assume an unused directory.

```sh
umask 077
mkdir "$HOME/nexus-release-key"
export NEXUS_KEY="$HOME/nexus-release-key/nexus.p12"
export NEXUS_KEY_PASS_FILE="$HOME/nexus-release-key/pass"
openssl rand -hex 32 > "$NEXUS_KEY_PASS_FILE"
keytool -genkeypair -alias nexus -keystore "$NEXUS_KEY" -storetype PKCS12 -storepass:file "$NEXUS_KEY_PASS_FILE" -keyalg RSA -keysize 3072 -validity 10950 -dname "CN=NEXUS Personal Build"
python3 tools/build.py android
```

The build signs, checks alignment and signatures, and compares every packaged application asset with the source. The output is `out/NEXUS-Android.apk`. Android updates need the original signing key and an appropriate version code. A fresh signing key requires exporting the workspace before uninstalling the old build or using a different package name. The private signing key is excluded from this archive.

## Local development

From the project root run `python3 -m http.server 8765 --bind 127.0.0.1 --directory app`. Open `http://127.0.0.1:8765/index.html` in a recent Chromium browser. Use a loopback origin so Web Crypto and module workers can operate. Native OS launches and picker grants require an installed build.
