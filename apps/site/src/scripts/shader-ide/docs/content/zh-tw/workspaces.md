---
title: 工作區
summary: 在瀏覽器中的虛擬 Assets 資料夾裡撰寫和修改著色器
section: workspace
order: 10
updated: 2026-12-20
aliases: [workspace-files]
---

**工作區** 在瀏覽器中提供一個虛擬的 `Assets/` 資料夾，用來撰寫著色器。include 套件裡的著色器後，跳至定義、滑鼠懸停、自動完成和關鍵字分析都和在 Shaders 頁面中一樣可用。不會碰到任何真實的 Unity 專案。

[![在工作區中編輯著色器](/images/ide-help/workspaces.webp)](/images/ide-help/workspaces.webp)

## 開始使用

1. 從頂端選單開啟 **工作區**。
2. 用檔案面板標題列中的 **新增檔案**、**新增資料夾** 按鈕，或在資料夾上按右鍵。在樹狀清單中輸入名稱後按 `Enter`，按 `Esc` 取消。
3. 工具列模式為 **編輯** 時可以直接修改檔案。**檢視** 則為唯讀。
4. 修改會在輸入時儲存到瀏覽器。`Ctrl(Cmd)+S` 會立即儲存目前狀態。

## 多個工作區

點擊 `Assets` 列右側的工作區名稱即可開啟工作區選單。輸入文字會進入上方的搜尋框並篩選清單。每列顯示檔案數與最後修改時間，目前的工作區會打勾；選取即可切換。

- **建立工作區**：可選空白工作區、附入門著色器（URP Unlit）並立即開啟的工作區，或以 ZIP 填入並以檔名命名的工作區。
- **複製工作區**：將目前的工作區複製為「<名稱> 副本」，並開啟同一個檔案。
- **重新命名工作區**、在 `Assets` 列按 `F2`，或其右鍵選單中的 **重新命名...**：在名稱按鈕的位置輸入新名稱。`Enter` 儲存，`Esc` 取消。
- **刪除工作區**：會先確認。至少保留一個工作區。

空的工作區會在 `Assets` 列下方顯示 **新增著色器**、**新增範本**（範本清單）與 **匯入 ZIP…**，並提示可以用 **複製到工作區** 把套件中的著色器複製進來。

## 檔案範本

| 範本 | 起始內容 |
|---|---|
| `.shader`（URP Unlit） | `.shader` 的預設範本。依 URP Unlit.shader 結構撰寫的無光照著色器（前向 Pass 中的紋理、顏色、Alpha 裁切、霧，延遲渲染器繪製的 GBuffer Pass，DepthOnly 與 DepthNormalsOnly Pass） |
| `.shader`（URP Unlit，Pass 分離） | 像 URP 一樣拆分的同一著色器：`.shader` 宣告各 Pass，並 include `<名稱>Input.hlsl`、`<名稱>ForwardPass.hlsl` 與 `<名稱>GBufferPass.hlsl` |
| `.shader`（URP Lit，PBR） | 依 URP Lit.shader 結構撰寫的 PBR 著色器：共用頂點階段的前向與 GBuffer Pass、法線貼圖、陰影、光照貼圖與探針 GI，附 ShadowCaster、DepthOnly、DepthNormals 和 Meta Pass |
| `.shader`（URP Lit，Pass 分離） | 像 URP 一樣拆分的同一著色器：`<名稱>Input.hlsl`、`<名稱>PassCommon.hlsl`（共用的頂點階段）、`<名稱>ForwardPass.hlsl` 與 `<名稱>GBufferPass.hlsl` |
| `.shader`（URP Simple Lit，Blinn-Phong） | 具備法線貼圖、陰影、附加光源、光照貼圖與探針 GI 的 forward-only 光照著色器，附 ShadowCaster、DepthOnly、DepthNormalsOnly 和 Meta Pass |
| `.shader`（uGUI Image / Canvas UI） | 處理 Mask 模板、`UNITY_UI_CLIP_RECT` 和 `UNITY_UI_ALPHACLIP` 的 UI 著色器 |
| `.shader`（URP Fullscreen Blit / PostFX） | 使用 Core `Blit.hlsl`（`Vert`、`_BlitTexture`）的全螢幕效果 |
| `.shader`（URP Particles Unlit） | 在檔案內直接寫出頂點顏色、混合模式、霧與軟粒子的粒子著色器 |
| `.urtshader` (Unified RT) | Unified Ray Tracing 進入點和配套的 HLSL 檔案。分析使用運算後端。 |
| `.hlsl`（URP helper include） | 使用 `Core.hlsl` 和 `Lighting.hlsl` 的主光源輔助函式 |
| `.hlsl`（Shader Graph Custom Function） | Shader Graph File 模式的自訂函式（`_float` 與 `_half`） |
| `.hlsli` / `.cginc` | 附 include guard 的共用輔助檔案 |
| `.compute`（RWTexture kernel） | `CSMain` kernel 範例 |
| `.txt` | 空檔案 |

可以儲存 `.shader`、`.urtshader`、`.hlsl`、`.hlsli`、`.cginc`、`.compute` 和 `.txt` 檔案，名稱中沒有這些副檔名時會加上 `.hlsl`。**新增檔案** 使用你輸入的副檔名的預設範本。右鍵選單中的 **從範本新增** 可以從上面任一範本開始，範本的檔案名稱會被選取，方便直接修改。

