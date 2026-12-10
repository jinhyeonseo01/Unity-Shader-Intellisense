# 남은 일과 알려진 한계

끝난 계획 문서(재구축 계획·기록, Graph 재설계 계획)는 2026-12-09에 지웠다. 그 내용은 git 기록에 있고, 지금 구조는 `docs/architecture/`에 있다.

## 1. 남은 개발 작업

표는 한 줄 요약이다. 원인·할 일·검사는 아래 "작업 상세"의 같은 이름 절에 있다. "확인 필요"는 기록할 때 몰랐던 것으로, 시작하기 전에 정한다.

| 작업 | 요약 | 추가 |
|---|---|---|
| Unity 6.7 패키지 마이그레이션 | `Packages/`를 6000.6.11f1(URP·Core 17.6.0)에서 Unity 6.7로 갈아탄다 | 2026-12-10 |
| 그래프: 중복 include 선 | 전체 구조에서 중복 include 선을 배치와 떼어 덧그리고, "간접 선"이라는 이름을 "중복 선"으로 바로잡는다 | 2026-12-10 |
| 그래프: include 순서 표시 | 실제로 펼쳐지는 include 줄과 경로를 선의 표시로 보인다. 위 항목 다음에 한다 | 2026-12-10 |
| 디퍼드용 워크스페이스 템플릿 | Forward와 `UniversalGBuffer` Pass를 갖춘 Lit·Unlit 템플릿, 한 파일 판과 Pass 분리 판 | 2026-12-10 |
| 빈 Assets의 New Template 버튼 | 빈 워크스페이스 안내의 **New Shader** 옆에 템플릿 고르기 버튼 | 2026-12-10 |
| 모바일: 스크롤 뒤 자판이 열림 | 드래그로 스크롤하고 손을 떼면 자판이 열린다 | 2026-12-10 |
| 모바일: 핀치 확대 단계 | 두 손가락 확대·축소가 끊겨 바뀐다 | 2026-12-10 |

### 작업 상세

#### Unity 6.7 패키지 마이그레이션

Unity 6.7이 나왔다. `Packages/`를 지금의 6000.6.11f1(URP·Core 17.6.0)에서 Unity 6.7 에디터 내장 패키지로 갈아탄다. 절차(에디터 설치, `tools/sync-unity-packages.mjs`, Unity 실측 데이터 재측정, 색인 재생성, `pnpm verify`)는 모두 `docs/guides/UNITY_PACKAGE_UPDATE.md`에 있다. 끝나면 이 문서 "알려진 한계"의 지원 버전과 가이드의 "갱신 기록"을 고친다. 정책은 LTS가 아니라 최신 Unity 버전 하나다(2026-12-10 결정).

#### 그래프: 중복 include 선

Graph 페이지 구조는 `docs/architecture/GRAPH.md`, 코드는 `src/scripts/reference-graph/`.

**문제 1, 안 보이는 선.** `<URP>/ShaderLibrary/Lighting.hlsl`은 7번째 줄에서 `RealtimeLights.hlsl`을 직접 include하지만, 전체 구조 보기에는 그 선이 없다. 같은 파일의 `Debugging3D.hlsl`(5번째 줄)과 `GlobalIllumination.hlsl`(6번째 줄)이 이미 끌어오므로 이행 축약(`include-graph-model.ts`의 `markImpliedLinks`)에서 `implied`가 되고, 전체 구조는 그런 선을 처음에 숨긴다(`structureImplied: false`). 이 판정은 줄 순서와 무관하다(다른 include에서 닿기만 하면 된다). 줄 순서는 Include 계층 패널의 "다시 만난 파일"에만 관계된다. 이웃 보기는 문제가 없다: 열을 최단 거리로 정하므로 `RealtimeLights.hlsl`이 열 +1에 있고, 이 선도 처음부터 점선으로 보인다(`showImplied: true`).

**문제 2, 켜면 배치가 무너짐.** 토글을 켜면 그 선이 dagre 배치에 들어간다(`structure-layout.ts`, `weight: 0, minlen: 1`). 층은 그대로지만 여러 층을 건너는 선마다 중간 층에 dummy 노드가 생기고, 교차 최소화와 좌표 계산에도 쓰인다. 2026-12-10 측정(방향 LR, 폴더 끔, 커밋된 `release/index-v5` 색인):

| 초점 | 선 수 | 선 교차 | 선의 세로 이동 합 | 높이 | 자리가 바뀐 파일 |
|---|---|---|---|---|---|
| `Lighting.hlsl` | 89 → 113 | 30 → 1,455 | 9,876 → 92,048px | 799 → 1,176px | 72개 전부 |
| `Lit.shader` | 137 → 175 | 112 → 2,185 | 32,666 → 221,416px | 1,514 → 1,826px | 99개 전부 |

