import type { SiteTextTable } from "../types";
import { SITE_NAME } from "../../lib/site-config";

export const SITE_TEXT: SiteTextTable = {
  seoTitles: {
    code: `${SITE_NAME} — Unity 6 URP シェーダー IntelliSense`,
    edit: `シェーダーワークスペースエディター | ${SITE_NAME}`,
    index: `HLSL シンボルインデックス | ${SITE_NAME}`,
    graph: `インクルードグラフ | ${SITE_NAME}`,
    docs: `ヘルプとガイド | ${SITE_NAME}`,
  },
  seoDescriptions: {
    code: "最新の Unity 6 URP に対応したブラウザのシェーダー IDE。シェーダー IntelliSense で定義・参照へのジャンプ、ホバー情報、キーワードバリアントを Unity のコンパイルどおりに確認できます。",
    edit: "自分の .shader・.hlsl ファイルを Unity 6 URP/Core に対してブラウザで編集できます。同じ IntelliSense、フォルダー、ZIP の入出力、共有リンクに対応します。",
    index: "Unity 6 URP/Core シェーダーの HLSL 関数・構造体・マクロ・変数を検索し、定義位置へ直接ジャンプします。",
    graph: "Unity 6 URP/Core シェーダーファイル間の #include 関係をインタラクティブなグラフでたどります。",
    docs: `${SITE_NAME} の使い方：画面構成、キーワードバリアント、アナライザー、表示設定、ワークスペース、ショートカット。`,
  },
  pageIntros: {
    code: {
      heading: "Unity のシェーダーライブラリを IDE のように読む",
      body: "URP・Core・Built-in のシェーダーファイルを開き、Unity がコンパイルするとおりにたどれます。定義へ移動し、参照を探し、ホバー情報を読み、キーワードを切り替えてどの #if 分岐が有効かを確かめます。",
      points: ["URP・Core・Built-in 全体で定義・参照へ移動", "型・シグネチャ・ドキュメントコメントを示すホバー情報", "キーワードバリアントと、薄く表示される無効な #if 分岐", "アウトライン、ファイル検索、行へのリンク"],
    },
    edit: {
      heading: "ブラウザのワークスペースでシェーダーを書く",
      body: "ワークスペースは .shader・.hlsl ファイルを置く仮想 Assets フォルダーです。URP・Core ライブラリをインクルードすると、パッケージのソースと同じ定義へのジャンプ、ホバー、補完、キーワード解析が働きます。作業はブラウザに保存されます。",
      points: ["URP Unlit・Simple Lit・UI・フルスクリーンブリット・パーティクル・コンピュートのテンプレート", "複数のワークスペースと ZIP のインポート・エクスポート", "ワークスペースをリンクで共有", "Localize To Workspace でパッケージのシェーダーをコピー"],
    },
    index: {
      heading: "すべての HLSL シンボルを検索",
      body: "インデックスは URP・Core・Built-in パッケージの関数・マクロ・変数・構造体・定数バッファー約 12,000 個を検索します。種類・パッケージ・ファイル形式で絞り込み、定義の行をそのまま開けます。",
      points: ["名前の一部で大文字小文字を区別せずに検索", "種類・パッケージ・ファイル形式のフィルター", "結果ごとにシグネチャとファイル・行を表示", "主要なシンボルのシンボルページ"],
    },
    graph: {
      heading: "#include の関係をたどる",
      body: "グラフは一つのシェーダーやヘッダーを中心に #include の関係を描きます。そのファイルが読み込むファイルや、そのファイルを使うファイルがわかります。ルートと方向・深さを決め、ノードのファイルをエディターで開けます。",
      points: ["インクルード先・インクルード元の二方向", "深さの調整と、重複するインクルードの回数表示", "エディターと同じ規則で解決されるワークスペースのファイル", "ノードのファイルを Shaders ページで開く"],
    },
    docs: {
      heading: "IDE の機能ごとのガイド",
      body: "画面構成、コードの読み方と検索、キーワードバリアントとアナライザー、表示設定、ワークスペース、ショートカットを短いガイドで説明します。",
    },
  },
  noscript: {
    heading: "Unity URP/Core Shader IntelliSense",
    description:
      "この IDE は Unity 6 URP/Core シェーダーのコード探索、定義/参照ジャンプ、ワークスペース編集、シンボル index/graph 閲覧を提供します。",
    filesHeading: "代表的なシェーダーファイル",
    routesHeading: "IDE ページ",
    routeLabels: {
      code: "Shaders",
      edit: "ワークスペース",
      index: "インデックス",
      graph: "グラフ",
      docs: "ドキュメント",
    },
  },
  introPanel: {
    showLabel: "紹介を表示",
    hideLabel: "紹介を隠す",
    homeLabel: "ホーム",
    browserRequirements: "JavaScript と最新ブラウザが必要です。",
    sourceIndexHeading: "完全なシェーダーソース索引",
    sourceIndexLabel: "シェーダーソース索引",
    symbolIndexLabel: "HLSL シンボル索引",
    featureList: [
      "Unity 6 URP/Core シェーダーソース閲覧",
      "定義/参照ジャンプと補完",
      "ワークスペース編集と ZIP 入出力",
      "シンボル index と include グラフ探索",
    ],
  },
  helpSections: {
    start: "はじめに",
    reading: "コードを読む",
    analysis: "解析と設定",
    workspace: "ワークスペース",
    reference: "リファレンス",
  },
};
