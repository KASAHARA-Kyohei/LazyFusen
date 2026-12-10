# LazyFusen

**Light as a sticky note. Powerful as Vim.**

Windows 10 / 11 と macOS 向けのテキストエディタです。起動時は空の付箋に入力できます。Esc で NORMAL モードに切り替わり、Space を押すと次のキーの候補が出ます。表示メニューで Vim 操作をオフにできます。アプリの利用はオフラインで完結し、テレメトリーはありません。

## インストール

- **Windows x64** は NSIS の `*-setup.exe` を実行してください。必要に応じて付属の WebView2 Evergreen ランタイムをオフラインで導入します。ポータブル版は ZIP を展開して `lazyfusen.exe` を起動します。ポータブル版の利用には WebView2 の事前導入が必要です。セッションはどちらもユーザーのアプリデータ領域に保存します。 [WebView2 の配布とインストール](https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution)
- **macOS 13.3 以降** は Apple Silicon または Intel 用 DMG から `LazyFusen.app` を「アプリケーション」へコピーします。リポジトリの標準ビルドでは配布用署名・公証を行いません。配布時は利用環境に応じて署名・公証してください。

日本語を含むパスやスペースを含むパスは、コマンドラインでは引用符で囲みます。

```powershell
& .\lazyfusen.exe "C:\作業 フォルダ" "C:\作業 フォルダ\メモ.txt"
```

```sh
open -a LazyFusen --args "$PWD" "$PWD/メモ.txt"
```

NSIS 版は `.txt`、`.log`、`.md`、`.markdown` を関連付けの対象として登録します。使用する既定のアプリは Windows の「既定のアプリ」で選べます。エクスプローラーでファイル・フォルダを右クリックすると「LazyFusenで開く」が使えます。Windows 11 では「その他のオプションを確認」に表示される場合があります。

## 操作

| キー | 操作 |
| --- | --- |
| `Esc` / `i` | NORMAL / INSERT に切り替え |
| `v` / `Shift+V` / `Shift+R` / `:` | VISUAL / VISUAL LINE / REPLACE / COMMAND |
| `Space e` | エクスプローラー |
| `Space f f` / `Space f r` | ファイル名検索 / 最近開いたファイル |
| `Space s g` | フォルダ内の文字列検索 |
| `Space b d` | 現在のタブを閉じる |
| `Space w s` / `Space w v` | 上下 / 左右に分割 |
| `Shift+H` / `Shift+L` | 前 / 次のタブ |
| `Ctrl+H` / `Ctrl+L` / `Ctrl+J` / `Ctrl+K` | 左 / 右 / 下 / 上のペインへ |
| `:w` / `:q` / `:wq` / `:q!` | 保存 / 閉じる / 保存して閉じる / 編集を破棄して閉じる |
| `Ctrl+S` / `Ctrl+Shift+P` | 保存 / コマンドパレット。macOS は Command も使用可 |

WhichKey の表示を待たずに続けて入力できます。Esc でキャンセルします。「表示 → キーバインド設定」で連続入力と同時押しを変更し、標準の Ex コマンドに別名を追加できます。タブはドラッグ、またはタブにフォーカスして Alt+← / Alt+→ で並べ替えられます。文書内の検索・置換は Ctrl+F（macOS は Command+F も可）です。

`Space e` でエクスプローラーを開くと、フォーカスも移ります。表示中は、左端のエディタペインから `Ctrl+H` でエクスプローラーへ移動し、`Ctrl+L` でエディタに戻れます。`q` はエクスプローラーを閉じてエディタに戻る操作です。

エクスプローラーでは `j/k` で移動、`h/l` で折りたたみ・展開、Enter で開きます。`a`（作成）、`r`（名前変更）、`d`（ごみ箱）、`y/x/p`（コピー・切り取り・貼り付け）、`R`（再読み込み）、`H`（隠しファイル）、`q`（閉じる）は右クリックメニューやツールバーからも操作できます。同名項目は上書きせず、削除前に確認します。

エディタは Plain Text、Markdown、JavaScript、TypeScript、Python、Rust、JSON、HTML、CSS、YAML、SQL に対応します。文書の種類・文字コード・改行コードはステータスバーから変更できます。

## 保存と復元

