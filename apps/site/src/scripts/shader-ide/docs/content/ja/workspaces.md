---
title: ワークスペース
summary: ブラウザ内の仮想 Assets フォルダーでシェーダーを書いて変更する
section: workspace
order: 10
updated: 2026-12-20
aliases: [workspace-files]
---

**ワークスペース** は、シェーダーを書くための仮想の `Assets/` フォルダーをブラウザの中に用意します。パッケージのシェーダーを include すれば、定義へ移動、ホバー、補完、キーワードの解析が Shaders ページと同じように使えます。実際の Unity プロジェクトには何も触れません。

[![ワークスペースでシェーダーを編集する画面](/images/ide-help/workspaces.webp)](/images/ide-help/workspaces.webp)

## 始め方

1. 上部メニューから **ワークスペース** を開きます。
2. Files パネルの見出しの **ファイルを作成**・**フォルダーを作成** ボタンか、フォルダーの右クリックで作ります。ツリーの中で名前を入力して `Enter`、`Esc` で取り消します。
3. ツールバーのモードが **編集** ならすぐにファイルを変更できます。**表示** は読み取り専用です。
4. 変更は入力に合わせてブラウザに保存されます。`Ctrl(Cmd)+S` で今の状態をすぐ保存します。

## 複数のワークスペース

`Assets` 行の右にあるワークスペース名を押すとワークスペースメニューが開きます。文字を入力すると上の検索欄に入り、一覧を絞り込みます。各行にファイル数と最終更新が表示され、開いているものにチェックが付きます。選ぶとそのワークスペースに切り替わります。

- **ワークスペースを作成**: 空のワークスペース、スターターシェーダー（URP Unlit）入りのワークスペース（すぐ開く）、ZIP から作るワークスペース（ZIP のファイル名を使う）から選びます。
- **ワークスペースを複製**: 今のワークスペースを「<名前> のコピー」として複製し、同じファイルを開きます。
- **ワークスペース名を変更**、`Assets` 行で `F2`、またはその右クリックメニューの **名前を変更...**: 名前ボタンの位置で新しい名前を入力します。`Enter` で保存、`Esc` で取り消し。
- **ワークスペースを削除**: 先に確認します。ワークスペースは必ず 1 つ以上残ります。

空のワークスペースでは `Assets` 行の下に **新しいシェーダー**、**新しいテンプレート**（テンプレート一覧）、**ZIP をインポート…** が表示され、**ワークスペースへ取り込む** でパッケージのシェーダーをコピーできることも案内されます。

## ファイルテンプレート

| テンプレート | 最初の内容 |
|---|---|
| `.shader`（URP Unlit） | `.shader` の既定値。URP Unlit.shader の構成に沿ったアンリットシェーダー（フォワード Pass のテクスチャ、カラー、アルファクリップ、フォグ、ディファードレンダラーが描く GBuffer Pass、DepthOnly と DepthNormalsOnly の Pass） |
| `.shader`（URP Unlit・Pass 分割） | 同じシェーダーを URP のように分割した版。`.shader` が Pass を宣言し、`<名前>Input.hlsl`、`<名前>ForwardPass.hlsl`、`<名前>GBufferPass.hlsl` を include |
| `.shader`（URP Lit・PBR） | URP Lit.shader の構成に沿った PBR シェーダー。頂点ステージを共有するフォワードと GBuffer の Pass、ノーマルマップ、影、ライトマップ、プローブ GI と ShadowCaster、DepthOnly、DepthNormals、Meta の Pass |
| `.shader`（URP Lit・Pass 分割） | 同じシェーダーを URP のように分割した版。`<名前>Input.hlsl`、`<名前>PassCommon.hlsl`（共有する頂点ステージ）、`<名前>ForwardPass.hlsl`、`<名前>GBufferPass.hlsl` |
| `.shader`（URP Simple Lit・Blinn-Phong） | ノーマルマップ、影、追加ライト、ライトマップ、プローブ GI を受ける forward-only のライティングシェーダーと、ShadowCaster、DepthOnly、DepthNormalsOnly、Meta の Pass |
| `.shader`（uGUI Image / Canvas UI） | Mask のステンシル、`UNITY_UI_CLIP_RECT`、`UNITY_UI_ALPHACLIP` を扱う UI シェーダー |
| `.shader`（URP Fullscreen Blit / PostFX） | Core の `Blit.hlsl`（`Vert`、`_BlitTexture`）を使うフルスクリーンエフェクト |
| `.shader`（URP Particles Unlit） | 頂点カラー、ブレンドモード、フォグ、ソフトパーティクルをファイル内に直接書いたパーティクルシェーダー |
| `.urtshader` (Unified RT) | Unified Ray Tracing のエントリーポイントと関連する HLSL ファイル。分析はコンピュートバックエンドで行います。 |
| `.hlsl`（URP helper include） | `Core.hlsl` と `Lighting.hlsl` を使うメインライトのヘルパー |
| `.hlsl`（Shader Graph Custom Function） | Shader Graph の File モードのカスタム関数（`_float` と `_half`） |
| `.hlsli` / `.cginc` | include guard 付きの共有ヘルパー |
| `.compute`（RWTexture kernel） | `CSMain` カーネルの例 |
| `.txt` | 空のファイル |

