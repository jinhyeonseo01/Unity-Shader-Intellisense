# Shader IntelliSense for Unity

<img src="../../apps/vscode/images/banner.webp" alt="Shader IntelliSense for Unity: Visual Studio Code で使う ShaderLab、HLSL、Cg" width="100%" />

[English](../../README.md) · [한국어](README.ko.md) · **日本語** · [简体中文](README.zh-CN.md)

[ShaderlabVSCode](https://assetstore.unity.com/packages/tools/utilities/shaderlabvscode-94653) の便利さを次の世代へ引き上げ、[Rider](https://www.jetbrains.com/help/rider/Enabling-shader-keywords.html) のシェーダープリプロセスをさらに一歩先へ進めて、1 つの拡張機能にまとめました。しかも無料、オープンソースです。

**シェーダーの本当のコードは、プリプロセスが終わって初めて見えてきます。** Shader IntelliSense for Unity は `#include`、`#if`、マクロを Unity がコンパイルするとおりに解決します。キーワードをオンにすると、有効になるコードがすぐに明るくなります。マクロはマウスを合わせるだけで、実際に何になるかがわかります。Pass 全体のプリプロセス結果は、ソースの横に行単位でつながって表示されます。

プロジェクトの Unity バージョン、パッケージ、URP アセット、マテリアルまで把握し、Pass 1 つ、キーワード 1 つの違いも見逃しません。

[Web 版](https://uslearn.clerindev.com/ja/) · [ディスカッション](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/discussions) · [バグを報告](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml)

## クイックスタート

### 1. 拡張機能をインストール

**[Visual Studio Code Marketplace からインストール →](https://marketplace.visualstudio.com/items?itemName=clerin.shader-intellisense-for-unity)**

ターミナルからは `code --install-extension clerin.shader-intellisense-for-unity`。

VSCodium、Cursor などのビルドでは [Open VSX](https://open-vsx.org/extension/clerin/shader-intellisense-for-unity) で公開しているので、拡張機能ビューで検索してインストールします。ファイルからインストールする場合は、[最新リリース](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/releases/latest)の `.vsix` ファイルをダウンロードし、コマンドパレット(`Ctrl+Shift+P`)の **拡張機能: VSIX からのインストール...** でインストールします。

### 2. Unity プロジェクトを開く

VS Code の **ファイル > フォルダーを開く** で、`Assets/` と `Packages/` があるフォルダーを開きます。設定は不要です。ステータスバーに**シェーダーインデックスの準備完了**と表示されたら、シェーダーを開いてすぐに使えます。

### 3. Unity パッケージをインストール(任意)

実行中の Unity エディターと接続します。Unity でシェーダーをダブルクリックすると VS Code で開き、選択中のマテリアルと Unity のコンパイラーのエラーが VS Code に表示されます。ほかの機能は、このパッケージがなくてもすべて使えます。

1. Unity で **Window > Package Manager** を開き、**+ > Install package from git URL** を選びます。
2. 次の URL を貼り付けてインストールします。

   ```text
   https://github.com/jinhyeonseo01/Unity-Shader-Intellisense.git?path=/unity-bridge
   ```

## 必要な環境

- VS Code 1.106 以降
- Unity 6000.7 以降。Unity パッケージも同じです。それより古いプロジェクトも開けますが、Unity 6000.7 として解析します

## 機能

> [!TIP]
> 下の画像は**シェーダー**パネルを右に置いた配置です。セカンダリサイドバー(`Ctrl+Alt+B`)を開いて **Unity Shader** タブを選ぶと、パネルがそこに表示されます。閉じると左に戻ります。

### 自動補完

URP、Core、自分のヘッダーにあるすべての関数、マクロ、型を提案します。まだ include していないものも候補に出て、選ぶと必要な `#include` を追加します。メンバーとスウィズル、セマンティクス、`#pragma`、ShaderLab のコマンド、C# の文字列のプロパティ名とキーワード名も補完します。

<img src="../../apps/vscode/images/completion.webp" alt="SampleSceneDepth の補完が DeclareDepthTexture.hlsl の追加を示す" width="100%" />

### ホバープレビュー

名前にマウスを合わせると、シグネチャ、説明、宣言された場所が表示されます。マクロなら、この Pass で実際に何になるかもわかります。

<img src="../../apps/vscode/images/macro.webp" alt="SAMPLE_TEXTURE2D のホバー: 説明と、実際に展開される SampleBias の呼び出し" width="100%" />

### キーワードプレビュー

パネル、`#pragma` 行の末尾、またはそのキーワードが開く `#if` からオンにできます。薄いコード、ホバー、補完、エラーがすべて追従します。キーワードは URP アセット、品質レベル、マテリアルの状態から始まり、プレビューがプロジェクトを変更することはありません。

<img src="../../apps/vscode/images/keywords.webp" alt="#pragma 行の末尾に表示されるキーワードの状態と、無効な #if 分岐を有効にするスイッチ" width="100%" />

### プリプロセス結果

すべての `#include`、`#if`、マクロを解決した、コンパイラーが読む Pass 全体をソースの横に開きます。ソースと行単位でつながり、2 つの Pass や 2 つのキーワードの組み合わせを比較できます。

<img src="../../apps/vscode/images/preprocessed.webp" alt="左が Crystal.shader、右がプリプロセス後の ForwardLit Pass" width="100%" />

### バリアント (Variants) 検査

画面に見えていないエラーを見つけます。保存すると、マテリアルのキーワードの組み合わせと、キーワードを 1 つずつ変えたサンプルを検査し、その 1 つでだけ起きるエラーを組み合わせと一緒に知らせます。バリアントレポートには、検査した組み合わせと Pass ごとのバリアント数が載ります。

<img src="../../apps/vscode/images/variants.webp" alt="バリアントレポート: _ADDITIONAL_LIGHTS をオンにすると宣言のない関数がある" width="100%" />

### エラーの検出

エラーやバグになりそうなコードを示します。未知の名前、受け取るオーバーロードのない呼び出し、黙って切り捨てられるベクトル、HLSL の変数と合わないプロパティを見つけます。名前のつづり間違い、使っていない変数、`Vector3` や `Mathf.Lerp` のような C# の癖はクイックフィックスで直せます。

<img src="../../apps/vscode/images/diagnostics.webp" alt="Mathf.Lerp は C# で、HLSL では lerp と書くことを知らせる診断とクイックフィックス" width="100%" />

### コードナビゲーション

定義へ移動、参照の検索、名前の変更、呼び出し階層が、マクロを越えて URP と Core の中まで働きます。`UsePass`、`Fallback`、C# の文字列にあるシェーダー名・プロパティ名・キーワード名からもシェーダーへ移動できます。キーワードの名前を変えると、変わる場所を確認したうえで、マテリアルと C# の文字列も変更されます。

### Include グラフ

ヘッダーがなぜ入ってくるのかを、1 つの Pass またはプロジェクト全体で確認できます。

<img src="../../apps/vscode/images/graph.webp" alt="RealtimeLights.hlsl を中心にした include グラフ" width="100%" />

### シンボルエクスプローラー

プロジェクトとパッケージの名前と説明を検索し、定義、オーバーロード、参照をすべて表示します。

<img src="../../apps/vscode/images/symbols.webp" alt="シンボルエクスプローラーに表示された GetMainLight の 13 個の定義" width="100%" />

### シェーダーテンプレート

そのままコンパイルできる 18 種類のファイルから始められます。URP、Cg で書いたビルトインパイプライン、レイトレーシング、コンピュート、include ファイルがあります。

<img src="../../apps/vscode/images/new-shader.webp" alt="新しいシェーダー: ビルトインパイプライン、レイトレーシング、コンピュートのテンプレート" width="100%" />

### ダッシュボード

プロジェクトの状態、テーマ別にまとめた Unity の主要なシェーダー、グラフ、シンボル、設定が 1 つのタブにあります。サイドバーの一番上の**ダッシュボード**から、全体または見たいページを直接開けます。

<img src="../../apps/vscode/images/dashboard.webp" alt="プロジェクトのダッシュボード" width="100%" />

### Unity との接続

ここまでの機能は、Unity を起動していなくてもすべて使えます。任意で追加するエディター専用パッケージは、実行中のエディターだけが知っていることを加えます。選択中のマテリアル、まだ保存していない設定、Unity のシェーダーコンパイラーのエラーです。インストール方法は[クイックスタート](#クイックスタート)にあります。

## ShaderlabVSCode や Rider を使ったことがあるなら

| おなじみの機能 | この拡張機能では |
|---|---|
| ShaderLab と HLSL の補完とホバー | Pass の解析結果で答えます。オーバーロードは引数の型で、メンバーは実際の型で選び、名前はプロジェクトが本当に使うパッケージから出します |
| 定義へ移動 | マクロを越えても、`UsePass`・`Fallback`・C# の文字列にある名前からも移動できます |
| ヘッダーをどのシェーダーで読むかを選ぶ | どのシェーダーのどの Pass も `.hlsl` ファイルのコンテキストになります。まだそのファイルを include していない Pass でも構いません |
| キーワードをオンにする | プロジェクトの URP 設定とマテリアルから始まります。プレビューはプロジェクトを変更せず、保存、共有、リセットができます |
| 非アクティブなコードを暗く表示 | スキップされた分岐ごとに、どのキーワードで有効になるかを示します。その中でもホバー、補完、定義へ移動が使えます |
| プリプロセス後のコード | マクロの展開はホバーで、Pass 全体の結果はソースと行単位でつながります |
| (なかった機能) | 別のキーワードの組み合わせでだけ起きるエラーを、その組み合わせと一緒に知らせます |

## Web 版

**[uslearn.clerindev.com](https://uslearn.clerindev.com/ja/)** は、同じエンジンをブラウザーで、Unity 6000.7 のシェーダーソース(URP・Core 17.7.0、ビルトイン CGIncludes)に対して動かします。インストールもサインインも不要です。Unity のシェーダーを読んで学ぶとき、編集できるワークスペースで試すとき、コードの 1 行を誰かに送るときに使ってください。

<img src="../../apps/vscode/images/web.webp" alt="Web 版: LitForwardPass.hlsl のホバーと、その横の Pass とレンダリング環境" width="100%" />

| | 🧩 VS Code 拡張機能 | 🌐 Web 版 |
|---|---|---|
| **用途** | 自分のプロジェクトでシェーダーを書く | Unity のシェーダーソースを読んで学ぶ |
| **Unity バージョン** | プロジェクトのバージョン(6000.7 以降) | 最新: Unity 6000.7.1f1 |
| **キーワード** | プロジェクトから読み、その上でプレビュー | 自分で選ぶ: マテリアルプリセット、レンダリング環境 |
| **自分のファイル** | 自分のディスクのまま | ブラウザー内のワークスペース、必要なら ZIP で |
| **ここだけの機能** | バリアントチェック、プリプロセス結果、マテリアル、C# の文字列、Unity との接続 | コードの位置へのリンクと埋め込み、スマートフォン対応 |

2 つはつながっています。拡張機能のダッシュボードの **Web 版**を押すと、見ていた画面(グラフ、シンボル、読んでいた Unity のファイル)がサイトで開きます。自分のファイルの名前がアドレスに入ることはありません。

<details>
<summary><b>Web 版のシェーダーソース</b></summary>

<br />

サイトは Unity のバージョンひとつ分のソースだけを表示し、エディター内蔵パッケージから無改変で取り込んでいます。新しい Unity バージョンが出たら、ソースとインデックスは並べて置かず新しいバージョンに置き換えます。

| パッケージ | バージョン | IDE 内のパス |
|---|---|---|
| Universal RP (`com.unity.render-pipelines.universal`) | 17.7.0 | `Packages/com.unity.render-pipelines.universal/…` |
| URP Config (`com.unity.render-pipelines.universal-config`) | 17.7.0 | `Packages/com.unity.render-pipelines.universal-config/…` |
| Core RP (`com.unity.render-pipelines.core`) | 17.7.0 | `Packages/com.unity.render-pipelines.core/…` |
| Built-in CGIncludes(旧来の `.cginc`) | Unity 6000.7.1f1 | `<BUILTIN>/…` |

</details>

## 拡張機能のコマンド

すべてのコマンドは、コマンドパレットの **Unity Shader** の下にあります。macOS では `Ctrl` の代わりに `Cmd` を使います。

### `ダッシュボードを開く`

プロジェクトの状態、グラフ、シンボル、設定。

### `新しいシェーダー...`

テンプレートから新しいファイルを作る。

### `ホスト Pass を選択...`

ファイルを解析するシェーダーと Pass。

### `キーワードをプレビュー...` (`Ctrl+K K`)

キーワードのオン・オフ。

### `プラットフォームをプレビュー...`、`品質レベルをプレビュー...`、`マテリアルを選択...`

その状態でシェーダーを見る。

### `プレビューを元に戻す...` (`Ctrl+K Backspace`)

プロジェクトの状態に戻す。

### `キーワードをプリセットとして保存...`、`保存したキーワードを書き出す...`、`保存したキーワードを読み込む...`

プレビューを残す、または誰かに渡す。

### `プリプロセス結果を開く`

プリプロセス後の Pass をソースの横に。

### `ドキュメントのフォーマット`、`選択範囲のフォーマット`

エディターのコマンドで、右クリックメニューにもあります。インデント、演算子の前後の空白、行末、連続する空行を整えます。桁揃え、波かっこ、マクロは書かれたままです。

### `バリアント (Variants) レポートを表示`

チェックした組み合わせとバリアントの数。

### `include グラフを表示`、`シンボル エクスプローラーを開く`、`シンボルを検索`

プロジェクトとパッケージを調べる。

### `非アクティブなコードの薄い表示を切り替え`

コンパイルされないコードを暗くするかどうか。

### `Unity を接続`

任意の Unity パッケージの URL とインストール方法。

## 拡張機能の設定

主な設定はダッシュボードの**設定**ページにあります。

### `unityShader.editorPath`

Unity エディターのインストールフォルダー。**既定値: 自動で検出**

### `unityShader.platform`

シェーダーを読むグラフィックス API とビルドターゲット。**既定値: `auto`**

### `unityShader.preview.scope`

環境のプレビューを 1 つのシェーダーに適用するか、プロジェクト全体に適用するか。**既定値: `shader`**

### `unityShader.completion.autoInclude`

まだ include していない名前を提案し、include を追加する。**既定値: `true`**

### `unityShader.diagnostics.enabled`

この拡張機能のエラーと警告を表示します。シェーダーパネルのスイッチで一時的に隠せます。**既定値: `true`**

### `unityShader.diagnostics.variants`

別のキーワードの組み合わせをチェックするとき: `onSave`、`background`、`off`。**既定値: `onSave`**

### `unityShader.diagnostics.unresolved`

宣言のない名前を知らせる方法。**既定値: `warning`**

### `unityShader.inactiveCode.enabled`

非アクティブなコードを暗くする。**既定値: `true`**

### `unityShader.inactiveCode.opacity`

非アクティブなコードの見え方。**既定値: `0.5`**

### `unityShader.inactiveCode.background`

暗くする代わりに背景色で示す。**既定値: `false`**

### `unityShader.shaderPanel.secondarySideBar`

セカンダリサイドバーにタブが表示されている間、シェーダーパネルをそこに表示。**既定値: `true`**

### `unityShader.inlayHints.keywords`

`#pragma` 行の末尾に、いまオンのキーワード。**既定値: `true`**

### `unityShader.inlayHints.inactiveBranches`

スキップされた分岐を有効にするキーワード。**既定値: `project`**

### `unityShader.inlayHints.endif`

離れた `#endif` が閉じる条件。**既定値: `true`**

### `unityShader.inlayHints.macroTypes`

`real3` のようなマクロが表す型。**既定値: `false`**

### `unityShader.format.enabled`

**ドキュメントのフォーマット**と**選択範囲のフォーマット**でシェーダーファイルを整形。**既定値: `true`**

### `unityShader.format.generatedCode`

プリプロセス結果と Shader Graph のコードを整形して表示。**既定値: `true`**

### `unityShader.csharp.enabled`

C# の文字列内のシェーダー名、キーワード名、プロパティ名。**既定値: `true`**

### `unityShader.unifiedRayTracingBackend`

`.urtshader` の読み方: `compute` または `hardware`。**既定値: `compute`**

### `unityShader.standalone.unityVersion`

Unity プロジェクトではないフォルダーで使う Unity バージョン。**既定値: `auto`**

### `unityShader.index.enabled`

プロジェクトをバックグラウンドでインデックス化。**既定値: `true`**

### `unityShader.analysis.cacheLimit`

保持する解析のメモリー(プロジェクトごとの MiB)。**既定値: `384`**

## トラブルシューティング

おかしいと感じたら、次の点を確認してください。

- ダッシュボードを開きます。**ホーム**に、プロジェクトに足りないもの(エディター、パッケージ、レンダーパイプライン、インデックス)と直し方が表示されます。
- Unity エディターが見つからない場合は、[`unityShader.editorPath`](#unityshadereditorpath) にインストールフォルダーを設定します。
- URP や Core の名前が見つからない場合は、Unity でプロジェクトを一度開いてください。`Library/PackageCache` にパッケージが作られます。
- `.hlsl` ファイルの名前が見つからない場合は、想定と違う Pass で読まれている可能性があります。**Unity Shader: ホスト Pass を選択...** で選んでください。
- ブロックが薄いのにプロジェクトではコンパイルされる場合は、**シェーダー**パネルで Pass とキーワードを確認し、プレビューを元に戻してください。
- ホバーや候補が二重に出る場合は、別のシェーダー拡張機能も応答しています。このワークスペースではそちらを無効にしてください。
- それでもおかしい場合は、ダッシュボードの**設定**からログと解析の状態を開けます。ファイル、行、キーワードを書いて [Issue を作成](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml)してください。

## 制限事項

- Shader Graph は、**View Generated Shader** で開いた生成シェーダーだけを解析します。
- HDRP のファイルでは定義へ移動、ホバー、補完が使えますが、レンダリング環境はありません。
- サーフェスシェーダーは展開しません。
- フォーマッターが変えるのは空白だけです。波かっこの移動、長い行の分割、桁揃えはしません。
- 問題のメッセージは英語、韓国語、簡体字中国語で、ほかの表示言語では英語になります。それ以外の画面は 10 言語に対応しています。
- Web 版のパッケージファイルは読み取り専用で、複数のキーワードをオンにすると、現在のファイル以外の参照は近似になります。

## よくある質問

<details>
<summary><b>Unity のシェーダーコンパイラーですか?</b></summary>

<br />

いいえ。Unity のプリプロセッサーとコンパイラーのフロントエンドを再現したモデルです。コードを読むだけで、シェーダーのコンパイルや描画はしません。Unity と接続すると、本物のコンパイラーのエラーも並んで表示されます。

</details>

<details>
<summary><b>自分のコードが外に送られますか?</b></summary>

<br />

いいえ。拡張機能はプロジェクトを自分のコンピューター上で読むだけで、何も送信しません。テレメトリーはありません。Web 版のワークスペースはブラウザーに保存され、アップロードされません。

</details>

<details>
<summary><b>URP 専用ですか?</b></summary>

<br />

いいえ。ビルトインパイプラインの Cg シェーダー、コンピュートシェーダー、レイトレーシングシェーダー、自作の HLSL も同じように解析します。URP にはもう 1 つ、URP アセットの設定を読むレンダリング環境があります。

</details>

## 仕組み

```mermaid
flowchart LR
  E["解析エンジン<br/>(libs/engine)"] --> S["言語サーバー<br/>(libs/language-server)"]
  U["自分の Unity プロジェクト<br/>Assets/ + パッケージ + 設定"] --> S
  B["Unity エディター<br/>(unity-bridge、任意)"] -.-> S
  S --> V["🧩 VS Code 拡張機能"]
  E --> K["Web Worker"] --> W["🌐 Web 版"]
  E --> G["インデックス生成<br/>(tools/)"] --> W
  P["Unity のシェーダーソース<br/>(Packages/)"] --> G
```

1 つのエンジンが両方を動かします。字句解析 → プリプロセッサー(マクロ展開、Unity の Pass 規則、注入される define) → HLSL・ShaderLab パーサー → バインダーと型 → 言語サービスの順です。Unity が注入する define は Unity で実測し、プリプロセスの結果は Unity 自身のプリプロセッサーの出力と比較して検証しています。

## コントリビュート

バグ報告、アイデア、翻訳、コードを歓迎します。英語か韓国語で書いてください。

- **まず Issue を作成します**: [バグ報告](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new/choose)または[機能の提案](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=feature_request.yml)。拡張機能と Web 版のどちらかを書いてください。機能は `accepted` ラベルが付いてからプルリクエストを送ってください。誤字や翻訳は直接プルリクエストを送って構いません。
- **プルリクエストはデフォルトブランチの `main` へ**。`production` は公開中のサイトで、デプロイ時にのみ更新されます。
- **AI ツールの利用は可能です**: プルリクエストで利用を明記し、Issue に必要な最小限の変更にとどめ、[AGENTS.md](../../AGENTS.md) の規約に従ってください。
- 質問やアイデアは [Discussions](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/discussions)、セキュリティの問題は [SECURITY.md](../../SECURITY.md) へ。

詳しくは [CONTRIBUTING.md](../../CONTRIBUTING.md)(英語)にあります。

## 開発

必要なもの: Node.js 22.18 以上(または 24.12 以上)、pnpm 11。リポジトリは pnpm workspace で、コマンドはルートで実行します。

```bash
pnpm install
pnpm verify:vscode  # 拡張機能をビルド・テストし、apps/vscode/out/ にパッケージ化
pnpm dev            # http://localhost:4321/ の Web 版 (必要ならシェーダーインデックスを先に作る)
pnpm build          # dist/ に静的サイト
pnpm typecheck      # すべてのパッケージの型チェック
pnpm test:core      # 解析器のテスト
pnpm verify         # すべてのチェック
pnpm shots:vscode   # この README の画像を撮り直す
```

ビルドした拡張機能は `code --install-extension apps/vscode/out/shader-intellisense-for-unity-1.1.1.vsix` でインストールします。

| パス | 内容 |
|---|---|
| `libs/engine/` | 解析エンジン(`@clerin/shader-engine`) |
| `libs/language-server/` | 言語サーバー: LSP アダプター、プロジェクトモデル、インデックス |
| `libs/include-graph/` | 両方の製品が描く include グラフ |
| `apps/vscode/` | VS Code 拡張機能: クライアント、Webview、文法、e2e テスト |
| `apps/site/` | Web 版(`@clerin/shader-site`)、Astro + Monaco Editor |
| `unity-bridge/` | 任意の Unity パッケージ |
| `tools/` | シェーダーインデックス生成、チェック、Unity オラクルのツール |
| `Packages/` | Web 版が表示する Unity のシェーダーソース |

リリース: 拡張機能は `main` の `vscode-vX.Y.Z` タグから、同じ VSIX を VS Code Marketplace と Open VSX に公開します。Web 版は `production` ブランチからデプロイし、`vX.Y.Z` タグを付けます。

開発ドキュメントは韓国語です。[docs/README.md](../README.md) と [docs/architecture/OVERVIEW.md](../architecture/OVERVIEW.md) から始めてください。

## ライセンスとクレジット

- このプロジェクトのコードとドキュメントは © 2026 Clerin で、[Apache License 2.0](../../LICENSE) に従います。対象外の部分は [NOTICE](../../NOTICE) にあります。
- [`Packages/`](../../Packages/) のシェーダーソースは © Unity Technologies で、各パッケージに含まれるライセンスに従います(URP と Core は [Unity Companion License](https://unity.com/legal/licenses/unity-companion-license))。サイトで表示・解析するために含めており、Apache License の対象外です。これらから生成したインデックス(`release/index-v6/`、`apps/site/public/generated/`)も元のソースの条件に従います。拡張機能にはこれらを含めず、自分のプロジェクトにあるコピーを読みます。
- Web 版は [Astro](https://astro.build/)、[Monaco Editor](https://microsoft.github.io/monaco-editor/)、[dagre](https://github.com/dagrejs/dagre) で作り、Cloudflare Pages でホストしています。
- Unity と Universal Render Pipeline は Unity Technologies の、IntelliSense と Visual Studio Code は Microsoft の、JetBrains と Rider は JetBrains s.r.o. の商標です。このプロジェクトはこれらの会社や ShaderlabVSCode の作者とは関係がなく、承認も受けていません。

<div align="center">

作者: Clerin([jinhyeonseo01](https://github.com/jinhyeonseo01)) · 役に立ったら ⭐ をひとつ。ほかの人がこのリポジトリを見つける助けになります。

</div>
