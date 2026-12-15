# 남은 일과 알려진 한계

끝난 계획 문서(재구축 계획·기록, Graph 재설계 계획)는 2026-12-09에 지웠다. 그 내용은 git 기록에 있고, 지금 구조는 `docs/architecture/`에 있다.

## 1. 남은 개발 작업

표는 한 줄 요약이다. 원인·할 일·검사는 아래 "작업 상세"의 같은 이름 절에 있다. "확인 필요"는 기록할 때 몰랐던 것으로, 시작하기 전에 정한다.

| 작업 | 요약 | 추가 |
|---|---|---|
| 디퍼드용 워크스페이스 템플릿 | Forward와 `UniversalGBuffer` Pass를 갖춘 Lit·Unlit 템플릿, 한 파일 판과 Pass 분리 판 | 2026-12-10 |
| 빈 Assets의 New Template 버튼 | 빈 워크스페이스 안내의 **New Shader** 옆에 템플릿 고르기 버튼 | 2026-12-10 |
| 모바일: 스크롤 뒤 자판이 열림 | 드래그로 스크롤하고 손을 떼면 자판이 열린다. 고쳤고 기기 확인만 남았다 | 2026-12-10 |
| 모바일: 핀치 확대 단계 | 두 손가락 확대·축소가 끊겨 바뀐다 | 2026-12-10 |

### 작업 상세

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

**고침(2026-12-15, 기기 확인 전)**: 편집기에 포커스가 있는데 자판이 닫혀 있으면(`visualViewport`가 창보다 120px 넘게 짧지 않으면) 끌기·두 손가락이 시작될 때 포커스를 놓는다(`editor-touch-gestures.ts` `releaseFocusWithoutKeyboard`). 갤럭시 Chrome에서 위 재현 순서로 확인하고, 자판이 다시 열리지 않으면 이 항목을 지운다. 그래도 열리면 아래 확인할 것을 본다.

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
- 지원 Unity 버전은 최신 하나(지금 6000.7.0f1, URP·Core 17.7.0). 새 버전이 나오면 `docs/guides/UNITY_PACKAGE_UPDATE.md`로 갈아탄다.
