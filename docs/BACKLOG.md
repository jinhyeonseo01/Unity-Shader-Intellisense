# 남은 일과 알려진 한계

끝난 계획 문서(재구축 계획·기록, Graph 재설계 계획)는 2026-12-09에 지웠다. 그 내용은 git 기록에 있고, 지금 구조는 `docs/architecture/`에 있다.

## 1. 남은 개발 작업

| 작업 | 내용 |
|---|---|
| Unity 6.7 패키지 마이그레이션 | Unity 6.7이 나왔다. `Packages/`를 지금의 6000.6.11f1(URP·Core 17.6.0)에서 Unity 6.7 에디터 내장 패키지로 갈아탄다. 절차는 `docs/guides/UNITY_PACKAGE_UPDATE.md`를 따른다. 이 문서의 알려진 한계에 적힌 지원 버전도 함께 고친다 |
| 그래프: 중복 include 선을 배치와 떼어 그리고 이름 바로잡기 | **문제 1 (안 보이는 선).** `Lighting.hlsl`은 7번째 줄에서 `RealtimeLights.hlsl`을 직접 include하지만, 전체 구조 보기에는 그 선이 없다. `Debugging3D.hlsl`(5번째 줄)과 `GlobalIllumination.hlsl`(6번째 줄)이 이미 끌어오므로 이행 축약(`markImpliedLinks`)에서 `implied`가 되고, 전체 구조는 그런 선을 처음에 숨기기 때문이다. 판정은 줄 순서와 무관하다. 줄 순서는 Include 계층 패널의 "다시 만난 파일"에만 관계된다. **문제 2 (켜면 배치가 무너짐).** 토글을 켜면 그 선이 dagre 배치에 들어간다(`weight: 0, minlen: 1`). 층은 그대로지만 여러 층을 건너는 선마다 중간 층에 dummy 노드가 생기고, 교차 최소화와 좌표 계산에도 쓰인다. 2026-12-10 측정(LR, 폴더 끔): `Lighting.hlsl`은 선 89→113개, 선 교차 30→1,455, 세로 이동 합 9,876→92,048px, 높이 799→1,176px, 파일 72개 모두 자리가 바뀐다. `Lit.shader`는 교차 112→2,185. 끈 상태의 교차와 긴 곡선(여러 층을 건너는 실제 include 13개)은 남는다. **문제 3 (이름).** 이 선은 간접 참조가 아니라 다른 include와 겹치는 **직접 include**다. 그런데 토글은 "간접 선"/"Indirect"라서 간접 참조로 읽힌다. **할 일:** (1) 배치는 언제나 축약 그래프로만 하고, 중복 선은 배치가 끝난 뒤 덧그린다. 켜고 꺼도 파일이 움직이지 않는다. (2) 토글을 꺼 두어도 초점 파일과 고른 파일이 직접 include한 중복 선은 늘 그린다. 그 수는 그 파일의 include 줄 수를 넘지 않는다. 모두 그리는 것은 토글이다. (3) 모양은 지금의 점선에 더 옅은 색. 줄들 뒤에 깔고, 고르면 진해진다. 경로는 직접 그린 3차 곡선이다(dagre가 경로를 내지 않는다). 초점에서 나가는 선 끝에는 include 줄 번호(`:7`)를 붙여 이웃 보기와 맞춘다. (4) 이름을 바꾼다: 토글 ko "중복 선", en "Redundant", 나머지 8개 언어도 같은 뜻으로. 툴팁은 "다른 include를 거쳐서도 들어오는 직접 include". 코드의 `implied`·`showImplied`·`structureImplied`·`.is-implied`·`--srg-edge-implied`·`toggle.implied`도 `redundant` 계열로 바꾸고 옛 이름은 남기지 않는다. 설정 필드 이름이 바뀌므로 저장된 그래프 설정은 지금 규칙대로 버려지고 기본값으로 연다. 이웃 보기의 배치는 바꾸지 않는다: 최단 거리로 열을 정하므로 `RealtimeLights.hlsl`이 이미 열 +1에 있고, 중복 선도 처음부터 켜져 있다(이름만 바뀐다). **검사:** `check-include-graph-model.mjs`에 중복 선을 켜고 꺼도 전체 구조의 줄 좌표가 같은지 넣는다. **문서:** `docs/architecture/GRAPH.md`와 도움말 `graph.md`(10개 언어) |
| 그래프: include 순서 표시 (실제로 펼쳐지는 줄과 경로) | 위 "중복 include 선" 항목 다음에 한다. 그 항목이 만든 덧그리기 위에 표시만 더한다. **배경.** 배치는 지금처럼 순서와 무관한 이행 축약으로 정하고 바꾸지 않는다. 순서를 고려해 실선을 고르면 펼침 트리가 된다. 그러면 include가 먼저 적혔다는 우연이 부모를 정하고, 진짜 의존이 덧그리는 선으로 밀려난다(`Lighting.hlsl` 덧그리는 선 24→42). 초점이나 include 줄 위치가 바뀌면 하위 트리가 통째로 옮겨 가고, include하는 곳 쪽에는 정의되지 않는다. 그 대신 순서는 선의 표시로 보인다. 실제 include guard 동작에서는 파일이 처음 만난 줄에서만 펼쳐지고 뒤의 include는 빈 줄이다. 이행 축약은 이를 보지 않으므로, 중복으로 판정되는 직접 include 약 301개 중 204개가 실제로 펼쳐지는 줄이다(2026-12-10 색인 기준. 예: `UnityCG.cginc` 22번째 줄 `UnityShaderVariables.cginc`는 중복으로 숨겨지지만 실제로 거기서 펼쳐지고, 23번째 줄 `UnityShaderUtilities.cginc`를 거치는 쪽이 빈 줄이다). **할 일:** (1) `include-graph-model.ts`의 `includeTree`(Include 계층 패널이 쓰는 계산, `.shader`는 고른 Pass의 줄만)에서 `first`인 (부모, 대상) 쌍을 모으는 순수 함수를 둔다. 계산을 새로 만들지 않는다. (2) include 쪽 선(이웃 보기의 오른쪽, 전체 구조의 include 쪽)에 표시한다: 실제로 펼쳐지는 선은 그대로, 이미 들어와서 빈 줄인 선은 옅게(실선이든 중복 선이든 같은 규칙). 폴더 묶음으로 합쳐진 선은 하나라도 펼쳐지면 펼침으로 본다. 이웃 보기 열 +1의 include 줄 번호도 빈 줄이면 옅게 한다. include하는 곳 쪽(왼쪽, `side: "up"`)은 시작점이 하나가 아니라 표시하지 않는다. (3) "여기까지 경로 보기"(`showPaths`·`pathsBetween`)에서 모든 경로 가운데 실제로 처음 펼쳐진 경로(`firstAt`을 대상에서 초점까지 거슬러 올라간 것)를 진하게 한다. (4) 툴팁과 상태 띠: 빈 줄인 선에 "이미 `X.hlsl`:줄에서 들어옴"을 보인다(Include 계층 패널의 "다시 만난 파일" 툴팁과 같은 문구). 새 UI 문구는 10개 언어. **검사:** `check-include-graph-model.mjs`에 `UnityCG.cginc`의 22번째 줄은 펼침, `UnityShaderUtilities.cginc` → `UnityShaderVariables.cginc`는 빈 줄인지, `Lighting.hlsl` 7번째 줄은 빈 줄인지 넣는다. **문서:** `docs/architecture/GRAPH.md`와 도움말 `graph.md`(10개 언어) |
| 디퍼드용 워크스페이스 템플릿 | Lit처럼 디퍼드 렌더링의 `UniversalGBuffer` Pass(GBuffer 출력)까지 갖춘 `.shader` 템플릿을 추가한다. Unlit도 GBuffer Pass를 갖춘 판을 만든다. 지금 템플릿(URP Unlit, Simple Lit 등)에는 GBuffer Pass가 없다 |
| 빈 Assets의 New Template 버튼 | 빈 `Assets`에서 처음 시작할 때 보이는 **New Shader** 버튼(`workspace.empty.newShader`) 옆에 템플릿을 고르는 **New Template** 버튼을 둔다. 지금은 우클릭 메뉴의 New from Template으로만 고를 수 있다 |
| 모바일: 스크롤 뒤 자판이 열림 | 편집기를 눌러 드래그로 스크롤하고 손을 떼면, 스크롤만 했는데도 매번 화면 자판이 열린다. 드래그한 터치는 커서를 놓지 않고 자판도 열지 않아야 한다. 탭만 커서를 놓고 자판을 연다 |
| 모바일: 핀치 확대 단계 | 두 손가락 확대·축소가 일정 단위로 끊겨 바뀐다. 더 잘게(부드럽게) 바뀌게 한다 |