保存できるのは `.shader`、`.urtshader`、`.hlsl`、`.hlsli`、`.cginc`、`.compute`、`.txt` ファイルで、これらの拡張子がない名前には `.hlsl` が付きます。**新しいファイル** は入力した拡張子の既定のテンプレートで始まります。右クリックメニューの **テンプレートから新規作成** は上のどのテンプレートからでも始められ、テンプレートのファイル名が変更しやすいよう選択されています。

Pass 分割テンプレートはすべてのファイルを並べて一度に作ります。名前が使われていれば、グループのすべてのファイルに同じ番号が付き（`CustomLit_1.shader`、`CustomLit_1Input.hlsl`、…）、include もその名前に合わせます。

## ファイルツリーの操作

ファイルパネルにフォーカスがあるとき:

- `↑`/`↓` 行の移動、`→` フォルダーを開く、`←` 閉じるか親フォルダーへ（Shaders のファイルパネルと同じキー）
- `F2` その場で名前を変更（拡張子の前が選択される）
- `Delete` / `Backspace` 選択したものを削除。1 つならすぐ削除し、ツールバーに **元に戻す** が数秒表示されます。複数なら先に確認します。
- `Ctrl(Cmd)+Z` ツリーで最後に行った移動・名前変更・削除を元に戻します（エディターの元に戻すとは別）。
- `Ctrl(Cmd)+C` / `X` / `V` コピー・切り取り・貼り付け、`Ctrl(Cmd)+D` 複製
- `Ctrl(Cmd)+Shift+C` 相対パスのコピー（`Assets` 基準、例: `Shaders/Toon.hlsl`）
- `Ctrl(Cmd)` と `Shift` で複数選択できます。削除とドラッグは選択したものすべてに、その他のコマンドは最後に選んだ項目に適用されます。
- 右クリックメニュー: 開く・グラフで表示（このファイルをルートにした Graph）・新しいファイル・テンプレートから作成・新しいフォルダー・切り取り・コピー・貼り付け・複製・相対パスのコピー・名前を変更・削除・すべて折りたたむ/展開

ドラッグ:

- フォルダーの上にドロップすると移動します。選択したものがまとめて動きます。`Ctrl`（Mac は `Option`）を押しながらドロップするとコピーになります。
- 閉じたフォルダーの上で少し待つと開き、ツリーの上下の端ではスクロールします。
- 同じ名前がすでにあるときは **置換** と **両方を保持**（番号付きの名前）から選びます。
- パソコンからドラッグしたファイルやフォルダーはそのフォルダーにインポートされ、ZIP は展開されます。対応していないファイルは飛ばされます。
- ツリーのファイルをエディターやタブバーにドロップすると開きます。

`Assets` ルートは移動・削除できません。ルートの名前を変更するとワークスペース名が変わります。

## パッケージのファイルを変更する — Localize To Workspace

Shaders ページのファイルは読み取り専用です。タブか一覧のファイルを右クリック → **Localize To Workspace** で、`Assets/Localized/...` の下にコピーしてワークスペースへ切り替えます。たとえば `Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader` は `Assets/Localized/com.unity.render-pipelines.universal/Shaders/Lit.shader` になります。元のファイルはそのままで、コピーで試します。

## include のパス

- パッケージのファイルは Unity と同じパスで include します：`#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"`。
- ワークスペースのファイル同士は相対パス（`#include "ToonLighting.hlsl"`、`"../Common.hlsl"`）か `Assets/...` のパスを使います。ツリーの **Copy Relative Path** で正確なパスが得られます。

## 問題の表示とクイックフィックス

編集中、エディターはファイルの問題に下線を引きます。赤は Unity のコンパイラーが受け付けないコード(不明な型、成分の数が合わないコンストラクター、合うオーバーロードがない呼び出し、型にないスウィズル、構造体にないメンバー、関数が存在しない `#pragma vertex`、値を返さない関数、構文エラー、二重に宣言された名前、セマンティクスのないエントリ関数)、黄色は警告(include したファイルが宣言していない名前、成分が黙って減るベクター、一度も使われないローカル変数)です。`.shader` では `Properties` の名前を、それが値を渡す HLSL 変数と照合します。変数のないプロパティ、値を受け取れない型や、どの Pass も宣言していないキーワードのトグルなどです。青は SRP Batcher で描画できなくなるだけの問題です。下線にポインターを置くと内容が表示されます。修正方法があるものは、ホバーの **Quick Fix…** か行頭の電球から直せます。`Vector3`、`Mathf.Lerp`、`new float3(...)` のような C# の書き方と、`vec3` や `mix` のような GLSL の名前は HLSL の書き方に直ります。つづりを間違えた名前や ShaderLab の語は最も近いものに置き換え、使っていないローカル変数は削除します。

## ZIP の書き出しと読み込み

- **ZIP エクスポート**（エクスプローラーの **⋯** メニュー）：ワークスペース全体を ZIP でダウンロードします。ZIP 内のパスには `Assets/` が付きません。
- **ZIP を読み込む**（エクスプローラーの **⋯** メニュー）：ZIP を選び、読み込むファイルの種類を選びます。同じパスのファイルは上書きされます。

## リンクや埋め込みで共有する

ワークスペースでは、**リンクをコピー** と **埋め込みをコピー** がワークスペースのファイルを圧縮してアドレスに入れるので、開いた人は同じファイルを受け取ります。埋め込みは既定で読み取り専用です。アドレスに `embedMode=editable` を加えると、ワークスペースの埋め込みを編集可能にできます。大きなワークスペースはアドレスが長くなり、チャットアプリで切れることがあるので、その場合は ZIP を送ってください。
