<div align="center">

<a href="https://uslearn.clerindev.com/ja/">
  <img src="../../apps/site/public/images/og-card.jpg" alt="Unity Shader Web IDE: Unity のシェーダーソースをコンパイラーと同じ見え方でブラウザーで読む" width="820" />
</a>

<h1>Unity Shader Web IDE</h1>

<p><b>Unity の URP・Core シェーダーソースを、コンパイラーと同じ見え方でブラウザーで読めます。</b><br />
パッケージをまたぐ定義へのジャンプ、今のキーワードでコンパイルされる <code>#if</code> ブロックの表示、<code>#include</code> 関係の追跡。インストールは不要です。</p>

<p>
  <a href="https://uslearn.clerindev.com/ja/"><b>IDE を開く</b></a> ·
  <a href="https://uslearn.clerindev.com/ja/ide/index/">シンボル検索</a> ·
  <a href="https://uslearn.clerindev.com/ja/ide/graph/">インクルードグラフ</a> ·
  <a href="https://uslearn.clerindev.com/ja/ide/workspaces/">ワークスペース</a> ·
  <a href="https://uslearn.clerindev.com/ja/ide/docs/">使い方ガイド</a>
</p>

<p>
  <a href="https://uslearn.clerindev.com/ja/"><img alt="Website" src="https://img.shields.io/website?url=https%3A%2F%2Fuslearn.clerindev.com&label=uslearn.clerindev.com" /></a>
  <img alt="Unity 6000.6" src="https://img.shields.io/badge/Unity-6000.6.11f1-000000?logo=unity&logoColor=white" />
  <img alt="URP and Core 17.6.0" src="https://img.shields.io/badge/URP%20%C2%B7%20Core-17.6.0-2f6fb0" />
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

## なぜ作ったか

URP のシェーダーコードは数百のヘッダーに散らばっています。`Lit.shader` の Pass ひとつが数十のファイルを取り込み、API の大半はマクロで包まれ、`#pragma multi_compile` のキーワードがどの `#if` ブロックが存在するかを決めます。GitHub やテキストエディターで読むと、定義は grep で探し、どの分岐がコンパイルされるかは推測するしかありません。

Unity Shader Web IDE は URP・Core・Built-in シェーダーソースのすべてのシンボルを事前にインデックス化し、プリプロセッサーを Unity と同じように実行します。シェーダーの Pass ごとに、選んだキーワードとプラットフォームの define を入れて。`LitPassFragment` から `F12` で `Core.hlsl` までたどり、特定のレンダリング設定で実際にコンパイルされるコードを確認できます。

## 機能

### デスクトップ IDE のようにナビゲート

関数・構造体・マクロ・変数にカーソルを合わせると、シグネチャー、宣言の直前のコメント、定義されたファイルと行が表示されます。`F12`(または `Ctrl`+クリック)で別パッケージの定義にもジャンプし、`Alt+←` で戻れます。アウトラインはファイル内の関数・構造体・マクロをすべて一覧にします。

<img src="../../apps/site/public/images/ide-help/editor-hover.webp" alt="関数にカーソルを合わせるとシグネチャーと定義位置が表示される" width="720" />

### キーワードがコンパイルするコードだけをはっきり

シェーダーはキーワードの組み合わせごとに違う形でコンパイルされます。マテリアルのプリセットを選ぶかキーワードをひとつずつオンにすると、コンパイルされない `#if` ブロックが暗く表示されます。`.hlsl` ヘッダーはそれをインクルードするシェーダー Pass の中で解析されるため(`LitForwardPass.hlsl` → `Lit.shader` の ForwardLit Pass)、ヘッダーのキーワードも正しくなります。

**レンダリング環境**は URP Asset のインスペクターのように使えます。プラットフォーム(D3D11、Vulkan、Metal…)、レンダリングパス(Forward、Forward+、Deferred)、シャドウカスケード・SSAO・デカールなどの設定を選ぶと、Unity がオンにするキーワードと define をそのままオンにします。

<img src="../../apps/site/public/images/ide-help/inactive-code.webp" alt="今のキーワードでコンパイルされない #if ブロックが暗く表示される" width="720" />

### インクルードを最後までたどる