- UTF-8、UTF-8 BOM、CP932（Shift-JIS 互換）と LF / CRLF に対応します。BOM の有無を確認し、BOM がなければ UTF-8、CP932 の順に判定します。保存には開いたときの形式を使用します。混在する改行は多数派に統一され、同数なら LF になります。CP932 で表現できない文字があれば保存を中断します。
- 開いているファイルが外部で変わると、未編集のタブは読み直します。編集中は内容を保持し、上書き時に確認します。通常の保存は同じフォルダの一時ファイルから置き換え、書き込み失敗時に元の本文を残します。
- タブ順、分割、カーソル、最近のファイル、フォルダ、ウィンドウの位置とサイズを記録し、未保存の内容は約 700 ms ごとに復元用データへ書き出します。終了時にも書き出します。強制終了では、直前の未書き出し分が失われることがあります。
- 「既存ファイルを自動保存」は初期設定でオフです。有効にすると編集が約 1.2 秒止まったときに既存ファイルを保存します。未命名のメモと外部変更が競合しているファイルは復元用バックアップに残ります。
- バックアップの保存先は macOS が `~/Library/Application Support/com.lazyfusen.editor/`、Windows が `%LOCALAPPDATA%\com.lazyfusen.editor\` です。内容を別の領域で検証する場合は `LAZYFUSEN_DATA_DIR` に絶対パスを指定できます。

## 開発と配布

Node.js 22.12 以降、pnpm 12、rustup を用意してください。macOS は Xcode Command Line Tools、Windows は Visual Studio の C++ Build Tools と WebView2 を用意してください。Rust は `rust-toolchain.toml` で固定しています。

```sh
pnpm install --frozen-lockfile
pnpm tauri dev
pnpm build
pnpm test
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo check --manifest-path src-tauri/Cargo.toml --locked
cargo test --manifest-path src-tauri/Cargo.toml --locked
```

- macOS の配布ビルドは `CI=true pnpm tauri build --bundles app,dmg --ci -- --locked` です。
- Windows x64 の配布ビルドは `pnpm tauri build --target x86_64-pc-windows-msvc --bundles nsis --ci -- --locked` です。
- GitHub Actions は Windows x64、macOS arm64、macOS x64 でチェック・テスト・パッケージ生成を実行します。成果物は各実行の Artifacts に出力します。3 つのマニフェストのバージョンをそろえて `v0.1.0` 形式のタグを push すると、チェックサム付き成果物が下書きリリースに添付されます。
- ロゴ原本は `assets/logo.svg` です。`pnpm tauri icon assets/logo.svg` でアイコンを再生成できます。デスクトップで使用する `icon.icns`、`icon.ico`、`icon.png` をコミットしています。

## Windows 実機の確認手順

Windows 10 / 11 x64 それぞれで、できればクリーンな VM を使って確認してください。

| 確認項目 | 手順と期待結果 |
| --- | --- |
| インストーラー | ネットワークを切って NSIS を実行し、WebView2 がない環境でもインストール後に起動できることを確認する。WebView2 導入済みの状態でポータブル ZIP を展開し、インストーラーを使わずに起動する。 |
| 関連付けと右クリック | 日本語名の `.txt` と `.md` を「プログラムから開く」で開く。ファイルとフォルダの右クリックメニューを確認する。アプリ起動中に別のファイルを開き、同じウィンドウにタブが追加されることを確認する。アンインストール後は右クリック項目が消えることを確認する。 |
| 日本語入力 | Microsoft IME で「日本語の付箋」を変換し、候補選択と Enter の確定を試す。変換中に Esc を使い、確定前に NORMAL へ切り替わらないことを確認する。確定後の Esc で NORMAL に戻れることを確認する。 |
| 保存と競合 | UTF-8 BOM / CP932 の CRLF ファイルを開き、編集して上書きし、元の形式で読み直す。未保存のまま別アプリで元ファイルを変更し、保存時の確認をキャンセルすると元ファイルが外部編集のままであることを確認する。 |
| ドロップとごみ箱 | 日本語名のファイルとフォルダをエクスプローラーからドロップする。ファイルを削除して確認ダイアログを承認し、ごみ箱へ移ることを確認する。 |
| 復元 | タブを複数開き、カーソル移動と未保存編集の後で 2 秒待ってからタスク マネージャーで強制終了する。再起動し、編集、タブ、カーソル、フォルダ、ウィンドウを確認する。元ファイルが自動上書きされていないことも確認する。 |

## 性能の計測

「表示 → パフォーマンス」でエディタが操作可能になるまでの時間、アプリ本体の常駐メモリ、最後に開いたファイルの Rust 側読み込み時間を確認できます。読み込み時間にはディスク読み込みとデコードを含みます。WebView の別プロセスはアプリ内のメモリ表示に含まれません。

Windows 標準メモ帳との比較には、同じ PC、ディスク、文書、表示状態を使います。比較対象のメモ帳は新規ウィンドウが開くように設定し、テスト中は両アプリを同時起動しません。

1. コールドスタートを比較する場合は、計測ごとに Windows を再起動し、片方のアプリだけを起動します。60 fps 以上の画面録画で起動操作からエディタに入力可能になるまでを計測し、各アプリ 5 回の中央値を取ります。連続起動の数値はウォームスタートとして別に記録します。
2. 空の文書を 10 秒表示し、タスク マネージャーの「プロセス」で各アプリグループのメモリを記録します。表示される WebView2 プロセスも同じグループに含めます。
3. 同じ UTF-8 の 1 MiB と 10 MiB ファイルをそれぞれ開き、確定操作から本文の表示までの時間を録画で比較します。各 5 回の中央値とファイルサイズを記録します。LazyFusen のアプリ内の読み込み時間も併記すると、表示までの時間と区別できます。

macOS で起動時間を端末にも出すには、配布版の `Contents/MacOS/lazyfusen` を `LAZYFUSEN_BENCH=1` 付きで起動します。

## 既知の制約

- Vim 操作は CodeMirror の拡張に依存します。LazyVim プラグイン、Lua 設定、Neovim の端末、任意の Ex シェル実行には対応していません。分割は 2 ペインまでで、同じタブを表示した両ペインは文書・Undo・カーソルを共有します。再起動後に復元するのはタブと文書の状態までで、Undo 履歴の復元は行いません。
- 2 MiB 以上の文書を開く場合は、構文解析・折り返しを抑えます。編集できるファイルは最大 32 MiB、復元用バックアップは最大 128 MiB です。
- フォルダ検索は `.git`、`node_modules`、`dist`、`target` などと Git の無視設定を除外します。300 件の結果、20 万項目、全文検索 512 MiB の探索上限を設けています。全文検索では 2 MiB を超えるファイルをスキップします。
- エクスプローラーではシンボリックリンクや特殊ファイルを表示対象から外します。ごみ箱に移動できない場合はエラーを表示します。
- Windows 実機と GitHub Actions 上での実行結果は [PROGRESS.md](PROGRESS.md) に記録します。
