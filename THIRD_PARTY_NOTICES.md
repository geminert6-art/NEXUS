# Third-party components

The repository's Apache-2.0 license applies to original NEXUS project
code and assets. It does not relicense third-party components. The
vendored files are retained from the reviewed 1.0.2 source archive; the
app uses them locally and does not need a paid API or remote model.

| Included component | Version/source | License notice |
| --- | --- | --- |
| ONNX Runtime Web (JavaScript and WebAssembly) | 1.20.1, [Microsoft ONNX Runtime](https://github.com/microsoft/onnxruntime/tree/v1.20.1) | [MIT](app/licenses/onnx.txt), [upstream third-party notices](app/licenses/onnxruntime-1.20.1-third-party-notices.txt) |
| Quantized all-MiniLM-L6-v2 ONNX model and tokenizer | [Xenova/all-MiniLM-L6-v2](https://huggingface.co/Xenova/all-MiniLM-L6-v2), converted from [sentence-transformers/all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) | [Apache-2.0](app/licenses/minilm.txt) |
| PDF.js | 4.10.38, [Mozilla PDF.js](https://github.com/mozilla/pdf.js/tree/v4.10.38) | [Apache-2.0](app/licenses/pdfjs-dist.txt) |
| Markdown-it | 15.2.2, [markdown-it](https://github.com/markdown-it/markdown-it) | [MIT](app/licenses/markdown-it.txt); bundled supporting packages' notices in [app/licenses](app/licenses/) |
| Lucide icons | 1.96.0 (local subset from pinned tools dependency), [Lucide](https://lucide.dev/) | [ISC](app/licenses/lucide-static.txt) |
| Inter, IBM Plex Mono, Instrument Serif | Latin font files from pinned [Fontsource](https://fontsource.org/) packages | [Inter OFL](app/licenses/inter.txt), [IBM Plex Mono OFL](app/licenses/ibm-plex-mono.txt), [Instrument Serif OFL](app/licenses/instrument-serif.txt) |
| Microsoft WebView2 SDK (external build dependency; not vendored here) | 1.0.3405.78 as documented in BUILD.md | [license](app/licenses/webview2.txt), [notices](app/licenses/webview2-notice.txt) |

Version details and original source references are in
[tools/package-lock.json](tools/package-lock.json) and
[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). The Android SDK, compiler
toolchains, and Windows WebView2 runtime are installed independently
under their own terms. No private signing credential is included.
