# 開発状況

| 段階 | 実装済み | 確認済み |
| --- | --- | --- |
| Phase 1 基本エディタ | 編集、Vim 6 モード、保存、タブ、テーマ、文字コード・改行表示、遅延言語読み込み | TypeScript の型チェック、Vite のビルド、Vitest、macOS の Rust テストとデバッグビルド。Chromium で日本語挿入、IME の合成キー、Vim、検索・置換を確認。 |
| Phase 2 キーボード操作 | エクスプローラー、外部変更検知、WhichKey、ファイル名・全文検索、分割、キーバインド設定 | macOS の Rust テストで CP932 検索、除外、キャンセル、ファイル操作を確認。Chromium で IPC を模擬し、WhichKey の連続入力、分割と Undo、検索の行移動、外部変更の確認を検証。 |
| Phase 3 復元と配布 | セッションとウィンドウ復元、安全な自動保存、起動・メモリ・読み込み計測、ロゴ、CLI 引数、配布用ワークフロー | macOS arm64 のリリース `.app` と DMG を生成し、DMG のチェックサムを検証。実行ファイルを起動して日本語パス、UTF-8 BOM / CRLF、強制終了後の未保存文書・カーソル・最近のファイルの復元を確認。Chromium で終了前バックアップ、自動上書きの既定と有効化、Ex 別名を確認。 |

最終チェックでは Vitest 5 件と Rust 7 件が通過しました。GitHub Actions の定義は actionlint で検証しました。

## 検証が残っている項目

- Windows 10 / 11 の実機で NSIS、WebView2、ポータブル ZIP、ファイル関連付け、右クリックメニュー、ごみ箱、ドロップ、Microsoft IME を確認する。[Windows 実機の確認手順](README.md#windows-実機の確認手順)
- macOS Intel と Windows のビルドは GitHub Actions の実行環境で確認する。この作業フォルダには GitHub リモートが未設定のため、ワークフローの実行とリリースの公開は未実施。
- macOS では入力処理のブラウザ検証を実施済み。実物の日本語 IME による候補変換は未確認。
- Windows 標準メモ帳との実測比較は未実施。[性能の計測](README.md#性能の計測)

CodeMirror の Vim 互換性や検索・ファイルサイズの上限は [README の既知の制約](README.md#既知の制約) に記載しています。
