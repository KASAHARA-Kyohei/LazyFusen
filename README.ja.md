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

[English](README.md) · 日本語

Windows 10 / 11 と macOS 向けのテキストエディタです。初回は空の付箋にすぐ入力でき、次回からは前回のタブを復元します。Esc で NORMAL モードに切り替わり、Space を押すと次のキーの候補が出ます。表示メニューで Vim 操作をオフにできます。アプリの利用はオフラインで完結し、テレメトリーはありません。

![Space でキーガイドを開き、ツリーで JSONL と Markdown を切り替えてメモを追記する様子](assets/demo-ja.gif)

初回はシステムの言語が日本語なら日本語、それ以外は英語で表示します。「表示 → Language · English」で英語に、「View → 言語 · 日本語」で日本語に切り替えられます。選択は次回起動時にも保持されます。

## インストール

開発版は GitHub にログインし、[main で成功した最新のビルド](https://github.com/KASAHARA-Kyohei/LazyFusen/actions/workflows/build.yml?query=branch%3Amain+is%3Asuccess) を開いて取得します。**Artifacts** から Windows は `LazyFusen-windows-x64`、Apple Silicon Mac は `LazyFusen-macos-arm64`、Intel Mac は `LazyFusen-macos-x64` を選び、ダウンロードした ZIP を展開してください。Windows 版にはインストーラーとポータブル版の ZIP が入っています。

正式版は公開後に [GitHub Releases](https://github.com/KASAHARA-Kyohei/LazyFusen/releases) から取得できます。

- **Windows x64** は NSIS の `*-setup.exe` を実行してください。必要に応じて付属の WebView2 Evergreen ランタイムをオフラインで導入します。ポータブル版は ZIP を展開して `lazyfusen.exe` を起動します。ポータブル版の利用には WebView2 の事前導入が必要です。セッションはどちらもユーザーのアプリデータ領域に保存します。 [WebView2 の配布とインストール](https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution)
- **macOS 13.3 以降** は Apple Silicon または Intel 用 DMG から `LazyFusen.app` を「アプリケーション」へコピーします。

### Mac での初回起動

配布版はアドホック署名で、Apple の公証は付いていません。

1. Mac の種類に合う DMG を開き、**LazyFusen** を「アプリケーション」にドラッグします。コピーしたアプリをダブルクリックします。
2. 開発元を確認できないという警告が出たら、いったん閉じます。信頼できる配布元から取得し、改ざんがないと確認できる場合に限り次に進みます。正式版では、ターミナルで `shasum -a 256 ` の後に DMG をドラッグして Enter を押し、表示された値と同じリリースの `SHA256SUMS.txt` の該当行を照合できます。
3. **システム設定 → プライバシーとセキュリティ** を開き、「セキュリティ」欄の LazyFusen の **このまま開く** をクリックします。必要に応じて認証し、「開く」を選びます。ボタンの表示期限が過ぎた場合はアプリをもう一度起動してください。

マルウェアやファイル破損の警告が出た場合は起動を中止し、入手元とファイルを確認してください。[Appleの起動手順](https://support.apple.com/ja-jp/102445)

### コマンドラインから開く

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

「表示 → キーバインド設定 → NORMALに戻る」に `jj` や `jk` などの半角英数字2文字を設定できます。INSERT 中に200ミリ秒以内に続けて押すと NORMAL に戻ります。空欄（初期値）で無効になり、Esc は引き続き使用できます。

WhichKey の表示を待たずに続けて入力できます。Esc でキャンセルします。「表示 → キーバインド設定」で連続入力と同時押しを変更し、標準の Ex コマンドに別名を追加できます。タブはドラッグ、またはタブにフォーカスして Alt+← / Alt+→ で並べ替えられます。文書内の検索・置換は Ctrl+F（macOS は Command+F も可）です。

`Space e` でエクスプローラーを開くと、フォーカスも移ります。表示中は、左端のエディタペインから `Ctrl+H` でエクスプローラーへ移動し、`Ctrl+L` でエディタに戻れます。`q` はエクスプローラーを閉じてエディタに戻る操作です。

ウィンドウの表示領域が幅 640 px 未満になると、エクスプローラーが自動で隠れ、編集欄が横幅いっぱいに広がります。幅を戻すと、縮小前に開いていたツリーが展開状態を保ったまま再表示されます。ウィンドウは表示領域を 320 × 240 論理 px まで縮められます。

エクスプローラー上で `?` を押すと操作一覧が表示されます。新規作成と名前変更は入力欄が開き、Enter で確定、Esc でキャンセルできます。選択しているフォルダ、または選択ファイルの親フォルダに作成します。

| キー | エクスプローラーの操作 |
| --- | --- |
| `j` / `k`、`h` / `l`、Enter | 上下移動、折りたたみ・親へ移動、展開・ファイルを開く |
| `a` / `A` | ファイル / フォルダ作成。`a` で `資料/` と入力するとフォルダになり、`資料/メモ.md` で途中のフォルダも作成できます。 |
| `r` / `b` | 名前変更 / 拡張子の前を選んで名前変更 |
| `y` / `x` / `p`、`Y` | コピー・切り取り・貼り付け、絶対パスのコピー |
| `c` / `m` | ルートからの相対パスを入力してコピー・移動。宛先の親フォルダは先に作成してください。 |
| `d` | 確認後にごみ箱へ移動 |
| `/`、`s` / `S` | フォルダ内のファイル検索、選択ファイルを左右 / 上下に分割して開く |
| `z`、`R`、`H`、`q` | すべて折りたたむ、再読み込み、隠しファイルの切り替え、ツリーを閉じる |

同名の項目がある場合は元の内容を保持します。主な操作は右クリックメニューからも利用できます。フォルダが未選択か削除済みの場合は、`a` / `A` でフォルダを選び直して作成を続けられます。作成を確定する前に入力した名前も保持します。

カーソルは近くの位置へ滑らかに移動します。「表示 → カーソルの動き」で 0〜160 ms を設定できます。既定は 80 ms で、0 にするとオフになります。長距離のジャンプ、マウスでの位置指定、IME 変換中、OS で動きの軽減を有効にした場合は即時に移動します。

Vim の `yy`、`yw`、範囲選択後の `y` は OS のクリップボードにもコピーします。`p` / `P` は外部アプリでコピーしたテキストも貼り付けられます。`dd` や `x` で削除した内容は内部に保持し、別のアプリに切り替えるか新しくコピーするまではそちらを優先します。名前付きレジスタは引き続き個別に指定できます。

「表示 → スクロールの動き」で、ホイールの縦スクロールと Vim の `Ctrl+D` / `Ctrl+U` の移動時間を 0〜320 ms に設定できます。既定は 160 ms です。0、または OS で動きの軽減を有効にすると通常のスクロールになります。トラックパッドなどの細かな入力は OS の挙動を維持します。カーソルの設定とは独立して保存されます。

エディタは Plain Text、Markdown、JavaScript、TypeScript、Python、Rust、JSON、JSONL（`.jsonl` / `.ndjson`）、HTML、CSS、YAML、SQL に対応します。文書の種類・文字コード・改行コードはステータスバーから変更できます。

### ウィンドウの前面固定

ツールバーのピン、または「表示 → 常に手前に表示」で切り替えます。初期設定はオフで、切り替えた設定は再起動後も復元されます。固定中も、背後のアプリで作業できます。

- macOSでは、他のアプリのフルスクリーンと同じSpaceに表示できます。固定中はLazyFusenがDockや `⌘Tab` の一覧から外れます。ピンを解除すると元に戻ります。
- Windowsでは、通常の最大化やボーダーレス全画面の手前に表示します。排他フルスクリーンや、同じく前面固定されたウィンドウに対する表示順はOSに依存します。

「表示 → ウィンドウの不透明度」で **50〜100%** の範囲を調整できます。変更はその場で反映され、再起動後も復元されます。「100%に戻す」で半透明を解除できます。macOS ではウィンドウ全体が半透明になり、Windows では標準のタイトルバーを残して編集画面が半透明になります。

### 他のアプリからメモを呼び出す

macOS は `⌘⌥⇧M`、Windows は `Ctrl+Alt+Shift+M` で LazyFusen を呼び出せます。作業中の LazyFusen、または前面固定中のウィンドウに対して同じキーを押すと非表示になります。メモ、タブ、編集中の文書は開いたままです。

「表示 → キーバインド設定」の「表示・非表示（グローバル）」で変更できます。「キーを記録」を押して同時押しを入力するか、`Ctrl+Alt+M` のように直接入力してください。空欄で無効になります。OS に登録を拒否された場合は、変更前の設定が維持されます。macOS は複数のアプリに同じキーの登録を許す場合があるため、別のアプリの操作と重なる場合はキーを変更してください。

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
- ロゴ原本は `assets/logo.svg` です。`pnpm tauri icon assets/logo.svg` でアイコンを再生成できます。デスクトップで使用する `icon.icns`、`icon.ico`、`icon.png` をコミットしています。

### GitHub Releases への配布

1. `main` を push し、Actions の「Build and test」で Windows x64、macOS Apple Silicon、macOS Intel のビルド結果を確認します。検証用のファイルは実行結果の Artifacts から取得できます。
2. 配布するコミットにバージョンタグを付けて push します。タグには `v` に続けてバージョン番号を指定します。バージョンを変更するときは `package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml` の値をそろえ、`Cargo.lock` も更新します。
3. タグのビルドがすべて通過すると、Releases に下書きができます。Windows x64 の NSIS インストーラーとポータブル ZIP、macOS 2 種類の DMG、`SHA256SUMS.txt` を確認して公開します。

初回のビルドと下書き作成には、GitHub Actions が発行する `GITHUB_TOKEN` を使います。Windows のインストーラーはコード署名なしで生成されます。

## Windows 実機の確認手順

Windows 10 / 11 x64 それぞれで、できればクリーンな VM を使って確認してください。

| 確認項目 | 手順と期待結果 |
| --- | --- |
| インストーラー | ネットワークを切って NSIS を実行し、WebView2 がない環境でもインストール後に起動できることを確認する。WebView2 導入済みの状態でポータブル ZIP を展開し、インストーラーを使わずに起動する。 |
| 関連付けと右クリック | 日本語名の `.txt` と `.md` を「プログラムから開く」で開く。ファイルとフォルダの右クリックメニューを確認する。アプリ起動中に別のファイルを開き、同じウィンドウにタブが追加されることを確認する。アンインストール後は右クリック項目が消えることを確認する。 |
| Vim とクリップボード | 日本語を選択して `y`、別の行で `yy` を試し、それぞれメモ帳で Ctrl+V する。逆にメモ帳から別の文字列をコピーし、LazyFusen の NORMAL で `p` / `P` を試す。 |
| 日本語入力 | Microsoft IME で「日本語の付箋」を変換し、候補選択と Enter の確定を試す。変換中に Esc を使い、確定前に NORMAL へ切り替わらないことを確認する。確定後の Esc で NORMAL に戻れることを確認する。 |
| 保存と競合 | UTF-8 BOM / CP932 の CRLF ファイルを開き、編集して上書きし、元の形式で読み直す。未保存のまま別アプリで元ファイルを変更し、保存時の確認をキャンセルすると元ファイルが外部編集のままであることを確認する。 |
| ドロップとごみ箱 | 日本語名のファイルとフォルダをエクスプローラーからドロップする。ファイルを削除して確認ダイアログを承認し、ごみ箱へ移ることを確認する。 |
| 小さいウィンドウ | エクスプローラーを開いてフォルダを展開し、ウィンドウを狭める。ツリーが隠れて編集欄にフォーカスが移り、再び広げるとツリーの展開状態が戻ることを確認する。最小サイズに縮めた状態で編集とメニュー操作を試す。 |
| 前面固定 | ツールバーのピンをオンにし、同じモニターで別アプリを最大化して入力する。別アプリに入力しながらLazyFusenが手前に残ることを確認する。ブラウザーのF11全画面でも試す。LazyFusenを再起動してピンが復元され、解除すると通常の重なり順に戻ることを確認する。 |
| 不透明度 | 背後に別アプリのウィンドウを置き、「表示 → ウィンドウの不透明度」で 50% にする。編集画面から背後が見え、文字入力やウィンドウ操作ができることを確認する。前面固定と表示切り替え、再起動後の復元、「100%に戻す」も試す。 |
| グローバルショートカット | 別のアプリにフォーカスし、`Ctrl+Alt+Shift+M` で LazyFusen を呼び出す。再度押して隠れ、呼び戻すと未保存の編集が残ることを確認する。最小化時の呼び出し、別キーへの変更と再起動後の復元、空欄での無効化も試す。 |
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
- フォルダ検索はリポジトリの `.gitignore` を適用し、`.git`、`node_modules`、`dist`、`target`、`.next`、`.venv` を除外します。探索は最大 20 万項目です。ファイル名検索は一致度の高い順に最大 300 件、全文検索は一致した先頭 300 行を表示します。全文検索では 2 MiB を超えるファイルを飛ばし、読み込み量が 512 MiB に達すると次のファイルから探索を打ち切ります。
- エクスプローラーではシンボリックリンクや特殊ファイルを表示対象から外します。ごみ箱に移動できない場合はエラーを表示します。
- Windows 実機と GitHub Actions 上での実行結果は [PROGRESS.md](PROGRESS.md) に記録します。

## 開発への参加

不具合は [Issues](https://github.com/KASAHARA-Kyohei/LazyFusen/issues) に、OS、アプリのバージョン、再現手順、期待した結果と実際の結果を添えて報告してください。サンプルには架空のデータを使ってください。

プルリクエストには変更の目的、確認した OS、実行したテストを記載してください。セットアップと検証コマンドは「開発と配布」にあります。

## ライセンス

LazyFusen 本体には [MIT ライセンス](LICENSE) を適用します。依存ライブラリにはそれぞれのライセンスが適用されます。使用するバージョンは [pnpm-lock.yaml](pnpm-lock.yaml) と [Cargo.lock](src-tauri/Cargo.lock) で確認できます。
