# Shader IntelliSense for Unity

<img src="../../apps/vscode/images/banner.webp" alt="Shader IntelliSense for Unity: Visual Studio Code で使う ShaderLab、HLSL、Cg" width="100%" />

[English](../../README.md) · [한국어](README.ko.md) · **日本語** · [简体中文](README.zh-CN.md)

[ShaderlabVSCode](https://assetstore.unity.com/packages/tools/utilities/shaderlabvscode-94653) の便利さを次の世代へ引き上げ、[Rider](https://www.jetbrains.com/help/rider/Enabling-shader-keywords.html) のシェーダープリプロセスをさらに一歩先へ進めて、1 つの拡張機能にまとめました。しかも無料、オープンソースです。

**シェーダーの本当のコードは、プリプロセスが終わって初めて見えてきます。** Shader IntelliSense for Unity は `#include`、`#if`、マクロを Unity がコンパイルするとおりに解決します。キーワードをオンにすると、有効になるコードがすぐに明るくなります。マクロはマウスを合わせるだけで、実際に何になるかがわかります。Pass 全体のプリプロセス結果は、ソースの横に行単位でつながって表示されます。

プロジェクトの Unity バージョン、パッケージ、URP アセット、マテリアルまで把握し、Pass 1 つ、キーワード 1 つの違いも見逃しません。エラーは、Unity の 2 つのコンパイラー FXC と DXC が受け付けるかどうかを基準に示します。

<img src="https://github.com/user-attachments/assets/ca006807-5fb1-498b-bf7d-532f5ae7ce10" alt="VS Code での操作例: include グラフ、無効な行が暗く表示されたシェーダーコード、シェーダーパネル" width="100%" />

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

Unity を待たずに、入力中にエラーがわかります。基準は Unity の 2 つのコンパイラー、FXC と DXC が拒否するかどうかです。どちらか一方でも受け付けるコードは、エラーとして示しません。

- **名前と型**: 未知の名前、受け取るオーバーロードのない呼び出し、合わない値、黙って切り捨てられるベクトル、読み取り専用への書き込み
- **宣言**: 二重に宣言した名前やスコープの外で使った名前、組み合わせられないレジスター・修飾子・要素の型
- **シェーダーステージ**: 頂点関数の `clip`、`SV_Target9`、抜けているセマンティクス、実行されるコードの範囲外のインデックス、ジオメトリ・ハル・ドメイン関数の宣言
- **Unity**: HLSL の変数と合わない、または変数のないプロパティ

多くはクイックフィックスで直せます。名前のつづり間違い、使っていない変数、`Vector3` や `Mathf.Lerp` のような C# の癖、`mix`・`vec3`・`fixed4` のような GLSL や古い Cg の名前、プロパティに足りない変数の宣言です。

<img src="../../apps/vscode/images/diagnostics.webp" alt="Mathf.Lerp は C# で、HLSL では lerp と書くことを知らせる診断とクイックフィックス" width="100%" />

### コンピュートとレイトレーシング

`.compute`、`.raytrace`、`.urtshader` は、Unity が加えるマクロとともに、ファイル全体を 1 つのプログラムとして解析します。カーネルは Pass と同じようにパネルで選び、それぞれ自分の `#pragma kernel` 行のマクロで読みます。`[numthreads]`、ペイロード、セマンティクス、そのステージにない関数も調べます。

### フォーマット

**ドキュメントのフォーマット**と**選択範囲のフォーマット**で、インデント、演算子の前後の空白、行末、連続する空行を整えます。桁揃え、波かっこ、マクロは書かれたままです。連続する空行を何行まで残すかは設定で決められます。プリプロセス結果も整形して開きます。

### コードナビゲーション

定義へ移動、参照の検索、名前の変更、呼び出し階層が、マクロを越えて URP と Core の中まで働きます。`UsePass`、`Fallback`、C# の文字列にあるシェーダー名・プロパティ名・キーワード名からもシェーダーへ移動できます。キーワードの名前を変えると、変わる場所を確認したうえで、マテリアルと C# の文字列も変更されます。テクスチャの名前を変えると、そのサンプラーと `_ST`、`_TexelSize`、`_HDR` の変数も一緒に変わります。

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

### AI ツール

Claude Code、Codex、Cursor などの AI ツールが、シェーダーを書きながら同じ解析に問い合わせられます。記憶ではなく、いまのプロジェクトに合った答えが返ります。

- インストール済みの URP のバージョンでの、名前のシグネチャと `#include`
- すべてのパスとカーネルの問題。ほかのキーワードでだけ起きる問題も含みます
- プロパティとキーワードがシェーダー、C#、マテリアルで使われている場所
- 新しいシェーダーのテンプレートと、Unity パッケージを入れて Unity を開いているときのコンパイラーの結果

Claude Code では次のようにインストールします。

```text
/plugin marketplace add https://uslearn.clerindev.com/plugin/marketplace.json
/plugin install shader-intellisense@clerin
```

インストールすると、シェーダーを編集するたびに、また作業を終える前に変更したシェーダーをすべて検査します。

ほかのツールには MCP サーバーとして登録します: [設定方法](../../apps/cli/plugin/README.md)(英語)。

Node.js 22 以降が必要です。VS Code 拡張機能がなくても使えます。シェーダーがコンパイルできるかどうかは、これまでどおり Unity が決めます。

## 他のツールとの比較

| | この拡張機能 | [Omni Shader Tools](https://marketplace.visualstudio.com/items?itemName=amlovey.amlovey-omnishader-vsc) | [Unity Shader](https://marketplace.visualstudio.com/items?itemName=ashiqi.UnityShader) | [ShaderLabFormatter](https://marketplace.visualstudio.com/items?itemName=LiteFeel.shaderlabformatter) | [JetBrains Rider](https://www.jetbrains.com/help/rider/Enabling-shader-keywords.html) |
|---|:---:|:---:|:---:|:---:|:---:|
| 補完とホバー | ✅ | ✅ (完全な補完は有料) | ✅ | — | ✅ |
| 定義へ移動 | ✅ | 有料 | ✅ | — | ✅ |
| 参照の検索 | ✅ | 有料 | ✅ | — | ✅ |
| 名前の変更 | ✅ | 有料 | ✅ | — | ✅ |
| エラーと警告 | ✅ | 有料 | 未使用の名前、バリアント数 | — | ✅ |
| フォーマット | ✅ | 有料 | ✅ | ✅ | ✅ |
| 非アクティブな `#if` 分岐を暗く表示 | ✅ | 有料 | — | — | ✅ |
| キーワードのオン・オフ | ✅ | 有料 (コメントで指定) | — | — | ✅ |
| **プロジェクトの URP 設定とマテリアルからキーワードを読み取る** | ✅ | — | — | — | — |
| **Pass 全体のプリプロセス結果** | ✅ | — | — | — | — |
| **別のキーワードの組み合わせでだけ起きるエラーの検出** | ✅ | — | — | — | — |
| **レイトレーシングシェーダー (`.raytrace`、`.urtshader`)** | ✅ | — | — | — | — |
| **シェーダーステージごとのエラー (頂点関数の `clip` など)** | ✅ | — | — | — | — |
| **Unity の FXC・DXC コンパイラーと照合したエラー検出** | ✅ | — | — | — | — |
| **GLSL・Cg・C# の名前を直すクイックフィックス** | ✅ | — | — | — | — |
| **プロジェクトの include グラフ** | ✅ | — | — | — | — |
| C# の文字列にあるシェーダー・プロパティ・キーワード名 | ✅ | — | — | — | 一部 |
| コンピュートシェーダー (`.compute`) | ✅ | ✅ | 補完、構文の色分け | — | ✅ |
| モバイル向け性能ヒント | — | — | ✅ | — | — |
| シェーダーのステップ実行デバッグ | — | — | — | — | ✅ (Windows) |
| 価格 | 無料、オープンソース | 無料、追加機能は有料 | 無料、オープンソース | 無料、オープンソース | 有料、非商用は無料 |

2026 年 12 月 29 日と 31 日に確認した、各ツールの公式ドキュメントに基づきます。**有料**は有料版だけの機能、`—` はドキュメントに記載がない機能です。誤りや変更があれば [Issue](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues) でお知らせください。

## ShaderlabVSCode や Rider を使ったことがあるなら

| おなじみの機能 | この拡張機能では |
|---|---|
| ShaderLab と HLSL の補完とホバー | Pass の解析結果で答えます。オーバーロードは引数の型で、メンバーは実際の型で選び、名前はプロジェクトが本当に使うパッケージから出します |
| 定義へ移動 | マクロを越えても、`UsePass`・`Fallback`・C# の文字列にある名前からも移動できます |
| ヘッダーをどのシェーダーで読むかを選ぶ | どのシェーダーのどの Pass も `.hlsl` ファイルのコンテキストになります。まだそのファイルを include していない Pass でも構いません |
| キーワードをオンにする | プロジェクトの URP 設定とマテリアルから始まります。プレビューはプロジェクトを変更せず、保存、共有、リセットができます |
| 非アクティブなコードを暗く表示 | スキップされた分岐ごとに、どのキーワードで有効になるかを示します。その中でもホバー、補完、定義へ移動が使えます |
| プリプロセス後のコード | マクロの展開はホバーで、Pass 全体の結果はソースと行単位でつながります |
| エディターのエラー表示 | 型、レジスター、セマンティクス、各シェーダーステージで使えるものまで見て、Unity のコンパイラーが受け付けるかどうかを基準にします |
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

## コマンドと設定

すべてのコマンドはコマンドパレット(`Ctrl+Shift+P`)の **Unity Shader** にあります。macOS では `Ctrl` の代わりに `Cmd` を使います。

| コマンド | 内容 |
|---|---|
| **ダッシュボードを開く** | プロジェクトの状態、グラフ、シンボル、設定 |
| **キーワードをプレビュー...** (`Ctrl+K K`) | キーワードのオン・オフ |
| **プレビューを元に戻す...** (`Ctrl+K Backspace`) | プロジェクトの状態に戻す |
| **ホスト Pass を選択...** | ファイルを解析するシェーダーと Pass |
| **プリプロセス結果を開く** | プリプロセス後の Pass をソースの横に開く |

<details>
<summary><b>すべてのコマンド</b></summary>

<br />

| コマンド | 内容 |
|---|---|
| **ダッシュボードを開く** | プロジェクトの状態、グラフ、シンボル、設定 |
| **ダッシュボードの設定** | ダッシュボードの設定ページ |
| **新しいシェーダー...** | テンプレートから新しいファイルを作る |
| **ホスト Pass を選択...** | ファイルを解析するシェーダーと Pass |
| **キーワードをプレビュー...** (`Ctrl+K K`) | キーワードのオン・オフ |
| **プラットフォームをプレビュー...**, **品質レベルをプレビュー...**, **マテリアルを選択...** | その状態でシェーダーを見る |
| **プレビューを元に戻す...** (`Ctrl+K Backspace`) | プロジェクトの状態に戻す |
| **キーワードをプリセットとして保存...**, **保存したキーワードを書き出す...**, **保存したキーワードを読み込む...** | プレビューを残す、または誰かに渡す |
| **プリプロセス結果を開く** | プリプロセス後の Pass をソースの横に開く |
| **プリプロセス結果のこの行へ移動** | カーソルのある行の位置で開く |
| **プリプロセス結果を Unity と比較** | 同じ Pass を Unity がプリプロセスした結果と並べて表示。Unity パッケージが必要です |
| **バリアント (Variants) レポートを表示** | チェックした組み合わせとバリアントの数。Unity パッケージがあれば、選んだ組み合わせを Unity でコンパイルできます |
| **include グラフを表示**, **シンボル エクスプローラーを開く**, **シンボルを検索** | プロジェクトとパッケージを調べる |
| **シェーダーファイルを検索** | プロジェクト、パッケージ、エディターのシェーダーファイルを名前またはパスで探して開く |
| **前回のシンボル検索をもう一度開く** | 最後の検索語で**シンボルを検索**を開く |
| **エラーと警告の表示を切り替え** | このウィンドウで拡張機能の問題を隠す、または再び表示する |
| **非アクティブなコードの薄い表示を切り替え** | コンパイルされないコードを暗くするかどうか |
| **シェーダーフォルダーの Unity バージョンを選択** | Unity プロジェクトではないフォルダーで使う Unity バージョン |
| **Unity を接続** | 任意の Unity パッケージの URL とインストール方法 |
| **インデックスを再試行** | 失敗したプロジェクトのインデックスを作り直す |
| **解析状態を表示** | 開いているファイルをどう解析したか。バグ報告に添えるときに使います |
| **ドキュメントのフォーマット**, **選択範囲のフォーマット** | エディターのコマンドで、右クリックメニューにもあります |

</details>

よく変更する設定は、ダッシュボードの**設定**ページにあります。

<details>
<summary><b>すべての設定</b></summary>

<br />

| 設定 | 内容 | 既定値 |
|---|---|---|
| `unityShader.editorPath` | Unity エディターのインストールフォルダー | 自動で検出 |
| `unityShader.platform` | シェーダーを読むグラフィックス API とビルドターゲット | `auto` |
| `unityShader.completion.autoInclude` | まだ include していない名前を提案し、include を追加する | `true` |
| `unityShader.diagnostics.enabled` | この拡張機能のエラーと警告を表示します。シェーダーパネルのスイッチで一時的に隠せます | `true` |
| `unityShader.diagnostics.variants` | 別のキーワードの組み合わせをチェックするとき: `onSave`、`background`、`off` | `onSave` |
| `unityShader.diagnostics.unresolved` | 宣言のない名前を知らせる方法 | `warning` |
| `unityShader.inactiveCode.enabled` | 非アクティブなコードを暗くする | `true` |
| `unityShader.inactiveCode.opacity` | 非アクティブなコードの見え方 | `0.5` |
| `unityShader.inactiveCode.background` | 暗くする代わりに背景色で示す | `false` |
| `unityShader.shaderPanel.secondarySideBar` | セカンダリサイドバーにタブが表示されている間、シェーダーパネルをそこに表示 | `true` |
| `unityShader.inlayHints.keywords` | `#pragma` 行の末尾に、いまオンのキーワード | `true` |
| `unityShader.inlayHints.inactiveBranches` | スキップされた分岐を有効にするキーワード | `project` |
| `unityShader.inlayHints.endif` | 離れた `#endif` が閉じる条件 | `true` |
| `unityShader.inlayHints.macroTypes` | `real3` のようなマクロが表す型 | `false` |
| `unityShader.format.enabled` | **ドキュメントのフォーマット**と**選択範囲のフォーマット**でシェーダーファイルを整形 | `true` |
| `unityShader.format.generatedCode` | プリプロセス結果と Shader Graph のコードを整形して表示 | `true` |
| `unityShader.format.maxEmptyLines` | フォーマットで残す連続した空行の数(0～2) | `1` |
| `unityShader.csharp.enabled` | C# の文字列内のシェーダー名、キーワード名、プロパティ名 | `true` |
| `unityShader.unifiedRayTracingBackend` | `.urtshader` の読み方: `compute` または `hardware` | `compute` |
| `unityShader.standalone.unityVersion` | Unity プロジェクト外のフォルダーとファイルで使う Unity バージョン | `auto` |
| `unityShader.onlyUnityFiles` | Unity 用ではない `.hlsl` ファイルを他の拡張機能に任せる。他の HLSL 拡張機能と併用するときにオンにします | `false` |
| `unityShader.index.enabled` | プロジェクトをバックグラウンドでインデックス化 | `true` |
| `unityShader.analysis.cacheLimit` | 保持する解析のメモリー(プロジェクトごとの MiB) | `768` |

</details>

## トラブルシューティング

おかしいと感じたら、次の点を確認してください。

- ダッシュボードを開きます。**ホーム**に、プロジェクトに足りないもの(エディター、パッケージ、レンダーパイプライン、インデックス)と直し方が表示されます。
- Unity エディターが見つからない場合は、`unityShader.editorPath` にインストールフォルダーを設定します。
- URP や Core の名前が見つからない場合は、Unity でプロジェクトを一度開いてください。`Library/PackageCache` にパッケージが作られます。
- `.hlsl` ファイルの名前が見つからない場合は、想定と違う Pass で読まれている可能性があります。**Unity Shader: ホスト Pass を選択...** で選んでください。
- ブロックが薄いのにプロジェクトではコンパイルされる場合は、**シェーダー**パネルで Pass とキーワードを確認し、プレビューを元に戻してください。
- ホバーや候補が二重に出る場合は、別のシェーダー拡張機能も応答しています。このワークスペースではそちらを無効にしてください。
- それでもおかしい場合は、ダッシュボードの**設定**からログと解析の状態を開けます。ファイル、行、キーワードを書いて [Issue を作成](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml)してください。

## 制限事項

- Shader Graph: Unity がグラフから生成したコードは、Unity パッケージを入れたプロジェクトを Unity で開いている間に表示されます。それ以外のときは、グラフのプロパティ、キーワード、関数だけを表示します。
- HDRP のファイルでは定義へ移動、ホバー、補完が使えますが、レンダリング環境はありません。
- サーフェスシェーダーは展開しません。
- Unity のコンパイラーが出すエラーをすべて見つけるわけではありません。1 つのレジスターに重なったリソースや、プログラム全体の上限は調べません。最終的な判断は Unity が行います。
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

`Lighting.hlsl` のようなヘッダーは、それだけでは意味が決まりません。どの Pass が include するか、どのキーワードとプラットフォームかで内容が変わります。そのため、解析の単位はファイルではなく、**Unity がコンパイルする 1 つの Pass** です。

### ソースから答えまで

```mermaid
flowchart TB
  subgraph IN["コードを決めるもの"]
    direction TB
    SRC["シェーダーと<br/>ヘッダー"]
    KEY["キーワード<br/>URP アセット、<br/>品質レベル、<br/>マテリアル、<br/>自分の<br/>プレビュー"]
    ENV["Unity<br/>バージョン、<br/>プラット<br/>フォーム、<br/>シェーダー<br/>ターゲット"]
  end
  IN --> UNIT["① Pass を<br/>組み立てる<br/>HLSLINCLUDE +<br/>プログラム +<br/>Unity の define"]
  UNIT --> PRE["② プリプロセス<br/>include、if、<br/>マクロ"]
  PRE --> PARSE["③ 構文解析<br/>入力途中の<br/>コードも"]
  PARSE --> BIND["④ 名前と型<br/>の解決<br/>スコープ、<br/>オーバー<br/>ロード、<br/>メンバー"]
  BIND --> A["ホバー、補完、<br/>ナビゲーション"]
  BIND --> RULES["⑤ 規則の<br/>チェック<br/>変換、<br/>レジスター、<br/>シェーダー<br/>ステージ"]
  RULES --> B["エラーと<br/>クイック<br/>フィックス"]
  PRE --> C["暗く表示する<br/>コード、<br/>プリプロセス<br/>結果"]
```

1. **Pass を組み立てる。** ShaderLab を解析して Pass を見つけ、Unity が注入する define を加えます。
2. **プリプロセス。** すべてのトークンが、元のファイル、位置、マクロを覚えています。そのため、プリプロセス結果はソースと行単位でつながり、マクロを越えても定義へ移動できます。
3. **構文解析。** エラーに強いパーサーなので、書きかけの行があってもファイルの残りはそのまま解析されます。
4. **名前と型の解決。** 名前は HLSL のスコープに従って探し、オーバーロードは文字の一致ではなく引数の型で選びます。
5. **規則のチェック。** 名前と型がすべてわかっても、コンパイルできないコードがあります。変換、宣言、レジスター、セマンティクス、シェーダーステージの規則は、Unity のコンパイラーが実際に受け付けるものから作りました。

ヘッダーは、それを include する Pass の中で読まれます。別の Pass で読むには **ホスト Pass を選択...** を使ってください。

### どこまで深く見るか

URP の Lit シェーダーの Forward Pass は、プリプロセスすると 102 個のファイルから来た約 72,000 個のトークンになります。画面に見えるファイルだけでなく、そのすべてを構文解析し、名前と型を解決します。

| 層 | 解析が知っていること | わかること |
|---|---|---|
| **プリプロセス** | この Pass、プラットフォーム、キーワードの組み合わせでのすべての `#include`、`#if`、マクロ | どの行がコンパイルされ、マクロが何になるか |
| **構文** | Unity の 2 つのコンパイラーが読む HLSL。継承、メソッド、名前空間を含む | 抜けた `;`。次の行が書きかけでもわかります |
| **名前と型** | スコープ、オーバーロード、メンバー、すべての式の型 | 呼び出しが選ぶオーバーロード、合わない値、読み取り専用バッファーへの書き込み |
| **ステージ** | Unity が各ステージとしてコンパイルする関数と、そこから届くコード | 頂点関数の `clip`、そのステージにないセマンティクス |
| **流れ** | 確実に実行されるコード、定数、出力に届く値 | 範囲外のインデックス、再帰、すべては書き込まれていない位置の出力 |
| **バリアント** | 別のキーワードをオンにした同じ Pass | `_ADDITIONAL_LIGHTS` でだけ起きるエラー |

確実でないときは、推測せずに何も示しません。未知の型、判断できない条件、見つからない include を理由に、それを使うコードをエラーとすることはありません。

### 正確さの理由

文字のパターンを照合する方式ではありません。Pass 全体の構文木を作り、すべての式の型まで求めて、そこから答えます。

| 技術 | 内容 |
|---|---|
| **マクロ展開後の構文木** | Unity のシェーダーはマクロで宣言します。`TEXTURE2D(_MainTex);` や `CBUFFER_START(UnityPerMaterial)` は、書かれた文字だけでは何を宣言するのかわかりません。そこで `#include`、`#if`、マクロを先に処理し、Unity の HLSL に合わせて作ったパーサーが、コンパイラーが受け取るコードから構文木を作ります |
| **FXC に従うプリプロセッサー** | Unity が Direct3D で標準に使う FXC は、標準の C と違い、`##` の両側を展開してからつなぎます。このプリプロセッサーも同じ動作なので、URP がマクロで組み立てた名前は Unity と同じになります |
| **変換コストで選ぶオーバーロード** | 呼び出しの引数ごとに、完全な一致からベクトルの切り捨てまで順位を付け、コンパイラーのように最も合うオーバーロードを選びます。定義へ移動は、同じ名前のすべての関数ではなく、その関数に移動します |
| **試してから行う編集** | 名前の変更は、まずメモリ上で試します。その名前を読む Pass を関係するキーワードごとに解析し直し、すべての名前を比べます。1 つでも意味が変わるなら、何も変更しません。フォーマットも同じように、トークンを 1 つずつ比べます |
| **差分だけの再解析** | 編集すると、その前にある `#include` からプリプロセスを再開し、変わっていない宣言は解析し直しません。Lit の Forward Pass は、デスクトップ PC で初回が約 300 ms、編集後は約 20 ms です |
| **ネイティブコードのないエンジン** | 依存パッケージのない純粋な TypeScript です。コンパイラーや SDK のインストールは不要で、プロジェクトのインデックスとバリアントのチェックは、入力を妨げないよう別のスレッドで動きます |

### 1 つのエンジン、3 つの製品

```mermaid
flowchart LR
  P["自分の Unity<br/>プロジェクト"] --> E
  S["Unity の<br/>シェーダー<br/>ソース"] --> E
  E["⚙️ <b>共通の<br/>解析エンジン</b><br/>libs/engine"]
  E --> SV["言語サーバー<br/>インデックス、<br/>バリアントの<br/>チェック"]
  E --> WR["インデックス<br/>生成、<br/>Web Worker"]
  U["Unity<br/>エディター<br/>(任意の<br/>パッケージ)"] -.-> SV
  SV --> X["🧩 VS Code<br/>拡張機能"]
  SV --> A["🤖 AI ツール<br/>Claude Code、<br/>MCP"]
  WR --> W["🌐 Web 版"]
```

3 つとも同じエンジン(`libs/engine`)で動きます。同じコードと同じ設定なら、どこでも同じ規則で解析されます。拡張機能と AI ツールは言語サーバーのコードも共有し、AI ツールはそれをエディターなしで使います。Web 版は作成済みのインデックスを読み、別のキーワードと自分のファイルはブラウザーの Web Worker が解析します。

### Unity との照合

define の値は Unity で実測したもので、解析の結果は Unity 自身のプリプロセッサーの出力を記録したものと比較しています。

- **アクティブな行と非アクティブな行**: プラットフォーム、URP 設定、キーワードを変えて記録した URP の Lit シェーダーの 500 以上のケースで、すべて一致します。
- **展開後のコード**: Lit、Simple Lit、Complex Lit、Unlit、Terrain Lit の約 50 のケースで、空白とディレクティブを除いてすべて一致します。
- **エラー**: 小さな HLSL コード約 10,000 個を Unity 6000.7.1f1 の FXC と DXC でコンパイルしました(レイトレーシングは DXC のみ)。コンパイルできる 3,900 個にはエラーを 1 つも出さず、拒否される 6,100 個は約 80 個を除いてすべて知らせます。その 80 個は理由とともにテストに書かれています。
- **Unity のシェーダー**: URP と Core の Pass とコンピュートシェーダーにはエラーが出ません。キーワードを 1 つずつオンにしながら 2,000 回以上解析した結果です。

これは記録したケースについての結果で、規則もそのケースをもとに作っています。すべてのシェーダーを確認したものではありません。違いを見つけたら[知らせてください](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new/choose)。

## コントリビュート

コードを書かなくても参加できます。英語か韓国語で書いてください。

| したいこと | 行き先 |
|---|---|
| 間違いを知らせる | [バグ報告](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new/choose) |
| 機能を提案する | [機能の提案](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=feature_request.yml) |
| 質問やアイデアを話す | [Discussions](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/discussions) |
| シンボルの説明を翻訳する | [翻訳の Issue](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/2): 数項目だけでも十分です |
| コードを送る | [CONTRIBUTING.md](../../CONTRIBUTING.md)(英語): プルリクエストは `main` へ。機能は Issue に `accepted` ラベルが付いてから送ってください |

AI ツールを使っても構いません。送る前に自分で読み、使ったことをプルリクエストに書いてください。セキュリティの問題は Issue にせず、[SECURITY.md](../../SECURITY.md) に従ってください。

## 開発

必要なもの: Node.js 22.18 以上(または 24.12 以上)、pnpm 11。

```bash
pnpm install
pnpm verify:vscode  # 拡張機能をビルド・テストし、apps/vscode/out/ にパッケージ化
pnpm dev            # http://localhost:4321/ の Web 版 (必要ならシェーダーインデックスを先に作る)
```

準備とチェックは [CONTRIBUTING.md](../../CONTRIBUTING.md)、リポジトリの構成とコードの規則は [AGENTS.md](../../AGENTS.md) にあります(英語)。開発ドキュメントは韓国語で、[docs/README.md](../README.md) から始まります。

## ライセンスとクレジット

- このプロジェクトのコードとドキュメントは © 2026 Clerin で、[Apache License 2.0](../../LICENSE) に従います。対象外の部分は [NOTICE](../../NOTICE) にあります。
- [`Packages/`](../../Packages/) のシェーダーソースは © Unity Technologies で、各パッケージに含まれるライセンスに従います(URP と Core は [Unity Companion License](https://unity.com/legal/licenses/unity-companion-license))。サイトで表示・解析するために含めており、Apache License の対象外です。これらから生成したインデックス(`release/index-v6/`、`apps/site/public/generated/`)も元のソースの条件に従います。拡張機能にはこれらを含めず、自分のプロジェクトにあるコピーを読みます。
- Web 版は [Astro](https://astro.build/)、[Monaco Editor](https://microsoft.github.io/monaco-editor/)、[dagre](https://github.com/dagrejs/dagre) で作り、Cloudflare Pages でホストしています。
- Unity と Universal Render Pipeline は Unity Technologies の、IntelliSense と Visual Studio Code は Microsoft の、JetBrains と Rider は JetBrains s.r.o. の商標です。このプロジェクトはこれらの会社や ShaderlabVSCode の作者とは関係がなく、承認も受けていません。

<div align="center">

作者: Clerin([jinhyeonseo01](https://github.com/jinhyeonseo01)) · 役に立ったら ⭐ をひとつ。ほかの人がこのリポジトリを見つける助けになります。

</div>
