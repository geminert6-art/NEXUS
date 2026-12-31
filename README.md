# NEXUS · personal edition 1.1.0-rc1

NEXUS puts your notes, projects, tasks, ideas and chosen device resources on one interactive star map. It uses a single local application bundle with two native hosts. The package is a personal release candidate. Use the sample workspace to check your device before relying on it for important work.

## Open-source release

This is the public source for NEXUS 1.1.0-rc1, a local-first developer
release candidate for Windows and Android. Original NEXUS code is
licensed under [Apache-2.0](LICENSE); bundled dependencies retain their
own [licenses and notices](THIRD_PARTY_NOTICES.md).

This source-only repository does not itself include installed application
binaries or private signing keys. See [BUILD.md](BUILD.md) for reproducible
build instructions and [docs/VERIFICATION.md](docs/VERIFICATION.md) for
the precise test results and remaining native-device limitations.

## Development-only creative project reference

This checkout adds the first optional Geminert6 Suite integration. Use **Create star → Import creative project** to select a `.g6project` file, review its manifest and add a reference. Re-select the matching manifest later with **Locate this revision**. Metadata travels with encrypted NEXUS workspaces; OS file permissions and media do not. This is a manifest index, not a creative editor or a full package-integrity verifier. **No new native release is claimed.** See [Creative project reference documentation](docs/CREATIVE_PROJECTS.md) for the supported profile, test evidence and outstanding physical-device validation.

## Install

- **Windows** — Use `NEXUS-Setup-x64.exe` on 64-bit Windows 10 or 11 with .NET Framework 4.8 and a current Microsoft Edge WebView2 Runtime. Check the file against SHA256SUMS.txt. The installer is unsigned and installs under your user account. If the required runtime is unavailable, use Microsoft's official WebView2 distribution. Launch NEXUS from Start. The installer does not fetch dependencies.
- **Android** — Use `NEXUS-Android.apk` on Android 8 or newer with an up-to-date Android System WebView. The app targets API 35. The minimum API alone does not ensure modern browser features. Check the file hash and use Android's package installer. Keep the default device security settings. If sideloading is blocked by policy, consult your device administrator. The build uses its own signing certificate.
- **Browser development** — Run `python3 -m http.server 8765 --bind 127.0.0.1 --directory app` and open `http://127.0.0.1:8765/index.html` in recent Chromium. Browser data is separate from the native builds and tied to the exact origin. The browser supports file pickers where available. OS launch actions require the installed hosts.

See [BUILD.md](BUILD.md) for cross-build instructions and the separate field guide for an illustrated walkthrough.

## First session

1. Open **Atlas**. Complete a task, add a note and follow a related star. The starting universe contains 24 editable examples. **Settings → Archive example stars** hides them. **Settings → Archive** restores them individually.
2. Choose the workspace name beside NEXUS to make a blank workspace. Choose the plus button or double-click empty sky to add a star. Supported personal types are note, project, idea and task.
3. Write Markdown, add comma-separated tags and assign a project. A `[[Title]]` reference connects to a matching title. When several stars share the same title the first indexed title wins. Missing titles can become new notes when opened. The checklist syntax is `- [ ] Pack lens`. Close the editor to flush edits or wait for **Saved locally**.
4. Drag the sky to pan. Use the wheel or pinch to zoom. Drag a star to move it. On a phone, hold for a third of a second before dragging. Grouped stars separate as you approach. Use **Bookmarks** to save your camera position. **Fit** brings the visible stars back into view.
5. Choose **Link star** on a detail panel to add or remove a manual connection. Project membership and folder hierarchy remain visible when automatic tag and reference links are disabled.
6. Search with **Ctrl K**, enter a title or combine terms such as `type:task is:doing`, `#travel` or `is:pinned`. **Ctrl P** or a leading `>` lists commands. **Ctrl N** creates a note, **Ctrl S** saves in the editor, and **Esc** closes a layer. The keyboard guide is under Settings.
7. Choose **Ask NEXUS** for offline semantic retrieval. It ranks excerpts using bundled quantized MiniLM embeddings. It works best in English. The first query initializes the model. Results are quoted passages from your workspace. Candidate limits are 96 on desktop and 50 on Android. When model execution is unavailable, regular search remains available.

## Local files and applications

Choose **Create star → Link folder** or **Link file**. The native picker creates a permission for one selected resource. The indexer caches names, relative paths and file metadata. Turn on excerpts in **Settings → Local sources** to include short samples of supported text files. The default is off. File previews read at most 8 MB. The text display shows up to 64,000 characters. Copying a text file creates an independent editable note. Use **Export .md** in its editor to save a new Markdown file. NEXUS does not silently edit linked originals.

Windows scans up to 6,000 entries per folder, Android and browser up to 4,000. Dot entries and node_modules are skipped. Windows also skips hidden, system and reparse entries. Windows uses a FileSystemWatcher and a 90-second refresh. Android uses provider notifications, resume and a 60-second refresh. Browser polling runs every 12 seconds while visible. Some document providers need a manual refresh. Large directories or slow providers may take time. Choose smaller subfolders if the limit is reached. File renaming can change its star identity. App shortcuts are chosen from Android launcher entries or an explicitly selected Windows executable. Link only apps you trust.

## Synchronization and recovery

Choose the lock icon, then **Export encrypted copy**. Use a long unique passphrase of at least 12 characters. Keep it in your password manager. Copy the .nexus file to a second device or an authorized shared file provider. Choose **Import or merge** there. Choose **Sync with file** on each device in turn to merge changes and update that shared file. Let your provider finish each transfer before switching devices. Review counts before you approve a write. Use one writer at a time. The app has no server, automatic remote transport or account.

Workspaces without conflict lineage retain NEXUS/1 compatibility. A reviewed conflict merge may explicitly upgrade a selected encrypted file to NEXUS/2. Older versions cannot unlock the upgraded file; update both devices and keep the exact pre-upgrade recovery copy. Ambiguous older branches may remain as separate copies rather than risk deleting independent work.

The file contains personal stars including archived items, manual links between them, positions and bookmarks. It does not contain local sources, original files, linked applications, device permissions, preferences or activity. Link those separately on each device. Divergent item edits produce a conflict copy. Recent ancestry is retained for 80 revisions. Very old edits can produce extra copies. A previous encrypted file is kept locally before each shared-file write. **Save recovery copy** downloads that file. Verification and stale-content checks reduce write risks. Storage-provider operations cannot guarantee atomicity across devices. Keep independent exports. Losing a passphrase prevents recovery of that export.

## Privacy and data lifecycle

The working database uses IndexedDB in the app profile. Local data is subject to device security and is not separately encrypted by NEXUS. Windows stores its profile and grant map in `%LOCALAPPDATA%\\NEXUSAtlas`. Uninstall preserves it. Android stores its database and grants in private app storage. Clearing Android app data or uninstalling removes that storage. Export first. **Disconnect** drops the source permission and cached entries. Clear activity separately to remove previously recorded titles. Native file viewers and external sync providers operate under their own permissions.

Transfer files use AES-256-GCM with a random 12-byte IV and a 16-byte salt, with PBKDF2-HMAC-SHA256 at 600,000 iterations. The encrypted file limit is 24 MB. No external analytics, paid API or cloud assistant is required. Android requests no Internet permission. Bundled scripts, fonts and model files are local. The native hosts restrict the web surface to their local origin. Third-party notices are under [app/licenses](app/licenses). Build and device testing details are under [docs](docs).