끈 상태의 교차와 긴 곡선(여러 층을 건너는 실제 include, `Lighting.hlsl`에서 13개)은 include 구조 자체라 남는다.

**문제 3, 이름.** 이 선은 간접 참조가 아니라 다른 include와 겹치는 **직접 include**다. 그런데 토글이 "간접 선"/"Indirect"라서 간접 참조로 읽힌다.

**할 일.**

1. 전체 구조의 배치는 언제나 축약 그래프로만 한다. 중복 선은 배치가 끝난 뒤 덧그린다. 토글을 켜고 꺼도 파일이 움직이지 않는다.
2. 전체 구조에서는 토글을 꺼 두어도 초점 파일과 고른 파일이 직접 include한 중복 선을 늘 그린다. 그 수는 그 파일의 include 줄 수를 넘지 않는다. 모두 그리는 것은 토글이다. 이웃 보기는 지금처럼 토글만 따른다.
3. 모양: 지금의 점선(`.is-implied`)에 더 옅은 색. 줄들 뒤에 깔고, 고르면 진해진다. 경로는 직접 그린 3차 곡선이다(dagre가 배치하지 않은 선이라 경로가 없다). 초점에서 나가는 선 끝에는 include 줄 번호(`:7`)를 붙여 이웃 보기의 줄 번호와 맞춘다.
4. 이름: 토글 ko "중복 선", en "Redundant", 나머지 8개 언어도 같은 뜻으로. 툴팁은 "다른 include를 거쳐서도 들어오는 직접 include". 코드의 `implied`·`showImplied`·`structureImplied`·`.is-implied`·`--srg-edge-implied`·`toggle.implied`(`toggle.implied.title`)도 `redundant` 계열로 바꾸고 옛 이름은 남기지 않는다. 설정 필드 이름이 바뀌므로 저장된 그래프 설정은 지금 규칙(필드가 빠진 저장값은 버림, `graph-settings.ts`)대로 버려지고 기본값으로 연다.

**검사.** `tools/checks/fixtures/check-include-graph-model.fixture.ts`(`pnpm check:runtime`)에 중복 선을 켜고 꺼도 전체 구조의 줄 좌표가 같은지 넣는다. **문서.** `docs/architecture/GRAPH.md`와 도움말 `src/scripts/shader-ide/docs/content/<locale>/graph.md`(10개 언어).

#### 그래프: include 순서 표시

"그래프: 중복 include 선" 다음에 한다. 그 항목이 만든 덧그리기 위에 표시만 더한다.

**배경.** 배치는 지금처럼 순서와 무관한 이행 축약으로 정하고 바꾸지 않는다. 순서를 고려해 실선을 고르면 초점에서 시작한 펼침 트리가 되는데, 그러면 include가 먼저 적혔다는 우연이 부모를 정하고 진짜 의존이 덧그리는 선으로 밀려난다(`Lighting.hlsl`에서 덧그리는 선 24 → 42). 초점이나 include 줄 위치가 바뀌면 하위 트리가 통째로 옮겨 가고, include하는 곳 쪽에는 정의되지 않는다. 그래서 순서는 선의 표시로 보인다.

include guard가 있으면 파일은 처음 만난 줄에서만 펼쳐지고 뒤의 include는 빈 줄이다. 이행 축약은 이것을 보지 않으므로, 중복으로 판정된 직접 include 상당수가 실제로 펼쳐지는 줄이다. 2026-12-10 색인에서 직접 센 값: 중복인 직접 include 약 301개 중 204개(셈: 파일 u의 include 줄 u→v에 대해, v에 닿는 u의 다른 include 줄 가운데 가장 앞선 줄이 u→v보다 뒤에 있으면 "u→v가 실제로 펼침"으로 셌다. 일회용 스크립트라 모델의 `implied` 수와 조금 다를 수 있다). 예: `<BUILTIN>/UnityCG.cginc` 22번째 줄 `UnityShaderVariables.cginc`는 중복으로 숨겨지지만 실제로 거기서 펼쳐지고, 23번째 줄 `UnityShaderUtilities.cginc`(그 6번째 줄이 `UnityShaderVariables.cginc`)를 거치는 쪽이 빈 줄이다.

**할 일.**

