import type { SiteTextTable } from "../types";
import { SITE_NAME } from "../../lib/site-config";

export const SITE_TEXT: SiteTextTable = {
  seoTitles: {
    code: `${SITE_NAME} — Unity 6 URP 著色器 IntelliSense`,
    edit: `著色器工作區編輯器 | ${SITE_NAME}`,
    index: `HLSL 符號索引 | ${SITE_NAME}`,
    graph: `Include 圖譜 | ${SITE_NAME}`,
    docs: `說明與指南 | ${SITE_NAME}`,
  },
  seoDescriptions: {
    code: "適用最新 Unity 6 URP 的瀏覽器 Shader（著色器）IDE：透過著色器 IntelliSense 移至定義、尋找參考、查看懸停資訊與關鍵字變體，結果與 Unity 的編譯方式一致。",
    edit: "在瀏覽器中以 Unity 6 URP/Core 為基礎編輯你自己的 .shader 與 .hlsl 檔案，提供同樣的 IntelliSense、資料夾、ZIP 匯入匯出與分享連結。",
    index: "搜尋 Unity 6 URP/Core 著色器中的 HLSL 函式、結構、巨集與變數，並直接跳至定義位置。",
    graph: "以互動式圖譜追蹤 Unity 6 URP/Core 著色器檔案之間的 #include 關係。",
    docs: `${SITE_NAME} 使用指南：介面配置、關鍵字變體、分析器、顯示設定、工作區與快速鍵。`,
  },
  pageIntros: {
    code: {
      heading: "像使用 IDE 一樣閱讀 Unity 著色器函式庫",
      body: "開啟任何 URP、Core 或 Built-in 著色器檔案，依照 Unity 編譯它的方式瀏覽：跳到定義、尋找參考、查看懸停資訊，並切換關鍵字，看哪些 #if 分支仍然有效。",
      points: ["在 URP、Core 和 Built-in 之間跳到定義和參考", "顯示型別、簽章和文件註解的懸停資訊", "關鍵字變體，未生效的 #if 分支以暗色顯示", "大綱、檔案搜尋和指向某一行的連結"],
    },
    edit: {
      heading: "在瀏覽器工作區中撰寫著色器",
      body: "工作區是一個存放 .shader 和 .hlsl 檔案的虛擬 Assets 資料夾。包含 URP 和 Core 函式庫後，跳到定義、懸停、自動完成和關鍵字分析都與套件原始碼中一樣可用。你的工作會儲存在瀏覽器中。",
      points: ["URP Unlit、Simple Lit、UI、全螢幕 Blit、粒子和計算著色器範本", "多個工作區，支援 ZIP 匯入和匯出", "以連結分享工作區", "用「複製到工作區」複製套件中的著色器"],
    },
    index: {
      heading: "搜尋所有 HLSL 符號",
      body: "索引可搜尋 URP、Core 和 Built-in 套件中約 12,000 個函式、巨集、變數、結構和常數緩衝區。依種類、套件和檔案類型篩選後，直接開啟定義所在的行。",
      points: ["以名稱的一部分搜尋，不分大小寫", "依種類、套件和檔案類型篩選", "每筆結果顯示簽章、檔案和行號", "重要符號有自己的符號頁面"],
    },
    graph: {
      heading: "追蹤 #include 關係",
      body: "圖譜以一個著色器或標頭檔為中心繪製 #include 關係：它引入的檔案，或使用它的檔案。選擇根節點，設定方向和深度，並在編輯器中開啟任何節點的檔案。",
      points: ["包含的檔案和被誰包含兩個方向", "深度控制，並統計重複的 include", "工作區檔案依編輯器的規則解析", "在 Shaders 頁面開啟任何節點的檔案"],
    },
    docs: {
      heading: "IDE 各項功能的指南",
      body: "簡短的指南介紹畫面配置、閱讀和搜尋程式碼、關鍵字變體與分析器、顯示設定、工作區和快速鍵。",
    },
  },
  noscript: {
    heading: "Unity URP/Core Shader IntelliSense",
    description:
      "此 IDE 提供 Unity 6 URP/Core 著色器程式碼瀏覽、定義/參考跳轉、工作區編輯，以及符號索引與關係圖譜瀏覽。",
    filesHeading: "代表性著色器檔案",
    routesHeading: "IDE 頁面入口",
    routeLabels: {
      code: "Shaders",
      edit: "工作區",
      index: "索引",
      graph: "圖譜",
      docs: "文件",
    },
  },
  introPanel: {
    showLabel: "顯示簡介",
    hideLabel: "隱藏簡介",
    homeLabel: "首頁",
    browserRequirements: "需要 JavaScript 與新式瀏覽器。",
    sourceIndexHeading: "完整著色器原始碼索引",
    sourceIndexLabel: "著色器原始碼索引",
    symbolIndexLabel: "HLSL 符號索引",
    featureList: [
      "瀏覽 Unity 6 URP/Core 著色器原始碼",
      "定義/參考跳轉與自動完成",
      "工作區編輯與 ZIP 匯入匯出",
      "符號索引與 include 圖譜瀏覽",
    ],
  },
  helpSections: {
    start: "入門",
    reading: "閱讀程式碼",
    analysis: "分析與設定",
    workspace: "工作區",
    reference: "參考",
  },
};
