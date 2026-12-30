# Verification record · 1.0.2

Built on Linux x86-64 on December 28, 2026 UTC. This is a personal release candidate. Native device certification remains open. All test data was synthetic. No user PC, private files or remote deployment were used.

## Results

| Test | Finding |
| --- | --- |
| Windows packaging | Compiled an x64 PE application and produced an NSIS installer. 7-Zip tested and extracted the final installer and all 45 payload files matched the build outputs byte for byte. The installer has no Authenticode signature. |
| Android packaging | Built DEX for minimum API 26 and target 35. Signature schemes v2 and v3 verified. Alignment and CRC passed. All local assets matched the source tree. The manifest lists no permission requests. |
| Windows catalog | Compiled production Catalog.cs with TestCatalog.cs and executed it under Mono against temporary real files. Confirmed grants, opt-in excerpts, hidden exclusions, previews, executable gating, file notifications, stale-file rejection, one-use updates, reopening a saved grant and revocation. |
| Final extracted Windows web payload | Chromium 156.0.8078.79 loaded the actual index.html entry over loopback in independent desktop and mobile browser profiles. Creating a project task, changing status, editing Markdown, escaping HTML, checking a list item, manual links, reopening storage after a reload, archiving and restoring, adding a bookmark, switching workspaces and encrypted export/import passed. A real local MiniLM query returned ranked passages. |
| Final extracted Android assets | Loaded assets/index.html in Chromium with WebGL disabled, on 1440 × 900 and 393 × 852 viewports. Both displayed 24 stars. Clicking or tapping Atlas opened its project sheet. A separate test ran a shared encrypted file exchange in both directions and preserved a conflicting external write. |
| File previews and monitoring | Used origin-private browser file and directory handles with the picker substituted. Tested subfolders, hidden entry exclusion, read-only Markdown copying, two-page PDF navigation, WebP display, a file above 8 MB, live addition, profile reload, disconnect and preservation of the original. |
| Core tests | Five tests passed, covering portable data exclusions, wrong-password and corrupt-file failures, revision ancestry and conflict convergence, links/search and a 12,000-file workload. The final synthetic graph and search index took about 100 ms, followed by a 2 ms query in Node. |
| Spatial performance | A 6,001-object WebGL test used software rendering. Reducing grid cell size lowered zoomed candidate checks from 5,045 to 409 in the measured scene. Median JavaScript draw submission was 1.2 ms at overview and 0.6 ms at 30× zoom across 18 samples each. A two-finger synthetic gesture increased the camera scale to 1.88×. These timings exclude GPU completion, compositing and display. They are not device frame rates. |
| UI review | Inspected the actual rendered universe and focused project at desktop and phone sizes, the editor and the five-page PDF. Improved task controls, dense-file culling, and handling of noncancelable touch events. |

## Native constraints

A Windows host was unavailable. The Wine feasibility check failed at runtime startup. Windows installer execution, WebView2 initialization, Windows file dialogs and real application launches remain unverified. The Mono catalog test exercises the native catalog separately.

The Android 13 emulator ran with software CPU emulation and SwiftShader. Installation of a signed 1.0.2 candidate returned Success. The package manager began MainActivity and loaded Google Android WebView 109. System UI and multiple services became unresponsive. The renderer exited with code 5 before a verified local page load. An earlier Android 14 image also experienced a system WebView failure. A second install and launch attempt used the final package. A clean interactive Android session, SAF selection, Android app launch and device-specific hardware performance remain unverified. The screenshots in the guide are from the packaged interface in Chromium.

No physical pair of devices was available. The sync workflow is user-initiated file exchange. It does not operate a network service. The browser test replaced the OS file picker, transferred a real encrypted file between independent storage profiles, and checked both revisions and stale content handling. No audit, store certification, enterprise signing or guarantee of device compatibility is implied.

## Re-run checks

Use Node 22+ and Python 3.11+ with Playwright, Chromium and ReportLab. For example, install `playwright reportlab` in an isolated Python environment and run `python3 -m playwright install chromium`. Alternatively set `NEXUS_CHROME` to a compatible browser executable. Set `NEXUS_TEST_BASE` to an extracted application directory for package testing, or leave it unset to serve app/. Tests run on a random loopback port and use fresh browser contexts.

```sh
node --test tests/core.mjs
python3 tests/browser.py
python3 tests/browser.py --fallback
python3 tests/flow.py
python3 tests/files.py
python3 tests/transfer.py
python3 tests/performance.py
python3 tools/guide.py
mcs -r:System.Core -r:System.Web.Extensions -out:out/TestCatalog.exe windows/Catalog.cs tests/TestCatalog.cs
mono out/TestCatalog.exe
python3 tests/verify.py
```

Build both packages before running verify.py. Set SEVEN_ZIP if 7z is outside PATH. Build.py checks the APK signature and alignment. To inspect the permission list, run `aapt dump permissions out/NEXUS-Android.apk`. The intentional stale write in transfer.py produces a warning before the preservation assertion.

Signing certificate SHA-256 for this Android build

`ddb53ef14e1bd4cad6c9eb3ff2321e055acec1e4385ac6c0179e0401306139ef`

## Next native acceptance pass

1. On clean Windows and Android test profiles, install the packages, open Atlas, create a personal note, relaunch and verify persistence.
2. Grant a small synthetic folder, change and rename a file, preview a PDF and revoke the folder. Check the default application picker and a trusted test shortcut.
3. Export an encrypted file on one device, import on the other, edit one note independently on both and sync sequentially. Check the preserved conflict copy and verify a recovery export.
4. Measure touch latency, memory pressure, power use and slow-frame percentiles on actual Intel integrated graphics and ordinary Android hardware before making production performance claims.
