# 편집기와 워크벤치

IDE 화면은 `apps/site/src/scripts/shader-ide/`에 있다. `entry-mount.ts` → `bootstrap.ts` `mountShaderIde`가 페이지의 루트에 워크벤치를 세운다. 컨트롤러는 `bootstrap/`, DOM은 `ui/`, 상태와 저장은 `state/`에 있다. 런타임 상태는 하나의 `RuntimeState`(타입은 `bootstrap/runtime-state-types.ts`)이고 컨트롤러가 그것을 받아 일한다. `bootstrap.ts`가 여러 컨트롤러에 함께 넘기는 함수의 타입은 `bootstrap/controller-types.ts`에 있다.

## 1. 시작 순서

1. 레이아웃 껍데기(위 탭, 왼쪽 막대, 패널, 편집기 자리)를 먼저 그린다(`ui/layout.ts` `mountViewerLayout`). 저장된 사이드 패널 열림·너비, 페이지 모드를 먼저 적용해 화면이 밀리지 않는다.
2. Monaco는 ESM 빌드를 Vite가 묶어 늦게 받는다(`shared/monaco/monaco-loader.ts`). 레이아웃의 작은 스크립트가 로드를 먼저 시작하고 bootstrap은 같은 약속을 받는다.
3. 색인 `current.json` → `manifest.json`을 받고(`index-v6-bridge.ts`), 세션(열린 탭, 커서)과 워크스페이스(IndexedDB)를 복원한다(`startup-flow.ts`). 공유 링크로 열었으면 그 내용을 새 워크스페이스로 넣는다.
4. 심볼 검색 행(`search.json`)은 화면이 한가할 때 받는다(`project-symbol-hydration-controller.ts`).

## 2. 워크벤치

| 부분 | 파일 | 동작 |
|---|---|---|
| 위 탭 | `ui/feature-nav.ts`, `bootstrap/workbench-pages-*.ts`, `state/workbench-state.ts` | Shaders · Workspaces · Index · Graph · Documents · Files. 페이지를 다시 로드하지 않고 화면만 바꾼다. Files는 정적 목록 페이지로 가는 링크 |
| 왼쪽 막대와 사이드 칸 | `ui/side-views.ts`, `ui/panel-resize.ts` | 뷰(파일, 아웃라인, 분석기, 설정, 그래프 계층 ...)가 아이콘과 요소로 등록한다. 한 번에 하나, 같은 버튼을 다시 누르면 접힌다. 새 도구는 `register` 한 번이면 된다. 너비는 끌어서 바꾸고 저장된다 |
| 편집기 탭 | `ui/top-tabs.ts`, `state/tab-strip-state.ts` | 끌어서 순서 바꾸기, 가운데 클릭 닫기, 좁은 화면의 "열린 탭" 목록 |
| 화면마다의 내용 | `bootstrap/workbench-index-page.ts`, `workbench-graph-page.ts`, `workbench-docs-page.ts`, `workbench-quick-start-page.ts` | 화면 하나가 파일 하나다. `workbench-pages-surface.ts`가 지금 화면에 맞는 것을 그리고, 단추와 키는 `workbench-pages-actions.ts`, 주소와 세션은 `workbench-pages-session.ts`가 맡는다 |
| 시작하기 | `bootstrap/quick-start.ts` | 주제별로 고른 파일(`libs/engine/data/start-files.ts`의 `START_TOPICS`, VS Code 확장의 대시보드와 함께 쓴다). 이 URP 버전에 없는 경로는 빠진다. `check:index`는 목록의 파일이 없거나 `*.deprecated.hlsl`로 넘기기만 하는 껍데기이면 실패한다 |
| 진행 표시 | `viewer/activity.ts`, `viewer/loading-status.ts` | 색인 로드·원문 받기·워커 분석을 도구 막대에 "23/125 · 18%" 같은 양과 막대로 보인다. 금방 끝나는 일은 보이지 않는다. 색인 실패는 다시 시도 버튼이 있는 알림 |
| 아래 막대 | `ui/layout-markup.ts` `shader-ide-footer` | 왼쪽에 저작권 고지(`SITE_COPYRIGHT`, Unity 소스는 © Unity Technologies와 Unity Companion License 링크, `lib/site-config.ts`), 오른쪽에 편집기 확대. 좁은 화면에서는 고지를 숨긴다(확대가 편집기 위에 떠 있다) |
| 좁은 화면 | `ui/narrow-layout.ts` | 사이드 칸이 편집기 위 서랍이 되고, 막대 버튼은 편집기 도구 막대 왼쪽 끝으로 간다 |
| 도움말 | `docs/help-docs.ts`, `docs/content/<언어>/*.md`, `ui/docs-sitemap.ts`, `docs/toc.ts` | `content/en`이 원본 목록이고, 번역이 없는 문서는 영어로 보이며 표시가 붙는다. Documents 페이지는 전체를, 다른 페이지는 목차만 싣고 본문은 `/ide-help-docs/<언어>.json`에서 받는다. 스크린샷은 `pnpm shots:help` |

