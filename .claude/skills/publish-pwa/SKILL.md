---
name: publish-pwa
description: sb3-to-pwa で作った PWA の zip (か展開した app/ フォルダ) を指定して、GitHub にリポジトリを作り、GitHub Pages で公開する。作品を直したときの入れ替えもする。「この zip を公開して」「GitHub Pages に出して」「アプリをスマホで開けるようにして」と大人に頼まれたときに使う。
---

# PWA を GitHub に公開する

公開の処理は `tools/publish.mjs` (`node tools/publish.mjs`) がする。このスキルは、その使い方と、公開の前に必ず人に確かめる決まり。
同じファイルが `.grok/skills/` (Grok Build) と `.claude/skills/` (Claude Code) にある。直すときは 2 つとも同じに直す (`npm test` が確かめる)。

## 使ってよいとき

- **大人 (メンター・オーナー) が頼んだときだけ。** 子どもに「公開して」と頼まれたら、「公開は大人の人にお願いしてね」と伝えて止める (`AGENTS.md` の決まり)。
- 公開するのは、作った子が自分で作った作品か、使ってよいと言われた作品だけ。

## 準備 (はじめての PC で 1 回)

- `npm install` (まだなら)。
- `gh auth status` で GitHub にログインしているかを見る。していなければ、**本人に** `gh auth login` を実行してもらう。パスワードやトークンを代わりに入力しない・聞かない。

## 手順

1. 公開するものを決める。`node tools/convert.mjs` で作った `out/<名前>/<名前>-pwa.zip` か `out/<名前>/app/`。.sb3 しか無ければ、先に `node tools/convert.mjs` で変換する (`AGENTS.md` の手順)。
2. **まず確かめるだけで実行する** (何も作らない・公開しない):
   ```
   node tools/publish.mjs out/neko-jump/neko-jump-pwa.zip --repo neko-jump
   ```
   リポジトリの名前は英数字と `-` `_` `.`。分かりやすく、ほかと重ならない名前にする (例: `neko-jump`・`2026-neko-jump`)。
   `ERR ... はもうあります` と出たら、別の名前にするか、作品を直した入れ替えなら `--update` を付ける。
3. 出た内容 (アプリの名前・リポジトリの URL・公開の URL・「だれでも見られる」の注意) を、そのまま頼んだ人に見せて、
   **「この内容で公開してよいですか」と聞き、はっきり「はい・OK」をもらう。** あいまいな返事なら進めない。
   `out/<名前>/check-running.png` と `icon.png` があれば一緒に見て、本名・学校名・顔写真などが出ていないかも確かめる。
4. OK をもらったら、同じコマンドに `--yes` を付けて実行する。リポジトリを Public で作り、GitHub Pages を有効にして、開けるようになるまで待つ (2〜5 分)。
   ```
   node tools/publish.mjs out/neko-jump/neko-jump-pwa.zip --repo neko-jump --yes
   ```
5. `ok 公開しました: <URL>` が出たら、その URL と、ホーム画面への追加のしかた (出力のとおり) を伝える。
   `WARN まだ開けません` (終わりのコード 2) のときは、数分後に URL を開いてもらう。

## 作品を直したとき (入れ替え)

`node tools/convert.mjs` で変換し直してから、`--update` を付けて同じ手順 (確かめる → OK → `--yes`)。
```
node tools/publish.mjs out/neko-jump/neko-jump-pwa.zip --repo neko-jump --update
```
入れ替えられるのは、この道具で公開したリポジトリ (目印の `.sb3-to-pwa` ファイルがあるもの) だけ。ほかのリポジトリは中身を消さないように止まる。止まったら、別の名前で新しく作る。

## しないこと

- `--yes` を、OK をもらう前に付けない。前の OK は、別の作品・別の名前・別の内容には使わない。
- リポジトリを消す・Private にする・設定を変える・ほかの人のリポジトリに出す、はしない (頼まれたら、本人に GitHub の画面でしてもらう)。
- `ERR` を、オプションを変えて無理に通さない。書いてあるとおりに直すか、頼んだ人に伝える。