**グラフ**はファイルをひとつ中央に置き、そのファイルがインクルードするファイルを右に、そのファイルをインクルードするファイルを左に、段階ごとの列で表示します。**全体構造**ビューに切り替えるとシェーダーが到達するすべてのファイルを配置し、Pass をひとつだけ選ぶこともできます。ファイルを右クリックして**ここまでの経路を表示**を選べば、「このヘッダーはなぜ入ってくるのか」がわかります。

<img src="../../apps/site/public/images/ide-help/graph.webp" alt="Lit.shader を中心にしたインクルードグラフ" width="720" />

### 約 12,000 のシンボルを検索

**インデックス**は URP・Core・Built-in パッケージの関数・マクロ・変数・構造体・定数バッファー・フィールドを、種類・パッケージ・ファイル形式で絞り込んで検索します。結果をクリックすると該当行が開き、主要なシンボルには説明付きの専用ページがあります。

<img src="../../apps/site/public/images/ide-help/index.webp" alt="シンボル検索の結果" width="720" />

### ワークスペースで自分のシェーダーを書く

**ワークスペース**はブラウザー内の仮想 `Assets/` フォルダーです。URP のヘッダーをインクルードすれば、ホバー・定義へのジャンプ・キーワード解析が同じように動き、入力中は補完とパラメーターヒントが出ます。ワークスペースを複数持ち、URP Unlit テンプレートから始めたりパッケージのシェーダーをコピーしたりでき、全体を ZIP でインポート・エクスポートできます。ファイルはブラウザー(IndexedDB)に保存され、どこにもアップロードされません。

<img src="../../apps/site/public/images/ide-help/workspaces.webp" alt="ワークスペースでシェーダーを編集している画面" width="720" />

### そのほか

- **コードの場所を共有**: *リンクをコピー*はファイルと行を含むアドレスを、*埋め込みをコピー*は選択した行だけを表示する `<iframe>` コードをコピーします。
- **10 言語**: English、한국어、日本語、简体中文、繁體中文、Русский、Français、Español、Português (Brasil)、Deutsch。
- **スマートフォンでも**: 狭い画面に合わせたレイアウトになります。
- **ログイン・インストール不要**: すべてブラウザーで動きます。解析は Web Worker で行うため、エディターが固まりません。

## シェーダーソース

サイトは Unity のバージョンひとつ分のソースだけを表示し、エディター内蔵パッケージから無改変で取り込んでいます。

| パッケージ | バージョン | IDE 内のパス |
|---|---|---|
| Universal RP (`com.unity.render-pipelines.universal`) | 17.6.0 | `Packages/com.unity.render-pipelines.universal/…` |
| URP Config (`com.unity.render-pipelines.universal-config`) | 17.6.0 | `Packages/com.unity.render-pipelines.universal-config/…` |
| Core RP (`com.unity.render-pipelines.core`) | 17.6.0 | `Packages/com.unity.render-pipelines.core/…` |
| Built-in CGIncludes(旧来の `.cginc`) | Unity 6000.6.11f1 | `<BUILTIN>/…` |

新しい Unity バージョンが出たら、ソースとインデックスは並べて置かず新しいバージョンに置き換えます。

## ショートカット

| キー | 動作 |
|---|---|
| `F12`、`Ctrl(Cmd)`+クリック、`Ctrl(Cmd)+Enter` | 定義へ移動 |
| `Alt+←` / `Alt+→` | 戻る / 進む |
| `/`、`Ctrl(Cmd)+P` | ファイル検索 |
| `Ctrl(Cmd)+Space` | 補完 |
| `F1`、`Ctrl(Cmd)+Shift+P` | コマンド一覧 |

