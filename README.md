<h1 align="center">
  <img src="assets/logo.svg" width="84" alt=""><br>
  LazyFusen
</h1>

<p align="center"><strong>Light as a sticky note. Powerful as Vim.</strong></p>

<p align="center">
  <a href="https://github.com/KASAHARA-Kyohei/LazyFusen/releases"><img alt="GitHub Releases" src="https://img.shields.io/badge/download-Releases-a6e3a1"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-f9e2af"></a>
  <a href="https://github.com/KASAHARA-Kyohei/LazyFusen/actions/workflows/build.yml"><img alt="Build and test" src="https://github.com/KASAHARA-Kyohei/LazyFusen/actions/workflows/build.yml/badge.svg?branch=main"></a>
  <img alt="Windows 10/11 and macOS" src="https://img.shields.io/badge/platform-Windows%2010%2F11%20%7C%20macOS-89b4fa">
</p>

English · [日本語](README.ja.md)

LazyFusen is an offline text editor for Windows 10/11 and macOS. Start typing in a blank note, pin it above another app, or open a folder and search across files. LazyFusen saves recovery copies locally and collects no telemetry.

![Open the Space key guide, switch between JSONL and Markdown in the file tree, and edit a note](assets/demo.gif)

LazyFusen starts in Japanese on Japanese systems and English elsewhere. To switch languages, open the third menu (View) and select its first item. The app remembers your choice. CodeMirror provides Vim editing, so you can use it without installing Neovim.

## Install

