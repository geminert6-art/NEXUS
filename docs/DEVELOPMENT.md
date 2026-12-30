# Development record

## Architecture

The native shell serves the same local `https://nexus.invalid/index.html` on both platforms. This hostname is mapped to packaged files. The browser development server uses a loopback origin. Desktop uses WebView2, a per-user WinForms host and an NSIS installer. Android uses a Java Activity, bundled assets, an Android WebView and the Storage Access Framework. Both hosts resolve opaque grants. Native scanning runs away from the UI thread.

| Area | Source |
| --- | --- |
| Rendering | `app/scene.js` contains the WebGL point-sprite shaders, Canvas fallback, spatial grid, camera and gesture handling. `tools/sky.cpp` produces the background dust and stars. |
| Application | `app/main.js` manages workspace transitions, previews, editing, search overlays, history, bookmarks and file transfer. `app/style.css` handles desktop and touch layouts. |
| Data | `app/model.js` builds weighted graph presentation and search records. `app/worker.js` runs the graph and search index on a worker. `app/storage.js` writes IndexedDB transactions. |
| Host boundary | `app/bridge.js` translates requests. `windows/Catalog.cs`, `windows/Program.cs`, `android/src/io/nexus/atlas/MainActivity.java` and `DocumentIndex.java` resolve access and service file requests. |
| Portability | `app/sync.js` encrypts and validates a portable subset, then merges personal item revisions. It excludes native authority. |
| Assistance | `app/assistant.js` implements WordPiece tokenization, quantized MiniLM inference, pooled vector normalization and passage ranking on a dedicated worker. |

## Milestones and decisions

- December 27. Proved cross-compilation of both hosts, OS file grant design, a monochrome star renderer, automatic reference edges, real file previews, an offline retrieval worker and encrypted file exchange. Profile-to-profile transfer and desktop catalog checks exercised synthetic fixtures.
- December 28. Reattaching the specified managed machine after an interruption returned the older workspace baseline. Restored the source and pinned toolchain from retained engineering context. Reissued a private signing key for this build. Earlier artifact signatures and earlier test runs are not evidence for the delivered binaries.
- Rebuilt the desktop and Android hosts. Added a read-only directory boundary, one-use file update grants, encrypted recovery copies, archived examples and responsive panels. Verified extracted desktop assets and browser entry points before saving an independent recovery bundle.
- Compared desktop and portrait captures. Removed a duplicate task state symbol, clarified overdue dates, and ended pending file exchanges when a dialog closes. A dense graph trial showed an overly broad candidate set. Reduced spatial grid cells from 200 to 64 world units and limited touch cancellation to cancelable events.
- Final packaging includes release assets and tests. Keep the workspace source, build guide and packaged binaries together. Use the separately supplied checksums to distinguish the final packages from the recovery checkpoint.

## Asset provenance

The original NEXUS mark is `app/mark.svg`. Raster icons were rendered from it at 256 pixels with Inkscape and ImageMagick. The sky generator writes PPM. A regeneration command from the source root is `g++ -std=c++17 -O3 tools/sky.cpp -o out/sky && out/sky | convert ppm:- -define webp:lossless=true app/sky.webp` after creating the out directory. Run `npm ci --ignore-scripts` in tools and then `node icons.cjs` to regenerate the local subset of Lucide paths.

The included dependencies are fixed by `tools/package-lock.json`. Markdown-it uses its UMD browser bundle. PDF.js uses the minified ES modules renamed to .js. ONNX Runtime Web uses the WebAssembly runtime with the loader and WASM binary mapped to core.js and core.wasm. Local font files are Latin subsets of Inter, IBM Plex Mono and Instrument Serif. See their terms in app/licenses. [Xenova/all-MiniLM-L6-v2](https://huggingface.co/Xenova/all-MiniLM-L6-v2) provides the quantized ONNX model. Its packaged SHA-256 is `afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1`. The vocabulary SHA-256 is `07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3`. All assets needed for a regular offline rebuild are included except external compiler toolchains and the WebView2 SDK.