**주소**: 코드 화면에서 패키지 파일은 그 파일의 진입 페이지 경로(`/urp/ShaderLibrary/Lighting.hlsl/`)로 보인다. 진입 페이지는 모든 언어가 함께 쓰므로(방문자의 IDE 언어로 보인다) 모든 언어가 이 경로를 쓰고, 페이지가 없는 워크스페이스 파일만 `?file=<id>`를 쓴다. `line`/`col`은 처음 연 파일에만 붙는다(`bootstrap/workbench-pages-session.ts`).

**제목과 하단 띠**: 문서 제목과 IDE 아래 띠(페이지 소개, 심볼 패널, 전체 소스 패널)는 처음 받은 페이지의 것이다. IDE는 페이지를 새로 받지 않고 주소만 바꾸므로, 주소를 바꿀 때마다 이것들을 주소에 맞춘다(`bootstrap/loaded-page-sync.ts`). 주소가 처음 받은 페이지면 그 페이지의 제목과 띠, 다른 패키지 파일의 주소면 그 파일 진입 페이지와 같은 제목(`apps/site/src/lib/source-page-seo.ts`)을 쓰고 띠는 숨긴다(띠가 없으면 IDE가 창을 다 채운다). 그 밖의 주소는 사이트 이름. 크롤러는 주소마다 페이지를 새로 받으므로 늘 그 주소의 페이지를 본다.

## 3. 문서와 모델

- 편집기는 하나(Monaco)이고 파일마다 모델이 있다(`bootstrap/model-registry.ts`). 모델 URI ↔ fileId 대응, 버전 추적.
- 패키지 파일도 고칠 수 있지만 고친 내용은 그 탭의 세션에만 남는다. 워크스페이스 파일은 워크스페이스 저장소에 저장되어 모든 탭이 함께 본다(`model-lifecycle-controller.ts`, `editor-document-controller.ts`).
- 워크스페이스 편집은 마지막 입력 160ms 뒤에 워크스페이스 상태에 반영된다(`pending-workspace-edits.ts`).
- 원문은 색인 `sources/`에서 받는다(`document-source-controller.ts`).

## 4. 편집기 기능

provider는 `bootstrap/monaco-provider-registry.ts`에 모여 있고, 모든 질의가 `index-v6-bridge.ts`의 같은 출처 선택을 거친다(패키지 + 기본 프로파일 → 색인, 그 밖 → 워커).