1. `include-graph-model.ts`의 `includeTree`(Include 계층 패널이 쓰는 계산. `.shader`는 고른 Pass의 줄만)에서 `first`인 (부모, 대상) 쌍을 모으는 순수 함수를 둔다. 계산을 새로 만들지 않는다.
2. include 쪽 선(이웃 보기의 오른쪽, 전체 구조의 `side: "down"`)에 표시한다. 실제로 펼쳐지는 선은 그대로, 이미 들어와서 빈 줄인 선은 옅게(실선이든 중복 선이든 같은 규칙). 폴더 묶음으로 합쳐진 선은 하나라도 펼쳐지면 펼침으로 본다. 이웃 보기 열 +1의 include 줄 번호도 빈 줄이면 옅게 한다. include하는 곳 쪽(`side: "up"`)은 시작점이 하나가 아니라 표시하지 않는다.
3. "여기까지 경로 보기"(`graph-view.ts`의 `showPaths`, `pathsBetween`)에서 모든 경로 가운데 실제로 처음 펼쳐진 경로(`TreeEntry.firstAt`을 대상에서 초점까지 거슬러 올라간 것)를 진하게 한다.
4. 빈 줄인 선의 툴팁: 이미 있는 문구 `tree.again`("이미 포함됨 — {file}의 {line}줄에서 먼저 들어옴", Include 계층 패널이 쓰는 것)을 그대로 쓴다. 새 문구가 생기면 10개 언어.

**검사.** 같은 fixture에 `UnityCG.cginc`의 22번째 줄은 펼침, `UnityShaderUtilities.cginc` → `UnityShaderVariables.cginc`는 빈 줄(초점 `UnityCG.cginc`), `Lighting.hlsl` 7번째 줄은 빈 줄인지 넣는다. **문서.** `GRAPH.md`와 도움말 `graph.md`(10개 언어).

#### 디퍼드용 워크스페이스 템플릿

디퍼드 렌더링에서 쓰는 `UniversalGBuffer` Pass(GBuffer 출력)를 갖춘 `.shader` 템플릿을 더한다. 템플릿 정의는 `src/scripts/shader-ide/workspace/file-templates.ts`. 지금 `.shader` 템플릿은 URP Unlit, Simple Lit, Fullscreen Blit, UGUI Image, Particles Unlit이고 어느 것에도 GBuffer Pass가 없고, Lit 템플릿은 없다.

만들 것(2026-12-10 결정): **Lit**(새로)과 **Unlit** 각각 두 판.

- **한 파일 판**: 한 `.shader` 안에 Forward Pass(`UniversalForward`)와 GBuffer Pass(`UniversalGBuffer`)를 함께 둔다. 처음 보는 사람이 한 파일에서 두 Pass를 비교한다.
- **Pass 분리 판**: URP 원본처럼 `.shader`는 Pass 선언만 갖고, 각 Pass의 코드는 따로 된 `.hlsl`(예: `…ForwardPass.hlsl`, `…GBufferPass.hlsl`)을 include한다. 지금 템플릿은 파일 하나만 만든다(`defaultFileName` 하나). 그래서 템플릿 하나가 여러 파일을 만들 수 있게 해야 한다. 만든 파일끼리 include 경로가 맞아야 하고, 이름이 겹칠 때의 처리도 정한다.

본보기는 URP 원본이다: `<URP>/Shaders/Lit.shader`(`"LightMode" = "UniversalGBuffer"` Pass)와 `LitForwardPass.hlsl`·`LitGBufferPass.hlsl`, `Unlit.shader`의 GBuffer Pass와 `UnlitForwardPass.hlsl`·`UnlitGBufferPass.hlsl`. 템플릿 이름은 UI 문구라 10개 언어.

#### 빈 Assets의 New Template 버튼

빈 워크스페이스 안내(`ui/virtual-workspace-panel.ts`의 `createEmptyGuide`, 문구는 `workspace-runtime-selection-context.ts`에서 넘긴다)에는 지금 **New Shader**(`workspace.empty.newShader`)와 ZIP 가져오기 버튼만 있다. 템플릿은 파일 트리 우클릭 메뉴의 **New from Template** 하위 메뉴(`workspace/context-menu.ts`의 `buildTemplateSubmenu`)로만 고를 수 있다. **New Shader** 옆에 **New Template** 버튼을 두고, 누르면 같은 템플릿 하위 메뉴를 버튼 아래에 연다. 새 파일은 우클릭 메뉴로 만들 때처럼 `Assets`에 생긴다. 버튼 문구는 새 키로 10개 언어.

#### 모바일: 스크롤 뒤 자판이 열림

편집기를 눌러 드래그로 스크롤하고 손을 떼면, 스크롤만 했는데도 매번 화면 자판이 열린다. 드래그한 터치는 커서를 놓지 않고 자판도 열지 않아야 한다. 탭만 커서를 놓고 자판을 연다.

