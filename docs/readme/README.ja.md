<div align="center">

<a href="https://uslearn.clerindev.com/ja/">
  <img src="../../apps/site/public/images/og-card.jpg" alt="Unity Shader Web IDE: Unity のシェーダーソースをコンパイラーと同じ見え方でブラウザーで読む" width="820" />
</a>

<h1>Unity Shader IntelliSense</h1>

<p><b>Unity のシェーダーを、コンパイラーと同じ見え方で読み、書けます。</b><br />
URP・Core をまたぐ定義へのジャンプ、今のキーワードでコンパイルされる <code>#if</code> ブロックの表示、すべての <code>#include</code> の追跡。<br />
ブラウザーでは <b>Unity Shader Web IDE</b> で、自分のプロジェクトでは <b>VS Code 拡張機能</b>で。</p>

<p>
  <a href="https://uslearn.clerindev.com/ja/"><b>Web IDE を開く</b></a> ·
  <a href="#vs-code-拡張機能"><b>VS Code にインストール</b></a> ·
  <a href="https://uslearn.clerindev.com/ja/ide/docs/">使い方ガイド</a> ·
  <a href="https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml">バグを報告</a>
</p>

<!-- 🚧 拡張機能のリリース時: "in development" バッジを VS Code Marketplace のバージョン・インストール数バッジと Open VSX のダウンロード数バッジに差し替える。 -->
<p>
  <a href="https://uslearn.clerindev.com/ja/"><img alt="Website" src="https://img.shields.io/website?url=https%3A%2F%2Fuslearn.clerindev.com&label=uslearn.clerindev.com" /></a>
  <img alt="VS Code extension: in development" src="https://img.shields.io/badge/VS%20Code%20extension-in%20development-lightgrey" />
  <img alt="Unity 6000.7" src="https://img.shields.io/badge/Unity-6000.7.0f1-000000?logo=unity&logoColor=white" />
  <img alt="URP and Core 17.7.0" src="https://img.shields.io/badge/URP%20%C2%B7%20Core-17.7.0-2f6fb0" />
  <img alt="10 languages" src="https://img.shields.io/badge/UI-10%20languages-6f42c1" />
  <a href="../../LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue" /></a>
</p>

<p>
  <a href="../../README.md">English</a> ·
  <a href="README.ko.md">한국어</a> ·
  <b>日本語</b> ·
  <a href="README.zh-CN.md">简体中文</a>
</p>

</div>

---

URP のシェーダーコードは数百のヘッダーに散らばっています。`Lit.shader` の Pass ひとつが数十のファイルを取り込み、API の大半はマクロで包まれ、`#pragma multi_compile` のキーワードがどの `#if` ブロックが存在するかを決めます。普通のテキストエディターでは、定義は grep で探し、どの分岐がコンパイルされるかは推測し、間違いは Unity がコンパイルするまでわかりません。

Unity Shader IntelliSense は、Unity がコンパイルするのと同じ方法でシェーダーを解析します。シェーダーの Pass ごとに、実際のレンダリング設定のキーワードとプラットフォームの define を入れて。このひとつのエンジンで、ふたつのツールが動きます。