| 기능 | 패키지 파일 | 워크스페이스 파일 |
|---|---|---|
| 정의로 이동(F12, Ctrl+클릭) | 색인 unit·xref, 키워드를 고르면 워커 | 워커 |
| 참조 찾기 | xref 역색인 | 워커 |
| hover | 첫 줄은 선언 제목(`symbolTitle`). Monaco는 hover 코드 블록을 그 언어의 토크나이저로만 칠하고, 문법은 구조체 이름을 다른 이름과 구별하지 못한다. 그래서 제목과 오버로드 목록은 `hlsl-hover` 코드 블록으로 보낸다. 이 언어(`language/monaco-languages.ts` `HOVER_CODE_LANGUAGE`)는 HLSL 문법 토큰 위에 분석기가 표시한 타입 위치(`titleTypes`, 구조체 이름 포함)를 `type`으로 덮는다. 코드 블록 모양(편집기 글꼴, 배경 없음)과 색은 다른 코드 블록과 같다. 그다음 검수한 심볼 설명과 선언 위 주석(둘 다 있으면 설명 아래에 주석을 인용으로, `name-descriptions.ts`), 선언 위치, 프로파일이 건너뛰는 `#define`, HLSL 내장 함수의 설명과 Microsoft 문서 링크(워커가 답한 파일), 버려진 매크로 인자의 효과 있는 정의. 함수는 모든 오버로드 | 같음 |
| 시그니처 도움말 | — | 워커(호출의 오버로드와 이미 쓴 인자 타입). 오버로드마다 호버와 같은 설명과 주석(`name-descriptions.ts`) |
| 자동 완성 | — | 워커가 스코프와 타입, 시맨틱, 지시문, include 경로, ShaderLab 자리의 후보를 돌려준다. 열린 워크스페이스 경로와 패키지 매니페스트를 읽고 Monaco에 교체 범위와 스니펫을 전달한다(ANALYSIS_AND_INDEX.md §2) |
| 아웃라인 | 지금 프로파일의 심볼, `.shader`는 SubShader·Pass 구조 | 같음 |
| 진단(마커) | — | 파일 뷰에서 가져온다(ANALYSIS_AND_INDEX.md §2). 마커와 빠른 수정은 모델 버전, 프로필, 워크스페이스 소스가 현재 뷰와 일치할 때 적용한다. 오버로드 후보는 마커의 관련 위치로 표시한다. |
| 시맨틱 토큰·흐림 | [HIGHLIGHTING.md](HIGHLIGHTING.md) | 같음 |

워크스페이스 파일을 편집하거나 경로를 바꾸면 소스 리비전을 올린다. 같은 셰이더를 다시 열어도 include된 헤더의 변경을 읽도록 워커 파일 뷰 캐시에 이 리비전을 포함한다. 워커 안의 분석 단위는 자체 include 의존성에 따라 재사용한다.

- Monaco 기본 "정의로 이동" 명령은 IDE 이동으로 돌려 보낸다(`monaco-editor-actions.ts`). 다른 파일이면 탭을 연다. Monaco 빌드에는 참조 검색 액션이 없다.
- 좁은 화면의 터치(`bootstrap/editor-touch-gestures.ts`): 코드 위 터치는 IDE가 직접 처리하고 Monaco에는 보내지 않는다. Monaco는 user agent로 터치 처리 방식을 고르는데, 어떤 폰에서는 터치가 마우스 누름이 되어 스크롤하려고 끄는 순간 편집기에 포커스가 가고 키보드가 열렸다. 한 손가락으로 끌면(10px 넘게 움직이면) 스크롤만 하고 튕기면 조금 더 미끄러진다. 움직이지 않고 0.5초 안에 떼면 그 자리에 커서를 놓고 포커스(입력 모드). 움직이지 않고 0.45초 누르고 있으면 그 자리 단어의 hover를 연다(Monaco의 `editor.contrib.contentHover` 기여의 `showContentHover`. 공개 명령 `editor.action.showHover`는 커서 자리에 열어서 커서를 옮겨야 한다). 커서와 포커스는 그대로라 키보드가 열리지 않고, 손을 떼도 hover는 남는다. 다음 터치·스크롤이 닫는다. 길게 누른 뒤 Android가 보내는 contextmenu는 1초 동안 막는다. hover의 정의 위치는 `shaderIde.hoverGoToDefinition` 명령 링크(`isTrusted`로 그 명령만 허용)라서, 누르면 hover 자리로 커서를 옮기고 정의로 간다. F12·Ctrl+클릭이 없는 폰에서 정의로 가는 길이고 넓은 화면에서도 같다. 두 손가락은 확대·축소 버튼과 같은 배율을 벌린 비율만큼 바꾼다. 움직이는 동안에는 코드 영역(`.overflow-guard`)을 처음 두 손가락 가운데를 중심으로 CSS `transform`으로만 키우고 가운데점을 따라 옮긴다. 배율은 손을 뗄 때 한 번 정한다. 배율마다 글꼴(0.5px 단위)과 줄 높이(정수 px)가 바뀌어 Monaco가 글자를 다시 배치하므로, 움직일 때마다 정하면 끊겨 보였다. 뗄 때는 처음 가운데 아래 있던 편집기 위치(줄·열과 그 안의 점)를 새 줄 높이·글자 폭으로 다시 찾아 지금 손가락 가운데 아래로 스크롤한다. 줄 바꿈이나 Monaco의 `EditorZoom` 단계가 있어도 같은 코드가 손가락 아래 남는다. 뒤로 버튼으로 키보드를 닫아도 Monaco의 입력 textarea에 포커스가 남고, Android Chrome은 포커스가 남은 입력 요소가 있으면 터치를 뗄 때 키보드를 다시 연다. 그래서 편집기에 포커스가 있는데 키보드가 닫혀 있으면(`visualViewport`가 창보다 120px 넘게 짧지 않으면) 끌기·두 손가락이 시작될 때 포커스를 놓는다. 탭은 다시 포커스를 준다. hover·찾기 위젯·peek·스크롤 막대 위 터치, 마우스·펜, 넓은 화면은 Monaco 그대로다.
- 워커(`worker/analysis-v6-worker.ts`)는 코어의 언어 서비스(ANALYSIS_AND_INDEX.md §2)를 부르는 어댑터다. 색인 폴더에서 패키지 원문·manifest·매크로 선언 표·unit 문맥을 받아 서비스에 주고, 요청마다 워크스페이스 파일을 문서로 맞춘 뒤(텍스트가 바뀐 파일만 새 버전) 메서드 하나를 부른다. 메서드: `fileView`, `keywordContext`, `analysisHost`, `outline`, `definition`, `references`, `hover`, `signature`, `completion`. 패키지 파일과 워크스페이스 파일이 같은 메서드를 쓴다. 요청에 문서 버전이 붙고 낡은 응답은 버린다.

