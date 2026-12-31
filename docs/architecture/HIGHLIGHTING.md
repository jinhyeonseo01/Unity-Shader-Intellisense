# 하이라이트

편집기 색은 두 층이다. 열자마자 칠하는 **어휘 층**(Monarch)과, 분석이 끝나면 덮는 **의미 층**(시맨틱 토큰 + 비활성 코드 흐림)이다. 의미 층은 파일마다 한 프로파일의 "파일 뷰" 하나에서 나온다.

## 1. 어휘 층: Monarch

`apps/site/src/scripts/shader-ide/language/monaco-languages.ts`가 `hlsl`과 `shaderlab` 두 언어를 등록한다.

- 키워드·타입·intrinsic·지시문 목록은 엔진의 `libs/engine/data/unity-language-catalog.json`(생성: `pnpm gen:unity-language-catalog`, `tools/collect-unity-language-catalog.mjs`)과 `language/catalog.ts`에서 온다. 카탈로그에 없는 목록(렌더 상태 명령, Stencil 명령, 선언 키워드, 벡터·행렬·리소스·샘플러 타입 패턴, `UNITY_`·`SHADER_` 매크로 이름)은 엔진의 `text/highlight-lexicon.ts`에 있다. VS Code 확장의 TextMate 문법도 이 둘에서 만든다(VSCODE_EXTENSION.md §4.5). intrinsic은 분석 코어가 아는 이름(`types/builtins.ts` `intrinsicNames`, `builtin-signatures.ts`에 시그니처가 있는 것)이라, intrinsic으로 칠한 이름은 hover와 시그니처 도움말도 있다. 카탈로그가 모르는 생성 타입은 패턴으로 받는다.
- ShaderLab 렌더 상태: `Cull`, `ZTest`, `ZWrite`, `Blend`, `ColorMask` 같은 명령 뒤의 값(`ZTest NotEqual`, `Offset -1, -1`, `ZWrite [_ZWrite]`)을 그 줄 끝(또는 `{`, `}`, `Stencil` 앞)까지 값(`constant.render-state`)으로 칠한다. `Stencil { ... }` 블록은 따로 상태가 있고, 그 안의 `Pass`는 SubShader의 Pass 블록이 아니라 스텐실 연산 명령(`Pass Keep`)이다. ShaderLab 파서(`shaderlab-parser.ts`)도 같은 규칙이다.
- 테마는 VS Code Dark+ 팔레트(`SHADER_IDE_THEME`). 어휘 토큰과 시맨틱 토큰이 같은 색 표를 쓴다.
- 시맨틱은 변수의 색이고, 시스템 시맨틱(`SV_`)만 Dark+의 상수 색으로 조금 다르다. VS Code 확장도 같다.

## 2. 의미 층: 시맨틱 토큰

- 토큰 = **해석 결과를 그대로 투영**한 것이다. 식별자마다 그 이름이 해석된 심볼의 종류를 칠한다. 가중치나 추측은 없다(`libs/engine/src/services/semantic-tokens.ts` `tokenTypeFor`).
- `#define` 본문의 이름은 매크로가 펼쳐지는 자리에서 해석된다. 펼쳐지면 그 결과가 본문 위치에 남는다. 유닛이 한 번도 펼치지 않는 본문은 이렇게 연결한다(`bind/binder.ts`). 매크로 이름은 `bindMacros`가 `#define`을 읽은 시점의 정의, 없으면 유닛에서 나중에 정의된 매크로에 연결한다. 그 밖의 이름은 `bindBodyNames`가 **유닛 끝의 파일 스코프**에서 찾아, 선언이 하나일 때만 연결한다(함수의 프로토타입과 정의는 하나로 친다). 매크로 매개변수와 `.` 뒤의 멤버 이름은 연결하지 않는다. 이 연결은 역할 `unexpanded`이고 `read`처럼 칠한다. hover는 그 매크로가 이 유닛에서 펼쳐지지 않는다고 덧붙인다(`hover.unexpandedBody`). 예: URP `Input.hlsl`은 `UNITY_MATRIX_*`를 `UnityInput.hlsl`을 include하기 전에 정의하고, Lit ForwardLit은 `UNITY_MATRIX_I_VP`를 펼치지 않는다. 그래도 225줄의 `unity_MatrixInvVP`는 `UnityInput.hlsl`의 선언에 연결된다.
- 범례는 코어 하나(`services/file-view.ts` `SEMANTIC_LEGEND`)이고 편집기가 그대로 등록한다. 종류: `type`, `struct`, `parameter`, `variable`, `property`, `function`, `method`, `macro`. 수식어: `declaration`, `readonly`, `static`, `defaultLibrary`, `inactive`(지금 프로파일이 컴파일하지 않는 코드), `disabled`(지금 꺼진 매크로 이름).
- 테마는 `<종류>.inactive`를 회색 계열로, `macro.disabled`를 따로 칠한다. 흐리게 표시를 끄면 이 규칙을 빼고 테마를 다시 등록한다.

