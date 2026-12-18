# sb3-to-pwa

Scratch / TurboWarp の作品（.sb3）を、iPhone や Android のホーム画面に追加できるアプリ（PWA）のファイルに変換する Web ツール。
変換はブラウザの中だけで行い、作品をサーバーに送らない。

## 使い方
画像入りの手順書（別の PC での準備から公開まで）: [`docs/how-to.html`](docs/how-to.html)

1. ツールのページを開く（GitHub Pages で公開予定）
2. .sb3 をドロップする（またはクリックして選ぶ）
3. アプリの名前・色・アイコンを決め、プレビューで動きを確かめる
4. 「PWA のファイルを作ってダウンロード」→ zip を展開し、中身を GitHub のリポジトリに上げて Pages を有効にする

### コマンドで変換する（AI のコーディングエージェントから使うとき）
Windows の PowerShell では `npm run convert -- --name ...` の `--` が消えて、オプションが npm に渡ってしまう。どのシェルでも動く `node tools/convert.mjs` `node tools/publish.mjs` の形で書く（`npm run convert` `npm run pages` はオプションの無いときだけ）。
```bash
npm install                      # 1 回だけ（playwright-core。ブラウザは入っている Chrome / Edge を使う）
node tools/convert.mjs works/作品.sb3 --name "アプリの名前" --icon-text "ア"
node tools/convert.mjs --help        # オプションの全部（短い名前・色・アイコンを ステージの画面 / 画像 から など）
```
画面のツールを見えないブラウザで開いて同じ操作をするので、できる zip は画面で作ったものと同じ。出力は `out/<英数字の名前>/` に
`<名前>-pwa.zip`・`app/`（展開したもの）・`icon.png`・`check-start.png`・`check-running.png`（できた PWA をスマホの大きさで開いた画面）。
終わりのコードは 0 = できた、2 = できたが問題あり（素材が見つからない・PWA でエラー）、1 = 作れなかった。
### GitHub Pages に公開する（zip からリポジトリの作成・公開まで）
```bash
node tools/publish.mjs out/作品/作品-pwa.zip --repo リポジトリ名          # することを表示するだけ
node tools/publish.mjs out/作品/作品-pwa.zip --repo リポジトリ名 --yes    # Public のリポジトリを作り、Pages を有効にして、開けるまで待つ
node tools/publish.mjs out/作品/作品-pwa.zip --repo リポジトリ名 --update --yes   # 作品を直したときの入れ替え
```
GitHub の操作は `gh`（GitHub CLI・先に `gh auth login`）。公開したリポジトリには目印の `.sb3-to-pwa` を置き、`--update` は目印のある
リポジトリだけを入れ替える（ほかのリポジトリを消さないため）。エージェント用の手順はスキル `publish-pwa`
（`.grok/skills/` が Grok Build 用・`.claude/skills/` が Claude Code 用で、中身は同じ。`npm test` が同じかを確かめる）。

Grok Build などのエージェントは `AGENTS.md` を読む（子どもと作品をアプリにするときの進め方と守ること）。

TurboWarp でステージの大きさを変えた作品（例 360×780）は、「高度な設定を保存する」を押してから保存した .sb3 を使う。
大きさなどの設定はステージのコメント `_twconfig_` から読み取る。

## できること
- `_twconfig_` からステージの大きさ・FPS・ターボ・補間・高画質ペン・制限の解除を読み取って、そのまま再生する
- 作品に入っていない素材（Scratch の標準の音など）を `assets.scratch.mit.edu` から取って sb3 に入れ直す（オフラインでも鳴るように）
- キーボードのブロックを使っている作品に注意を出す（スマホでは操作できないため）
- アイコンを 文字 / 画像 / ステージの画面 から作る（512・192・180 px）
- 出力: `index.html` `project.sb3` `scaffolding-min.js` `manifest.webmanifest` `sw.js` `icons/` `LICENSES/` `README.txt`

出力した PWA は、最初に「タップしてはじめる」を出してから旗を押す（iPhone はタップのあとでないと音が出ないため）。
表示はノッチ・ホームバーを避けた安全な範囲に収め、Service Worker で全ファイルを保存してオフラインでも起動する。
作品を変換し直すと版（`sw.js` の VERSION）が変わり、次に開いたときに入れ替わる。

