#!/usr/bin/env bash
# Disposable owner-dispatched hosted runner only, no personal devices or files.
set -euo pipefail; umask 077
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted && "${GITHUB_REPOSITORY,,}" == geminert6-art/nexus && "$GITHUB_ACTOR" == "$GITHUB_REPOSITORY_OWNER" && ( "$GITHUB_EVENT_NAME" == workflow_dispatch || ( "$GITHUB_EVENT_NAME" == push && "$GITHUB_REF" == refs/heads/fix/native-qualification-and-integrity ) ) && "$RUNNER_OS" == Linux && "$RUNNER_ARCH" == X64 ]]
[[ "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]]
ROOT="$PWD"; W="$(mktemp -d "$RUNNER_TEMP/nexus-android.XXXXXXXX")"; REPORT="$RUNNER_TEMP/nexus-android-report"; mkdir "$REPORT"
PHASE=tools; ADB=; EMUPID=; OWNED=0; export PYTHONDONTWRITEBYTECODE=1
cleanup(){ rc=$?; trap - EXIT; set +e; if [[ "$OWNED" == 1 && -x "$ADB" ]]; then timeout 20 "$ADB" -s emulator-5584 emu kill >/dev/null 2>&1; timeout 10 "$ADB" kill-server >/dev/null 2>&1; fi; if [[ -n "$EMUPID" ]];then kill "$EMUPID" 2>/dev/null;wait "$EMUPID" 2>/dev/null;fi; if [[ ! -f "$REPORT/summary.json" ]];then printf '{"source":"%s","passed":false,"phase":"%s"}\n' "$GITHUB_SHA" "$PHASE" > "$REPORT/summary.json";fi; echo "Native qualification phase: $PHASE; exit: $rc"; exit "$rc"; }
trap cleanup EXIT
[[ -c /dev/kvm ]];sudo chown "$(id -u):$(id -g)" /dev/kvm;sudo chmod u+rw /dev/kvm
mkdir -p "$W/sdk/platforms" "$W/sdk/build-tools" "$W/sdk/system-images/android-34/default" "$W/home" "$W/tmp" "$W/tools" "$W/download"
export HOME="$W/home" TMPDIR="$W/tmp" ANDROID_HOME="$W/sdk" ANDROID_SDK_ROOT="$W/sdk"
unset ANDROID_SERIAL ADB_SERVER_SOCKET ANDROID_ADB_SERVER_PORT ANDROID_VENDOR_KEYS ADB_VENDOR_KEYS
fetch(){ local name="$1" url="$2" sha="$3"; curl --fail --location --retry 3 --connect-timeout 20 --max-time 360 -o "$W/download/$name" "$url"; printf '%s  %s\n' "$sha" "$W/download/$name" |sha256sum -c -; }
fetch jdk.tar.gz 'https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13.1%2B2/OpenJDK21U-jdk_x64_linux_hotspot_21.0.13.1_2.tar.gz' bb8a93f9ae6e7a693b2b721e85dbeff26ae1a77447985a8d7afcdd9c7cf6222e
mkdir "$W/tools/jdk"; tar -xzf "$W/download/jdk.tar.gz" --strip-components=1 -C "$W/tools/jdk"; rm "$W/download/jdk.tar.gz";export JAVA_HOME="$W/tools/jdk"; export PATH="$JAVA_HOME/bin:$PATH"
java -version 2>&1|grep -F '21.0.13.1'
fetch platform.zip 'https://dl.google.com/android/repository/platform-35_r02.zip' 0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0
mkdir "$W/platform";unzip -q "$W/download/platform.zip" -d "$W/platform"; rm "$W/download/platform.zip"
mapfile -t platforms < <(find "$W/platform" -mindepth 1 -maxdepth 2 -name android.jar -type f);[[ ${#platforms[@]} == 1 ]];mv "$(dirname "${platforms[0]}")" "$ANDROID_HOME/platforms/android-35"
fetch build.zip 'https://dl.google.com/android/repository/build-tools_r35_linux.zip' bd3a4966912eb8b30ed0d00b0cda6b6543b949d5ffe00bea54c04c81e1561d88
mkdir "$W/buildtools";unzip -q "$W/download/build.zip" -d "$W/buildtools";rm "$W/download/build.zip"
mapfile -t builds < <(find "$W/buildtools" -mindepth 1 -maxdepth 2 -name aapt -type f);[[ ${#builds[@]} == 1 ]];mv "$(dirname "${builds[0]}")" "$ANDROID_HOME/build-tools/35.0.0"
BT="$ANDROID_HOME/build-tools/35.0.0";export ANDROID_BUILD_TOOLS="$BT";[[ -x "$BT/aapt" && -x "$BT/d8" && -x "$BT/apksigner" ]]
fetch adb.zip 'https://dl.google.com/android/repository/platform-tools_r37.0.4-linux.zip' dc3b78d8707b2163a510bc6a4715315e7735df71282d5112544fceeb96ad9ec8
unzip -q "$W/download/adb.zip" -d "$ANDROID_HOME";rm "$W/download/adb.zip";ADB="$ANDROID_HOME/platform-tools/adb"
fetch emu.zip 'https://dl.google.com/android/repository/emulator-linux_x64-17302827.zip' 8dc2bcac4b39dc9b20b6245e0e427975fc33b6053580d7752c1353fa90c73d23
unzip -q "$W/download/emu.zip" -d "$ANDROID_HOME";rm "$W/download/emu.zip";EMU="$ANDROID_HOME/emulator/emulator"
fetch image.zip 'https://dl.google.com/android/repository/sys-img/android/x86_64-34_r04.zip' b57f6386af25b0fe5488e77196b43c03778c6760e6f4311611d090391b9cb2b3
unzip -q "$W/download/image.zip" -d "$ANDROID_HOME/system-images/android-34/default";rm "$W/download/image.zip";[[ -s "$ANDROID_HOME/system-images/android-34/default/x86_64/system.img" ]]
# Known official emulator dependencies from signed Ubuntu repository, only in disposable runner.
sudo apt-get update -qq;sudo apt-get install -y --no-install-recommends libx11-6 libpulse0 libx11-xcb1 libxcb1 libgl1 libxkbcommon0 >/dev/null
"$EMU" -version > "$W/version" 2>&1;grep -F '37.4.5.0 (build_id 17302827)' "$W/version"
"$EMU" -accel-check > "$W/accel" 2>&1;grep -Eqi 'KVM.*is installed and usable' "$W/accel";! grep -Eqi 'not usable|unusable' "$W/accel"
PHASE=build
export NEXUS_KEY="$W/nexus-test.p12" NEXUS_KEY_PASS_FILE="$W/keypass"
openssl rand -hex 32 > "$NEXUS_KEY_PASS_FILE"
keytool -genkeypair -alias nexus -keystore "$NEXUS_KEY" -storetype PKCS12 -storepass:file "$NEXUS_KEY_PASS_FILE" -keyalg RSA -keysize 3072 -validity 5 -dname 'CN=NEXUS Disposable QA' > "$W/signing.log" 2>&1
python3 tools/build.py android
JAR="$ANDROID_HOME/platforms/android-35/android.jar";mkdir "$W/classes" "$W/dex"
javac -encoding UTF-8 -source 8 -target 8 -Xlint:-options -bootclasspath "$BT/core-lambda-stubs.jar:$JAR" -d "$W/classes" $(find qa/android/src -name '*.java' -type f)
jar cf "$W/qa.jar" -C "$W/classes" .
"$BT/d8" --release --min-api 26 --lib "$JAR" --output "$W/dex" "$W/qa.jar"
"$BT/aapt" package -f -M qa/android/AndroidManifest.xml -I "$JAR" -F "$W/qa-base.apk"
(cd "$W/dex";zip -q "$W/qa-base.apk" classes.dex)
"$BT/zipalign" -f -p 4 "$W/qa-base.apk" "$W/qa-aligned.apk"
"$BT/apksigner" sign --ks "$NEXUS_KEY" --ks-key-alias nexus --ks-pass "file:$NEXUS_KEY_PASS_FILE" --v4-signing-enabled false --out "$W/qa.apk" "$W/qa-aligned.apk"
"$BT/apksigner" verify --verbose --print-certs out/NEXUS-Android.apk > "$W/app.cert";"$BT/apksigner" verify --verbose --print-certs "$W/qa.apk" > "$W/qa.cert"
[[ "$(grep 'certificate SHA-256 digest' "$W/app.cert")" == "$(grep 'certificate SHA-256 digest' "$W/qa.cert")" ]];rm "$NEXUS_KEY" "$NEXUS_KEY_PASS_FILE"
"$BT/zipalign" -c 4 out/NEXUS-Android.apk;"$BT/zipalign" -c 4 "$W/qa.apk"
"$BT/aapt" dump permissions out/NEXUS-Android.apk > "$W/permissions.txt";! grep -q 'uses-permission' "$W/permissions.txt"
export NEXUS_APP_SHA="$(sha256sum out/NEXUS-Android.apk|cut -d' ' -f1)" NEXUS_QA_SHA="$(sha256sum "$W/qa.apk"|cut -d' ' -f1)"
PHASE=boot
export ANDROID_USER_HOME="$W/android-user" ANDROID_AVD_HOME="$W/avd" ANDROID_EMULATOR_HOME="$W/emulator-home" ANDROID_ADB_SERVER_PORT=5038 ADB_SERVER_SOCKET=tcp:localhost:5038
mkdir -p "$ANDROID_USER_HOME" "$ANDROID_EMULATOR_HOME" "$ANDROID_AVD_HOME/NexusQA.avd"
printf 'avd.ini.encoding=UTF-8\npath=%s\npath.rel=NexusQA.avd\ntarget=android-34\n' "$ANDROID_AVD_HOME/NexusQA.avd" > "$ANDROID_AVD_HOME/NexusQA.ini"
cat > "$ANDROID_AVD_HOME/NexusQA.avd/config.ini" <<'AVD'
AvdId=NexusQA
avd.ini.encoding=UTF-8
abi.type=x86_64
tag.id=default
image.sysdir.1=system-images/android-34/default/x86_64/
PlayStore.enabled=false
hw.cpu.arch=x86_64
hw.cpu.ncore=2
hw.gpu.enabled=yes
hw.gpu.mode=swiftshader
hw.camera.front=none
hw.camera.back=none
hw.audioInput=no
hw.keyboard=yes
hw.ramSize=3072
hw.lcd.width=1080
hw.lcd.height=2160
hw.lcd.density=420
vm.heapSize=256
disk.dataPartition.size=4G
showDeviceFrame=no
AVD
python3 - <<'PY'
import socket
for p in (5038,5584,5585):
 with socket.socket() as s:s.bind(('127.0.0.1',p))
PY
"$ADB" start-server;OWNED=1;[[ "$("$ADB" devices | sed '/^$/d')" == 'List of devices attached' ]]
"$EMU" -avd NexusQA -port 5584 -accel on -gpu swiftshader -feature -Vulkan -no-window -no-audio -no-metrics -no-snapshot -wipe-data -no-boot-anim > "$W/emulator.log" 2>&1 & EMUPID=$!
PHASE=boot-guest
deadline=$((SECONDS+300)); while ((SECONDS<deadline));do kill -0 "$EMUPID";if [[ "$(timeout 5 "$ADB" -s emulator-5584 shell getprop sys.boot_completed 2>/dev/null |tr -d '\r')" == 1 ]] && timeout 8 "$ADB" -s emulator-5584 shell pm path android >/dev/null 2>&1;then break;fi;sleep 2;done
[[ $(timeout 5 "$ADB" -s emulator-5584 shell getprop sys.boot_completed|tr -d '\r') == 1 ]]
PHASE=boot-api-identity
[[ $(timeout 5 "$ADB" -s emulator-5584 shell getprop ro.build.version.sdk|tr -d '\r') == 34 ]]
[[ $(timeout 5 "$ADB" -s emulator-5584 shell getprop ro.product.cpu.abi|tr -d '\r') == x86_64 ]]
[[ $(timeout 5 "$ADB" -s emulator-5584 shell getprop ro.kernel.qemu|tr -d '\r') == 1 ]]
PHASE=boot-owned-guest
[[ $("$ADB" devices | sed '/^List of devices attached/d;/^$/d' | awk '{print $1,$2}') == 'emulator-5584 device' ]]
PHASE=boot-unlock
"$ADB" -s emulator-5584 shell input keyevent 82
"$ADB" -s emulator-5584 shell settings put global window_animation_scale 0
"$ADB" -s emulator-5584 shell settings put global transition_animation_scale 0
PHASE=boot-fixtures
printf '## Native preview beacon\nSynthetic read-only Android fixture.\n' > "$W/Nexus native QA beacon.md"
push_fixture(){
 local name="$1" deadline=$((SECONDS+60))
 # Boot completion can precede the guest's emulated shared-storage mount.
 # Retry only our own synthetic file on the fresh guest, no privilege changes.
 while ((SECONDS<deadline));do
  if timeout 5 "$ADB" -s emulator-5584 shell 'test -d /sdcard/Download && test -w /sdcard/Download' >/dev/null 2>&1 && timeout 10 "$ADB" -s emulator-5584 push "$W/$name" "/sdcard/Download/$name" > "$W/push-fixture.log" 2>&1 && timeout 5 "$ADB" -s emulator-5584 shell "test -s '/sdcard/Download/$name'";then return 0;fi
  sleep 2
 done
 echo 'Synthetic fixture write did not become available in the owned guest';return 1
}
push_fixture 'Nexus native QA beacon.md'
"$ADB" -s emulator-5584 shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d 'file:///sdcard/Download/Nexus%20native%20QA%20beacon.md' >/dev/null
node qa/android/exchange-fixtures.mjs write "$W"
for name in 'Nexus QA base.nexus' 'Nexus QA remote.nexus';do
 push_fixture "$name"
 "$ADB" -s emulator-5584 shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d "file:///sdcard/Download/${name// /%20}" >/dev/null
done
RECOVERY_SHA="$(sha256sum "$W/Nexus QA remote.nexus"|cut -d' ' -f1)"
PHASE=boot-install
"$ADB" -s emulator-5584 install out/NEXUS-Android.apk |grep -x Success
"$ADB" -s emulator-5584 install "$W/qa.apk" |grep -x Success
PHASE=instrumentation
set +e;timeout 240 "$ADB" -s emulator-5584 shell am instrument -w -r --no-test-api-access -e recoverySha "$RECOVERY_SHA" io.nexus.atlas.qa/.NativeQualification > "$W/test.log" 2>&1; status=$?;set -e
"$ADB" -s emulator-5584 pull '/sdcard/Download/Nexus native QA beacon.md' "$W/readback.md" >/dev/null;cmp "$W/Nexus native QA beacon.md" "$W/readback.md"
set +e;python3 - "$W/test.log" "$status" "$REPORT/summary.json" <<'PY'
import json,os,re,sys,pathlib
log=pathlib.Path(sys.argv[1]).read_text(errors='replace');required=['real-webview-ready','rendered-pixels','atlas-touch','note-edit','activity-relaunch-persistence','real-saf-cancel','real-saf-select-preview','native-revocation','native-v1-import','native-v2-apply','native-v2-upgrade-recovery','native-v2-reopen','compatibility-canvas'];observed=re.findall(r'^INSTRUMENTATION_STATUS: nexus_check=([a-z0-9-]+)\s*$',log,re.M);codes=re.findall(r'^INSTRUMENTATION_CODE: (-?\d+)\s*$',log,re.M);passed=int(sys.argv[2])==0 and observed==required and codes==['-1'] and 'INSTRUMENTATION_RESULT: failure=' not in log
failure=re.findall(r'^INSTRUMENTATION_RESULT: failure=([a-z0-9-]{1,60}:[A-Za-z0-9_]{1,80})\s*$',log,re.M)
report={'source':os.environ['GITHUB_SHA'],'passed':False,'instrumentationPassed':passed,'failure':failure[0] if len(failure)==1 else None,'checks':observed,'expected':required,'instrumentationExit':int(sys.argv[2]),'resultCode':codes[-1] if codes else None,'fixtureUnchanged':True,'appSha256':os.environ['NEXUS_APP_SHA'],'testSha256':os.environ['NEXUS_QA_SHA'],'api':34,'abi':'x86_64','hardwareKvm':True,'noAppPermissionRequests':True,'matchingVerifiedSigner':True,'apkAlignmentVerified':True}
pathlib.Path(sys.argv[3]).write_text(json.dumps(report,indent=2));print(json.dumps(report));raise SystemExit(0 if passed else 1)
PY
instrumentation_rc=$?;set -e
if ((instrumentation_rc!=0));then
 if grep -q '^INSTRUMENTATION_STATUS: nexus_check=native-v2-apply' "$W/test.log";then
  if "$ADB" -s emulator-5584 pull '/sdcard/Download/Nexus QA remote.nexus' "$W/remote-result.nexus" >/dev/null && node qa/android/exchange-fixtures.mjs verify "$W";then
   python3 - "$REPORT/summary.json" <<'PY3'
import json,sys,pathlib
p=pathlib.Path(sys.argv[1]);s=json.loads(p.read_text());s['nativeV2PayloadIndependentlyDecrypted']=True;p.write_text(json.dumps(s,indent=2))
PY3
  fi
 fi
 exit 1
fi
PHASE=independent-v2-proof
"$ADB" -s emulator-5584 pull '/sdcard/Download/Nexus QA remote.nexus' "$W/remote-result.nexus" >/dev/null;node qa/android/exchange-fixtures.mjs verify "$W"
"$ADB" -s emulator-5584 pull '/sdcard/Download/Nexus QA base.nexus' "$W/base-readback.nexus" >/dev/null;cmp "$W/Nexus QA base.nexus" "$W/base-readback.nexus"
PHASE=source-after
git diff --exit-code;git diff --cached --exit-code
python3 - "$REPORT/summary.json" <<'PY2'
import json,sys,pathlib
p=pathlib.Path(sys.argv[1]);s=json.loads(p.read_text());assert s['instrumentationPassed'];s.update(passed=True,nativeV2PayloadIndependentlyDecrypted=True,baseFixtureUnchanged=True,sourceAfterVerified=True);p.write_text(json.dumps(s,indent=2))
PY2
PHASE=complete