### 보류한 기능

지금은 하지 않기로 한 것과 시작할 조건.

| 기능 | 시작할 때 |
|---|---|
| 완전한 ShaderLab 파서 | Properties hover·자동 완성, 머티리얼 속성과 HLSL 변수 연결, 렌더 상태 검사 같은 기능을 넣기로 할 때. 지금은 구조 스캐너(`shaderlab-structure.ts`)와 Monarch 문법뿐이다 |

## 2. 사람 작업

- Google Search Console·Bing·네이버에 `sitemap-index.xml` 제출.
- `docs/reviews/definition-sample-2026-11-21.md`의 판정 열 채우기(정의 이동 정확도 표본: 목표 정확 ≥ 95%, 오답 ≤ 1%).

## 3. 알려진 한계

- 키워드를 여러 개 함께 켰을 때 **파일 밖 참조**는 색인의 키워드 하나짜리 마스크를 합친 근사다(패키지 전체를 그 조합으로 다시 분석하지 않는다). 화면에 칠하는 파일 뷰는 근사가 아니다.
- 매크로 본문 안에 쓰인 호출의 인자는 원본 위치가 호출 파일에 없어 버려진 인자로 따로 표시하지 않는다. 다른 매크로를 거쳐 버려진 인자의 hover는 원본에 쓰인 바깥 매크로를 말한다.
- `Lit.shader`를 키워드와 함께 처음 볼 때 약 750ms(워커가 패키지 파일을 처음 적재하는 비용). 허용했다(2026-11-26). 1초를 넘으면 다시 본다.
- 워크스페이스 충돌 사본(두 탭이 같은 파일을 동시에 고침)은 fixture로만 확인했다. 브라우저에서는 번갈아 고치는 경우만 봤다.
- `navigator.storage.persist()`는 쓰지 않는다(Firefox가 권한 창을 띄운다). 넣는다면 사용자가 처음 저장할 때 한 번.
- 지원 Unity 버전은 최신 하나(지금 6000.6.11f1, URP·Core 17.6.0). 새 LTS는 `docs/guides/UNITY_PACKAGE_UPDATE.md`로 갈아탄다.