## 5. 분석기 패널과 설정

왼쪽 막대의 도구 두 개(`bootstrap/highlight-preprocess-ui.ts`가 등록, 코드 화면에서만). 둘 다 같은 프로파일을 바꾼다.

**분석기**(셰이더, Pass, 키워드). 위에서 아래로 요약, 셰이더와 Pass, 렌더링 환경, 키워드, 맨 아래 드문 작업(셰이더와 Pass 초기화, 설정 내보내기·가져오기) 순이다. 패널에는 설명 문단을 두지 않는다. 구역 제목 옆 ⓘ가 그 언어의 도움말 `analyzer-keywords` 문서를 새 탭으로 연다.

- 요약(`highlight-preprocess-ui-analyzer.ts`, `highlight-preprocess-ui-environment.ts` `renderKeywordSummary`): `셰이더 › Pass`, 렌더링 환경이 Forward 패스에서 켠 키워드 수와 사용자가 바꾼 키워드(`env.overrides`) 수, 바꾼 것이 있으면 **되돌리기**(overrides를 비운다), 그리고 **비활성 코드 흐리게 표시** 스위치(설정 패널과 같은 설정).
- 셰이더와 Pass: 헤더를 어느 `.shader`·Pass 안에서 분석할지(`analysis-context-bridge.ts`, 파일별 저장 `shader-ide.analysisBridgeSettings.v1:<버전>`, 형식 3: 셰이더와 `{subShader, pass}`, 이전 형식은 버린다). 후보 Pass, 자동 Pass, 지금 쓰는 Pass는 워커가 코어로 계산해 준다(`analysisHost` 요청, `index-v6-bridge.ts` `analysisHostChoice`). 처음에는 색인의 호스트 셰이더와 그 자동 Pass(= 색인 문맥)이고, **셰이더와 Pass 초기화**로 되돌린다. `.shader`(패키지와 워크스페이스)는 자기 자신이 호스트라 셰이더 칸은 그 파일로 고정이고, Pass 칸은 프로그램이 있는 자기 Pass들이다. 고른 Pass는 Pass들이 함께 쓰는 코드(`HLSLINCLUDE`)를 어느 Pass 기준으로 보일지다(보기 Pass, HIGHLIGHTING.md). 자동이 아닌 Pass를 고르면 프로파일에 `host: {shader: 그 파일, pass}`가 실려 워커가 분석한다(색인은 자동 기준). Pass 안에서 분석되지 않는 헤더(워크스페이스 헤더, 어떤 Pass도 include하지 않는 헤더)는 고를 것이 없다.
- 렌더링 환경(`highlight-preprocess-ui-environment.ts`, `bootstrap/rendering-environment-*.ts`, 규칙은 분석 코어 `profile/environment-rules.ts`, 늘 최신 URP의 것): 플랫폼, 환경 프리셋, XR, 그 아래 설정 → URP가 그 프레임에 켜는 키워드. 설정은 VS Code 확장과 같은 표(`profile/environment-fields.ts`)에서 와서 정해지는 곳으로 묶인다: 품질 레벨, 프로젝트 전체, 장면과 카메라(가정). 큰 묶음 셋은 펼치고 안쪽은 접은 채 시작하며, 접힌 줄에 주요 값의 요약이 있다. 위의 검색 상자는 이름이 맞는 설정만 남기고 묶음을 펼친다. 검색이 펼친 것은 기억하지 않는다.
- 키워드(`highlight-preprocess-ui-macros.ts`, `highlight-macro-controls.ts`): 머티리얼 프리셋, 검색, 접히는 그룹(이 셰이더의 키워드만 펼친 채 시작, 검색은 일치하는 그룹을 펼친다), 직접 추가한 키워드. 한 그룹은 하나만 켜진다. 렌더링 환경의 키워드에는 켠 설정이나, 하나만 바꾸면 켜지는 설정이 적힌다(코어 `profile/environment-reasons.ts`, 문장은 `profile/environment-text.ts`, 스위치가 Forward 패스의 값이므로 그 기준). 렌더링 환경이 정한 키워드를 사용자가 바꾸면 그 행에 "변경됨" 표시와 어느 쪽으로 바꿨는지 알리는 줄이 붙는다. 그룹 설명은 패널이 아니라 행 툴팁과 도움말에 있다.
- 키워드나 문맥이 바뀌면 `preprocess-analysis-controller.ts` `applyAnalysisProfileChange`가 열린 파일의 프로파일을 다시 계산한다.