## ファイル
| ファイル | 役割 |
|---|---|
| `index.html` `style.css` `app.js` | ツールの画面 |
| `convert.js` | 変換処理（sb3 の読み取り・素材の補充・zip の組み立て） |
| `template/` | 出力する PWA の雛形（`index.html` の `{{...}}` を埋める・`player.js` はそのまま入れる） |
| `vendor/scaffolding-min.js` | 作品の再生部品。`@turbowarp/packager@3.13.0` の `dist/scaffolding/` から取ったもの（sha256 `198cc472feabc376fa919d0ce7f24f19af22b41517675d9f19265dabc6841747`） |
| `tools/convert.mjs` | コマンドで変換する（`node tools/convert.mjs`）。`tools/browser.mjs` は配信とブラウザの起動（テストと共通）・`tools/serve.mjs` は `npm start` |
| `tools/publish.mjs` `tools/zip.mjs` | GitHub のリポジトリを作って Pages で公開する（`node tools/publish.mjs`）・zip を読む |
| `.grok/skills/` `.claude/skills/` | 公開のスキル `publish-pwa`（Grok Build 用と Claude Code 用。同じ中身） |
| `AGENTS.md` | AI のコーディングエージェント（Grok Build など）が読む決まり |
| `works/` `out/` | 変換する作品を置く所と、コマンドの出力（どちらも git 管理外） |
| `tests/` | `unit.test.mjs`（node:test）・`e2e.mjs` と `security.mjs`（Playwright）・`fixtures/`（`make-evil.py` が悪い sb3 を作る） |

ビルドの手順は無い（静的ファイルをそのまま配信する）。`package.json` はコマンドの変換とテストのためだけ。

## テスト
```bash
npm test                 # node --test tests/unit.test.mjs
npm run test:e2e         # node tests/e2e.mjs
npm run test:security    # node tests/security.mjs
```
`security.mjs` は、外部の拡張機能を読み込もうとする sb3・素材の名前に HTML を仕込んだ sb3・TurboWarp の設定に
`</script>` を仕込んだ sb3 を、ツールと出力した PWA の両方で開き、仕込んだスクリプトが動かないこと・許可していない
外部への通信が無いことを確かめる（fixtures を作り直すときは `py -3.12 -I tests/fixtures/make-evil.py`）。
`e2e.mjs` は sb3 を選ぶ → zip をダウンロード → 展開した PWA をスマホの幅（375×812）で動かし、カウントダウン・Service Worker の保存まで確かめる。
Playwright はこのリポの `node_modules`（`npm install`）を使い、無ければ `PLAYWRIGHT_MODULES` か `C:/Projects/make-slide/node_modules` から借り、ブラウザはインストール済みの Chrome / Edge を使う。
抜けた素材の補充を確かめるため `assets.scratch.mit.edu` に接続する。結果の画面は `tests/out/`（git 管理外）。

ローカルで画面を見るときは、`npm start`（http://127.0.0.1:8765/）か、リポジトリのフォルダを静的サーバーで配信する（例 `py -3.12 -m http.server 8765`）。
`file://` では Service Worker と fetch が動かない。

## セキュリティの考え方
読み込む sb3 は他人が作ったものかもしれないので、中身は信用しない。
- sb3 の中の文字（ファイル名・素材の名前など）は、画面に出すときに必ずエスケープする
- TurboWarp の設定（`_twconfig_`）は、数と真偽値だけを決まった範囲で受け取る（`playerConfig`）。出力の HTML には
  実行されない `<script type="application/json">` として、`<` `>` `&` をエスケープして入れる（`safeJson`）
- Scratch のサーバーに問い合わせるのは「md5 32 桁.拡張子」の形の素材の名前だけ・300 個まで。sb3 は 200 MB まで
- 作品の中のカスタム拡張機能は読み込まない（Scaffolding が初めから断る。`security.mjs` で確認）
- ツールと出力の両方に CSP を付ける。スクリプトは自分のフォルダのものだけ（再生の高速化に `unsafe-eval` は要る）、
  外への通信はツールの `assets.scratch.mit.edu` だけ。GitHub Pages はヘッダーを設定できないので `<meta>` で付ける
- GitHub Pages では、同じアカウントの Pages はすべて同じオリジン（`<user>.github.io`）になる。このツールは
  localStorage も Cookie も使わない。出力した PWA はクラウド変数を `sb3-pwa:<アプリの id>` の名前で localStorage に保存する

## Scaffolding の更新
`vendor/scaffolding-min.js` は API が版ごとに変わりうる（公式に「ALPHA」）。上げるときは
`npm pack @turbowarp/packager@<版>` から `dist/scaffolding/scaffolding-min.js` と `.LICENSE.txt` を取り替え、e2e を通してから。

## ライセンス
- このツールのコード: MIT（`LICENSE`）
- `vendor/scaffolding-min.js`: TurboWarp Packager（MPL-2.0。`vendor/scaffolding-LICENSE.txt`）と、同梱ライブラリのライセンス（`vendor/scaffolding-min.js.LICENSE.txt`）。出力の zip にも `LICENSES/` として入れる
- Scratch は MIT Media Lab の Scratch Team のプロジェクト。このツールは Scratch・TurboWarp の公式ツールではない
