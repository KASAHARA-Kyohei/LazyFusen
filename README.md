# LazyFusen

**Light as a sticky note. Powerful as Vim.**

Windows 10 / 11 と macOS 向けの軽量なテキストエディタです。空のメモを開いてすぐ入力できます。入力中は Esc で Vim の NORMAL モードに切り替わります。表示メニューから Vim 操作を無効にできます。

## 開発

Node.js 22.12 以降、pnpm 12、Rust が必要です。Rust は `rust-toolchain.toml` に従って rustup が選択します。macOSではXcode Command Line Toolsもインストールしてください。

```sh
pnpm install --frozen-lockfile
pnpm tauri dev
pnpm build
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml --locked
```

エディタ単体は `pnpm dev` でブラウザから確認できます。ファイル操作やOSのダイアログにはデスクトップアプリが必要です。