**설정**(도구 id는 `display`). 제목 있는 네 구역으로 나뉘고, 줄마다 컨트롤이 오른쪽에 있다(좁은 화면에서도).

- 편집기: 비활성 코드 흐리게 표시, 흐림 강도(약하게 · 보통 · 강하게, `shader-ide.editor.dimStrength.v1`, 기본 보통, 흐림이 꺼져 있으면 고를 수 없다), 긴 줄 바꿈(`shader-ide.editor.lineWrap.v1`, 기본 끔, Monaco `wordWrap`), 코드 배율. 배율 컨트롤은 편집기 오른쪽 아래와 같은 마크업(`data-ide-zoom`)이라 `layout.zoomControls`로 함께 그려지고 같은 배율을 바꾼다.
- 기록과 데이터: 최근 기록 지우기, 워크스페이스 데이터 초기화(확인을 묻는다).
- 설정 초기화: 묶음마다 버튼 하나(편집기 · 키워드 · 셰이더와 Pass, `state/settings-reset.ts`, 무엇을 되돌리는지는 툴팁)와 **모두 초기화**. 모두 초기화만 확인 창을 거친다.
- 디버그: 런타임 추적(`runtime-trace.ts`).

## 6. 세션과 기록

- 세션(`state/workbench-session.ts`, 저장은 `state/session-storage.ts` `shader-ide.workbench-session.v1`): 열린 탭, 활성 탭, 커서, 페이지.
- 최근 기록(`state/recent-history-storage.ts`, `shader-ide.workbench-recent-history.v1`): 최근 파일과 Graph 설정(`data-rg-settings`). 형식이 맞지 않는 기록은 버린다(옮기는 코드 없음).
- 편집기 확대(`bootstrap/settings-editor.ts`, 단계는 `constants.ts` `EDITOR_ZOOM_PRESETS`): 넓은 화면과 좁은 화면이 따로 저장된다(기본 100% / 50%, 최소 50% / 25%, 최대 200%). 기준 글꼴은 13px이고 넓은 화면은 8px 아래로 내려가지 않는다. Monaco는 `fontSize`를 6px 아래로 받지 않으므로, 좁은 화면에서 그보다 작은 글꼴(약 46% 미만)은 Monaco의 전역 `EditorZoom` 배율로 줄인다. 저장된 배율은 그대로 쓰므로 예전에 좁은 화면 배율을 바꿔 저장한 사람은 새 기본값 대신 그 값으로 시작한다(옮기는 코드 없음).

## 7. 번역

화면 문구는 `apps/site/src/i18n/<언어>/ui.ts`(`ViewerTextKey`), 빠진 키는 영어로 보인다. `loadUiText(locale)` 전에는 영어. 검사는 `pnpm check:i18n`, 용어는 `docs/guides/I18N_GLOSSARY.md`.