터치 처리는 `src/scripts/shader-ide/bootstrap/editor-touch-gestures.ts`가 맡는다(커밋 `65c0cc80`, 2026-12-10 01:44: 드래그는 스크롤, 제자리에서 뗀 탭만 커서와 포커스). 이 증상은 그 커밋 **뒤에** 기록됐으므로 그 처리로 막히지 않은 경로가 있다. 예를 들어 Monaco의 숨은 textarea가 터치 끝에 포커스를 받는지, 브라우저가 보내는 click이 막히는지를 본다.

재현(2026-12-10, 갤럭시 Android 휴대폰의 Chrome): 코드를 한 번 탭해 자판을 연 뒤 자판을 닫는다. 그 뒤로는 드래그로 스크롤하고 손을 뗄 때마다 자판이 다시 열리고, 그 상태가 계속된다. 처음부터 그런 것이 아니라, 한 번 자판을 열고 닫은 뒤에 생긴다.

추정 원인(확인 안 함): 자판을 닫아도(뒤로 버튼 등) Monaco의 입력 textarea에 포커스가 남는다. 포커스가 남은 입력 요소에서는 Android Chrome이 다음 터치 끝에 자판을 다시 띄운다. 확인할 것: 자판을 닫은 뒤 `document.activeElement`가 무엇인지, 드래그가 시작될 때 그 포커스를 놓는지(blur) 또는 textarea의 `inputmode`를 잠시 바꾸는지. 탭으로 커서를 놓는 동작은 그대로 둔다.

#### 모바일: 핀치 확대 단계

두 손가락 확대·축소가 일정 단위로 끊겨 바뀐다. 더 잘게(부드럽게) 바뀌게 한다.

핀치 자체는 연속값이다(`editor-touch-gestures.ts`가 손가락 거리 비율로 `setEditorZoomPercent`를 부른다). 추정 원인(확인 안 함): 확대값이 정수 %로 반올림되고(`settings-editor.ts`의 `normalizeEditorZoomPercent`), 글꼴 크기가 0.5px 단위로 반올림된다(`editorFontFromZoomPercent`). 좁은 화면에서 6px 아래는 Monaco의 `EditorZoom` 단계로 넘어간다. 핀치 중에는 CSS 배율로 보이고 손을 뗄 때 글꼴을 정하는 방법도 있다.

확인 필요: 원하는 부드러움의 기준(예: 손가락 움직임을 그대로 따라감).

### 보류한 기능

지금은 하지 않기로 한 것과 시작할 조건.

| 기능 | 시작할 때 | 추가 |
|---|---|---|
| 완전한 ShaderLab 파서 | Properties hover·자동 완성, 머티리얼 속성과 HLSL 변수 연결, 렌더 상태 검사 같은 기능을 넣기로 할 때. 지금은 구조 스캐너(`src/analysis-core/shaderlab/shaderlab-structure.ts`)와 Monarch 문법뿐이다 | 2026-12-09 |

## 2. 사람 작업

- 검색엔진에 `sitemap-index.xml` 다시 제출. Google Search Console·Bing·네이버에는 2026-12-09에 제출했다. 2026-12-10 배포에서 영어가 루트로, 한국어가 `/ko/`로 옮겨졌으므로 세 곳 모두 다시 제출한다.
- `docs/reviews/definition-sample-2026-11-21.md`의 판정 열 채우기(정의 이동 정확도 표본: 목표 정확 ≥ 95%, 오답 ≤ 1%).

## 3. 알려진 한계

- 키워드를 여러 개 함께 켰을 때 **파일 밖 참조**는 색인의 키워드 하나짜리 마스크를 합친 근사다(패키지 전체를 그 조합으로 다시 분석하지 않는다). 화면에 칠하는 파일 뷰는 근사가 아니다.
- 매크로 본문 안에 쓰인 호출의 인자는 원본 위치가 호출 파일에 없어 버려진 인자로 따로 표시하지 않는다. 다른 매크로를 거쳐 버려진 인자의 hover는 원본에 쓰인 바깥 매크로를 말한다.
- `Lit.shader`를 키워드와 함께 처음 볼 때 약 750ms(워커가 패키지 파일을 처음 적재하는 비용). 허용했다(2026-11-26). 1초를 넘으면 다시 본다.
- 워크스페이스 충돌 사본(두 탭이 같은 파일을 동시에 고침)은 fixture로만 확인했다. 브라우저에서는 번갈아 고치는 경우만 봤다.
- `navigator.storage.persist()`는 쓰지 않는다(Firefox가 권한 창을 띄운다). 넣는다면 사용자가 처음 저장할 때 한 번.
- 지원 Unity 버전은 최신 하나(지금 6000.6.11f1, URP·Core 17.6.0). 새 버전이 나오면 `docs/guides/UNITY_PACKAGE_UPDATE.md`로 갈아탄다.
