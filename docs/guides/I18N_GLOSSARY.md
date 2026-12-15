# 번역 용어집

화면 문구(`apps/site/src/i18n/<code>/ui.ts`, `site.ts`)와 도움말(`apps/site/src/scripts/shader-ide/docs/content/<code>/`)을 번역할 때 쓰는 표기입니다. 영어 원문이 기준이고, 아래에 없는 말은 그 언어에서 흔히 쓰는 개발 도구 표기를 따릅니다.

## 그대로 두는 말

번역하지 않고 원문 그대로 씁니다.

- 제품 이름 `Unity Shader Web IDE`, 페이지 이름 `Shaders`
- Unity·URP 고유 이름: URP Asset, Renderer, Renderer Feature, Player Settings, Lit, SimpleLit, ComplexLit, Terrain Lit, Forward, Forward+, Deferred, Deferred+, Shadowmask, SpeedTree, Entities Graphics, BatchRendererGroup, DOTS, XR, Adaptive Probe Volumes, G-buffer, DBuffer, LOD
- 코드 토큰: `#pragma`, `#include`, `#if`, 매크로·키워드 이름(`_MAIN_LIGHT_SHADOWS` 등), 파일 확장자, 단축키(`Ctrl`, `Alt+Left`)
- 형식 이름: ZIP, HLSL, ShaderLab, IntelliSense, Markdown(MD)
- `{name}` 자리표시자: 이름을 바꾸지 않습니다(`pnpm check:i18n`이 검사)

## 용어

| 영어 | 한국어 | 简体中文 | 繁體中文 | 日本語 | Русский | Français | Español | Português (BR) | Deutsch |
|---|---|---|---|---|---|---|---|---|---|
| shader | 셰이더 | 着色器 | 著色器 | シェーダー | шейдер | shader | shader | shader | Shader |
| keyword | 키워드 | 关键字 | 關鍵字 | キーワード | ключевое слово | mot-clé | palabra clave | palavra-chave | Schlüsselwort |
| macro | 매크로 | 宏 | 巨集 | マクロ | макрос | macro | macro | macro | Makro |
| pass | Pass | Pass | Pass | パス | проход (Pass) | passe (Pass) | pasada (Pass) | passe (Pass) | Pass |
| host (.shader) | 호스트 | 宿主 | 宿主 | ホスト | хост | hôte | host | host | Host |
| analyzer | 분석기 | 分析器 | 分析器 | アナライザー | анализатор | analyseur | analizador | analisador | Analyzer |
| workspace | 워크스페이스 | 工作区 | 工作區 | ワークスペース | рабочая область | espace de travail | espacio de trabajo | espaço de trabalho | Arbeitsbereich |
| index (symbol) | 인덱스 | 索引 | 索引 | インデックス | индекс | index | índice | índice | Index |
| graph (include) | 그래프 | 图谱 | 圖譜 | グラフ | граф | graphe | grafo | grafo | Graph |
| documents | 문서 | 文档 | 文件 | ドキュメント | документы | documents | documentos | documentos | Dokumente |
| symbol | 심볼 | 符号 | 符號 | シンボル | символ | symbole | símbolo | símbolo | Symbol |
| outline | 아웃라인 | 大纲 | 大綱 | アウトライン | структура | plan | esquema | estrutura | Gliederung |
| definition / go to definition | 정의 / 정의로 이동 | 定义 / 跳转到定义 | 定義 / 移至定義 | 定義 / 定義へ移動 | определение / перейти к определению | définition / atteindre la définition | definición / ir a la definición | definição / ir para definição | Definition / Gehe zu Definition |
| completion | 자동완성 | 自动补全 | 自動完成 | 補完 | автодополнение | complétion | autocompletado | autocompletar | Autovervollständigung |
| preset | 프리셋 | 预设 | 預設 | プリセット | пресет | préréglage | ajuste preestablecido | predefinição | Voreinstellung |
| localize (copy into workspace) | 워크스페이스로 가져오기 | 复制到工作区 | 複製到工作區 | ワークスペースへ取り込む | копировать в рабочую область | copier dans l'espace de travail | copiar al espacio de trabajo | copiar para o espaço de trabalho | in Arbeitsbereich kopieren |
| export / import | 내보내기 / 가져오기 | 导出 / 导入 | 匯出 / 匯入 | エクスポート / インポート | экспорт / импорт | exporter / importer | exportar / importar | exportar / importar | exportieren / importieren |
| share link | 공유 링크 | 分享链接 | 分享連結 | 共有リンク | ссылка | lien de partage | enlace para compartir | link de compartilhamento | Freigabelink |
| inactive code | 비활성 코드 | 未激活代码 | 未啟用程式碼 | 非アクティブなコード | неактивный код | code inactif | código inactivo | código inativo | inaktiver Code |
| rendering environment | 렌더링 환경 | 渲染环境 | 渲染環境 | レンダリング環境 | среда рендеринга | environnement de rendu | entorno de renderizado | ambiente de renderização | Rendering-Umgebung |
| settings | 설정 | 设置 | 設定 | 設定 | настройки | paramètres | configuración | configurações | Einstellungen |

## 문체

- 버튼·메뉴는 짧은 명령형이나 명사(그 언어의 개발 도구 관례). 상태 줄은 `동작 · 대상` 형식을 그대로 둡니다(`·` 구분자 유지).
- 繁體中文은 대만 표기(程式碼, 檔案, 資料夾, 設定)를 씁니다. 简体中文은 대륙 표기(代码, 文件, 文件夹, 设置)입니다.
- Português는 브라질 표기(arquivo, salvar), Español은 중립 표기, Français는 공백 규칙(`:` 앞 공백)을 따릅니다.
- 독일어 명사는 대문자, 합성어는 붙이거나 하이픈(`Rendering-Umgebung`)으로 씁니다.
- 말투: Español은 tú, Português는 você, Deutsch는 Sie로 씁니다. 따옴표는 Русский·Español «», Français « », Português “ ”, Deutsch „ “입니다.

## 도움말 문서

- 영어 원문(`content/en/`)을 옮깁니다. `section`·`order`·`aliases`, 이미지 경로(`/images/ide-help/*.webp`), 문서 링크(`?doc=<id>`)는 영어와 같게 두고 `title`·`summary`만 옮깁니다.
- 버튼·메뉴·구역 이름은 그 언어의 `ui.ts` 문구를 그대로 씁니다(예: 분석기 구역 제목, 우클릭 메뉴 항목). 화면 문구를 바꾸면 그 언어의 도움말도 함께 고칩니다.
- 그대로 두는 것: URP Asset 검사기 묶음 이름(Rendering, Lighting, Shadows, Renderer Features, Other, Player · Graphics), 머티리얼 프리셋 이름(Lit, Lit + Lightmaps 등), 파일 템플릿 이름(`URP Unlit` 등), 파일 페이지의 `Full source` 띠.