## 3. 파일 뷰

파일 뷰 = (파일, 문서 버전, 프로파일)마다 한 번 만드는 파일 전체 결과: 시맨틱 토큰, 비활성 줄 범위, 비활성 글자 범위(버려진 매크로 인자), 워크스페이스 파일의 진단. 만드는 투영은 코어 하나(`services/file-view.ts` `fileViewFromIndexUnit`, `fileViewFromUnits`)라 출처가 달라도 같은 모양이다.

| 출처 | 언제 |
|---|---|
| Index v6 unit(`indexFileView`) | 패키지 파일 + 기본 프로파일(키워드 없음, 기본 호스트). 색인이 정확한 경우 |
| 분석 워커(`workerFileView`, 워커 메서드 `fileView`) | 키워드를 골랐을 때, 호스트·Pass를 바꿨을 때, 워크스페이스 파일 |

흐름(`bootstrap/file-view-controller.ts`):

1. Monaco의 시맨틱 토큰 provider(`monaco-registration-controller.ts`)가 `semanticTokensFor`를 부른다. provider의 출처는 파일 뷰뿐이다.
2. 컨트롤러는 `resolveProfile()`로 출처와 프로파일 키를 정하고, 같은 (파일, 버전, 프로파일)의 뷰가 있으면 그것을, 진행 중이면 그 약속을, 없으면 새로 요청한다.
3. 뷰가 오면 **같은 틱에** 흐림 장식을 적용하고 토큰을 Monaco에 넘긴다. 그래서 토큰과 흐림이 두 프로파일을 보일 수 없다. 오는 사이 문서 버전이나 프로파일이 바뀐 뷰는 버린다.
4. 키워드·호스트를 바꾸면(`preprocess-analysis-controller.ts` `applyAnalysisProfileChange`) 프로파일 키가 바뀌어 같은 길로 다시 만든다.

Pass가 여러 개인 `.shader`는 Pass마다 분석하고, 줄마다 그 줄을 맡은 Pass **하나**의 결과만 쓴다(`unity-pass-unit.ts` `shaderLineOwners`, 단위마다 묻는 곳은 `file-view.ts` `lineOwnership`). 줄의 주인은 ShaderLab 구조로 정한다. Pass가 컴파일하는 블록은 Shader와 SubShader의 `HLSLINCLUDE`, 자기 include 블록, 자기 프로그램이다. 보기 Pass가 컴파일하는 줄은 보기 Pass가, 나머지는 그 줄을 컴파일하는 첫 Pass가 맡는다. 그래서 `HLSLINCLUDE`처럼 함께 쓰는 코드는 보기 Pass가 컴파일하는 대로, 각 Pass의 `HLSLPROGRAM`은 늘 그 Pass대로 보인다. 보기 Pass는 분석기의 **Pass**에서 고르고(`.shader`는 자기 자신이 호스트다, EDITOR.md), 기본값 자동은 Forward Pass(LightMode나 이름에 forward), 없으면 첫 Pass다(`defaultViewPass`, Unity도 앞의 SubShader를 먼저 쓴다).

흐림만이 아니라 줄의 모든 결과가 같은 Pass를 따른다. 파일 뷰(`fileViewFromUnits`)는 각 유닛에서 그 유닛이 맡은 줄의 occurrence 행·비활성 범위·비활성 span만 받는다. 그래서 흐린 줄의 이름을 다른 Pass의 해석으로 칠하지 않고 아래 `inactiveRegionTokens`가 `inactive`로 칠한다. 위치 질의(hover·정의·참조·시그니처·완성)도 그 줄을 맡은 Pass의 유닛에 묻는다(`package-units.ts` `lineOwner`).

