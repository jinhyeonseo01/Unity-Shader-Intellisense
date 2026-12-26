# Graph 페이지

`/ide/graph/`는 파일 하나(초점)를 중심으로 `#include` 관계를 보인다. 모델, 배치, 화면, 스타일(`graph.css`)은 `libs/include-graph/`(`@clerin/shader-include-graph`)에 있고 VS Code 확장의 그래프도 그것을 쓴다([VSCODE_EXTENSION.md](VSCODE_EXTENSION.md) §4.12). 사이트의 데이터, 주소, 문구, 아이콘, 파일 열기는 `apps/site/src/scripts/reference-graph/`가 화면에 넘긴다(`GraphHost`). 아래에서 폴더를 적지 않은 파일은 라이브러리에 있다. 사용자용 설명은 도움말 `graph.md`(10개 언어).

## 1. 데이터

- 원본은 색인 `manifest.json`의 정적 include 그래프 `[from 파일 번호, 줄, 대상 fileId, 리터럴, 열, withPragmas]`다. 그래프 페이지는 따로 분석하지 않는다.
- 워크스페이스 파일(`Assets/...`)과 그 include는 편집기 분석과 같은 해석 규칙(`state/workspace-include-edges.ts`)으로 만들어 패키지 그래프 위에 겹친다(`types.ts`).
- 매니페스트는 파일이 없는 경로(`missing`)와 컴파일되지 않는 include 줄(`inactive`)도 담을 수 있다. 확장이 한 Pass의 include를 보일 때 쓰고 사이트의 데이터에는 없다. 모든 줄이 `inactive`인 링크는 점선이고 이행 축약과 읽는 순서에서 뺀다. 경로 보기는 컴파일되는 경로가 없을 때만 지난다.
- `include-graph-model.ts`: 순수 함수(DOM 없음, 같은 입력 → 같은 출력).
  - `buildIncludeGraph`: 파일과 링크. 링크는 include한 줄들과 `redundant`(다른 include를 거쳐서도 닿는 대상, **이행 축약**. 줄 순서와 무관)를 갖는다.
  - `neighborhood`: 초점에서 양쪽으로 몇 단계. 기본 include 쪽 3단계(`DEFAULT_INCLUDES_DEPTH`), include하는 곳 쪽 2단계(`DEFAULT_INCLUDERS_DEPTH`), 최대 6.
  - `groupColumn`: 한 열이 20개(`FOLDER_GROUP_LIMIT`)를 넘으면 폴더 묶음, 연 묶음은 12개(`FOLDER_PREVIEW_COUNT`)와 "N개 더".
  - `shaderPasses`: `.shader`는 Pass마다 따로 전처리되므로 Pass를 고르면 그 Pass의 include만. 목록 라벨은 코어의 `passListLabel`(`shaderlab-outline.ts`)이 만든다: 이름, 이름과 다른 LightMode 태그, SubShader가 여럿이면 앞에 `SubShader k · `. `?pass=`에는 라벨이 아니라 이름(outline 이름)이 들어간다.
  - `includeTree`: 전처리기가 읽는 순서의 트리(include guard 가정, 다시 만난 파일 표시).
  - `expandingLinks`: `includeTree`에서 파일이 처음 들어온 (부모, 대상) 링크(`linkKey`)의 집합. 나머지 include 줄은 guard 때문에 빈 줄이다. 중복(`redundant`)과는 다른 기준이다: 예를 들어 `UnityCG.cginc` → `UnityShaderVariables.cginc`는 중복이지만 실제로 거기서 펼쳐진다.
  - `pathsBetween`: 초점과 한 파일 사이의 모든 include 경로("이 파일이 왜 들어오나").

## 2. 보기 두 가지

**이웃 보기**(기본, `neighbor-layout.ts`, 직접 구현)

- 열 = 초점에서의 단계. 오른쪽이 include, 왼쪽이 include하는 곳. 화살표 방향은 "include한다".
- 열 +1은 초점의 소스 줄 순서(오른쪽 숫자가 include 줄), 열 −1은 패키지·폴더 순서. 더 바깥 열은 안쪽 열 이웃 위치의 무게중심으로 정렬해 교차를 줄인다.
- 파일 옆 `+N` 배지는 아직 안 보이는 다음 열. 누르거나 `Space`로 그 파일의 다음 열만 연다(기존 열은 움직이지 않는다).
- 폴더로 묶기(`groupFolders`)는 처음에 꺼져 있다. 켜면 20개를 넘는 열이 폴더 묶음이 된다.
- 메인 스레드에서 1ms 안쪽.

**전체 구조**(`structure-layout.ts`, `@dagrejs/dagre`)

