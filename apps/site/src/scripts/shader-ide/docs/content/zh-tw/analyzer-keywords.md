---
title: 分析器與關鍵字
summary: 著色器與 Pass、渲染環境、材質預設與關鍵字，以及淡化的程式碼
section: analysis
order: 10
updated: 2026-12-27
aliases: [intellisense-analyzer-host-pass, intellisense-direct-links-and-macros, intellisense-detailed-settings]
---

Unity 著色器會針對每一種關鍵字組合分別編譯。像 `#pragma multi_compile _ _MAIN_LIGHT_SHADOWS_CASCADE` 這樣宣告的關鍵字是否開啟，決定了哪些 `#if` 區塊參與編譯、哪些被拿掉。IDE 用你選擇的關鍵字求值 `#if`，並 **把不會編譯的區塊淡化**。跳至定義和滑鼠懸停也會跟隨開啟的分支。

在工作區中，懸停提示、自動完成、簽章說明和移至定義可以為游標所在的非作用中行暫時啟用一組關鍵字。懸停提示會以 `+` 標示暫時加入的關鍵字。程式碼淡化仍遵循分析器中選取的設定。

在工作區中，`#` 和 `#pragma` 後的自動完成會列出指示詞名稱。在 `#if` 條件中，候選項包括目前 Pass 宣告的關鍵字和預先定義的巨集。