Pass 分離範本會一次把所有檔案並排建立。名稱已被使用時，群組內所有檔案都使用同一個編號（`CustomLit_1.shader`、`CustomLit_1Input.hlsl`、…），include 也隨之改名。

## 操作檔案樹

焦點在檔案面板時：

- `↑`/`↓` 在列之間移動，`→` 展開資料夾，`←` 摺疊或回到上層資料夾（與 Shaders 檔案面板相同的按鍵）
- `F2` 就地重新命名（選取副檔名之前的部分）
- `Delete` / `Backspace` 刪除所選項目。只有一項時立即刪除，工具列會顯示幾秒 **復原**；多項時會先確認。
- `Ctrl(Cmd)+Z` 復原檔案樹中最後一次移動、重新命名或刪除（編輯器有自己的復原）。
- `Ctrl(Cmd)+C` / `X` / `V` 複製、剪下、貼上，`Ctrl(Cmd)+D` 建立複本
- `Ctrl(Cmd)+Shift+C` 複製相對路徑（以 `Assets` 為基準，例如 `Shaders/Toon.hlsl`）
- 用 `Ctrl(Cmd)` 與 `Shift` 可以多選。刪除與拖曳會作用於所有所選項目，其他命令作用於最後選取的一項。
- 右鍵選單：開啟、在圖譜中檢視（以此檔案為根的圖譜）、新增檔案、從範本新增、新增資料夾、剪下、複製、貼上、建立複本、複製相對路徑、重新命名、刪除、全部摺疊/展開

拖放：

- 放到資料夾上即移動，所選項目會一起移動。按住 `Ctrl`（Mac 上為 `Option`）放下則改為複製。
- 在摺疊的資料夾上停留片刻會展開它，靠近檔案樹上下邊緣時會捲動。
- 目標位置已有同名項目時，可選擇 **取代** 或 **保留兩者**（帶編號的名稱）。
- 從電腦拖入的檔案與資料夾會匯入到該資料夾，ZIP 會被解壓縮。不支援的檔案會被略過。
- 把檔案樹中的檔案拖到編輯器或分頁列即可開啟。

`Assets` 根目錄不能移動或刪除；重新命名根目錄會重新命名工作區。

## 修改套件檔案 — 複製到工作區

Shaders 頁面中的檔案是唯讀的。在分頁或清單中的檔案上按右鍵 → **複製到工作區**，會把它複製到 `Assets/Localized/...` 下並切換到工作區。例如 `Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader` 會變成 `Assets/Localized/com.unity.render-pipelines.universal/Shaders/Lit.shader`。原檔案保持不變，你在複本上做實驗。

## include 路徑

- 套件檔案用和 Unity 中相同的路徑 include：`#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"`。
- 工作區檔案之間使用相對路徑（`#include "ToonLighting.hlsl"`、`"../Common.hlsl"`）或 `Assets/...` 路徑。檔案樹中的 **複製相對路徑** 可以取得準確的路徑。

## 問題提示與快速修正

編輯時，編輯器會在檔案中的問題下畫線：紅色表示 Unity 編譯器拒絕的程式碼（未知型別、分量數不對的建構、沒有相符多載的呼叫、型別沒有的 swizzle、結構沒有的成員、函式不存在的 `#pragma vertex`、從不傳回值的函式、語法錯誤、重複宣告的名稱、缺少語意的進入函式），黃色表示警告（所 include 的檔案都未宣告的名稱、被悄悄截掉分量的向量、從未使用的區域變數）。在 `.shader` 中，會將 `Properties` 裡的名稱與其賦值的 HLSL 變數進行核對，例如沒有變數的屬性、無法接收該值的型別，或關鍵字沒有任何 Pass 宣告的開關；藍色表示只會讓 SRP Batcher 無法繪製該著色器的問題。把滑鼠停在底線上即可查看內容。能修正的問題可透過懸停中的 **Quick Fix…** 或行首的燈泡修正。`Vector3`、`Mathf.Lerp`、`new float3(...)` 這類 C# 寫法，以及 `vec3`、`mix` 這類 GLSL 名稱，會改成 HLSL 寫法。拼錯的名稱或 ShaderLab 單字會換成最接近的那個，未使用的區域變數會被刪除。

## 匯出與載入 ZIP

- **匯出 ZIP**（檔案總管的 **⋯** 選單）：把整個工作區下載為 ZIP。ZIP 中的路徑不含 `Assets/`。
- **載入 ZIP**（檔案總管的 **⋯** 選單）：選擇一個 ZIP，再選擇要匯入的檔案類型。相同路徑的檔案會被覆寫。

## 用連結或內嵌分享

在工作區中，**複製連結** 和 **複製內嵌程式碼** 會把工作區檔案壓縮進網址，開啟的人會得到相同的檔案。內嵌預設是唯讀的；在網址中加上 `embedMode=editable` 可以讓工作區內嵌變為可編輯。工作區很大時網址會很長，聊天應用程式可能會截斷，這時請改為傳送 ZIP。