- 초점이 닿는 모든 파일(include 쪽 또는 include하는 곳 쪽)을 층으로. 레이어 배정 network-simplex, 교차 최소화 무게중심, 좌표 Brandes–Köpf. 방향 왼→오 또는 위→아래.
- 선 모양: 모든 선은 출발 줄의 나가는 테두리 가운데(왼→오는 오른쪽, 위→아래는 아래쪽)에서 나가 도착 줄의 들어오는 테두리 가운데로 배치 방향을 따라 들어간다. dagre의 끝점(줄 가운데를 향한 직선과 테두리의 교점)은 넓고 낮은 줄에서 위·아래 테두리에 닿아 화살표가 밑에서 들어오므로 쓰지 않는다. dagre의 꺾는 점 가운데 층 안에 있는 점만 쓰고, 그 층의 폭만큼 곧은 '차선'으로 지난다. 층 사이 점은 dagre가 선 라벨 자리로 만든 것이라 아무 데나 쌓이고, 따라가면 이웃 층 사이 선도 크게 휘어 고리가 된다. 이웃 층 사이 선은 3차 곡선 하나다.
- 층 간격: 왼→오 144px, 위→아래 64px. 왼→오에서는 한 층의 줄이 세로로 길게 쌓여 선이 위아래로 많이 움직인다(2026-12-15 Lit.shader: 세로 이동 중앙값 218px, 상위 10% 1,081px). 간격이 좁으면 선이 거의 수직이 되어 겹친다.
- 배치(dagre)에는 이행 축약만 넣는다. 중복 선은 배치가 끝난 뒤 출발 줄의 테두리에서 도착 줄의 테두리로 3차 곡선(`edgePath`)으로 덧그린다. 그래서 중복 선 토글은 배치를 다시 하지 않고 보이기만 바꾸며, 파일이 움직이지 않는다. 중복 선을 배치에 넣으면 여러 층을 건너는 선마다 dummy 노드가 생겨 교차가 수십 배로 늘고 모든 파일의 자리가 바뀐다.
- 중복 선 토글이 꺼져 있어도 초점과 고른 파일이 직접 include한 중복 선은 그린다(그 파일의 include 줄 수를 넘지 않는다). 초점에서 나가는 중복 선 끝에는 include 줄 번호(`:7`)를 붙인다.
- 중복 선과 폴더 상자는 처음에 꺼져 있다. 폴더 상자를 켜면 150개(`STRUCTURE_COLLAPSE_LIMIT`)를 넘는 경우 폴더가 닫힌 채 시작한다.
- dagre는 이 보기를 처음 쓸 때 받는다(이웃 보기 청크에 들어가지 않는다). 배치는 작은 워커에서 한다(`structure-layout.worker.ts`, `structure-client.ts`). 워커는 `GraphHost.createWorker`가 만든다(사이트는 `structure-worker.ts`). 글자 폭은 페이지에서 재서 보낸다. 워커가 없으면 페이지에서 돈다.

배치 방식을 고른 이유: include는 사이클 없는 방향 그래프라 레이어드(Sugiyama) 배치가 표준이고, 힘-기반은 방향을 못 보이고 결과가 매번 다르다. 큰 그래프(Lit.shader는 파일 100개 이상, 축약한 선만 100개 이상)를 한 장에 그리면 읽히지 않아 기본은 이웃 보기다. dagre(gzip 17KB)를 elkjs(476KB)·d3-dag 대신 골랐고, 좌표 계산은 함수 하나에 있어 필요하면 그것만 바꾼다.

## 3. 화면 `graph-view.ts`