すべてのショートカットと画面ごとの使い方は[使い方ガイド](https://uslearn.clerindev.com/ja/ide/docs/)にあります。

## 制限

- 解析は Unity のプリプロセッサーとコンパイラー前段を模したモデルで、実際のコンパイラーではありません。コードを読むだけで、シェーダーのコンパイルや描画はしません。
- Shader Graph(`.shadergraph`)ファイルは表示も解析もしません。ShaderLab ブロック(`Properties`、レンダーステート)は色分けのみで、型チェックはしません。
- 補完とパラメーターヒントはワークスペースで動きます。パッケージのファイルは読み取り専用です。
- キーワードを複数同時にオンにしたとき、現在のファイルの*外*の参照は近似です。エディターが現在のファイルに付ける色は正確です。

定義が間違っている、ブロックが誤って暗くなっているなどを見つけたら、ファイル・行・キーワードを添えて [Issue を作成](https://github.com/jinhyeonseo01/Unity-Shader-Web-IDE/issues)してください。

## コントリビュート

バグ報告、アイデア、翻訳、コードを歓迎します。英語か韓国語で書いてください。

- **まず Issue を作成します**: [バグ報告](https://github.com/jinhyeonseo01/Unity-Shader-Web-IDE/issues/new?template=bug_report.yml)または[機能の提案](https://github.com/jinhyeonseo01/Unity-Shader-Web-IDE/issues/new?template=feature_request.yml)。機能は `accepted` ラベルが付いてからプルリクエストを送ってください。誤字や翻訳は直接プルリクエストを送って構いません。
- **プルリクエストはデフォルトブランチの `main` へ**。`production` は公開中のサイトで、デプロイ時にのみ更新されます。
- **AI ツールの利用は可能です**: プルリクエストで利用を明記し、Issue に必要な最小限の変更にとどめ、[AGENTS.md](../../AGENTS.md) の規約に従ってください。
- 質問やアイデアは [Discussions](https://github.com/jinhyeonseo01/Unity-Shader-Web-IDE/discussions)、セキュリティの問題は [SECURITY.md](../../SECURITY.md) へ。

詳しくは [CONTRIBUTING.md](../../CONTRIBUTING.md)(英語)にあります。

## 開発

必要なもの: Node.js 22.18 以上(または 24.12 以上)、pnpm 11。

```bash
pnpm install
pnpm dev        # http://localhost:4321/ (必要ならシェーダーインデックスを先に作る)
pnpm build      # dist/ に静的サイト
pnpm verify     # すべてのチェック、約 3 分
```

| パス | 内容 |
|---|---|
| `libs/engine/` | 純粋な TypeScript の解析器: レキサー → プリプロセッサー(マクロ展開、Unity Pass の規則、注入される define)→ パーサー → バインダー・型 → サービス(定義、ホバー、セマンティックトークン)。インデックス生成(Node)と解析ワーカー(ブラウザー)が共用する |
| `tools/build-index.mjs` | `Packages/` からシェーダーインデックスを作る |
| `apps/site/src/scripts/shader-ide/` | IDE 画面(Astro + Monaco Editor) |
| `apps/site/src/scripts/reference-graph/` | インクルードグラフ |
| `apps/vscode/docs/` | 同じエンジンで作る VS Code 拡張機能の開発計画(韓国語、未公開) |
| `Packages/` | Unity シェーダーソース(上のシェーダーソースの表) |

開発ドキュメントは韓国語です。[docs/README.md](../README.md) と [docs/architecture/OVERVIEW.md](../architecture/OVERVIEW.md) から始めてください。

## クレジットとライセンス

- このプロジェクトのコードとドキュメントは © 2026 Clerin で、[Apache License 2.0](../../LICENSE) に従います。対象外の部分は [NOTICE](../../NOTICE) にあります。
- [`Packages/`](../../Packages/) のシェーダーソースは © Unity Technologies で、各パッケージに含まれるライセンスに従います(URP と Core は [Unity Companion License](https://unity.com/legal/licenses/unity-companion-license))。サイトで表示・解析するために含めており、Apache License の対象外です。これらから生成したインデックス(`release/index-v6/`、`apps/site/public/generated/`)も元のソースの条件に従います。
- [Astro](https://astro.build/)、[Monaco Editor](https://microsoft.github.io/monaco-editor/)、[dagre](https://github.com/dagrejs/dagre) で作り、Cloudflare Pages でホストしています。
- Unity と Universal Render Pipeline は Unity Technologies の商標です。このプロジェクトは Unity Technologies とは関係がなく、承認も受けていません。

作者: Clerin([jinhyeonseo01](https://github.com/jinhyeonseo01))
