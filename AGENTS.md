# AGENTS

- 日本語で簡潔かつ丁寧に回答する。不明な仕様は質問する。
- 検証した変更は機能単位でコミットする。Windowsの実機確認とCIのビルドは区別して記録する。
- `src/` は React、設定、CodeMirror。入力中の文書と Undo 履歴は CodeMirror が保持する。
- `src-tauri/` は OS ダイアログ、ファイルI/O、検索、復元、バンドル設定。重いI/Oはバックグラウンドで実行する。
- `assets/` はロゴ原本。`.github/workflows/` はCIと配布。`PROGRESS.md` に段階ごとの検証と既知の制約を記録する。
- 変更後は `pnpm build`、`pnpm test`、`cargo fmt --manifest-path src-tauri/Cargo.toml --check`、`cargo test --manifest-path src-tauri/Cargo.toml --locked` を実行する。