| | 🌐 Unity Shader Web IDE | 🧩 Shader IntelliSense for Unity |
|---|---|---|
| **用途** | Unity のシェーダーソースを読んで学ぶ | 自分の Unity プロジェクトでシェーダーを書く |
| **場所** | ブラウザー、インストール不要 | VS Code(Marketplace、Open VSX)とほかの LSP エディター |
| **Unity バージョン** | 最新: Unity 6000.7、URP・Core 17.7.0 | プロジェクトが使うバージョン |
| **キーワード** | 自分で選ぶ: マテリアルのプリセット、レンダリング環境 | プロジェクトから読み、その上でプレビュー |
| **入手** | [uslearn.clerindev.com](https://uslearn.clerindev.com/ja/) | [インストール](#インストール) 🚧 *未リリース* |

## 特長

- 🎯 **Unity と同じようにコンパイル**: シェーダーの Pass ひとつが解析の単位で、プラットフォーム・ステージ・ターゲットの define は Unity で計測した値です。暗いブロックはコンパイルされないブロックです。
- 🔑 **キーワードを理解する**: マテリアルのプリセット、URP の設定、キーワードひとつをオンにすると、コンパイルされるコードも一緒に変わります。
- 🧭 **どこへでも定義へジャンプ**: マクロと `#include` を通り抜けて、自分の Pass から Core の中まで。
- 🕸️ **すべてのインクルードを追跡**: 「このヘッダーはなぜ入ってくるのか」に答えるグラフ。
- 🩺 **入力中にミスを見つける**: Unity のコンパイラーが出す HLSL のエラーと、`Vector3` → `float3` のような C# の癖の修正。
- ✅ **Unity と照合済み**: 前処理の結果を Unity のプリプロセッサーの実際の出力と比べて検査しています。

## はじめに

**ブラウザーで**、インストールなしで:

1. [uslearn.clerindev.com](https://uslearn.clerindev.com/ja/) を開き、**Files** でシェーダーを選びます。
2. 関数にカーソルを合わせて読み、`F12` で定義へジャンプします。
3. **Analyzer** を開いてキーワードをオンにすると、`#if` ブロックが一緒に変わります。

**VS Code で**:

1. **Shader IntelliSense for Unity** をインストールします 🚧 *Marketplace と Open VSX のリンクはリリース時*。
2. Unity プロジェクトのフォルダー(`Assets/` と `Packages/` があるフォルダー)を開きます。
3. `.shader` か `.hlsl` ファイルを開きます。ステータスバーに Unity のバージョンと解析中の Pass が表示されます。

## Web IDE

Unity のシェーダーソースは、クリックしながら読めると学びやすくなります。[Web IDE](https://uslearn.clerindev.com/ja/) は URP・Core・Built-in ソースのすべてのシンボルを事前にインデックス化し、残りはブラウザーの中で解析します。

### デスクトップ IDE のようにナビゲート

関数・構造体・マクロ・変数にカーソルを合わせると、シグネチャー、宣言の直前のコメント、定義されたファイルと行が表示されます。`F12`(または `Ctrl`+クリック)で別パッケージの定義にもジャンプし、`Alt+←` で戻れます。アウトラインはファイル内の関数・構造体・マクロをすべて一覧にします。

<img src="../../apps/site/public/images/ide-help/editor-hover.webp" alt="関数にカーソルを合わせるとシグネチャーと定義位置が表示される" width="720" />

### キーワードがコンパイルするコードだけをはっきり

シェーダーはキーワードの組み合わせごとに違う形でコンパイルされます。マテリアルのプリセットを選ぶかキーワードをひとつずつオンにすると、コンパイルされない `#if` ブロックが暗く表示されます。`.hlsl` ヘッダーはそれをインクルードするシェーダー Pass の中で解析されるため(`LitForwardPass.hlsl` → `Lit.shader` の ForwardLit Pass)、ヘッダーのキーワードも正しくなります。

**レンダリング環境**は URP Asset のインスペクターのように使えます。プラットフォーム(D3D11、Vulkan、Metal…)、レンダリングパス(Forward、Forward+、Deferred)、シャドウカスケード・SSAO・デカールなどの設定を選ぶと、Unity がオンにするキーワードと define をそのままオンにします。

<img src="../../apps/site/public/images/ide-help/inactive-code.webp" alt="今のキーワードでコンパイルされない #if ブロックが暗く表示される" width="720" />

### インクルードを最後までたどる

**グラフ**はファイルをひとつ中央に置き、そのファイルがインクルードするファイルを右に、そのファイルをインクルードするファイルを左に、段階ごとの列で表示します。**全体構造**ビューに切り替えるとシェーダーが到達するすべてのファイルを配置し、Pass をひとつだけ選ぶこともできます。ファイルを右クリックして**ここまでの経路を表示**を選ぶこともできます。

<img src="../../apps/site/public/images/ide-help/graph.webp" alt="Lit.shader を中心にしたインクルードグラフ" width="720" />

### 約 12,000 のシンボルを検索

**インデックス**は URP・Core・Built-in パッケージの関数・マクロ・変数・構造体・定数バッファー・フィールドを、種類・パッケージ・ファイル形式で絞り込んで検索します。結果をクリックすると該当行が開き、主要なシンボルには説明付きの専用ページがあります。

<img src="../../apps/site/public/images/ide-help/index.webp" alt="シンボル検索の結果" width="720" />

### ワークスペースで自分のシェーダーを書く

**ワークスペース**はブラウザー内の仮想 `Assets/` フォルダーです。URP のヘッダーをインクルードすれば、ホバー・定義へのジャンプ・キーワード解析が同じように動き、入力中は補完とパラメーターヒントが出ます。Unity のコンパイラーが受け付けないコードには下線が引かれ、`Vector3` や `Mathf.Lerp` のような C# の癖は HLSL の形に直せます。ワークスペースを複数持ち、URP Unlit テンプレートから始めたりパッケージのシェーダーをコピーしたりでき、全体を ZIP でインポート・エクスポートできます。ファイルはブラウザー(IndexedDB)にだけ保存され、どこにもアップロードされません。

<img src="../../apps/site/public/images/ide-help/workspaces.webp" alt="ワークスペースでシェーダーを編集している画面" width="720" />

### そのほか

- 🔗 **コードの場所を共有**: *リンクをコピー*はファイルと行を含むアドレスを、*埋め込みをコピー*は選択した行だけを表示する `<iframe>` コードをコピーします。
- 🌍 **10 言語**: English、한국어、日本語、简体中文、繁體中文、Русский、Français、Español、Português (Brasil)、Deutsch。
- 📱 **スマートフォンでも**: 狭い画面に合わせたレイアウトになります。
- ⚡ **ログイン・インストール不要**: 解析は Web Worker で行うため、エディターが固まりません。

<details>
<summary><b>Web IDE のシェーダーソース</b></summary>

<br />

サイトは Unity のバージョンひとつ分のソースだけを表示し、エディター内蔵パッケージから無改変で取り込んでいます。新しい Unity バージョンが出たら、ソースとインデックスは並べて置かず新しいバージョンに置き換えます。

| パッケージ | バージョン | IDE 内のパス |
|---|---|---|
| Universal RP (`com.unity.render-pipelines.universal`) | 17.7.0 | `Packages/com.unity.render-pipelines.universal/…` |
| URP Config (`com.unity.render-pipelines.universal-config`) | 17.7.0 | `Packages/com.unity.render-pipelines.universal-config/…` |
| Core RP (`com.unity.render-pipelines.core`) | 17.7.0 | `Packages/com.unity.render-pipelines.core/…` |
| Built-in CGIncludes(旧来の `.cginc`) | Unity 6000.7.0f1 | `<BUILTIN>/…` |

</details>

<details>
<summary><b>ショートカット</b></summary>

<br />

| キー | 動作 |
|---|---|
| `F12`、`Ctrl(Cmd)`+クリック、`Ctrl(Cmd)+Enter` | 定義へ移動 |
| `Alt+←` / `Alt+→` | 戻る / 進む |
| `/`、`Ctrl(Cmd)+P` | ファイル検索 |
| `Ctrl(Cmd)+Space` | 補完 |
| `F1`、`Ctrl(Cmd)+Shift+P` | コマンド一覧 |

すべてのショートカットと画面ごとの使い方は[使い方ガイド](https://uslearn.clerindev.com/ja/ide/docs/)にあります。

</details>

<details>
<summary><b>Web IDE の制限</b></summary>

<br />

- Shader Graph(`.shadergraph`)ファイルは表示も解析もしません。ShaderLab ブロック(`Properties`、レンダーステート)は色分けのみで、型チェックはしません。
- 補完、パラメーターヒント、問題の表示はワークスペースで動きます。パッケージのファイルは読み取り専用です。
- キーワードを複数同時にオンにしたとき、現在のファイルの*外*の参照は近似です。エディターが現在のファイルに付ける色は正確です。

</details>

## VS Code 拡張機能

> [!NOTE]
> 拡張機能はまだリリースされていません。この節は [`apps/vscode/docs/`](../../apps/vscode/docs/README.md)(韓国語)の計画どおりに最初のリリースを説明しています。🚧 はリリース時に埋める箇所です: リンク、ID、バージョン、スクリーンショット。

シェーダーが正しいかどうかは、プロジェクトの Unity バージョン、パッケージ、設定で決まります。**Shader IntelliSense for Unity** は開いたプロジェクトからこの三つを読み取り、書いている間を手伝います。インクルードを代わりに追加する補完、すべてのバリアントへの診断、ShaderLab・HLSL・マテリアルのつながり。

🚧 *スクリーンショット: ホバー、暗いコード、ステータスバーのコンテキストが見えるシェーダー。*

### インストール

1. VS Code Marketplace 🚧 *リンク*、または VSCodium・Cursor などの VS Code 系なら Open VSX 🚧 *リンク*から **Shader IntelliSense for Unity** をインストールします。ターミナルからは `code --install-extension clerin.shader-intellisense-for-unity` 🚧 *ID は仮*。
2. Unity プロジェクトのフォルダーを開きます。
3. `.shader`、`.hlsl`、`.cginc`、`.compute` ファイルを開きます。

拡張機能はプロジェクトの Unity バージョンとそのバージョンのインストール済みエディターを見つけ、`Packages/packages-lock.json` を読んでプロジェクトが使うパッケージのファイルを探します。何もコピーせず同梱もせず、すでに PC にあるファイルを読みます。エディターが見つからなければ `unityShader.editorPath` を設定します。`.hlsl` だけを集めたフォルダーのように Unity プロジェクトでないフォルダーは、スタンドアロンモードで開きます。Unity バージョンを選び、キーワードは Web IDE と同じくプリセットから選びます。

必要なもの: VS Code 🚧 *最小バージョン*、サポートされる Unity バージョン(下の*サポートする Unity バージョン*)。

### 自分のプロジェクト、自分のバリアント

ステータスバーにプロジェクト(Unity・URP のバージョン)とコンテキスト(ホストシェーダー › Pass · プラットフォーム · 品質レベル)が表示されます。そのコンテキストでコンパイルされないコードは暗くなり、そのホバーはどのキーワードでオンになるかを教えます。暗いブロックの中でも、そのブロックがコンパイルされる設定で補完とホバーが動き続けます。

- **キーワードビュー**: プロジェクトの設定から始まります。キーワードにチェックを入れると、プロジェクトに触れずにプレビューできます。
- **保存時にすべてのバリアントを検査**: 別のバリアントでだけ起きるエラーを条件付きで知らせます。「`_NORMALMAP` のときだけ」。
- **バリアントレポート**: Pass ごとにコンパイルされるバリアントの数と、それを生むキーワードグループ。

### 入力しながら補完

メンバー(`light.`)、型、セマンティクス、`#pragma`、インクルードパス、ShaderLab ブロック、スニペット。

- **インクルードする前から**: URP・Core 全体の関数をインクルードする前から候補に出し、選ぶと普段インクルードするヘッダー(宣言されたファイルではなく `Lighting.hlsl`)を適切な位置に追加します。
- **キーワードでオフになったシンボル**: インクルード済みでもコンパイルから外れたシンボルには、インクルードの代わりに「`_ADDITIONAL_LIGHTS` のときだけ」と表示します。

🚧 *アニメーション: `GetMainLight` を補完すると `#include "…/Lighting.hlsl"` が入る。*

### 診断とクイックフィックス

- **HLSL**: 未知の型、成分数が違うコンストラクター、合うオーバーロードがない呼び出し、型にないスウィズル、黙って切り詰められるベクトル。
- **Unity 開発者の癖**: `Vector3` → `float3`、`Mathf.Lerp` → `lerp`、`Time.time` → `_Time.y`、すべてクイックフィックス付き。
- **ShaderLab と HLSL をまとめて**: `UnityPerMaterial` 変数がないプロパティ、`shader_feature` がない `[Toggle(_KW)]`、SRP Batcher 互換を壊す Pass。
- **Unity の実際のエラー**: [Unity ブリッジ](#unity-ブリッジ-オプション)があれば、Unity のコンパイルエラーが同じ問題一覧に入ります。

### ナビゲート、読む、見る

- **ナビゲーション**: パッケージをまたぐ定義へのジャンプ、参照の検索、名前の変更、呼び出し階層、アウトライン、`Ctrl+T` のシンボル検索、説明まで検索する **シンボルを検索**。
- **充実したホバー**: シグネチャー、コメント、主要シンボルの説明、今の設定でマクロを展開した結果。インレイヒントは `real3` の実際の型と、`#endif` が閉じる条件を表示します。
- **ShaderLab とマテリアル**: プロパティのホバーでそれが渡る HLSL 変数を確認し、`UsePass`・`Fallback` からそのシェーダーへジャンプし、シェーダーを使うマテリアルを表示します。
- **Unity Shader サイドバー**: コンテキスト、キーワード、レンダリング環境、インクルード階層、シェーダーライブラリ(プロジェクトのパッケージ、読み取り専用)。
- **エディタータブ**: インクルードグラフ(Web IDE のグラフ)、シンボル詳細、バリアントレポート、そしてコンパイラーが受け取るコードを表示する読み取り専用ドキュメントの前処理結果。

🚧 *スクリーンショット: サイドバーとインクルードグラフのタブ。*

### Unity ブリッジ (オプション)

Unity エディターだけが知っていることがあります。実行時に設定したグローバルキーワード、選んだマテリアルのキーワード、実際のコンパイルエラー。小さなエディターパッケージがこれを拡張機能に送ります。Unity で **Package Manager → + → Add package from git URL** を開いて入力します。

```
https://github.com/jinhyeonseo01/Unity-Shader-Intellisense.git?path=/unity-bridge#vscode-vX.Y.Z
```

🚧 *`vscode-vX.Y.Z` はリリースしたタグに置き換える。のちに OpenUPM にも登録する可能性あり。*

### ほかのエディター

言語サーバーは独立したプログラムで npm にも公開されるので、Neovim、Zed、Helix などの LSP エディターでも使えます。🚧 *パッケージ名と設定例はリリース時。*

<details>
<summary><b>サポートする Unity バージョン</b></summary>

<br />

| サポート | Unity | できること |
|---|---|---|
| 1 級 | 最新の Unity 6 正式版と最新の LTS 🚧 *バージョンはリリース時* | すべて: その Unity バージョンで計測した define、レンダリング環境モデル全体 |
| 2 級 | そのほかの Unity 6、2022.3 LTS | 定義、ホバー、補完、暗く表示。define はもっとも近い計測バージョンのもの。モデルが知らない設定は除外 |
| 対象外 | それ以前 | 動作はするが精度は保証しない |

Unity ブリッジがあれば、等級に関係なく自分のエディターから define を直接受け取ります。

</details>

<details>
<summary><b>設定</b> 🚧 <i>仮の名前</i></summary>

<br />

| 設定 | 既定値 | 内容 |
|---|---|---|
| `unityShader.editorPath` | 自動で検出 | Unity エディターのインストール場所 |
| `unityShader.platform` | `auto` | シェーダーを解析するグラフィックス API とビルドターゲット。`auto` は Unity エディターが描画に使う API |
| `unityShader.inactiveCode.opacity` | `0.5` | 非アクティブなコードを暗くする度合い |
| `unityShader.diagnostics.variants` | `onSave` | すべてのバリアントの検査: `off`、`onSave`、`background` |
| `unityShader.diagnostics.unresolved` | `warning` | 宣言が見つからない名前の重大度 |
| `unityShader.completion.autoInclude` | `true` | まだインクルードしていないシンボルを候補に出し、インクルードを追加する |
| `unityShader.preview.scope` | `shader` | キーワードのプレビューをシェーダーファイルごとに、またはプロジェクト全体に |
| `unityShader.index.enabled` | `true` | プロジェクトのインデックス(パッケージと `Assets/`) |

</details>

<details>
<summary><b>コマンド</b> 🚧 <i>仮の名前</i></summary>

<br />

| コマンド | 内容 |
|---|---|
| Unity Shader: Find Symbol | すべてのシンボルを説明まで検索する |
| Unity Shader: Show Include Graph | 現在のファイルのインクルードグラフを開く |
| Unity Shader: Open Preprocessed Output | 今のコンテキストでコンパイラーが受け取るコードを表示する |
| Unity Shader: Show Variant Report | 現在のシェーダーのバリアントとキーワードグループ |
| Unity Shader: Select Pass | ヘッダーを解析するホストシェーダーと Pass を選ぶ |

</details>

<details>
<summary><b>拡張機能の制限</b></summary>

<br />

- Shader Graph: **View Generated Shader** で開いた生成シェーダー(Unity が `Temp/` に書く)だけを解析します。
- HDRP のファイルは定義、ホバー、補完が使えますが、レンダリング環境モデルはありません。
- HLSL のフォーマッターはありません。

</details>

## 仕組み

```mermaid
flowchart LR
  P["Unity パッケージ<br/>(Packages/)"] --> G["インデックス生成<br/>(tools/)"]
  G --> W["🌐 Web IDE"]
  E["解析エンジン<br/>(libs/engine)"] --> G
  E --> K["解析ワーカー<br/>(ブラウザー)"] --> W
  E --> S["言語サーバー<br/>(libs/language-server)"]
  U["自分の Unity プロジェクト<br/>Assets/ + パッケージキャッシュ"] --> S
  S --> V["🧩 VS Code"]
  S --> O["Neovim · Zed · Helix"]
  B["Unity ブリッジ<br/>(オプション)"] -.-> S
```

エンジンはブラウザーや Node の API を使わない純粋な TypeScript です。レキサー → プリプロセッサー(マクロ展開、Unity Pass の規則、注入される define)→ HLSL・ShaderLab パーサー → バインダー・型 → 言語サービス。Web IDE はほとんどの問い合わせに事前に作ったインデックスで答え、残りは Web Worker のエンジンが答えます。拡張機能は同じエンジンを言語サーバーの中で、自分のプロジェクトのファイルに対して動かします。

## よくある質問

<details>
<summary><b>Unity のシェーダーコンパイラーですか?</b></summary>

<br />

いいえ。Unity のプリプロセッサーとコンパイラー前段を模したモデルなので、コードを読むだけで、シェーダーのコンパイルや描画はしません。前処理の結果は Unity の実際の出力と照合して検査しており、拡張機能では Unity ブリッジが Unity の実際のコンパイルエラーを加えます。

</details>

<details>
<summary><b>自分のコードが外に送られますか?</b></summary>

<br />

いいえ。Web IDE のワークスペースはブラウザー(IndexedDB)に保存され、アップロードされません。拡張機能はプロジェクトを自分の PC で読み、どこにも送りません。テレメトリーもありません。

</details>

<details>
<summary><b>どのレンダーパイプラインと Unity バージョンに対応していますか?</b></summary>

<br />

URP と Built-in レンダーパイプラインのインクルードです。Web IDE は最新の Unity ひとつだけを表示します。拡張機能はプロジェクトの Unity バージョンに従い([VS Code 拡張機能](#vs-code-拡張機能)の*サポートする Unity バージョン*)、HDRP のファイルも定義・ホバー・補完は使えますが、レンダリング環境モデルはありません。

</details>

<details>
<summary><b>ブロックが暗いのに、自分のプロジェクトではコンパイルされます。</b></summary>

<br />

Web IDE では **Analyzer** のキーワードとレンダリング環境を確認してください。自分のプロジェクトと違うことがあります。同じなのに違う場合や、拡張機能がプロジェクトの設定でも間違える場合は、ファイル・行・キーワードを添えて [Issue を作成](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml)してください。

</details>

## コントリビュート

バグ報告、アイデア、翻訳、コードを歓迎します。英語か韓国語で書いてください。

- **まず Issue を作成します**: [バグ報告](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml)または[機能の提案](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=feature_request.yml)。Web IDE と拡張機能のどちらかを書いてください。機能は `accepted` ラベルが付いてからプルリクエストを送ってください。誤字や翻訳は直接プルリクエストを送って構いません。
- **プルリクエストはデフォルトブランチの `main` へ**。`production` は公開中のサイトで、デプロイ時にのみ更新されます。
- **AI ツールの利用は可能です**: プルリクエストで利用を明記し、Issue に必要な最小限の変更にとどめ、[AGENTS.md](../../AGENTS.md) の規約に従ってください。
- 質問やアイデアは [Discussions](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/discussions)、セキュリティの問題は [SECURITY.md](../../SECURITY.md) へ。

詳しくは [CONTRIBUTING.md](../../CONTRIBUTING.md)(英語)にあります。

## 開発

必要なもの: Node.js 22.18 以上(または 24.12 以上)、pnpm 11。リポジトリは pnpm workspace で、コマンドはルートで実行します。

```bash
pnpm install
pnpm dev        # http://localhost:4321/ の Web IDE (必要ならシェーダーインデックスを先に作る)
pnpm build      # dist/ に静的サイト
pnpm typecheck  # エンジン単体、次に全体の型チェック
pnpm test:core  # 解析器のテスト
pnpm verify     # すべてのチェック、約 3 分
```

🚧 *拡張機能のビルド、デバッグ(`F5`)、パッケージ化のコマンド。*

| パス | 内容 |
|---|---|
| `libs/engine/` | 解析エンジン(`@clerin/shader-engine`) |
| `libs/language-server/` | 言語サーバー: LSP アダプター、スケジューラー、プロジェクトのコンテキスト。npm にも公開 |
| `libs/include-graph/` | Web IDE と拡張機能が共用するインクルードグラフ |
| `apps/site/` | Web IDE(`@clerin/shader-site`)、Astro + Monaco Editor |
| `apps/vscode/` | VS Code 拡張機能: クライアント、Webview、TextMate 文法、テスト用プロジェクト、そして `docs/` の開発計画(韓国語) |
| `unity-bridge/` | Unity エディターブリッジ(C#、UPM パッケージ) |
| `tools/` | シェーダーインデックス生成、チェック、Unity オラクルのツール |
| `Packages/` | Web IDE が表示する Unity シェーダーソース |
| `release/index-v6/` | サイトのデプロイが使うシェーダーインデックス(`pnpm release:index` で作る) |

リリース: Web IDE は `production` ブランチからデプロイし、`vX.Y.Z` タグを付けます。拡張機能は `main` の `vscode-vX.Y.Z` タグから、同じ VSIX を VS Code Marketplace と Open VSX に公開します。

開発ドキュメントは韓国語です。[docs/README.md](../README.md) と [docs/architecture/OVERVIEW.md](../architecture/OVERVIEW.md) から始めてください。

## ライセンスとクレジット

- このプロジェクトのコードとドキュメントは © 2026 Clerin で、[Apache License 2.0](../../LICENSE) に従います。対象外の部分は [NOTICE](../../NOTICE) にあります。
- [`Packages/`](../../Packages/) のシェーダーソースは © Unity Technologies で、各パッケージに含まれるライセンスに従います(URP と Core は [Unity Companion License](https://unity.com/legal/licenses/unity-companion-license))。サイトで表示・解析するために含めており、Apache License の対象外です。これらから生成したインデックス(`release/index-v6/`、`apps/site/public/generated/`)も元のソースの条件に従います。拡張機能にはこれらを含めず、自分のプロジェクトにあるコピーを読みます。
- Web IDE は [Astro](https://astro.build/)、[Monaco Editor](https://microsoft.github.io/monaco-editor/)、[dagre](https://github.com/dagrejs/dagre) で作り、Cloudflare Pages でホストしています。
- Unity と Universal Render Pipeline は Unity Technologies の、IntelliSense は Microsoft の商標です。このプロジェクトは両社とは関係がなく、承認も受けていません。

<div align="center">

作者: Clerin([jinhyeonseo01](https://github.com/jinhyeonseo01)) · 役に立ったら ⭐ をひとつ。ほかの人がこのリポジトリを見つける助けになります。

</div>
