# 분석 코어와 Index v6

`libs/engine/src/`는 HLSL·ShaderLab 소스를 Unity가 컴파일하는 방식대로 분석한다. 순수 TypeScript라 색인 생성기(Node, `tools/build-index.mjs`)와 분석 워커(브라우저, `apps/site/src/scripts/shader-ide/worker/analysis-v6-worker.ts`)가 같은 코드를 쓴다.

## 1. 단계

```text
source → lexer → preprocessor → parser → binder/type checker → services
         토큰     매크로 전개·#if    AST      스코프·심볼·타입        정의·참조·hover·토큰·아웃라인
                 원본 위치(origin)
```

| 단계 | 파일 | 하는 일 |
|---|---|---|
| 텍스트 | `text/source-file.ts`, `text/code-lines.ts`, `text/doc-comment.ts` | 오프셋 ↔ 줄·열, 주석·문자열을 지운 줄, 선언 바로 위 주석(문서 주석) |
| 렉서 | `lexer/lexer.ts`, `lexer/tokens.ts` | 손으로 쓴 HLSL/C 렉서. 줄 이음(`\` 개행)을 처리한다. 전처리기는 `fileTokens`로 파일(또는 `.shader`의 프로그램 범위)마다 한 번만 렉싱한다. `SourceFile`의 텍스트는 바뀌지 않으므로(편집하면 새 `SourceFile`) 토큰을 그 객체에 묶어 두고, 바뀌지 않은 헤더는 다음 분석·다른 Pass·include를 받는 반복에서 그대로 쓴다. 토큰 필드는 읽기 전용이고 전처리기는 토큰을 복사해 매크로 상태를 붙인다 |
| 전처리기 | `preprocess/preprocessor.ts`, `expr-eval.ts`, `include-resolver.ts` | 토큰 단위 매크로 전개. 모든 토큰이 원본 파일·위치·전개 스택(origin)을 지닌다. `#if` 산술식 평가, 비활성 구간, 버려진 매크로 인자(`DroppedArg`). 매크로 인자는 Unity 전처리기처럼 센다: 소스에 적은 호출은 적힌 쉼표로 세고 개수가 다르면 오류다. 다른 매크로가 준 이름이면 인자를 전개한 뒤 나눈다(Core의 `SAMPLE_TEXTURE2D_LIGHTMAP(tex, smp, uv LIGHTMAP_SLICE_ARG_USE)`) |
| 파서 | `hlsl/parser.ts`, `hlsl/ast.ts`, `hlsl/walk.ts`(트리 순회) | 전처리된 토큰 위의 오류 허용 재귀 하강 파서. Unity의 두 컴파일러가 받는 문법을 읽는다: `struct`·`class`·`interface`와 상속, 구조체 안의 구조체, 이름이 여럿인 `typedef`, `using`, `enum`, 배열 캐스트. `S::f`처럼 한정된 이름의 선언은 `owner`에 `S`를 둔다. effect 파일의 `technique`과 `sampler_state { }`는 컴파일러처럼 읽고 넘어간다. 쓰는 중인 코드도 남긴다: `a.` 뒤에 이름이 없으면 이름이 빈 `Member`(객체의 타입은 그대로 정해진다), `;`가 빠진 변수 선언도 선언으로 둔다. 모르는 타입의 선언(`Vector3 p = 0;`)도 선언이다. 들여쓰기 없이 줄 맨 앞에서 시작하는 선언(`이름 이름 (`, `struct|cbuffer|tbuffer 이름 {`, 앞의 수식어 포함)에서는 복구가 멈추고 열린 문장·블록·매개변수 목록이 거기서 끝난다. 그래서 쓰는 중인 함수가 아래 전역 선언을 삼키지 않는다. 전개된 토큰은 이 판정에서 빠진다. 타입의 `<...>`에서 값이 오는 자리(`vector<float, N>`의 `N`, `InputPatch<V, 3>`의 `3`)는 식으로 읽고, 괄호 밖의 `>`에서 끝난다. C#의 `new`는 오류(`code: "csharpNew"`)를 남기고 건너뛴다 |
| 바인더·타입 | `bind/binder.ts`, `types/type.ts`, `types/conversion.ts`, `types/objects.ts`, `types/builtins.ts`, `types/builtin-signatures.ts` | 스코프 체인으로 이름을 해석하고(점수 휴리스틱 없음) 구조화된 타입으로 오버로드·멤버·스위즐을 정한다. 구조체는 필드와 메서드를 모두 선언한 뒤 메서드의 본문을 읽으므로 뒤에 선언한 멤버도 보인다. 물려받은 멤버는 그 구조체의 것이 되고(`structs`), 기반 구조체를 찾지 못하면 `partial`로 표시해 없는 필드를 보고하지 않는다. 어떤 값이 어떤 타입으로 바뀌는지는 `types/conversion.ts` 한 곳이 정하고 오버로드 선택과 시그니처 도움말이 함께 쓴다. 본문 없는 함수 선언(프로토타입)은 `prototype`으로 표시하고, 같은 시그니처의 정의가 있으면 호출·정의 이동·오버로드 목록(`functionOverloads`)은 정의를 쓴다. URP `*.deprecated.hlsl`이 다른 파일의 함수를 미리 선언하기 때문이다. 텍스처·버퍼·패치 같은 객체 타입은 `types/objects.ts`의 표 하나가 정한다: 종류(`family`), 누가 쓰는지(`access`), 텍스처의 모양. 파서, 바인더, 완성, 규칙은 이름의 모양을 보지 않고 이 표에 묻는다. 표에 없는 이름(`RWTexure2D`)은 모르는 타입이다. `vector<float, N>`의 크기는 식의 상수 값이고, 상수를 모르면 타입도 모른다. intrinsic과 객체 메서드는 데이터 표다. intrinsic은 `builtin-signatures.ts`에 시그니처를 한 번 적으면 이름과 결과 타입이 거기서 나오고, 결과가 인자를 따라 바뀌는 것만 `builtins.ts`에 규칙이 있다. 스코프는 결과에 토큰 범위의 트리(`scopes`)로 남고, `visibleSymbols`가 그 트리로 한 위치에서 보이는 심볼을 준다(아래). `.`마다 앞 객체의 타입도 남는다(`memberObjects`). 이름을 풀지 못한 사실은 `issues`로 남는다: 모르는 타입, 맞는 오버로드 없음(후보 포함), 타입에 없는 스위즐과 멤버, 값이 아닌 이름을 값으로 쓴 곳, 함수가 아닌 이름을 부른 곳. 식마다 타입, 상수 값, 이름이 가리키는 선언을 구문 트리에 적는다(`valueType`, `constant`, `symbolId`). 상수 계산은 `bind/expression-facts.ts`다. 오버로드가 서로 우열이 없으면 가장 비싼 인자 변환이 가장 싼 쪽을 고른다(`PositivePow(float3, float)`는 float3 오버로드) |
| 규칙 검사 | `check/checker.ts`와 `check/*-rules.ts`(아래 "규칙 모듈의 경계") | 이름과 타입은 맞지만 컴파일러가 받지 않는 코드를 찾는다. 구문 트리, 토큰, 바인더의 결과를 읽기만 하고 바꾸지 않는다. 규칙은 발견(`Finding`: 토큰 범위, 글, 수정)을 내고 진단으로 바꾸는 일은 `diagnostics.ts`가 한다. 보고 있는 파일에 적힌 선언만 검사한다. 모르는 타입은 보고하지 않고, 파스 오류가 걸친 식과 문장은 건너뛴다. 무엇이 틀렸는지는 추측하지 않고 측정한 답을 따른다: 두 컴파일러가 모두 거절하는 것만 오류다(아래 "HLSL 규칙의 정답") |
| ShaderLab | `shaderlab/shaderlab-lexer.ts`, `shaderlab-parser.ts`, `shaderlab-tables.ts`, `shaderlab-outline.ts` | 손으로 쓴 렉서와 오류 허용 재귀 하강 파서. `parseShaderLab(file)`이 `.shader`의 문서(`ShaderDocument`)를 준다: Shader 이름, Properties(속성(attribute), 타입, `Range` 범위, 기본값), SubShader(태그, LOD, 렌더 상태 명령, `PackageRequirements`, include 블록, Pass), Pass(이름, 태그와 `LightMode`, 명령, 프로그램 블록), `Fallback`, `CustomEditor`, `Dependency`, 오류. 모든 노드에 범위가 있고, 토큰과 그 사이 글(공백·주석)이 파일을 그대로 되살린다. 프로그램 블록은 줄 단위 오프셋 범위로만 둔다(여는 키워드 다음 줄부터 닫는 키워드 줄 앞까지). 키워드와 값은 대소문자를 가리지 않는다(Unity가 `Subshader`, `zwrite off`를 받는다). 명령의 인자는 그 줄 끝(`,`로 끝나면 다음 줄까지), 중괄호, 또는 그 블록의 다음 키워드(`shaderlab-tables.ts`)까지라서 `ZTest Always ZWrite Off Cull Off`가 명령 셋이 된다. 숫자에 지수는 없다. `GrabPass`는 SubShader의 명령으로 두고 Pass로 세지 않는다. Category의 설정은 그 안 SubShader들의 앞에 붙는다. 한 파일 객체는 한 번만 파싱한다. Pass 이름은 `Name`, 없으면 `Pass N`, 한 SubShader에서 같은 이름의 n번째는 `#n`. 목록에 보이는 라벨은 `passListLabel` 하나가 만든다 |
| 서비스 | `services/services.ts`, `file-view.ts`, `semantic-tokens.ts`, `signature-help.ts`, `argument-type.ts` | 위치 질의(정의·참조·hover), 파일 뷰, 시그니처 도움말, 인자 타입 |
| 언어 서비스 | `language-service/language-service.ts`, `completion.ts`, `diagnostics.ts`, `document-symbols.ts`, `profile.ts` | 편집기가 부르는 입구(아래 §2 끝). 문서를 받아 파일 ID·1부터 세는 줄·열로 질의에 답한다 |

**심볼 ID**(바인더): 위치를 넣지 않아서 편집해도 같다.

**스코프 트리**(바인더 `scopes`): 파일(0번), 함수(매개변수), 블록, `for`마다 토큰 범위·부모·그 안에서 선언한 심볼이다. 메서드의 스코프는 구조체의 필드와 메서드도 담는다. `for`에서 선언한 변수는 두 컴파일러에서 반복문 뒤에도 쓸 수 있으므로, 바깥에 같은 이름이 없으면 그 변수로 해석한다. `visibleSymbols(bound, before)`는 토큰 `before` 바로 뒤에서 보이는 심볼을 안쪽 스코프부터 준다. 값·타입은 그 토큰까지 선언된 것만, 함수는 정의가 뒤에 있어도 보인다(호출이 앞설 수 있다). 안쪽 스코프의 이름은 바깥의 같은 이름을 가린다. `UnitServices.visibleAt(fileId, offset)`은 파일 위치를 유닛 토큰으로 바꿔(`tokenBefore`) 이것을 부른다.

```text
<fileId>#<kind>:<name>[(sig)][~n]       전역 심볼(함수, struct, 전역 변수 ...)
<container>/<kind>:<name>@<offset>      지역(매개변수, 지역 변수)
<fileId>#macro:<name>[~n]               매크로
<fileId>#keyword:<name>@<line>          셰이더 키워드(켜지면 매크로)
```

**파일 ID**: Unity의 논리 경로, 곧 `#include`에 쓰는 문자열이다. 패키지 파일은 `Packages/<패키지>/...`, 워크스페이스(프로젝트) 파일은 `Assets/...`이다. 에디터 내장 CGIncludes만 Unity가 이름만으로 찾으므로 엔진이 정한 루트 `<BUILTIN>/...`를 쓴다. `fileIdRoot`가 ID의 루트(`Packages/<패키지>`, `Assets`, `<BUILTIN>`)를 준다. 저장소의 패키지 폴더는 ID와 같은 경로이고(`PACKAGE_SOURCE_DIRS`), 내장 CGIncludes만 `Packages/unity-builtin-cgincludes/`에 있다. 엔진이 프로젝트 파일을 읽는 통로는 `project/project-host.ts`의 `ProjectHost`(`fetchSource`, `exists`)이고, 언어 서비스의 호스트가 이것을 넓힌다.

**include 해석**(`include-resolver.ts`): 점수 없이 결정적이다. `Packages/...`와 `Assets/...` 문자열은 그 자체가 파일 ID다. 상대 경로는 포함한 파일의 폴더 기준으로 찾되 그 파일의 루트 밖으로 나가지 않는다(`../../다른 패키지/...`는 찾지 않는다). 못 찾으면 내장 CGIncludes(`<BUILTIN>`)에서 찾는다.

## 2. 번역 단위: Unity Pass

헤더(`.hlsl`, `.cginc`)는 혼자 컴파일되지 않는다. 분석의 단위는 Unity가 컴파일하는 **Pass 하나의 번역 단위**다(`unit/unity-pass-unit.ts`).

- Shader / SubShader / Pass의 `HLSLINCLUDE`가 먼저, 그다음 Pass 프로그램(`HLSLPROGRAM`/`CGPROGRAM`).
- Pass의 LightMode가 `ForwardBase`·`ForwardAdd`·`Deferred`·`ShadowCaster`·`Meta`·`MotionVectors`면(대소문자 무관) Unity처럼 `UNITY_PASS_<대문자 이름>`을 1로 정의한다. `UniversalForward` 같은 URP의 이름에는 없다(Unity 6000.7.1에서 측정).
- 플랫폼·스테이지·타깃·설정 define은 Unity 전처리기가 내는 그대로 넣는다. 값은 Unity에서 잰 표(`unit/unity-defines.generated.ts`, `tools/oracle/`의 DefineProbe → `summarize-define-probe.mjs`로 생성, 손으로 고치지 않는다).
- `UNITY_VERSION`은 프로젝트의 에디터 버전으로 계산한다. 언어 서버는 프로젝트마다 언어 서비스를 하나씩 만들 때 버전을 넘긴다. 사이트와 색인, 프로젝트 버전을 읽지 못한 경우에는 패키지를 가져온 에디터 버전을 쓴다. Pass와 단독 헤더 모두 같은 규칙을 따른다.
- 플랫폼을 주지 않으면 `DEFAULT_UNITY_PLATFORM`(d3d12)이다. 잰 Unity 버전(6000.7)의 Windows 에디터가 새 프로젝트를 그리는 API이고(Unity 6.1부터 Direct3D 12), 그래서 Scene 뷰가 컴파일하는 갈래와 같다. 사이트의 기본 보기와 색인(`tools/build-index.mjs`의 프로필)이 이 플랫폼이다. VS Code 확장은 프로젝트마다 에디터의 API를 읽는다(`VSCODE_EXTENSION.md` §2.4).
- `SHADER_TARGET`은 `#pragma target`에서. `INSTANCING_ON`이나 스테레오 키워드는 Unity처럼 3.5로 올린다.
- 요청한 키워드는 그 단위가 `multi_compile*`/`shader_feature*`로 선언했을 때만 `#define`한다. 아무것도 요청하지 않은 그룹은 `_`가 있으면 꺼짐, 없으면 첫 옵션. 한 그룹에서 둘 이상 요청하면 먼저 적힌 하나만 쓴다(`effectiveKeywords`, Unity가 그린 픽셀로 확인: `pnpm oracle:material-defaults`). `dynamic_branch*`는 `static const int`(합성 파일 `<unity>/DynamicBranchKeywords.hlsl`)로 넣고 `#define`하지 않는다.
- 선언한 키워드마다 `<키워드>_KEYWORD_DECLARED`를 넣는다. 값은 `(1 << 0)`(`KEYWORD_TYPE_FLAG_SPECIALIZED_VARIANTS`)이고 `dynamic_branch*`로 선언한 키워드는 `(1 << 1)`(`KEYWORD_TYPE_FLAG_RUNTIME_BRANCHING`)이다. 같은 키워드에 다른 지시문이 있어도 `dynamic_branch*`가 이기고, 스테이지 접미사가 있어도 모든 스테이지에 들어간다. 다른 지시문의 접미사는 그 스테이지에만 넣는다(Unity 6000.7.1f1로 잰 규칙).

**호스트 브리지**(`unit/host-bridge.ts`): 헤더는 그것을 include하는 Pass 단위 안에서 분석한다. 기본 호스트는 내장 헤더의 분석용 가상 셰이더(`unit/builtin-hosts.ts`)가 먼저, 그다음 Lit의 ForwardLit, 다른 Forward Pass, 가장 작은 단위 순이다. 사용자는 분석기 패널에서 Host `.shader`와 Pass를 바꿀 수 있다([EDITOR.md](EDITOR.md) §5). 고른 셰이더 안의 후보와 자동 Pass도 코어가 정한다(`unit/package-units.ts`): `hostPasses`는 그 셰이더에서 헤더를 include하는 Pass(키워드 없이 전처리만 해서 판단, 목록 라벨은 `passListLabel`), `autoHostPass`는 그중에서 `defaultHost`와 같은 규칙으로 하나를 고른다. 그래서 색인 호스트 셰이더의 자동 Pass는 색인 문맥과 같다. 고른 Pass가 더는 헤더를 include하지 않으면 자동 Pass로 분석한다.

**가정한 include**(`passSegments`의 `assumedInclude`): 헤더를 include하지 않는 Pass도 호스트로 지정할 수 있다(`AnalysisHost.assumed`). Pass 프로그램에서 `#if` 밖에 있는 마지막 include 다음 줄에 그 헤더의 `#include`가 있는 것처럼 단위를 만든다. include가 없으면 프로그램의 처음이다. 그래서 Pass가 읽는 파일의 선언은 보이고, Pass가 그 뒤에 쓴 `#define`은 적용되지 않는다. 분석 캐시의 키에 헤더가 들어가므로 셰이더 자신의 분석과 섞이지 않는다. VS Code의 언어 서버만 쓴다.

**패키지 파일의 단위**(`unit/package-units.ts`): `.shader`는 자기 Pass들, 헤더는 기본 호스트의 Pass, 호스트가 없으면 파일 혼자(`.cginc`는 CGPROGRAM 머리말과 함께). 생성기와 워커와 `check:file-view`가 이 규칙을 함께 써서, 같은 프로파일이면 런타임 뷰와 색인 뷰가 같다.

**워크스페이스 파일**(`unit/workspace-analyzer.ts`): 전처리기는 include를 동기로 읽는데 브라우저에서는 패키지 원문이 네트워크로 온다. 그래서 전처리 → 못 읽은 include 모으기 → 받아 오기를 include 닫힘이 찰 때까지 되풀이한다. `.shader`는 커서가 있는 Pass(없으면 첫 Pass) 하나, `.hlsl`은 플랫폼 define과 함께 혼자 분석한다.

워크스페이스 분석은 include에서 돌아와 조건 스택과 매크로 토큰 대기가 비어 있는 지점의 상태를 보관한다. 다음 편집에서 주입 define, 원본 접두부와 위치, include 해석과 읽은 헤더가 일치하면 이어서 처리한다. 파서는 접두부 안에서만 읽어 끝낸 최상위 선언을 재사용하고, 바인더는 그 선언에 대한 전역 스코프와 미해결 호출을 복원한다. 뒤에서 선언한 함수에 대한 호출은 새 분석에서 다시 결정한다. 전처리 상태는 워크스페이스마다 최근 6개까지 보관한다.

언어 서버는 전처리 중 include에 진입하기 직전 실행을 양보할 수 있다. 매크로 호출의 인자와 토큰 순서는 재개해도 그대로다. 분석 결과·호스트 후보·접두 스냅숏의 캐시는 항목 수와 추정 바이트 상한을 함께 적용한다. 파일 뷰와 의존 경로가 필요한 진단은 캐시에서 밀려난 Pass도 같은 분석 결과로 읽는다.

프로젝트 매크로 선언 수집도 `profile/macro-declarations.ts`의 같은 순회를 쓴다. 웹 색인 생성기는 동기로 끝까지 실행하고 서버 작업 스레드는 파일 묶음 사이에 검색 요청을 처리하거나 취소를 확인한다. 조건에서 사용한 이름은 모든 파일을 읽은 뒤 선언과 대조하므로 다른 묶음에 있는 선언도 남는다. 서버의 Pass 순회와 정적 include 수집도 파일 묶음 사이에 실행을 양보한다.

비활성 줄의 완성·호버·시그니처는 조건 사슬에 나온 선언 키워드와, 조건이 검사하는 매크로의 `#define`을 정하는 키워드를 하나씩, 이어서 둘씩 추가해(순서는 [VSCODE_EXTENSION.md](VSCODE_EXTENSION.md) §4.8) 같은 Pass의 전처리 결과를 확인한다. 이미 선택된 그룹 옵션을 지키고, 실제로 줄이 켜진 조합만 질의에 사용한다. 그런 키워드가 없으면(셰이더 없이 읽는 헤더에는 키워드 선언이 없다) 조건이 검사하는 이름에 값을 주어 같은 방법으로 확인하고, 줄이 켜진 값으로 답한다(`cursorUnit`). 이름만 맞춰 보는 추측이 아니라 그 값으로 전처리하고 바인딩한 결과다. 진단과 파일 뷰는 현재 분석 프로필을 따른다. 웹 워커에서 받은 호버와 VS Code 호버는 임시로 더한 키워드를 `+`로, 값을 준 이름을 `이름 = 값`으로 표시한다.

`#if`·`#ifdef`·`#ifndef`·`#elif`가 검사하지만 지금 정의되지 않은 매크로의 호버는 그 `#define`과 감싼 조건을 소스 발췌로 보이고, 정의 이동은 그 `#define`으로 간다. 단위의 파일에서 먼저 찾고, 없으면 단위가 건너뛴 include가 이끄는 파일을 가까운 것부터 64개까지 읽어 찾는다. 그 include를 감싼 조건도 함께 보인다.

HLSL 내장 함수와 텍스처·버퍼·`RayQuery`의 메서드를 부른 자리의 호버(`services/builtin-hover.ts`)는 맞는 오버로드의 시그니처를 보인다. `T`, `floatN` 같은 표기는 바인더가 구한 결과와 인자의 타입으로 바꾸고, 꺼진 줄처럼 타입을 모르는 곳에서는 표기를 그대로 둔다. 설명은 `libs/engine/data/builtin-descriptions.json`(이름 → 영어 문장)에, Microsoft 문서 주소는 `types/builtin-docs.ts`에 있다. 번역은 심볼 설명과 같은 방식으로 `builtin-descriptions.<언어>.json`에 두고(SYMBOLS_AND_SEO.md §2) 지금은 한국어가 모두 있다. 엔진은 영어 문장과 그 이름(`describedAs`)을 답하고, 보이는 쪽이 화면 언어의 번역으로 바꾼다. 사이트에서는 `bootstrap/name-descriptions.ts`가 그렇게 하고, Unity 심볼의 설명도 붙인다. 호버와 시그니처 도움말이 같이 쓴다. 설명 파일은 처음 필요할 때 받는다. 설명은 직접 쓴 문장이고 문서에서 옮기지 않는다. 시험이 모든 내장 함수와 메서드에 시그니처와 설명이 있는지 확인한다. 언어 자체의 낱말인 `#pragma` 지시문, 시맨틱, HLSL 특성, 속성 드로어, ShaderLab의 명령·태그·상태 값의 호버는 `language-service/language-hover.ts`가 만들고, 설명은 같은 파일에 종류를 앞에 붙인 이름(`#pragma multi_compile`, `semantic SV_Target`, `tag Queue`)으로 둔다. 시험이 언어 목록(`unity-language-catalog.json`)의 낱말마다 설명이 있는지 확인한다. 소수만 다루는 함수(`sin`, `pow`, `atan2` 등)는 정수 인자를 `float`로 바꿔 계산하므로 결과 타입도 `float`다.

매크로 호버의 전개 결과(`language-service/macro-expansion.ts`)는 그 호출이 단위에 남긴 토큰을 문장마다 한 줄로 쓴 것이다. `#define`에 적힌 본문과 같으면 보이지 않는다. 다른 매크로의 인자 안에 있는 호출은 바깥 매크로의 결과에서만 보인다. 꺼진 이름의 완성(`language-service/skipped-names.ts`)은 파서가 보지 않는 갈래를 원문 토큰으로 훑어 찾는다.

**파일 전체가 한 프로그램인 파일**(`unit/file-unit.ts`, 파일의 종류는 `unit/file-kind.ts`): `.compute`, `.raytrace`, `.urtshader`에는 Pass가 없다. `preprocessFile`이 어떤 파일이든 Unity가 컴파일하는 단위로 읽는 한 입구다. 헤더만 읽을 때는 `standaloneSegments`, 이 파일들은 Pass와 같은 경로(`preprocessUnityProgramSteps`)에서 자기 단계의 매크로로 읽는다. 이 단계의 매크로가 Pass와 다른 점은 `unity-defines.generated.ts`의 `wholeFilePrograms`에 있고, 키워드는 `multi_compile`과 `dynamic_branch`(`_local` 포함)만 선언한다. 읽은 단위가 무엇인지는 `AnalyzedUnit.program`(파일, Pass, 단계, 커널)에 있다. 헤더 하나만 읽은 단위는 null이다.

**커널**(`unit/kernels.ts`): Unity는 컴퓨트 셰이더를 커널마다 따로 컴파일하고, `#pragma kernel K X=7`의 매크로는 그 커널에만 있다. 그래서 커널을 Pass처럼 고른다. 고르지 않으면 첫 커널이다. 매크로가 같은 커널들은 결과도 같으므로 단위 하나를 함께 쓴다. 색인은 매크로가 다른 묶음마다 단위 하나를 두고, 저장할 때의 검사는 보이지 않는 묶음도 읽는다.

워크스페이스의 `.urtshader`는 Unity Core의 컴퓨트 또는 하드웨어 임포터와 같은 순서로 분석한다. 백엔드 define과 raygen include를 원본 앞뒤의 별도 소스 구간으로 보관한다. 백엔드별로 캐시와 의존성을 구분하고 원본 위치를 유지한다. 웹 워크스페이스는 컴퓨트 백엔드를 사용한다. VS Code의 `.raytrace`는 원본 그대로의 별도 DXR 프로그램이며, 두 하드웨어 형식에 같은 DXR 함수·타입 모델을 쓴다.

**언어 서비스**(`language-service/language-service.ts` `LanguageService`): 편집기 쪽이 부르는 한 입구다. 사이트의 분석 워커는 메시지를 이 호출로 바꾸는 어댑터이고, VS Code 언어 서버도 같은 서비스를 부른다. 편집 가능한 파일은 문서(`setDocument(fileId, text, version)`)이고, 나머지는 패키지 파일이라 색인 unit의 문맥(`package-units.ts`)에서 분석한다. 패키지 원문, 파일 존재, 색인 문맥, 매크로 선언 표는 호스트(`LanguageServiceHost`)가 준다. 열린 문서는 편집기 버퍼가 우선이다. 닫으면(`removeDocument`) 다음 분석부터 호스트의 원문을 읽는다.

**분석 캐시**(`unit/package-units.ts`): 문서와 패키지 파일에 같은 규칙을 쓴다. 파일 ID, Pass, 정렬한 키워드가 같은 요청은 진행 중인 분석도 공유한다. 분석 결과는 기본 64개까지 두고 오래 쓰지 않은 것부터 뺀다. 헤더 호스트를 고르는 Pass별 include 목록은 키워드 없이 별도로 저장한다.

- `setDocument`, `removeDocument`, `hostFileChanged`는 바뀐 경로를 루트로 쓰거나 include 후보로 확인한 항목만 무효화한다. 찾지 못한 상대 경로에 파일이 생겨 내장 헤더보다 먼저 선택되는 경우도 포함한다.
- 원문 읽기가 끝나기 전에 편집하거나 디스크 파일이 바뀌면 이전 읽기가 새 원문을 덮어쓰지 않는다. 실패한 요청은 다음에 다시 시도한다.
- 문서를 닫거나 편집 후 파일 뷰를 만들면 열린 문서와 캐시의 의존 경로에서 벗어난 원문을 정리한다. 매번 편집 직후에 지우면 계속 쓰는 헤더까지 다시 읽어야 한다.

질의: 정의, 선언, 참조(답한 단위가 읽은 파일 목록과 함께), hover, 시그니처 도움말, 자동 완성, 아웃라인, 파일 뷰(문서는 진단 포함), 키워드 문맥, 파일의 조건이 검사하는 키워드 아닌 이름(`conditionNames`), 분석 호스트, 단위가 읽은 파일과 찾지 못한 include와 주입 매크로(`unitFiles`). 선언(`declarations`)은 정의와 달리 그 이름의 선언을 모두 준다: 단위가 읽은 파일의 `#define` 줄 전부(프로필이 건너뛰는 갈래는 파싱하지 않으므로 글자로 찾는다)와 같은 이름·같은 소속의 함수 전부(오버로드와 프로토타입). 그 밖의 이름은 정의와 같다. 아웃라인의 SubShader·Pass 행은 블록이 끝나는 곳(`end`, 닫는 `}` 바로 뒤)을 함께 줘서 편집기가 선언을 그 블록 아래로 중첩할 수 있다. 색인의 `structure` 행에는 넣지 않는다.

**이름의 위치**(`services/services.ts` `nameLocation`): 매크로가 만든 선언에는 위치가 둘이다. 이름이 쓰인 곳(매크로 본문이나 인자에 쓴 철자)과 선언이 파일에 놓인 곳(매크로를 펼친 곳, 바인더 `location`)이다. 이름을 가리키는 답(정의, 선언, 참조, hover의 위치, 오버로드 후보 진단의 관련 위치)은 이름이 쓰인 곳이다. 커서가 이름을 찾는 곳, 강조가 칠하는 곳과 같다. 그래서 `TEMPLATE_SWAP` 본문의 매개변수는 본문 안의 선언으로, `UNITY_VERTEX_INPUT_INSTANCE_ID`가 만든 `instanceID`는 매크로 본문으로 간다. 펼친 곳에는 그 이름이 쓰여 있지 않을 수 있다. 철자가 단위의 파일 밖(주입 매크로의 값)이면 펼친 곳이다. 구조를 말하는 답(아웃라인, 심볼 ID, 진단 위치, 스코프, 선언 위 주석)은 펼친 곳이다. 색인은 심볼 행에 이름 위치를 함께 싣는다(§4).

문서인 헤더(`.shader`가 아닌 것)도 프로필의 `host`가 셰이더를 가리키면 그 셰이더의 Pass 안에서 분석한다. Pass를 적지 않았으면 그 셰이더의 자동 Pass다. 그 Pass가 헤더를 include하지 않으면 헤더 혼자 분석한다. 호스트 셰이더도 문서면 그 셰이더 자신의 Pass 분석을 함께 쓴다. 색인이 없는 편집기는 `autoHost(fileId, shaders)`로 호스트를 고른다: 주어진 셰이더들의 Pass 가운데 헤더를 include하는 것(키워드 없이 읽은 include)에서 색인과 같은 규칙(`autoHostAmong`, `host-bridge.ts` `defaultHost`)으로 하나. 이 include 목록에도 같은 무효화 규칙을 적용한다. 사이트는 문서 헤더에 호스트를 주지 않는다(`profile.ts`).

**자동 완성**(`language-service/completion.ts`): 줄 텍스트가 아니라 쓰는 중인 단어 앞의 유닛 토큰으로 문맥을 정한다. 그 사이의 주석은 공백으로 본다. `.` 뒤는 바인더가 정한 앞 객체의 타입(`memberObjects`)의 멤버라서 `a.b.`, `arr[i].`, `GetMainLight().`가 같은 길로 간다(상속받은 것까지 바인더가 모아 둔 `structs`의 필드·메서드, 스위즐, 행렬 원소, 그 객체 타입에 있는 메서드만). 타입 자리(수식어 뒤, 파일 스코프 함수 선언의 매개변수 목록, 템플릿 인자)는 타입 이름과 더 쓸 수 있는 수식어만: builtin, 보이는 구조체·typedef, 타입을 가리키는 매크로(`real3`). 타입 뒤의 선언 이름 자리는 비운다. 파일 스코프와 구조체의 선언 시작은 타입·매크로·수식어·선언 키워드, 그 밖은 그 위치에서 보이는 심볼(스코프 트리라서 다른 함수의 지역 변수는 없다)·타입·매크로·intrinsic·키워드다. 쓴 글자는 그 글자를 차례로 담은 라벨만 남기고(대소문자 무시) 순위는 편집기가 매긴다. `sortText`는 지역 변수·매개변수·멤버, 전역, 함수, 사용자 타입, 타입 매크로, builtin 타입, 매크로, intrinsic, 키워드 순이다. 비활성 `#if` 구간처럼 토큰이 없는 자리는 식 문맥으로 본다. 수식어는 `hlsl/modifiers.ts`의 표 하나가 정한다: 어떤 말이 있는지(파서), 어디서 쓸 수 없고 무엇끼리 함께 못 쓰는지(`modifier-rules.ts`), 어디서 권하는지(완성). 완성은 필드와 매개변수에서만 보간 수식어(`linear`, `noperspective`, `centroid`, `sample`, `nointerpolation`)를 권하고, 이미 쓴 것과 함께 쓸 수 없는 것은 뺀다. 권하는 것을 두 컴파일러가 모두 받는지는 `completion.test.ts`가 `hlsl-rules.unity.json`과 비교한다.

시맨틱 후보는 HLSL 파서가 기록한 선언의 콜론과 현재 줄을 대조하며, 진입점 pragma가 알려 주는 스테이지의 후보를 우선한다. 전처리 지시문의 이름·인자는 줄의 문법과 단위의 pragma·함수 선언을 이용한다. include 경로는 호스트의 현재 폴더 자식과 미저장 문서를 합치고 실제 include 해석기로 파일을 확인한다. ShaderLab은 CST 토큰으로 커서가 속한 블록과 인자 자리를 찾으므로 Pass를 분석할 수 없는 상태에서도 답한다. 각 문맥이 지정한 교체 범위와 스니펫은 언어 서버와 웹 워커가 공통으로 전달한다.

ShaderLab 속성 참조 완성은 CST에 기록된 명령과 인자 범위를 블록별 명령 메타데이터와 대조한다. 예를 들어 `Stencil` 블록의 `Pass`는 첫 인자에 속성 참조를 받는다. `Blend`는 선택적 렌더 타깃 번호와 쉼표를 구분해 블렌드 계수가 올 자리를 찾는다. 그 위치에서 `[`를 입력하면 현재 파일의 `Properties` 이름을 제안하고 대괄호 안의 이름만 교체한다.

**전처리 결과**(`language-service/preprocessed.ts`): 한 줄을 컴파일하는 프로그램의 토큰을 원문의 줄과 들여쓰기에 맞춰 글로 쓴다. 지시문·주석·꺼진 코드는 없고 매크로는 전개돼 있다. 같은 파일에서 8줄까지의 빈 자리는 빈 줄로, 그보다 멀거나 파일이 바뀌면 `#line`으로 적는다. 붙으면 다른 토큰이 되는 자리에는 공백을 넣는다. 줄마다 나온 원문 자리(매크로는 부른 줄)를 함께 돌려주고, 원문의 줄마다 처음 나온 결과 줄을 알려 준다. 여러 줄에 걸친 매크로 호출의 인자는 부른 줄의 결과로, `#define` 줄은 처음 쓰인 자리로 간다. `format`을 주면 매크로가 이어 쓴 문장을 한 줄씩 나누고(한 문장짜리 본문은 둔다), 포매터로 정리하고, 중괄호 옆의 빈 줄을 뺀다. 원문 자리는 줄을 따라간다.

**포매터**(`language-service/format.ts`, `indentation.ts`): 공백만 고치는 편집을 돌려준다. 지원 범위는 들여쓰기, 줄 끝 공백, 이어진 빈 줄(`maxEmptyLines`줄까지 남긴다), 파일 끝 줄바꿈과, HLSL에서 `if (` 등의 괄호 앞·쉼표 뒤·대입·비교·논리·산술 연산자 둘레의 빠진 공백이다. 있는 공백은 맞춘 줄일 수 있어 그대로 둔다. 줄을 나누거나 합치지 않고, 중괄호 위치, `<` `>` 둘레, 지시문의 글, 주석 안은 고치지 않는다.

- 들여쓰기는 전개하지 않은 토큰의 괄호 깊이로 정한다. 문장의 둘째 줄부터, 여러 줄 주석과 `\` 매크로의 본문은 첫 줄이 움직인 만큼만 움직인다. HLSL 블록은 `HLSLPROGRAM`과 같은 깊이에서 시작한다.
- 사람마다 다르게 쓰는 자리는 그 파일의 첫 줄을 따른다: `#if` 안의 코드를 한 칸 들일지, `CBUFFER_START`·네임스페이스 안을 들일지, `case`의 자리. 왼쪽 끝의 지시문은 그대로 두고, 나머지 지시문은 둘레의 코드와 함께 움직인다.
- `#if` 갈래마다 따로 센다. 갈래들이 서로 다른 괄호를 열어 두면 그 `#if`부터 깊이를 다시 알 때까지의 줄은 들여쓰기를 고치지 않는다. 괄호의 짝이 맞지 않는 HLSL 블록도 그렇다.
- 돌려주기 전에 고친 글을 다시 토큰으로 나눠 비교하고, 다르면 아무것도 고치지 않는다(`null`). 검사는 `Packages/`의 모든 셰이더를 두 번 포맷해 코드가 같고 두 번째에 바뀌는 것이 없는지 본다.

**규칙 모듈의 경계**(`check/`): 규칙은 보는 범위에 따라 두 무리이고, 둘이 함께 묻는 사실은 규칙이 없는 모듈에 있다.

| 무리 | 모듈 |
|---|---|
| 적힌 코드의 규칙. `checker.ts`가 파일의 선언·문장·식을 돌며 부른다 | `value-rules.ts`(변환과 연산), `target-rules.ts`(쓸 수 있는 곳), `call-rules.ts`(내장 함수와 메서드의 인자), `declaration-rules.ts`(배열·구조체·매개변수), `scope-rules.ts`(겹치는 이름과 보이지 않는 이름), `modifier-rules.ts`, `type-rules.ts`(`<...>` 안), `register-rules.ts`, `member-rules.ts`, `attribute-rules.ts` |
| 실행되는 코드의 규칙. `program-rules.ts`가 진입 함수마다 부른다 | `entry-rules.ts`(커널과 레이 트레이싱 함수의 선언), `primitive-rules.ts`(지오메트리·헐·도메인), `semantic-rules.ts`, `interpolation-rules.ts`(위치의 보간), `resource-rules.ts`, `fragment-rules.ts`(`discard`, `clip`, 미분과 샘플), `stage-rules.ts`(단계와 그 단계에만 있는 함수의 표) |
| 규칙이 묻는 사실 | `entries.ts`(Unity가 단계로 컴파일하는 함수와 그 속성), `calls.ts`(호출이 받는 시그니처와 식이 쓰는 대상 `writesOf`), `live-code.ts`(확실히 실행되는 코드), `data-flow.ts`(값이 출력에 닿는지), `finding.ts`(발견의 모양과 자리) |

상수여야 하는 값은 `declaration-rules.ts`의 `constant` 하나가 보고하고 다른 규칙은 그것을 받아 쓴다. 어떤 식이 무엇에 쓰는지(`=`, `+=`, `++`, `out` 인자)도 `writesOf`에만 있다.

**HLSL 규칙의 정답**(`libs/engine/tests/hlsl-rules.unity.json`): 작은 코드 약 10600개를 Unity의 FXC(D3D11)와 DXC(D3D12)로 컴파일한 결과다(`tools/oracle/hlsl-rules-oracle.mjs`, 코드는 `hlsl-rules/cases.mjs`). 한 코드씩 적은 것(`cases`) 말고도, 시맨틱·레지스터·수식어·원소 타입을 단계나 자리와 짝지어 모두 재는 표(`sweeps`, 코드는 `hlsl-rules/sweeps.mjs`)가 있다. `hlsl-rules.test.ts`가 진단과 견준다. 한 컴파일러라도 받는 코드에는 오류를 내지 않는다. 둘 다 거절하지만 아직 찾지 못하는 것은 테스트의 `GAPS`와 `SWEEP_GAPS`에 이유와 함께 있고, 목록이 실제와 다르면 테스트가 실패한다.

**DXC만 아는 내장 함수**: 이름은 Unity의 `Editor/Data/Tools/dxcompiler.dll`에 든 글에서 뽑아 인자 수를 바꿔 가며 하나씩 컴파일해 찾았고, 시그니처는 인자 타입을 바꿔 가며 쟀다. 그 결과를 지키는 코드가 `hlsl-rules/cases.mjs`의 `dxc*`다. Unity의 pragma로 닿지 않는 셰이더 모델(6.8 이상)의 것(`Barrier`, `DebugBreak`, `GetGroupWaveIndex`)과 Unity에 없는 스테이지의 것(`DispatchMesh`, `SetMeshOutputCounts`)은 넣지 않았다. 완성에 나오면 쓸 수 없는 것을 권하게 된다. `int8_t4_packed`·`uint8_t4_packed`는 uint와 자유롭게 오가므로 uint의 다른 이름으로 본다.

**Pass가 없는 프로그램의 정답**(`libs/engine/tests/programs.unity.json`): 컴퓨트와 레이 트레이싱 셰이더에 Unity가 정의하는 매크로, `#pragma kernel` 줄이 만드는 값, 작은 셰이더를 두 컴파일러가 받는지다(`tools/oracle/programs-oracle.mjs`). 레이 트레이싱은 DXC만 컴파일한다. `programs.test.ts`가 위와 같은 규칙으로 견준다.

**진단**(`language-service/diagnostics.ts`): 한 파일의 진단을 단위들의 결과에서 모은다(`.shader`의 여러 Pass가 함께 컴파일하는 코드는 한 번). 코드: `HLSL_UNKNOWN_TYPE`·`HLSL_NOT_A_VALUE`·`HLSL_NO_CONVERSION`(대입·초기화·반환·캐스트)·`HLSL_CONSTRUCTOR_ARITY`·`HLSL_INITIALIZER`(`{}`의 성분 수)·`HLSL_OPERAND`(연산자·조건·인덱스의 타입)·`HLSL_RETURN`·`HLSL_NOT_ASSIGNABLE`·`HLSL_NO_OVERLOAD`·`HLSL_SWIZZLE_RANGE`·`HLSL_UNKNOWN_MEMBER`·`HLSL_CSHARP_HABIT`·`HLSL_ENTRY_NOT_FOUND`·`HLSL_NO_RETURN`·`HLSL_REDEFINITION`(이름, `case`)·`HLSL_OUT_OF_SCOPE`·`HLSL_DECLARATION`·`HLSL_NOT_CONSTANT`(배열 크기, `case`)·`HLSL_INDEX_RANGE`·`HLSL_JUMP`(`break`, `continue`)·`HLSL_RECURSION`·`HLSL_NO_BODY`·`HLSL_STAGE`·`HLSL_SEMANTIC`·`HLSL_INTERPOLATION`·`HLSL_ENTRY`·`HLSL_REGISTER`(`register`, `packoffset`)·`HLSL_ATTRIBUTE`(`[unroll]` 등)·`HLSL_MEMBER`(구조체의 `static`과 메서드)·`HLSL_ATOMIC`(`Interlocked`)·`HLSL_OFFSET`·`HLSL_SAMPLE`(정수 텍스처)·`HLSL_COUNTER`·`HLSL_GROUP_SHARED`(error), `HLSL_HEADER_NEEDS`(타입이면 error, 다른 이름이면 warning), `HLSL_IMPLICIT_TRUNCATION`·`HLSL_UNRESOLVED`·`HLSL_UNUSED_LOCAL`(warning), `HLSL_PARSE`(아래), 전처리기 문제는 `PP_DIRECTIVE`. 바인더의 `issues`·규칙 검사·해석 못 한 이름·파스 오류에서 만들고, 이미 설명한 토큰의 파스 오류는 빼서 한 실수에 진단 하나가 되게 한다. 진단은 관련 위치(`related`, 오버로드 후보. 폐기된 것은 뒤에 놓는다)와 수정(`fixes`, 문서 안의 텍스트 편집)을 가질 수 있다: 비슷한 이름(`similar-names.ts`), 빠진 성분 `, 0`, 잘림을 드러내는 스위즐(`.xyz`, 연산 결과면 괄호를 먼저), C# 습관. C# 습관 표(`csharp-habits.ts`)는 Unity C# 타입(`Vector3` → `float3`, `Color` → `half4` ...)과 멤버(`Mathf.Lerp` → `lerp`, `Vector3.Dot` → `dot`, `Time.time` → `_Time.y` ...)의 HLSL 표기다. 수정은 전개되지 않은, 이 파일의 토큰에만 낸다. 매크로 인자에 적은 모르는 이름은 진단이 매크로 이름에 붙지만 수정은 인자를 고친다.

GLSL과 옛 Cg의 이름은 이름표(`dialect-names.ts`)에서 먼저 찾고, 표에 있으면 비슷한 이름은 찾지 않는다: `mix` → `lerp`, `vec3` → `float3`, `fixed4` → `half4`. 뜻이 같은 것만 권한다. `mod`(음수에서 `fmod`와 다르다)와 `mat4`(열 순서로 쓴다)는 표에 있지만 권하는 것이 없다. 선언된 이름은 진단 자체가 없으므로 Built-in 셰이더의 `fixed4`에는 해당하지 않는다. Built-in 함수 셋(`UnityObjectToClipPos`, `UnityObjectToWorldNormal`, `UnityObjectToWorldDir`)은 같은 값을 내는 Core 패키지의 함수가 그 프로그램에 있을 때만 바꾸는 편집을 주고, 인자가 성분 넷인 변수나 멤버면 `.xyz`도 붙인다.

비슷한 이름은 편집 거리(글자 하나를 넣기, 빼기, 바꾸기, 이웃한 둘을 맞바꾸기)로 찾아 가장 가까운 것만 3개까지 준다. 모르는 이름의 후보는 그 자리에서 보이는 지역 변수, 이 파일의 전역, include한 이름, 매크로 순이다. 호출이면 함수와 내장 함수만, 아니면 값만 본다. 다섯 글자까지는 거리 1, 두 글자까지는 대소문자만 허용한다. 모르는 이름이 한 단위에 20개를 넘으면 오타가 아니라 빠진 include이므로 더 찾지 않는다. ShaderLab의 모르는 명령, 값, 속성 타입은 파서가 그 자리에 올 수 있는 말(`ShaderLabError.allowed`)을 오류에 함께 적고, 그중 비슷한 것을 준다.

- `HLSL_ENTRY_NOT_FOUND`: `#pragma vertex X`나 `#pragma kernel X`가 적은 함수가 그 프로그램에 없다. 확실할 때만 낸다. 찾지 못한 include가 있거나, X가 꺼진 분기나 매크로 본문처럼 이 프로그램이 읽은 파일 어딘가에 적혀 있으면 내지 않는다. 다른 Pass의 줄에만 있으면 낸다. 헤더에 적힌 진입 pragma는 보지 않는다. 비슷한 이름의 함수가 있으면 고치는 편집을 준다.
- `HLSL_UNKNOWN_MEMBER`: 구조체에 없는 필드를 읽거나 쓴다. 필드가 구조체의 꺼진 분기나, 구조체가 쓰는 매크로의 다른 `#define`에 있으면 지금 비활성인 코드에만 선언되어 있다고 말하고, 분기면 그 자리를 관련 위치로 준다. 아니면 그 구조체의 비슷한 필드로 고치는 편집을 주고, 비슷한 것이 없으면 구조체의 선언을 관련 위치로 준다. 찾지 못한 include가 있거나, 구조체 안에 파스 오류가 있거나, 읽은 필드가 하나도 없거나, 이름 없는 구조체면 내지 않는다.
- `HLSL_NO_RETURN`(error): 진입 함수에서 닿는 함수에 `return`이 하나도 없다. 2026-12-30에 Unity 6000.7의 D3D11과 D3D12로 쟀다. FXC는 부르는 곳이 없는 함수와 반복문 안에서만 돌려주는 함수를 통과시키고, DXC는 둘 다 오류로 끝낸다. 그래서 두 컴파일러가 모두 거절하는 경우만 낸다. 한 갈래에서만 돌려주는 함수는 둘 다 거절하지만 실행 흐름을 따지지 않으므로 내지 않는다. 함수에 모르는 이름, 파스 오류, 꺼진 분기의 `return`이 있거나 찾지 못한 include가 있으면 내지 않는다.
- **프로그램 전체를 알아야 하는 진단**: `.shader`의 Pass나 파일 전체가 한 프로그램인 파일이고 include를 모두 찾았을 때만 오류다. 헤더 하나만 읽을 때는 앞에 무엇이 선언되는지 모른다. 그런 단위에서 `HLSL_PARSE`는 warning이고, 파일 범위의 `HLSL_REDEFINITION`·`HLSL_OUT_OF_SCOPE`와 실행되는 코드의 진단은 내지 않는다.
- **실행되는 코드의 진단**(`program-rules.ts`): FXC는 실행되지 않는 코드를 지운 뒤 검사하고 DXC는 적힌 대로 검사한다. 그래서 `live-code.ts`가 진입 함수에서 시작해 확실히 실행되는 문장과 식만 걷고, 규칙은 거기서만 본다. 조건이 상수면 그 갈래만 걷는다. 조건이 유니폼이나 진입 함수의 입력에 달려 있으면 두 갈래를 다 걷는다. 어느 쪽인지 모르면 걷지 않는다. 호출은 인자가 입력에 달려 있는지를 나누어 따라간다.
- `HLSL_STAGE`: 정점·지오메트리·헐·도메인 함수, 커널, `raygeneration`과 `miss` 함수에서 실행되는 `discard`, `clip`, `ddx`, `Sample` 같은 것. 값을 내는 함수는 그 값이 출력이나 쓰기 버퍼에 닿을 때만 낸다(`data-flow.ts`). 커널의 `ddx`는 인자가 스레드마다 다를 때만 낸다. 같은 값의 미분은 FXC가 0으로 계산한다. 컴파일러가 쓰지 않는 값과 함께 지우기 때문이다. 변수에 다시 쓰거나 배열 원소에 넣는 등 확실하지 않으면 내지 않는다. 엔진은 Pass를 프래그먼트 단계로 읽으므로, `SHADER_STAGE_`를 검사하는 파일의 코드는 다른 단계의 진입 함수에서 보지 않는다. 배리어와 레이 트레이싱 함수가 어느 단계에서 되는지는 `stage-rules.ts`의 표 하나에 있다.
- `HLSL_SEMANTIC`(`semantic-rules.ts`): 진입 함수가 받고 내는 값을 구조체 안까지 모아 본다. 시맨틱이 없는 값, 그 단계에 없는 시맨틱, 맞지 않는 타입, 두 출력이 같은 시맨틱을 쓰는 것, `SV_Position`이나 `SV_Depth`의 일부를 쓰지 않는 것이다. 정점 입력의 이름은 HLSL이 아니라 Unity가 정한 메시 스트림이다. 필드가 다른 파일에 있으면 그 구조체를 쓰는 매개변수나 함수에 표시한다. 단계마다 다르게 읽히는 파일(`SHADER_STAGE_`를 검사하는 파일)에 필드가 있는 구조체는 프래그먼트가 아닌 단계에서 판단하지 않는다. HDRP의 `VertMesh.hlsl`이 그렇다.
- `HLSL_INTERPOLATION`(`interpolation-rules.ts`): `SV_DepthLessEqual`이나 `SV_DepthGreaterEqual`로 깊이를 쓰는 프래그먼트 함수의 `SV_Position`에 `centroid`나 `sample`이 없거나, `SV_Position`이 `nointerpolation`이다. 한정자는 필드와 그것을 감싼 필드, 매개변수의 것을 합친다. 위치가 출력에 닿으면 두 컴파일러가 거절하므로 error다. 아무도 읽지 않으면 FXC는 입력을 지우고 받아 주지만 DXC는 거절하므로 warning이다. `SV_SampleIndex`나 `sample`인 다른 입력이 있으면 샘플마다 실행되므로 내지 않는다. 위치가 출력에 닿는지는 `data-flow.ts`가 구조체의 필드 단위로 복사, 호출, 반환을 따라가 답한다. 수정은 없는 한정자를 위치의 선언에 더한다. 구조체가 다른 파일에 있으면 수정이 없다. 매개변수에 붙이면 다른 필드의 보간까지 바뀐다.
- `HLSL_HEADER_NEEDS`(`undeclared-names.ts`): include한 헤더가 앞에 선언되지 않은 이름을 쓴다. 헤더 안이 아니라 이 파일의 `#include` 줄에 알린다. 헤더는 그 자체로 맞고, 먼저 있어야 할 것은 이 파일이 적기 때문이다. include마다 첫 이름 하나만, 타입을 먼저 알리고 헤더의 자리를 관련 위치로 준다. 프로그램을 다 알 때만 낸다. 2026-12-31에 URP, Core, HDRP의 셰이더와 컴퓨트, 레이 트레이싱 파일을 기본 키워드로 읽어 하나도 나오지 않는 것을 확인했다.
- **선언의 규칙**은 실행되지 않는 코드에도 낸다. 두 컴파일러가 그렇게 하기 때문이다. 수식어가 올 수 있는 자리와 짝(`modifier-rules.ts`), `<...>` 안의 타입(`type-rules.ts`), 레지스터(`register-rules.ts`), 구조체 멤버(`member-rules.ts`)가 각각 표나 규칙을 한 곳에 가진다.
- `HLSL_ENTRY`(`entry-rules.ts`): 커널과 레이 트레이싱 함수의 선언. 커널은 `[numthreads]`의 값과 범위, 입력의 시맨틱과 타입, 출력과 반환값이 없는지를 본다. 레이 트레이싱 함수는 `[shader("...")]`가 정하는 매개변수의 수와 `inout`, 반환값이 없는지를 본다. 지오메트리·헐·도메인 함수의 속성, 프리미티브, 테셀레이션 인자 수는 `primitive-rules.ts`에 있다.
- `HLSL_UNUSED_LOCAL`(`unused-locals.ts`): 선언한 뒤 읽지도 쓰지도 않는 지역 변수. 파일을 보여 주는 모든 단위에서 쓰지 않을 때만 낸다. 그 함수의 꺼진 분기, 버려진 매크로 인자, 함수가 쓰는 매크로의 본문에 같은 이름이 있거나 함수에 파스 오류가 있으면 내지 않는다. 매개변수와 값만 쓰고 읽지 않는 변수는 보지 않는다. 저장할 때 다른 키워드로 하는 검사에는 없다. 지우는 편집은 초깃값이 읽기만 할 때 준다. 대입이나 `++`, `out` 인자가 있는 내장 함수, 셰이더가 선언한 함수의 호출이 있으면 주지 않는다. 선언이 `if`나 `for`의 전부이거나, 문장 안에 지시문이 있거나, 파일을 컴파일하는 단위마다 지울 범위가 다를 때도 주지 않는다.

**Properties와 HLSL**(`shaderlab/material-properties.ts`, `language-service/shader-properties.ts`): 속성과 같은 이름의 전역 변수(`static`·`groupshared` 제외)를 짝으로 본다. 규칙은 Unity 6000.7.1f1, URP 17.7.0, D3D11에서 잰 결과다(`libs/engine/tests/shader-properties.unity.json`).

- 이동: Properties의 이름 → 모든 Pass의 HLSL 선언, HLSL 선언 → Properties, `Cull [_Cull]` 같은 참조 → Properties. HLSL에서 쓴 자리는 HLSL 선언으로 간다. 호버는 반대편 선언을 함께 준다(`linked`).
- `SL_PROPERTY_TYPE`(warning): 변수가 속성 값을 받지 못한다. Float·Range·Int·Integer는 스칼라만, Color·Vector는 벡터만 받고 나머지는 0을 읽는다. 성분 수와 int·half 차이는 상관없다. 텍스처의 종류가 다르거나 숫자 속성을 텍스처로 읽으면 회색이 나온다.
- `SL_MISSING_ST`(error): 텍스처 속성의 `_X_ST`를 쓰는데 선언이 없다. Unity도 오류로 끝난다.
- `SL_MISSING_VARIABLE`(error): HLSL이 속성의 이름(텍스처면 `sampler_X`도)을 쓰는데 선언이 없다. 쓰지 않는 함수에서 읽어도 Unity는 오류로 끝난다. 수정은 속성의 타입에 맞는 선언을 넣는다. 값은 `UnityPerMaterial`의 끝에, 텍스처는 그 앞에 쓰고, `tex2D`로 읽으면 `sampler2D`로 선언한다. 버퍼가 이 파일의 쓰는 자리 위에 없으면 수정이 없다. 찾지 못한 include나 파스 오류가 있으면 `HLSL_UNRESOLVED`로 둔다.
- `SL_SRP_BATCHER`(info): SRP Batcher가 그리지 못한다. 렌더 파이프라인 패키지를 include하는 Pass만 본다. 진입 함수에서 닿는 코드가 읽는 이름만 따진다: `UnityPerMaterial` 밖의 머티리얼 값, 버퍼 안에 있지만 Properties에 없는 이름, 같은 SubShader의 Pass마다 크기(16바이트 단위)나 자리가 다른 버퍼. 멤버의 순서만 다르거나 half와 float가 섞인 것은 Unity도 받아들인다. 그림은 그대로이고 묶어 그리기만 안 되므로 심각도는 정보다.
- `SL_TOGGLE_KEYWORD`(warning): `[Toggle]`·`[KeywordEnum]`이 켜는 키워드를 어느 Pass도 선언하지 않는다. HLSL이나 렌더 상태가 그 숫자를 읽으면, `UsePass`가 있거나 include를 다 찾지 못했으면 말하지 않는다.
- 보지 않는 것: 지금 키워드로 꺼진 코드의 버퍼 멤버(저장할 때의 변형 검사는 `.shader`의 Pass 하나씩이라 Pass 사이 비교가 없다), `UsePass`로 빌린 Pass의 버퍼.

## 3. 키워드 프로파일

프로파일 = **선택한 키워드 + 분석 문맥(호스트 `.shader`·Pass)**. 프로파일과 출처(색인 또는 분석)의 규칙은 `language-service/profile.ts` `resolveProfile()` 한 곳에 있다: 색인은 패키지 파일마다 한 프로파일(키워드 없음, 색인 문맥)만 담으므로, 질의의 프로파일이 정확히 그것일 때만 색인이 답한다. 사이트에서는 `bootstrap/index-v6-bridge.ts` `resolveProfile()`이 색인 unit의 문맥을 읽어 이 규칙을 부른다.

- 키워드 그룹은 `#pragma`에서 읽는다(`profile/build-profile.ts`). 한 그룹은 한 번에 하나만 켜진다(`profile/keyword-selection.ts` `toggleKeyword`, 배타 관계는 `keywords.json`의 `exclusive`).
- 색인은 프로파일 비트로 변형을 담는다: 비트 0 = 키워드 없음(기본 변형), 비트 k = 키워드 k 하나만 켬. 생성기는 Pass 단위마다 키워드 없이 한 번, 선언한 키워드마다 한 번씩 분석한다.
- 일부 프로파일에만 있는 행은 마지막 원소로 마스크를 단다(`index-client/chunk.ts` `encodeProfileMask`: `null` 모두, `"-1,7"` 이 비트만 빼고, `"+3"` 이 비트에만). 여러 키워드를 고르면 서로 독립이라고 보고 근사한다(`rowInProfile`, 키워드 하나면 정확). 화면에 칠하는 결과는 근사를 쓰지 않는다: 키워드를 고르면 워커가 그 조합으로 다시 분석한다.
- 렌더링 환경(URP 에셋·렌더러·씬 가정 → 켜지는 키워드, `profile/environment-rules.ts`. 화면이 아니라 규칙이라 분석 코어에 있다)과 머티리얼 키워드 프리셋은 결국 이 키워드 선택이 된다. 근거: `docs/reviews/urp-settings-keywords-2026-12-01.md`, `docs/reviews/unity-injected-defines-2026-12-01.md`.
  - 설정 하나는 다섯 곳에 있다: 타입과 템플릿 값(`profile/rendering-environment.ts`), 규칙(`profile/environment-rules.ts`), 화면에 보일 이름·값·정해지는 곳(`profile/environment-fields.ts`), 프로젝트 파일에서 읽기(서버 `rendering-settings.ts`), 확인할 C# 이름(서버 `urp-source.ts` `NAMES`). 빠뜨리면 타입 검사나 `rendering-environment.test.ts`가 실패한다.
  - 설정은 어디서나 `settings.ssao` 같은 키 하나로 가리킨다. 키로 값을 읽고 바꾸는 것과 받아 주는 값은 `environment-fields.ts`가, 그 버전에 있고 지금 뜻이 있는 항목은 `urp-versions.ts`의 `visibleFields`가, 요약과 이유의 문장은 `profile/environment-text.ts`가 정한다. 사이트와 서버, 확장은 그것을 쓰고, Unity에 이름이 없는 말만 각자 번역해 넘긴다.
  - 규칙은 주제별 함수다: 렌더링 경로, 조명, 그림자, Renderer Feature, 데칼, 그 밖. 여러 주제가 쓰는 값(클러스터 방식인지, Deferred인지, OpenGL인지)은 `ruleFrame`이 한 번 계산해 넘긴다. 규칙은 버전도 파일 형식도 모른다.
  - 버전은 `profile/urp-versions.ts`만 안다. URP의 마이너마다 `UrpVersion` 하나가 쓸 규칙(`rules`), 그 버전에 없는 설정(`absent`), 없는 선택지(`absentOptions`)를 적는다. 최신이 기준이고 앞 버전은 다른 점만 적는다. `urpVersionOf`가 프로젝트의 버전에 가장 가까운 것을 고르고, `resolveRenderingKeywords`와 `keywordReasons`는 그것을 인자로 받는다. 없는 설정은 "없을 때와 같은 값"으로 바꾼 뒤 규칙을 돌리므로 저장된 값이 남아 있어도 결과가 같다. 사이트는 늘 최신(`NEWEST_URP`)을 쓴다.
  - 버전마다 결과를 파일로 고정한다(`libs/engine/tests/urp-keywords-<버전>.json`, `urp-versions.test.ts`). 템플릿에서 값을 하나씩, 그리고 둘씩 바꾼 결과다. 새 버전을 더하다 앞 버전의 결과가 바뀌면 실패한다.
  - 규칙이 맞는지는 Unity와 비교한다. `pnpm oracle:rendering-keywords`가 설정을 바꿔 가며 그려 보고 켜진 키워드를 `libs/engine/tests/urp-keywords-<버전>.unity.json`에 적고, `urp-versions.test.ts`가 같은 설정의 규칙 결과와 비교한다. Direct3D 11에서만 재므로 다른 플랫폼, XR, GPU Resident Drawer의 규칙은 C#을 읽은 것이다.
  - 규칙이 켜는 키워드는 모두(모든 버전의 합) `RENDERING_ENVIRONMENT_KEYWORDS`에 있고, 목록의 키워드는 모두 어떤 설정에서 켜진다(같은 시험). URP C#의 전역 키워드와는 `pnpm check:urp-keywords`가 비교한다.
  - 환경의 키워드는 Pass 종류(forward, gbuffer, depth-normals, other)마다 다를 수 있어 프로필의 키워드 목록에 토큰으로 싣는다: 모든 종류에 같은 키워드는 이름만, 나머지는 `이름@종류`(`unit/unity-pass-unit.ts` `passKindKeywordTokens`, 나눌 때는 `splitProfileKeywords`). 사이트와 VS Code 확장(VSCODE_EXTENSION.md §2.4)이 같은 규칙을 쓴다.

## 4. Index v6

`tools/build-index.mjs`가 `Packages/`만 읽어(이전 출력은 읽지 않는다) 결정적으로 만든다. 출력 폴더 이름은 `<URP 버전>-<출력 digest 8자>`라 같은 주소는 늘 같은 바이트다(배포에서 `immutable` 캐시, `apps/site/public/_headers`). `current.json`(매번 재검증)이 폴더 이름과 큰 파일의 크기(`sizes`, 로딩 진행 표시용)를 가리킨다.

`index/unit-index.ts`의 `collectUnitFileIndex`는 한 분석 단위의 `UnitServices`와 원문을 받아 파일별 선언·참조·매크로·비활성 범위를 만든다. 참조 좌표, Pass 소유 줄, 비활성 범위는 실시간 파일 뷰와 같은 코드를 쓴다(`services/file-view.ts`). 외부 매크로 선언 위치는 같은 소스 스냅숏의 파일 조회로 구한다. 같은 모듈의 `collectUnitDeclarations`는 언어 서버의 프로젝트 검색에 필요한 최상위 선언과 매크로·키워드의 위치를 추린다. `index/static-includes.ts`는 호출자가 제공한 include 해석기로 비활성 분기와 미해결 경로까지 수집한다. 정적 색인과 웹 작업공간 그래프는 이 스캔을 공유한다.

사이트 생성기는 대상 패키지를 고르고 공통 호스트 Pass 탐색으로 파일과 키워드를 수집한다(`unit/host-bridge.ts`). 기본 호스트의 우선순위는 실시간 분석과 공유하고 ShaderLab 원본 Pass 이름으로 비교한다. 단독 소스의 CG 프롤로그와 플랫폼·키워드 define도 색인, 실시간 분석, 심볼 페이지가 공통 입력으로 구성한다(`preprocessFile`). 사이트 생성기는 작업 프로세스에서 단위를 분석하고, 프로필 순서의 행 병합, 비트 마스크, 역색인 조각, JSON·원문 파일 기록과 배포를 맡는다.

| 파일 | 내용 |
|---|---|
| `manifest.json` | 패키지·에디터 버전, 파일 목록(`fileId`, `key`, `language`, `lineCount`, `sha1`, 분석 문맥), 정적 include 그래프 `[from 파일 번호, 줄, 대상 fileId, 리터럴, 열, withPragmas]`, 프로파일 목록 `{bit, id, keywords}`, xref 조각 수 |
| `sources/<key>.txt` | 원문(편집기 표시용). `key` = fileId의 FNV-1a 32비트 해시 둘을 이은 16진수 16자리(`index-client/chunk.ts` `unitKey`, 매니페스트에도 있다). fileId 전체를 이름에 담으면 긴 패키지 경로가 Windows 경로 한도(260자)를 넘는다. 생성기는 두 파일이 같은 key를 가지면 멈춘다 |
| `units/<key>.json` | 파일별: 분석 문맥, 선언 심볼(함수는 매개변수마다 `[이름까지 쓴 레이블, 타입 시작, 타입 길이]`. hover·검색·심볼 페이지의 제목과 그 안의 타입 위치는 `services/symbol-title.ts` `symbolTitle` 하나가 만든다), `refs`, occurrence, 매크로 occurrence, 선언을 모르는 꺼진 매크로 이름 `unknownMacros`(`[줄, 열, 길이, 프로파일 마스크?]`), 비활성 줄 `inactive`, 버려진 매크로 인자 `inactiveSpans`, `.shader`의 SubShader·Pass `structure`(`[symbolId, 종류, 이름, 줄, 열, 길이, LightMode]`) |
| `xref/<nn>.json` | 역색인 `symbolId → [파일 번호, 줄, 열, 역할, 마스크?][]`. 32조각, 조각 = FNV-1a(symbolId) % 32 |
| `search.json` | 심볼 검색 행 `[이름, 종류, 파일 번호, 줄, 열, 설명]`(지역 심볼 제외) |
| `keywords.json` | 선언된 키워드 `[이름, 지시문들, 셰이더 수, 배타 키워드들]` |
| `macro-declarations.json` | 매크로 이름의 정적 선언 위치(꺼진 매크로 이름이 가리킬 곳) |

행 형식:

- 심볼 행 `[ID, 종류, 이름, 줄, 열, 길이, 타입, 매개변수, 소속, 이름 위치, 마스크?]`. 줄·열은 선언이 이 파일에 놓인 곳이다(아웃라인, 검색). 이름 위치 `[줄, 열, 길이, 다른 파일이면 fileId]`는 매크로가 이름을 다른 곳에 썼을 때만 있고, 없으면 `null`이다. 정의와 hover는 이름 위치가 있으면 그곳으로 답한다(§2 이름의 위치, `index-client.ts` `nameOf`).
- occurrence `[줄, 열, 길이, refs 번호, 역할, 마스크?]`. 역할 코드는 `services/file-view.ts` `ROLE_CODE`: `decl 0, read 1, write 2, call 3, type 4, use 5, condition 6, off 7, unexpanded 8`(`off`: 조건 지시문 속 지금 프로파일이 정의하지 않은 매크로 이름. `unexpanded`: 유닛이 펼치지 않는 매크로 본문의 이름을 유닛 끝 파일 스코프의 선언에 연결한 행(HIGHLIGHTING.md). 다른 프로파일이 그 본문을 펼치면 같은 자리에 그 프로파일의 행이 따로 있다).
- `inactive`는 비트 0의 줄 범위만 있다. `.shader`는 occurrence·매크로 occurrence·`inactive`·`inactiveSpans` 모두 줄마다 그 줄을 맡은 Pass 하나의 결과다(`shaderLineOwners`, 자동 보기 Pass: Forward Pass, 없으면 첫 Pass. HIGHLIGHTING.md). 심볼 행은 Pass마다 다 남긴다(한 Pass의 프로그램이 다른 Pass가 맡은 공유 코드의 선언을 쓸 수 있다). `inactiveSpans` 행은 `[시작 줄, 시작 열, 끝 줄, 끝 열, 매크로, 정의 fileId, 정의 줄, 빈 본문(0/1), 같은 파일의 다른 #define 줄들]`.

**읽는 쪽**: `index-client/index-client.ts` `IndexClient`가 필요한 파일만 늦게 받고 캐시한다(실패한 로드는 캐시하지 않아 다시 시도된다). 열리지 않은 파일의 hover·정의·참조, 패키지 파일의 기본 프로파일 파일 뷰, 심볼 검색, 키워드 목록에 쓴다. 폴더 안의 파일이 404면 더 새로운 배포가 그 폴더를 지운 것이라 "색인이 바뀌었음"을 한 번 알린다(`index-v6-bridge.ts` `IndexProblem`).

**만드는 때**: `pnpm dev`·`pnpm build` 앞의 `tools/ensure-index.mjs`가 입력(`INDEX_INPUTS`, `tools/_lib/index-build.mjs`)의 지문이 바뀌었을 때만 만든다(약 36초, 작업 프로세스 여러 개). 강제로는 `node tools/ensure-index.mjs --force`. 배포용 사본과 Cloudflare 빌드의 관계는 `docs/guides/DEPLOYMENT.md`.

## 5. 정확도 검사

| 검사 | 보는 것 |
|---|---|
| `pnpm check:oracle` | Unity 전처리기 출력(오라클, `tools/checks/oracle/preprocess/oracle.json`)과 전처리 결과 대조. 살아남은 줄과, 매크로까지 펼친 Pass 전체의 글(사례마다 해시)을 비교한다. 글에서 띄어쓰기·지시문(`#pragma warning`)과 맨 앞의 키워드 선언은 뺀다: Unity는 꺼진 키워드를 덜 선언하고 `dynamic_branch` 키워드는 `cbuffer`에 둔다. Unity가 처음에 삽입하는 키워드 상수 블록을 원본 줄에서 구별한다. URP에서 Core로 이어지는 Fallback과 내장 CGIncludes를 따라간다 |
| `pnpm check:environment-oracle` | 렌더링 환경 사례를 Unity로 돌린 결과와 대조(`docs/reviews/rendering-environment-oracle-2026-12-02.md`) |
| `pnpm check:urp-keywords` | URP C#이 켜고 끄는 전역 키워드가 모두 규칙이나 "일부러 뺌"에 있는지, 켜는 조건과 그 함수가 마지막으로 읽은 것과 같은지(조건이 바뀐 곳을 먼저 알린다). Unity가 설치한 패키지가 있어야 한다 |
| `pnpm check:unity-defines` | 주입 define 표 |
| `pnpm check:index` | 생성된 색인의 형식과 불변식 |
| `pnpm check:file-view --profiles` | 색인 뷰와 런타임 뷰가 같은지(프로파일마다) |
| `pnpm test:core` | 코어 단위·골든 테스트. ShaderLab 오라클(`tools/checks/oracle/shaderlab/oracle.json`)과 파서 대조도 여기 있다: 패키지 `.shader` 93개와 `probes/`의 셰이더마다 Shader 이름, Properties(타입, flag·attribute, 기본값, 범위), SubShader 태그·LOD, Pass 이름·`LightMode`. Unity는 Fallback 사슬의 SubShader를 자기 것 뒤에 붙여 세고, 태그 값은 대소문자를 가리지 않는 이름이라 처음 본 철자로 돌려준다. Properties와 HLSL의 진단도 Unity가 그린 색과 SRP Batcher 판정에 대조한다(`shader-properties.unity.json`) |

색인 생성기도 검사다. 패키지 Pass 단위는 Unity가 컴파일하는 코드라서, 거기의 파스 오류와 `HLSL_*` error 진단은 분석기의 빈틈이고 생성이 실패한다. 혼자 분석하는 헤더는 이름을 정의하는 include가 없을 수 있어 파스 오류를 경고로만 센다(`--parse-errors`가 자리를 나열한다).

오라클 재생성은 `tools/oracle/`와 `docs/guides/UNITY_PACKAGE_UPDATE.md`를 따른다. ShaderLab 오라클은 `pnpm oracle:shaderlab --unity <Unity.exe>`(`ShaderLabOracle.Run`). Unity의 `PreprocessVariant`는 받은 키워드 목록을 그대로 쓰므로, 오라클 도구는 `_` 없이 선언된 키워드 집합(예: `_FOG_ANALYTIC _FOG_VOLUMETRIC`)에서 아무것도 요청하지 않았으면 Unity가 실제로 빌드하는 첫 키워드를 더한다(`Assets/Editor/VariantKeywords.cs`, 분석기의 `effectiveKeywords`와 같은 규칙).