[![在目前關鍵字下不會編譯的 #if 區塊被淡化](/images/ide-help/inactive-code.webp)](/images/ide-help/inactive-code.webp)

選擇這些關鍵字的地方就是 **分析器**。

## 開啟分析器

- 左側直欄的**分析器**按鈕（放大鏡）。它在側邊欄中開啟，再按一次即收合。在窄螢幕上，這個按鈕位於編輯器工具列的最左端，分析器以抽屜形式覆蓋在編輯器上開啟。
- 面板頂端是摘要，下面有三個區塊：**著色器與 Pass**、**渲染環境**與**關鍵字**。按區塊標題旁的 ⓘ 會開啟本頁。

[![分析器面板](/images/ide-help/analyzer.webp)](/images/ide-help/analyzer.webp)

## 摘要

頂端的方框顯示此檔案目前以什麼分析。

- 著色器與 Pass，例如 `Lit.shader › ForwardLit (UniversalForward)`。
- 渲染環境在 Forward Pass 中開啟的關鍵字數，以及其中你手動變更的數量。把滑鼠停在第二個數字上可看到是哪些關鍵字。**還原**會把它們恢復為環境的值。
- **淡化未啟用程式碼**開關。它與[設定](?doc=display-settings)中的是同一個設定，因此可以一邊改關鍵字一邊切換。

## 著色器與 Pass

`.hlsl` 標頭檔本身不知道有哪些關鍵字：宣告關鍵字的是 include 它的著色器 Pass。

- **著色器**：使用此標頭檔的著色器。初始為索引分析此標頭檔時用的著色器。例如 `LitForwardPass.hlsl` 對應 `Lit.shader`。
- **Pass**：該著色器中 include 此檔案的 Pass，依名稱與 LightMode 標籤列出。**自動**是索引使用的 Pass：優先 Forward Pass，否則選檔案最少的 Pass（`自動: ForwardLit (UniversalForward)`）。選擇其他 Pass 即在該 Pass 中分析此檔案。
- `.shader` 檔案有自己的 Pass，因此它的著色器就是檔案本身。 它會在每個 Pass 中分析，各 Pass 自己的程式依該 Pass 的編譯結果顯示。 `HLSLINCLUDE` 等多個 Pass 共用的程式碼在各 Pass 中可能編譯不同，因此用 **Pass** 選擇依哪個 Pass 顯示：淡化、符號顏色、懸停和移至定義都跟隨該 Pass。 **自動**是 Forward Pass（沒有則為第一個 Pass）。
- `.compute` 檔案沒有 Pass，而有核心。 Unity 會用 `#pragma kernel` 中名稱後面的巨集為每個核心分別編譯，因此 **Pass** 列出核心，用來選擇依哪個核心顯示。 **自動**是第一個核心。
- 沒有任何著色器 Pass include 的標頭檔與工作區檔案會單獨分析。

## 渲染環境

在這裡像 Unity 的 URP Asset Inspector 一樣選擇設定。IDE 會使用這些設定開啟的 URP 關鍵字與平台 define 進行分析。

- **平台**：建置目標的圖形 API（D3D11、Vulkan Android、Metal iOS 等）。每個平台會改變 Unity 加入的 define（`SHADER_API_*`、`UNITY_NO_DXT5nm` 等）。無法直接量測的平台標有**推斷**。預設為 D3D12：在這些原始碼所屬的 Unity 版本中，Windows 編輯器用它繪製新專案。
- **環境預設**：URP 範本的 **PC Forward+**（PC_RPAsset）、同一資產只換渲染路徑的 **PC Forward**、**PC Deferred**、**PC Deferred+**、**Mobile Forward**（Mobile_RPAsset），以及關閉所有 URP 關鍵字的**關閉**。修改下方群組中的任一值，預設就會變為**自訂**。場景假設、平台與 Player 設定維持不變。
- 下方的設定依照它們在 Unity 中由哪裡決定來分組。**品質等級**是隨品質等級變化的設定：**URP Asset**（光源、陰影、探針、MSAA）、**Renderer**（渲染路徑）、**Renderer Features**（SSAO、貼花、螢幕空間反射等）與 **Quality**。**整個專案**是所有品質等級共用一個值的設定：**Graphics**（曝光、光源衰減、反射探針旋轉）與 **Player**（色彩空間、法線貼圖編碼），其中 Player 的設定改變的不是關鍵字，而是 Unity 加入的 define。**場景與相機（假定）**是只靠設定無法決定的內容：主光源是否投射陰影、是否有帶 cookie 的光源、Mixed 光源的光照模式、霧等。
- 群組內的各項一開始為收合狀態，收合的標題會摘要主要的值。在頂端的**尋找設定**中輸入，只留下名稱相符的設定。

GBuffer、DepthNormals 等其他 Pass 會用適合它們的關鍵字單獨分析（例如 Deferred 只在 GBuffer Pass 中開啟 `_RENDER_PASS_ENABLED`）。

## 材質預設

**關鍵字**頂端的**材質預設**選擇材質與物件開啟的關鍵字。它不影響渲染環境，因此任何預設都能與任何環境預設搭配。

| 預設 | Pass | 開啟的內容 |
|---|---|---|
| 無 | — | 不開啟任何材質關鍵字 |
| Lit | Lit ForwardLit | GPU 實例化，法線、金屬度、遮蔽和自發光貼圖 |
| ComplexLit | ComplexLit ForwardLit | Lit 加清漆（`_CLEARCOAT`） |
| Terrain Lit | TerrainLit ForwardLit | 光照貼圖、法線與遮罩貼圖、高度混合、逐像素地形法線 |
| Lit + Lightmaps | Lit ForwardLit | 使用光照貼圖的物件上的 Lit（`LIGHTMAP_ON`、方向性光照貼圖）。Shadowmask 在場景假設的 **混合光源的光照模式** 中選擇 |
| Lit + DOTS Instancing | Lit ForwardLit | 用 DOTS 實例化（Entities Graphics）取代 GPU 實例化 |
| Lit + Motion Vectors | Lit MotionVectors | GPU 實例化、LOD 交叉淡化、預先計算的速度 |
| Lit + XR Single Pass | Lit ForwardLit | Lit 加 XR Single Pass Instanced（`STEREO_INSTANCING_ON`） |
| Unlit | Unlit Unlit | GPU 實例化 |
| SimpleLit | SimpleLit ForwardLit | GPU 實例化，法線、高光和自發光貼圖 |
| BakedLit | BakedLit BakedLit | GPU 實例化，法線貼圖，光照貼圖（`LIGHTMAP_ON`、方向性光照貼圖） |
| Particles Unlit | ParticlesUnlit ForwardLit | 透明表面，軟粒子 |
| Particles Lit | ParticlesLit ForwardLit | 透明表面，法線貼圖，軟粒子 |
| SpeedTree8 | SpeedTree8 ForwardLit | GPU 實例化，最高風品質，法線貼圖，色調變化 |

其他配置由環境預設加設定組成：Deferred 和 Deferred+ 是環境預設，貼花在 **Renderer Features**，反射探針旋轉在 **Graphics**，Adaptive Probe Volumes 在 **URP Asset**，帶 cookie 的光源是場景假設。

選擇預設後再修改關鍵字，預設名稱會變為**自訂**。

## 關鍵字

[![關鍵字清單](/images/ide-help/keywords.webp)](/images/ide-help/keywords.webp)

在材質預設下方逐一開啟或關閉關鍵字。按一列即可切換；把滑鼠停在列上可看到宣告位置或說明。

- 搜尋框依名稱尋找關鍵字，並展開有符合項目的群組。
- 按群組標題可收合或展開；旁邊的數字是項目數。只有**此著色器的關鍵字**一開始為展開狀態。
- **此著色器的關鍵字**依 `#pragma` 行（關鍵字群組）列出。只有一個關鍵字的群組（`multi_compile _ _FOG`）是開關；有多個關鍵字的群組是單選清單（**關閉**會關閉整個群組）。由渲染環境決定的關鍵字會顯示原因：**開**旁邊是開啟它的設定，**關**旁邊是只改其中一個就能開啟它的設定。
- 手動開啟或關閉由渲染環境決定的關鍵字後，該列會帶上**已變更**標記，以及說明變更方向的一行。摘要會統計這些變更，**還原**可撤銷它們。

| 區段 | 內容 |
|---|---|
| 此著色器的關鍵字 | 分析這個檔案的 Pass 用 `#pragma` 宣告的所有關鍵字。同時出現在下面區段中的關鍵字會註明所屬區段 |
| URP Asset / Renderer | 主光源與附加光源、陰影與軟陰影、光照層與 Cookie、渲染路徑（叢集光照迴圈、原生渲染 Pass、G-buffer 法線）、渲染層、LOD 交叉淡化、Alpha 輸出、光源衰減、曝光 |
| GI / 探針 | 探針體積、SH 求值、反射探針的混合/盒體投影/圖集、光照貼圖雙三次取樣、Shadowmask 與 Subtractive 混合 |
| Renderer Feature | Renderer Feature 開啟的關鍵字：螢幕空間環境光遮蔽與輻照度、螢幕空間陰影、DBuffer 貼花、螢幕空間反射、體積霧 |
| 物件 / 引擎狀態 | 引擎在每次繪製時設定的關鍵字：物件上的光照貼圖、實例化、霧模式、XR 立體、精確光源陰影 Pass、偵錯檢視 |
| 材質 | 材質 Inspector 設定的關鍵字（Lit、SimpleLit、ComplexLit、Terrain、Particles），例如 `_NORMALMAP`、`_EMISSION` |
| Shader Graph | Shader Graph 寫入其產生之著色器的 define：`SHADERGRAPH_PREVIEW`（圖形編輯器的所有預覽）和 `SHADERGRAPH_PREVIEW_MAIN`（主預覽）。開啟後可依預覽的編譯方式閱讀 Custom Function 檔案。與 Unity 設定一樣，即使沒有宣告也會被定義 |
| Unity Player 設定 | 不是關鍵字，而是 Unity 依 Player 設定定義的 define（色彩空間、光照貼圖與法線貼圖編碼、著色器精度、虛擬紋理、Vulkan pre-transform）。開啟後即使沒有宣告也會被定義為 1 |
| 後處理 | 後處理、最終 blit、HDR 輸出、超解析度與鏡頭光暈 Pass 的關鍵字 |
| 2D / 自然 / 工具 | 2D 光源與精靈、SpeedTree、延遲光照、SSAO、螢幕空間反射、複製與 blit Pass 的關鍵字 |
| 你加入的關鍵字 | 清單中沒有、由你加入的名稱（**加入**）。儲存在此瀏覽器中 |

> 一個群組（`multi_compile _ A B C`）中同一時間只有一個關鍵字開啟。**此著色器的關鍵字**遵守這項規則。在其他群組中開啟同一群組的多個關鍵字，會得到 Unity 永遠不會編譯的組合。

## 儲存與還原

- 渲染環境、關鍵字與你加入的關鍵字都儲存在此瀏覽器中。
- 面板底部的**匯出設定**與**匯入設定**會把關鍵字組合與渲染環境（平台、設定、場景假設、變更過的關鍵字）存成檔案並重新載入。匯入不含環境的舊檔案時會保留目前環境，與環境不同的關鍵字計為已變更。
- **重設著色器與 Pass**：把目前檔案的著色器與 Pass 恢復為自動。
- 摘要中的**還原**：只把你變更過的關鍵字恢復為環境的值。
- [設定](?doc=display-settings)中的**全部重設**：把關鍵字、預設與渲染環境在內的一切恢復到初始狀態。