For a development build, sign in to GitHub and open the latest successful [Build and test run on main](https://github.com/KASAHARA-Kyohei/LazyFusen/actions/workflows/build.yml?query=branch%3Amain+is%3Asuccess). Under **Artifacts**, download `LazyFusen-windows-x64`, `LazyFusen-macos-arm64`, or `LazyFusen-macos-x64`. Extract the downloaded ZIP first. The Windows archive contains both the installer and a separate portable ZIP.

Stable builds will appear on [GitHub Releases](https://github.com/KASAHARA-Kyohei/LazyFusen/releases) once published.

| Platform | Package | Instructions |
| --- | --- | --- |
| Windows x64 | `*-setup.exe` | Run the NSIS installer. It includes the offline WebView2 installer. |
| Windows x64, portable | `LazyFusen-windows-x64-portable.zip` | Install [WebView2](https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution), extract the ZIP, and run `lazyfusen.exe`. |
| macOS 13.3 or later | Apple Silicon (`arm64`) or Intel (`x64`) DMG | Open the disk image and drag LazyFusen into Applications. |

The Windows installer is unsigned. It registers handlers for `.txt`, `.log`, `.md`, and `.markdown`. Select LazyFusen in Default Apps or use the LazyFusen context menu item in File Explorer. On Windows 11, look under **Show more options**.

### First launch on macOS

These builds use ad hoc signing without Apple notarization.

1. Open the DMG for your Mac, drag **LazyFusen** into **Applications**, then launch it from Applications.
2. If macOS cannot verify the developer, dismiss the alert. Continue only if you trust the source and have verified the download. For a release, compare the output of `shasum -a 256 <file.dmg>` (replace `<file.dmg>` with the actual path) with the matching entry in `SHA256SUMS.txt`.
3. Open **System Settings → Privacy & Security**. Find LazyFusen under Security, click **Open Anyway**, authenticate if prompted, and confirm **Open**. Try launching the app again if the option has expired.

If macOS reports malware or a damaged file, stop and check the download. [Apple’s guide to opening Mac apps](https://support.apple.com/en-us/102445)

### Open from the command line

To open a folder and a file together, pass both paths on the command line.

```powershell
& .\lazyfusen.exe "C:\My Notes" "C:\My Notes\notes.txt"
```

```sh
open -a LazyFusen --args "$PWD" "$PWD/notes.txt"
```

## Start editing

Type directly into a new note. Press `Esc` to enter Normal mode, then `Space` to see available commands. Type a sequence at your own pace or press `Esc` to cancel. Toggle Vim editing with **View → Vim Mode** and customize shortcuts and Ex aliases under **View → Keyboard Shortcuts**.

Set **Return to NORMAL** to two letters or digits such as `jj` or `jk`. Type them within 200 ms in Insert mode. Leave it blank (default) to disable the sequence. `Esc` still works.

| Keys | Action |
| --- | --- |
| `Esc` / `i` | Normal / Insert mode |
| `v` / `V` / `R` / `:` | Visual / Visual Line / Replace / Command mode |
| `Space e` | Toggle the file explorer |
| `Space f f` / `Space f r` | Find files / recent files |
| `Space s g` | Search file contents in the current folder |
| `Space b d` | Close the current tab |
| `Space w s` / `Space w v` | Split top and bottom / side by side |
| `H` / `L` | Previous / next tab |
| `Ctrl+H` / `Ctrl+L` / `Ctrl+J` / `Ctrl+K` | Move left / right / down / up between panes |
| `:w` / `:q` / `:wq` / `:q!` | Save / close / save and close / discard and close |
| `Ctrl+S` / `Ctrl+F` / `Ctrl+Shift+P` | Save / find and replace / command palette. On macOS, Command also works here. |

Drag tabs to reorder them or focus a tab and press `Alt+←` or `Alt+→`.

Use `yy`, `yw`, or Visual mode followed by `y` to copy to the system clipboard. Paste with `p` or `P`. After `dd` or `x`, paste uses the deleted text until you switch apps or copy again. You can also specify a named register.

Choose the language, encoding, and line endings in the status bar. Language modes include plain text, Markdown, JavaScript, TypeScript, Python, Rust, JSON, JSON Lines (`.jsonl` and `.ndjson`), HTML, CSS, YAML, and SQL.

### File explorer

Press `Space e` to open and focus the tree. Move from the leftmost editor to the tree with `Ctrl+H` and back with `Ctrl+L`. Press `?` in the tree for help.

| Keys | Action |
| --- | --- |
| `j` / `k` | Move down / up |
| `h` / `l` / `Enter` | Collapse or go to parent / expand / open |
| `a` / `A` | Create a file / folder. With `a`, enter `notes/` for a folder or `notes/today.md` to create missing parents too. |
| `r` / `b` | Rename / select just the base name for renaming |
| `y` / `x` / `p` / `Y` | Copy / cut / paste / copy absolute path |
| `c` / `m` | Copy / move to a path relative to the root. Create the destination parent first. |
| `d` | Confirm and move to trash |
| `/` / `s` / `S` | Find files / open beside / open above or below |
| `z` / `R` / `H` / `q` | Collapse all / refresh / toggle hidden files / close the tree |

New items go into the selected folder or the selected file's parent. Press `Enter` to confirm or `Esc` to cancel. If the root is missing, select a folder to continue. The explorer preserves existing items on name conflicts. Right-click an item for common actions.

### Keep a note within reach

Show or hide the running app with **Ctrl+Alt+Shift+M** on Windows or **⌘⌥⇧M** on macOS. To change the shortcut, open **View → Keyboard Shortcuts → Show or hide (global)**. Clear the field to disable it.

Use the pin button to keep a note above other apps. On macOS, pinned notes can share a full-screen Space and disappear from the Dock and app switcher while pinned. Windows controls stacking over exclusive full-screen apps and other pinned windows.

- Adjust opacity from 50% to 100% under **View → Window Opacity**. This affects the entire window on macOS and the content area on Windows.
- Below 640 px wide, the explorer hides until you widen the window. The minimum content size is 320 × 240 logical pixels.
- Set cursor motion under **View → Cursor Motion** (0–160 ms, default 80). Set wheel and `Ctrl+D` / `Ctrl+U` scrolling under **View → Scrolling** (0–320 ms, default 160). Set either to zero to disable it. Both respect reduced motion.

## Files and recovery

LazyFusen detects UTF-8 with or without a BOM and falls back to CP932 (Shift-JIS compatible). Saving preserves the detected format. Mixed line endings follow the majority, with LF winning ties. Saving stops if CP932 cannot represent a character.

External changes reload clean tabs. If you have local edits, LazyFusen asks before overwriting the file. Normal saves write to a temporary file in the same directory before replacing the original.

Recovery snapshots include unsaved text, tabs, splits, cursor positions, recent files, the folder, and window geometry. LazyFusen backs up changes about every 700 ms and on exit. A crash can lose the most recent edits. Both installed and portable builds use local app data.

- Windows — `%LOCALAPPDATA%\com.lazyfusen.editor\`
- macOS — `~/Library/Application Support/com.lazyfusen.editor/`

If a session write stays locked after two retries, LazyFusen tries `%LOCALAPPDATA%\com.lazyfusen.editor-recovery\` on Windows or the `recovery` subfolder on macOS and in custom data directories. Once that location contains a session, subsequent launches use it. The original backup stays in place. If both locations fail, save your notes manually before quitting. A window-position warning alone means the notes were backed up.

Set `LAZYFUSEN_DATA_DIR` to an absolute path to isolate test sessions. Autosave to existing files is opt-in (**Autosave Existing Files**). It runs after about 1.2 seconds of inactivity. Untitled notes and files with conflicting changes stay in recovery storage.

## Build from source

Install Node.js 22.12 or later, pnpm 12, and rustup. The repository pins Rust in [rust-toolchain.toml](rust-toolchain.toml). Use Xcode Command Line Tools on macOS or Visual Studio C++ Build Tools and WebView2 on Windows.

```sh
git clone https://github.com/KASAHARA-Kyohei/LazyFusen.git
cd LazyFusen
pnpm install --frozen-lockfile
pnpm tauri dev
```

Run the checks from the repository root.

```sh
pnpm build
pnpm test
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo check --manifest-path src-tauri/Cargo.toml --locked
cargo test --manifest-path src-tauri/Cargo.toml --locked
```

### Packaging

- macOS — `CI=true pnpm tauri build --bundles app,dmg --ci -- --locked`
- Windows x64 — `pnpm tauri build --target x86_64-pc-windows-msvc --bundles nsis --ci -- --locked`
- Icons — `pnpm tauri icon assets/logo.svg` regenerates the desktop icons from the [original logo](assets/logo.svg).

The [build workflow](.github/workflows/build.yml) uploads artifacts for all three platforms on pushes to `main`. For a release, align the versions in `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml`, update `Cargo.lock`, and push a matching `vX.Y.Z` tag. Review both DMGs, the Windows installer, the portable ZIP, and `SHA256SUMS.txt` in the draft before publishing.

### Verification

Test Windows 10 and 11 x64 separately. Check offline installation, portable startup, file associations, context menus, Japanese IME composition, clipboard exchange with Notepad, CP932 saves, external changes, drag and drop, and trash. Try resizing, pinning, opacity, and the global shortcut while another app has focus. Force-quit after editing, then verify that the session returns and the original file still has its saved contents. [Detailed Windows checklist in Japanese](README.ja.md#windows-実機の確認手順)

**View → Performance** shows startup time, resident memory for the main process, and the last file's read and decode time. To compare with Windows Notepad, use the same PC and window size. Record five cold starts per app with a reboot between runs and compare median time to first input. After ten seconds idle, measure the entire process group in Task Manager, including WebView2. Repeat file opening with the same 1 MiB and 10 MiB UTF-8 files and time until text appears. On macOS, launch `Contents/MacOS/lazyfusen` with `LAZYFUSEN_BENCH=1` for terminal timing.

## Limits

- Vim support comes from CodeMirror. LazyVim plugins, Lua configuration, Neovim terminals, and shell commands are unsupported. Two panes showing the same tab share edits, undo history, and cursor position. Undo history lasts for the current session.
- Syntax parsing and wrapping turn off at 2 MiB. The file limit is 32 MiB and the recovery limit is 128 MiB.
- Folder searches follow repository `.gitignore` rules and skip `.git`, `node_modules`, `dist`, `target`, `.next`, and `.venv`. They scan up to 200,000 entries. File search ranks matching paths and returns the top 300. Content search returns the first 300 matching lines, skips files over 2 MiB, and stops opening files after scanning 512 MiB.
- The explorer skips symlinks and special files. It reports an error if moving an item to the trash fails.

## Contributing

For a bug report, include your OS, LazyFusen version, steps to reproduce, expected behavior, and actual result. Use fictional data in examples. [Open an issue](https://github.com/KASAHARA-Kyohei/LazyFusen/issues)

For a pull request, describe the change, the platforms you tested, and the checks you ran. The React and CodeMirror frontend lives in `src/`. Rust code for native windows, file access, search, and recovery lives in `src-tauri/src/`.

## License

LazyFusen is available under the [MIT License](LICENSE). Third-party components retain their own licenses. The [pnpm lockfile](pnpm-lock.yaml) and [Cargo lockfile](src-tauri/Cargo.lock) identify dependency versions.