- 도구 막대: 기록 ‹ ›(`Alt+←/→`), 초점 경로, `이웃 | 전체 구조`, 이웃 보기의 단계 수(−/+), 전체 구조의 방향(`include하는 곳 | include`, `→ ↓`), `.shader`의 Pass 선택, **중복 선**, **폴더로 묶기**, 확대·축소·맞춤·초점 가운데로.
- 캔버스: 끌어 옮기기, 휠·두 손가락 확대(손가락 가운데 아래의 점이 가운데를 따라간다. 두 번째 손가락이 닿으면 첫 손가락의 끌기는 끝나고, 남은 손가락은 뗄 때까지 아무것도 하지 않는다), 클릭 고르기(이어진 것만 밝게), 두 번 클릭 또는 `Enter`로 새 초점(남는 파일은 새 자리로 미끄러진다), 화살표로 고른 파일 옮기기, 우클릭 메뉴(가운데로, 여기까지 경로 보기, 편집기에서 열기, 경로 복사), `Esc`로 경로 → 고르기 순서로 풀기.
- 줄은 IDE 파일 트리와 같은 모양(`ui/tree/tree-item.ts`의 아이콘·내용). 왼쪽 색 띠는 패키지, 워크스페이스는 초록.
- 중복 선은 옅은 점선으로 다른 선 뒤에 깐다.
- **include 순서 표시**: include 쪽 선(이웃 보기의 오른쪽 열들, 전체 구조의 `include` 방향)에서, 링크가 하나도 `expandingLinks`에 없으면(이미 들어온 파일이라 빈 줄) 선을 옅게 하고 툴팁에 `tree.again`(처음 들어온 곳)을 단다. 폴더 묶음으로 합쳐진 선은 하나라도 펼쳐지면 펼침이다. 이웃 보기 열 +1의 줄 번호도 같은 규칙으로 옅게 한다. include하는 곳 쪽은 시작점이 하나가 아니라 표시하지 않는다. `.shader`는 고른 Pass의 줄만으로 계산한다.
- 순서는 배치를 바꾸지 않고 표시로만 보인다. 순서로 실선을 고르면 "먼저 적혔다"는 우연이 부모를 정하고, 초점이나 줄 위치가 바뀔 때 하위 트리가 통째로 옮겨 간다.
- "여기까지 경로 보기"는 `pathsBetween`(중복 선 포함)의 모든 경로를 밝히고, 그 가운데 전처리기가 실제로 처음 지나는 경로(대상에서 `firstAt`을 거슬러 초점까지)를 굵게 한다.
- 아래 상태 띠: 초점의 include 수(직접 필요한 수), include하는 곳 수, 보이는 파일 수, 고른 파일.

**Include 계층 패널**(사이트의 `include-tree-panel.ts`): Graph 페이지의 왼쪽 막대에만 생기는 사이드 뷰. `include` / `include하는 곳` 트리, 처음 2단계 열림, 다시 만난 파일은 흐리게(툴팁에 처음 들어온 곳). 클릭은 그래프에서 고르기, 두 번 클릭은 초점, 줄 번호는 편집기에서 그 include 줄 열기.

## 4. 설정과 주소

- `graph-settings.ts` `ReferenceGraphSettings`: `view`, `down`, `up`, `showRedundant`, `groupFolders`(이웃 보기), `structureSide`, `direction`, `structureRedundant`, `structureGroupFolders`(전체 구조). 보기마다 따로 저장된다.
- 화면은 상태가 바뀔 때마다 알리기만 한다(`GraphHost.changed`). 주소와 `data-rg-*`, 이벤트로 옮기는 것은 사이트의 `reference-graph.ts`다.
- 설정은 루트의 `data-rg-settings`로 IDE와 오가고 최근 기록에 저장된다. 필드가 하나라도 빠진 저장값은 버리고 기본값을 쓴다(옮기는 코드 없음). 저장된 값은 그대로 쓰므로 기본값이 바뀌어도 예전 기록의 설정(예: 폴더로 묶기 켬)으로 열린다.
- 주소: `?file=`, `view`, `down`, `up`, `side`, `dir`, `pass`. 주소 값이 세션 설정보다 우선하고, 기본값과 같은 값은 주소에 쓰지 않는다. 첫 파일은 `?file=` → 세션 → `Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader`.
- IDE와 그래프 사이의 이벤트는 `shader-ide/graph/events.ts`(초점 바꾸기 `SHADER_REFGRAPH_SET_ROOT_EVENT`, 상태 바뀜 알림). Files 패널에서 파일을 누르면 초점이 된다.

## 5. 검사

`check:runtime`의 `check-include-graph-model.mjs`: 그래프 만들기 시간, 열 수와 파일 수(고정 깊이 2/2), 이행 축약, `expandingLinks`(`UnityCG.cginc` 22번째 줄은 펼침, `UnityShaderUtilities.cginc` → `UnityShaderVariables.cginc`와 `Lighting.hlsl` → `RealtimeLights.hlsl`은 빈 줄), 중복 선이 배치에 끼지 않는지, 겹치지 않는 배치, 기본 깊이에서 폴더로 묶었을 때 첫 화면 칸 수 70개 이하(Lit, Lighting, URP Core.hlsl), 전체 구조 배치 시간, 컴파일되지 않는 줄과 파일이 없는 경로.

검사는 지금 색인(`apps/site/public/generated/v6/current.json`)을 읽는다. 파일 수·링크 수·include 줄처럼 패키지에서 바로 나오는 값은 매니페스트의 include 간선에서 따로 세거나 `packageLineWith`로 찾아 비교하고, 고정 숫자는 배치처럼 따로 셀 수 없는 값에만 둔다. Unity 패키지를 올릴 때 바뀌는 것은 그 몇 개뿐이다.