Pass들의 결과를 섞으면 안 된다. Pass마다 `#if` 사슬의 다른 가지를 컴파일하기 때문이다(SimpleLit 템플릿: ForwardLit은 `#elif defined(MAIN_LIGHT_CALCULATE_SHADOWS)`, ShadowCaster 등은 `#else`). 합집합(어느 Pass라도 건너뛰면 흐림)은 두 가지를 다 흐리고, 교집합(모든 Pass가 건너뛸 때만 흐림)은 두 가지를 다 살린다. 어느 쪽도 실제로 컴파일되는 코드가 아니다. 줄 하나에 Pass 하나면 사슬에서 늘 한 가지만 살아 있다. 색인 생성기도 같은 규칙을 자동 보기 Pass로 쓴다(ANALYSIS_AND_INDEX.md). 다른 Pass를 고르면 워커가 다시 분석한다.

비활성 구간 안의 이름은 이 프로파일에서 해석되지 않는다. 그 안의 토큰은 다른 프로파일의 색인 행, 다음으로 파일 자신의 해석된 이름, 다음으로 패키지 전역 이름의 종류로 칠하고 `inactive`를 붙인다(`inactiveRegionTokens`).

## 4. 비활성 코드 흐리게 표시

지금 프로파일에서 컴파일되지 않는 코드는 지우지 않고 흐리게 보인다. 세 가지가 한 설정(**비활성 코드 흐리게 표시**, 기본 켬)으로 함께 켜지고 꺼진다.

| 대상 | 단위 | 표시 |
|---|---|---|
| 비활성 `#if` 구간 | 줄 | 장식 `inlineClassName: shader-ide-inactive-branch-range`(`className`이 아니다. 브라우저에서 셀 때 주의) + 그 안 토큰의 `inactive` |
| 버려진 매크로 인자 | 글자 범위 | 같은 장식. 매크로 전개에서 살아남지 않는 인자(예: 비어 있는 본문의 매크로에 넘긴 식). hover가 효과 있는 `#define` 위치를 알려 준다 |
| 꺼진 매크로 이름 | 토큰 | 조건 지시문 속 지금 정의되지 않은 매크로 이름(역할 `off`) → `macro.disabled`. 정의로 가면 정적 선언 위치(`macro-declarations.json`)로 간다. 선언을 아무 데서도 찾지 못한 이름도 같은 모양이다(파일 뷰의 `unknownMacros`). 심볼이 없으므로 정의 이동과 참조는 없다 |

- 설정은 `state.inactiveDimmingEnabled` 하나다(저장 키 `shader-ide.editor.dimInactive.v1`, 합치기 전의 키는 읽지 않는다). `preprocess-analysis-controller.ts` `applyInactiveDimmingSetting`이 바꾸고, 끄면 장식을 지우고 언어를 다시 등록해 테마에서 `inactive`·`disabled` 규칙을 뺀다.
- 강도(`state.inactiveDimStrength`, `light`·`medium`·`strong`)는 루트의 `data-inactive-dim-strength`만 바꾼다. `shader-ide.css`가 그 값으로 줄 장식의 불투명도와 채도(`--ide-inactive-opacity`, `--ide-inactive-saturation`)를 고르므로 장식과 테마는 다시 만들지 않는다. 회색 토큰색(`inactive`)도 같은 장식 안에 있어 함께 옅어진다. 조건 줄의 꺼진 매크로 이름(`macro.disabled`)은 흐림이 아니라 표시라서 강도를 따르지 않는다.
- 스위치는 두 곳에 있다: 설정 패널과 분석기 패널 맨 위. 둘 다 `data-ide-inactive-range-toggle`이고 `layout.inactiveRangeToggleEls`로 함께 그려지고 같은 콜백(`onToggleInactiveDimming`)을 부른다.
- 색인에는 기본 프로파일의 `inactive`/`inactiveSpans`만 있다. 다른 프로파일은 워커가 계산한다.

## 5. 검사

- `pnpm check:file-view --profiles`: 색인 뷰와 런타임 뷰의 토큰·비활성 범위가 프로파일마다 같은지.
- `node tools/checks/check-shaderlab-tokens.mjs`(`check:runtime`에 포함): ShaderLab 렌더 상태·Stencil 토큰.
- `node tools/checks/check-monaco-features.mjs`(`check:runtime`): 편집기 등록과 provider.
