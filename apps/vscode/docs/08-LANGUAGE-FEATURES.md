# 08. 언어 기능

## 1. 사이트 기능 → LSP

| 사이트(Monaco) | LSP / VS Code | 난이도 | 비고 |
|---|---|---|---|
| `registerDefinitionProvider` | `textDocument/definition` | 낮음 | 지금 프로필에서 그 자리가 쓰는 정의(§7). 결과가 실제 파일이고, PackageCache 파일은 읽기 전용으로 열린다(04 §4) |
| `registerReferenceProvider` | `textDocument/references` | 구현 | 프로젝트 스냅숏에서 후보를 찾아 실제 바인딩을 확인한다(09 §5). 색인이 준비되지 않으면 현재 단위에서 확인한 위치를 반환하고 검색 범위를 알린다 |
| `registerHoverProvider` | `textDocument/hover` | 낮음 | §8. 오버로드 펼치기(Monaco `canIncreaseVerbosity`)에 해당하는 API는 VS Code 1.91 정식 API에 없다(`@types/vscode` 1.91에 없음). 호버 코드 블록의 "분석기 타입 색칠"(`setHoverCodeTypes`)은 Monaco 전용이라 빠진다 |
| `registerCompletionItemProvider` | `textDocument/completion` + `completionItem/resolve` | 중간 | 다시 쓴다(§2) |
| `registerSignatureHelpProvider` | `textDocument/signatureHelp` | 낮음 | 구조가 같다. 색인의 오버로드도 보인다(§3) |
| `registerDocumentSymbolProvider` | `textDocument/documentSymbol` | 낮음 | ShaderLab 계층(07 §5)으로 빵부스러기까지 |
| `registerDocumentSemanticTokensProvider` | `textDocument/semanticTokens/full`(+`/delta`) | 낮음 | 엔진이 LSP 형식으로 만든다. 환경이 바뀌면 `workspace/semanticTokens/refresh` |
| 비활성 영역 흐리게(`deltaDecorations`) | `unityShader/fileView` 알림 + 클라이언트 `TextEditorDecorationType`(`opacity`) | 중간 | §10. LSP에 표준이 없다. clangd·C/C++ 확장과 같은 방식 |
| `setModelMarkers` | `textDocument/publishDiagnostics`(또는 pull `textDocument/diagnostic`) | 낮음 | 진단 체계는 06 §5 |
| Monarch 문법 | TextMate 문법 | 중간 | 03 §7 |
| 키워드·호스트·환경 선택 UI | 사이드바 뷰, 상태 표시줄(10). 편집기 안에서는 인레이 힌트와 코드 액션(§9) | 중간~높음 | 05 §3, 10 |
| 심볼 검색 | `workspace/symbol` | 구현 | 준비된 프로젝트의 기본 프로필 선언을 검색한다(09 §5) |
| include 그래프 | Webview 탭, 트리 뷰 | 중간 | 10 |
| — (새로) | `textDocument/declaration` | 낮음 | 꺼진 갈래까지 모든 정의와 오버로드(§7) |
| 이름 바꾸기 | `textDocument/rename`, `prepareRename` | 구현 | 현재 단위에서 확인한 지역·매개변수와 .shader 내부 함수·구조체. 진입 함수는 pragma도 바꾼다. |
| — (새로) | `callHierarchy/*` | 낮음 | 바인더의 호출 occurrence로 |
| — (새로) | `textDocument/foldingRange` | 낮음 | ShaderLab 블록, `#if` 구간, HLSL의 중괄호 블록과 CBUFFER 구간, `//#region` |
| — (새로) | `textDocument/codeAction` | 중간 | §5, 키워드 켜고 끄기(§9) |
| — (새로) | `textDocument/inlayHint` | 낮음 | §6, `#pragma` 줄의 지금 값(§9) |
| — (새로) | `textDocument/codeLens` | 낮음 | Pass 머리의 요약만(05 §3.1). 키워드는 인레이 힌트와 코드 액션(§9) |

## 2. 자동 완성

### 2.1 원칙

- 엔진의 언어 서비스가 만든다(06 §2). 정규식이 아니라 **분석된 단위 + 스코프 트리 + 식 타입**으로 답한다.
- 서버는 접두어로 너무 많이 거르지 않는다. 후보를 넉넉히 주고(`isIncomplete`로 다시 묻게 하고) 퍼지 일치와 정렬은 VS Code에 맡긴다. 정렬 힌트(`sortText`)만 준다.
- 문서, 오버로드 전부, include 편집 같은 무거운 것은 `completionItem/resolve`에서 채운다. 문서는 호버(§8)와 같은 마크다운이다.
- 항목 모양: `label`은 이름, `labelDetails.detail`은 짧은 시그니처(`(float3 n)`), `labelDetails.description`은 자료형(함수는 반환형)이다. 색인에서 온 이름은 자료형 대신 더할 include를 보인다(아래).
- 커서가 꺼진 `#if` 구간에 있으면 커서 기준 프로필로 답한다(05 §3.3).
- 입력 중 깨진 코드에서도 직전 분석 결과와 지금 텍스트로 답한다. 깨진 문장이 앞 선언을 지우지 않도록 파서를 보강한다(06 §8).

### 2.2 문맥별 후보

2e는 아래 문맥을 공통 엔진에서 처리한다. VS Code와 웹 워크스페이스는 후보의 교체 범위와 스니펫을 각 편집기에 전달한다. include하지 않은 심볼과 프로젝트 전체의 선언 키워드는 3단계 색인으로 연다(§3, 09).

| 문맥 | 판정 | 후보 |
|---|---|---|
| 식별자 | 기본 | 커서에서 보이는 지역·매개변수(스코프 트리), 전역 함수·변수·구조체, 매크로, intrinsic, 타입 이름(`float3`, `half4x4`, `Texture2D`, `SamplerState` ...), HLSL 키워드, include하지 않은 심볼(§3) |
| 멤버 `식.` | 파서의 빈 Member 노드 | 바인더가 계산한 `식`의 타입으로: 구조체 필드·메서드, 벡터 스위즐(한 성분과 앞에서 이어지는 조합 `xy`·`xyz`·`rg`·`rgb` ...만, 성분 수까지. 조합을 전부 내면 수백 개라 목록이 묻힌다), 객체 메서드(`Sample`, `Load`, `GetDimensions` ... 그 타입에 있는 것만). `a.b.`, `arr[i].`, `GetMainLight().`도 된다 |
| 타입 자리 | 선언 시작, 캐스트, 매개변수 | 타입 이름만(내장 + 구조체 + typedef + 타입 매크로 `real3` 등) |
| 생성자 `float3(` | — | 시그니처 도움말로 성분 조합(`float3(float2, float)` ...)을 보인다 |
| 시맨틱 `:` | 파서가 매개변수·구조체 필드·함수 반환값의 시맨틱으로 읽은 자리 | `SV_POSITION`, `SV_Target0`–`7`, `SV_Depth`, `SV_VertexID`, `SV_InstanceID`, `SV_IsFrontFace`, `TEXCOORD0`–`15`, `NORMAL`, `TANGENT`, `COLOR` 등. 진입점 pragma가 알려 주는 스테이지의 후보를 우선한다 |
| 전처리 지시문 `#` | 줄 첫 `#` 뒤 | 지시문 이름, Unity 전용(`#include_with_pragmas`, `#pragma`) |
| `#include`, `#include_with_pragmas` | 큰따옴표 또는 꺾쇠 안 | 상대 경로, `Assets/`, `Packages/`, 내장 헤더의 논리 경로(04 §4). 현재 폴더의 자식 중 경로에서 입력 중인 부분을 완성한다 |
| `#pragma ` | 지시문 이름 및 알려진 인자 자리 | 진입 함수, target, GPU 요구 기능, 렌더러, 인스턴싱 옵션과 이 단위의 선언 키워드. `#pragma require`의 콜론 뒤와 `#pragma target`의 숫자 뒤는 키워드 자리다 |
| `defined(`, `#if ` | 조건 지시문 | 이 단위의 선언 키워드와 주입 매크로 |
| 속성 참조를 받는 명령 인자의 `[` | ShaderLab | 현재 파일의 Properties 이름(07 §5) |
| ShaderLab | ShaderLab CST 위치 | 블록 키워드, 명령, 열거 값, 태그 이름·값, 속성 타입·속성(attribute) |
| 스니펫 | 빈 줄 | SubShader 안에서 URP Lit의 include를 찾으면 Pass 뼈대(ForwardLit, ShadowCaster, DepthOnly, DepthNormals, Meta), Pass 안에서는 `Blend` 프리셋(알파, 미리 곱한 알파, 더하기, 곱하기). Properties 안에서는 타입별 속성 선언 한 줄(이름을 쓰기 시작한 줄에서도). HLSL 선언 자리에서 관련 매크로를 찾으면 `CBUFFER_START(UnityPerMaterial)` 블록과 텍스처·샘플러 쌍. Pass 뼈대는 웹 템플릿과 ShaderLab 출력기를 공유하며, 기본 Lit 입력 헤더를 스니펫 탭으로 바꿀 수 있다 |

## 3. 아직 include하지 않은 심볼과 include 자동 추가

### 3.1 후보

- 프로젝트 색인의 선언 행에서 두 글자 이상 친 단어에 맞는 이름을 찾는다. 친 그대로 시작하는 이름, 대소문자만 다른 이름, 이름 중간의 낱말부터 맞는 이름(세 글자부터, `mainlight` → `GetMainLight`) 순이다. 단어에 `_`가 없으면 이름의 `_`는 없는 것으로 본다(`sampletex` → `SAMPLE_TEXTURE2D`). 인자를 받는 매크로도 찾는다. 현재 단위에서 완성할 수 있는 이름 뒤에 검증된 결과를 추가하고 `labelDetails.description`에 "+ include `Lighting.hlsl`"처럼 진입 헤더를 표시한다. `unityShader.completion.autoInclude`는 완성·진단·빠른 수정 경로를 함께 제어한다.
- 타이핑 중에는 마지막 승인 색인의 이름과 include 관계에서 후보를 구하고 최신 편집 버퍼와 현재 프로필로 검증한다. 완성은 요청마다 헤더를 적어도 하나 가상 분석하고, 30 ms가 지나면 새 헤더를 더 시작하지 않는다. 헤더 하나의 결과를 그 헤더가 주는 모든 이름에 쓴다. 단어를 이어 치는 동안 앞의 결과를 들고 있다가 다른 헤더를 더 확인하므로 후보가 글자마다 늘어난다. 보일 이름이 20개가 되면 더 확인하지 않는다. 끝까지 친 이름과 같은 이름은 그때도 가장 먼저 확인하고, 찾으면 거기서 멈춘다. 후보 이름은 최대 200개, 그중 중간부터 맞는 이름은 최대 20개다. 진단과 빠른 수정은 가상 분석을 최대 16회 한다. 진단은 현재 색인이 준비됐을 때 미해결 위치를 문서당 최대 6개 확인한다.
- 현재 단위에서 이미 읽었거나 include guard로 건너뛴 파일의 선언은 자동 include 후보에서 제외한다. 그 이름이 지금 키워드에서 꺼져 있어도 같은 규칙을 적용한다. 그런 이름은 완성 목록의 끝에 그 갈래의 조건(`#if defined(_ADDITIONAL_LIGHTS)`)을 붙여 보인다(6a). 켜는 키워드는 항목을 골랐을 때 찾아 보인다. 전처리를 여러 번 해 봐야 알아서, 치는 동안 찾으면 완성이 느려진다.

### 3.2 어느 헤더를 넣나

선언 파일을 그대로 넣으면 틀리는 경우가 많다. URP 헤더는 혼자 서지 않는다(`Core.hlsl`이 먼저 와야 한다). 예: `GetMainLight`는 `ShaderLibrary/RealtimeLights.hlsl`에 정의되지만 사용자는 보통 그것을 include하는 `ShaderLibrary/Lighting.hlsl`을 넣는다.

1. 실제 패키지 Pass에서 대상 선언까지 이어지는 include를 찾는다. 선언한 패키지의 Pass로 한정하지 않는다. Core 패키지의 `TransformObjectToHClip`은 URP의 Pass가 읽는 URP의 `Core.hlsl`로 들어온다. 셰이더가 직접 읽거나 구현 헤더를 통해 `ShaderLibrary/`로 들어가는 경계를 진입 헤더 후보로 삼는다.
2. `ShaderLibrary/` 후보를 우선한다. 같은 범주에서는 사용하는 Pass 수, 직접 간선 수, 경로순으로 정렬한다. 진입 헤더 단독으로 확인되지 않으면 같은 패키지의 선행 공개 헤더 중 실제로 자주 앞선 헤더 하나를 함께 확인한다. 선언 파일도 후보에 쓴다.
3. 작업 스레드가 편집을 실제로 적용해 대상 선언이 연결된 첫 후보를 반환한다. 앞 순위의 헤더를 아직 확인하지 못했으면 확인된 뒤 순위의 헤더로 대신하지 않는다. 이미 읽은 선행 헤더는 편집에서 제외한다.

### 3.3 어디에 넣나

- `.shader`는 커서가 있는 개별 Pass의 프로그램 블록에 넣는다. 선두의 무조건부 지시문 뒤, 첫 조건문이나 코드 앞에 넣는다. 공유 `HLSLINCLUDE`는 별도의 소비 Pass 검증이 필요해 편집을 보류한다.
- 단독 HLSL 소스는 같은 선두 규칙을 쓰며 첫 줄의 일반적인 include guard 안에 넣는다. 다른 단위가 읽을 수 있는 헤더는 모든 소비자를 확인할 때까지 편집을 보류한다.
- 가상 편집 후 원하는 선언으로 연결되고 기존 토큰·바인딩과 진단이 보존될 때만 `additionalTextEdits` 또는 빠른 수정을 제공한다. 빠른 수정은 실행 직전 다시 검증하며 문서 버전을 붙인다.

## 4. 진단

### 4.1 HLSL (바인더·파서에서, 06 §5)

| 코드 | 내용 | 심각도(제안) | 지금 |
|---|---|---|---|
| `HLSL_UNKNOWN_TYPE` | 알 수 없는 타입 이름(`Vector3 p`) | error | 파스 오류 + 미해결 둘 |
| `HLSL_UNRESOLVED` | 선언을 못 찾은 이름. 진입 헤더를 추가해 해당 선언으로 연결됨을 확인하면 "include하지 않음"으로 바꿔 말한다 | warning(설정) | 있음 |
| `HLSL_NOT_INCLUDED` | 검증한 진입 헤더를 추가하면 현재 Pass에서 연결되는 심볼 | `unityShader.diagnostics.unresolved` | 있음 |
| `HLSL_INACTIVE_SYMBOL` | include했지만 지금 프로필에서 꺼진 심볼 | warning | 없음 |
| `HLSL_NO_OVERLOAD` | 맞는 오버로드 없음, 후보 목록을 관련 위치로 | error | 바인더만 안다 |
| `HLSL_AMBIGUOUS_CALL` | 모호한 호출 | error | 바인더만 안다 |
| `HLSL_ARG_COUNT` | 인자 수 | error | 없음 |
| `HLSL_CONSTRUCTOR_ARITY` | `float3(1, 2)` 성분 수 | error | 없음 |
| `HLSL_SWIZZLE_RANGE` | `float3`에 `.w` | error | 없음 |
| `HLSL_UNKNOWN_MEMBER` | 구조체에 없는 필드. 꺼진 코드에만 선언된 필드면 그렇게 말하고 그 자리를 관련 위치로 준다 | error | 있음 |
| `HLSL_IMPLICIT_TRUNCATION` | `float3 = float4` | warning | 없음 |
| `HLSL_MISSING_RETURN` | 값 반환 함수의 끝에 return 없음 | error(**확인 필요**: FXC/DXC 동작 차이) | 없음 |
| `HLSL_ENTRY_NOT_FOUND` | `#pragma vertex X`의 X가 없음. X가 이 단위가 읽은 파일의 꺼진 분기나 매크로 본문에 적혀 있거나, 못 찾은 include가 있으면 알리지 않는다. 비슷한 이름의 함수가 있으면 고쳐 쓰기를 준다 | error | 6a-2 |
| `HLSL_UNUSED_LOCAL` | 읽거나 쓰는 곳이 없는 지역 변수. 같은 이름이 그 함수의 꺼진 분기나 버려진 매크로 인자에 있으면 알리지 않는다. 다른 경고처럼 밑줄로 보인다 | warning | 6a-2 |
| `HLSL_ENTRY_SEMANTIC` | 프래그먼트 반환에 `SV_Target` 없음 등 | error | 없음 |
| `HLSL_SHADER_MODEL` | `#pragma target`보다 높은 Shader Model의 intrinsic(`WaveActiveSum` 등) | warning | 없음 |
| `HLSL_CSHARP_HABIT` | C# 습관(§5.2) | error + 빠른 수정 | 없음 |
| `HLSL_PARSE` | 그 밖의 파스 오류 | error | warning으로 있음 |
| `PP_*` | 전처리 진단(정의되지 않은 매크로 함수 호출, include 못 찾음 ...) | 지금 규칙 | 있음 |

### 4.2 ShaderLab과 프로젝트 (07 §5)

`SL_UNKNOWN_COMMAND`, `SL_BAD_VALUE`(열거 값), `SL_PROPERTY_DEFAULT`(기본값 모양), `SL_PROPERTY_TYPE`(Properties ↔ HLSL 타입, warning), `SL_MISSING_ST`(`TRANSFORM_TEX`에 `_X_ST` 없음, error), `SL_SRP_BATCHER`(Pass 사이 `UnityPerMaterial` 다름, 버퍼 밖 머티리얼 속성. 그림은 같고 성능만 달라 info), `SL_TOGGLE_KEYWORD`(토글 키워드가 어느 Pass에도 선언되지 않음, warning), `SL_DUPLICATE_LIGHTMODE`, `SL_USEPASS_NOT_FOUND`, `SL_FALLBACK_NOT_FOUND`.

### 4.3 출처와 시점

| 출처 | 시점 | 비고 |
|---|---|---|
| 분석기(지금 프로필) | 입력 중(디바운스) | 열린 파일 |
| 분석기(변형 표본) | 저장 때 또는 백그라운드 | 오류를 확인한 키워드 조합과 검사 범위를 표시한다(05 §4.1) |
| Unity 컴파일러(에디터 브리지) | Unity가 셰이더를 가져온 뒤 | `source: "unity"`. 분석기와 같은 위치·같은 뜻이면 빠른 수정이 있는 분석기 것을 Unity의 심각도로 남긴다 |

## 5. 코드 액션

### 5.1 빠른 수정

| 진단 | 수정 |
|---|---|
| `HLSL_NOT_INCLUDED` | `#include "…"` 추가(§3.2, §3.3) |
| `HLSL_INACTIVE_SYMBOL` | 미리보기에서 그 키워드 켜기 / 코드를 그 키워드의 `#if`로 감싸기 |
| `HLSL_UNKNOWN_TYPE`, `HLSL_UNRESOLVED`, `HLSL_UNKNOWN_MEMBER` | 비슷한 이름(편집 거리)으로 바꾸기 |
| `SL_UNKNOWN_COMMAND`, `SL_BAD_VALUE`, 모르는 속성 타입 | 그 자리에 올 수 있는 비슷한 말로 바꾸기 |
| `HLSL_UNUSED_LOCAL` | 선언 지우기. 초깃값이 읽기만 할 때 |
| `HLSL_IMPLICIT_TRUNCATION` | 스위즐 명시(`.xyz`) |
| `HLSL_CONSTRUCTOR_ARITY` | 모자란 성분 채우기 |
| `SL_MISSING_ST` | `float4 _X_ST;`를 `UnityPerMaterial`에 추가 |
| `SL_SRP_BATCHER` | `UnityPerMaterial` 멤버를 첫 Pass 기준으로 맞추기 |
| `SL_TOGGLE_KEYWORD` | 해당 Pass에 `#pragma shader_feature_local _KW` 추가 |

### 5.2 C# 습관 (`HLSL_CSHARP_HABIT`)

Unity 개발자가 C#에서 쓰던 이름을 HLSL에 쓰면 알아보고 바꾼다. 표는 데이터로 둔다.

| 쓴 것 | 바꿀 것 |
|---|---|
| `Vector2`, `Vector3`, `Vector4` | `float2`, `float3`, `float4` |
| `Color` | `half4`(URP 관례) 또는 `float4` |
| `Matrix4x4` | `float4x4` |
| `new float3(...)` | `float3(...)` |
| `Mathf.Lerp`, `Mathf.Clamp`, `Mathf.Clamp01`, `Mathf.Abs`, `Mathf.Sin` ... | `lerp`, `clamp`, `saturate`, `abs`, `sin` ... |
| `Vector3.Dot`, `Vector3.Cross`, `Vector3.Normalize`, `Vector3.Distance` | `dot`, `cross`, `normalize`, `distance` |
| `Time.time`, `Time.deltaTime` | `_Time.y`, `unity_DeltaTime.x` |

### 5.3 리팩터링

- 지역 변수와 매개변수는 현장 단위에서 분석한다. 3h는 최상위 HLSL 선언과 사용처를 프로젝트 범위에서 바꾼다. 4g는 Properties와 HLSL을 함께 바꾸고, C# 문자열·머티리얼·애니메이션이 그 이름을 쓰면 이유를 알리고 보류한다.
- 진입 함수는 현재 분석되는 `#pragma vertex`, `#pragma fragment` 같은 단계 지시문도 함께 바꾼다. Built-in Surface Shader 진입 함수는 표면 셰이더의 생성 Pass 분석이 필요하다.
- Pass 이름(`Name "ForwardLit"`)을 바꾸면 `UsePass "셰이더/PASS"` 참조도 바꾸고, `UsePass` 쪽은 대문자로 쓴다(Unity가 대문자로 비교한다, 09 §2). 셰이더 이름(`Shader "…"`)을 바꾸면 `Fallback`, `UsePass`, `Dependency` 및 바인딩을 확인한 C#의 `Shader.Find` 리터럴(§11)을 함께 바꾼다.
- `UsePass`의 셰이더 경로 부분은 셰이더 선언으로, 끝의 Pass 부분은 `Name` 선언으로 이동한다. 같은 이름이 여러 SubShader에 있으면 각 SubShader의 마지막 Pass를 후보로 보여준다. 중복 선언, 바인딩이 불확실한 간접 Pass, 새 이름의 충돌, 입력 변경, 읽기 전용 또는 공유 파일이 있으면 편집 전체를 보류한다. Unity는 지원되는 SubShader를 순서대로 검사한다. [Unity UsePass](https://docs.unity.com/en-us/engine/6000.0/manual/materials-and-shaders/shaders/reference/sl-reference/sl-sub-shader-object/sl-use-pass)

**HLSL 이름 변경을 허용하는 조건**

1. `prepareRename`에서 대상 선언과 편집 가능한 원문 범위를 확인한다. 읽기 전용 패키지와 원문 위치를 하나로 정할 수 없는 매크로 전개는 거절한다.
2. 승인된 프로젝트 색인에서 선언 파일과 같은 철자가 있는 파일의 소비 단위를 찾는다. 현재 프로젝트 환경에서 그 이름이 쓰인 줄에 영향을 주는 키워드 조합([09 §5](09-PROJECT-INDEX.md#5-참조의-정확도))을 확인해 같은 선언에 직접 바인딩된 원문만 변경 후보에 넣는다. 단위에 같은 철자의 다른 선언이나 바인딩하지 못한 자리가 있으면, 나머지 키워드도 타입을 바꿔 바인딩을 옮길 수 있으므로 모든 조합을 확인한다. 한 위치가 다른 변형에서 다른 선언을 가리키거나 매크로가 이름을 생성하면 편집 전체를 보류한다.
3. 검색 한도, 읽지 못한 include, 분석 오류, 확인할 수 없는 비활성 위치, 확인할 조합에 든 겹치는 키워드 그룹 또는 단계 매크로로 범위가 불완전하면 편집을 반환하지 않는다. 새 이름이 영향받는 단위의 파일에 꺼진 분기를 포함해 이미 있거나 참조가 읽기 전용 파일 또는 여러 프로젝트가 공유하는 파일에 있으면 함께 거절한다.
4. 후보를 가상 버퍼에 적용해 같은 Pass와 프로필을 다시 분석한다. 기존 토큰과 바인딩, 진입 지시문의 함수 연결을 비교한다. 닫힌 파일의 원문과 열린 문서의 버전을 대조한 뒤, 버전이 붙은 파일별 편집을 반환한다.

**키워드 이름 변경** (2026-12-25에 정했다, 12 D55)

고칠 수 없는 코드까지 영향이 퍼지면 막고, 사용자가 쓴 코드 안에서만 흐르면 바꾼다. 깨질 가능성이 남으면 그 위치를 보이고 경고한다. Unity가 켜져 있거나 브리지가 있을 필요는 없다. 규칙은 [구조 문서 §4.2](../../../docs/architecture/VSCODE_EXTENSION.md)에 있다.

- "함수로 추출"은 범위 밖으로 둔다.

## 6. 그 밖의 표시

- **인레이 힌트**: 매크로 타입의 실제 타입(`real3` → `half3`/`float3`, 지금 프로필 기준), 호출 인자 이름(긴 인자 목록에서만), `#endif` 뒤 짝 `#if` 조건(조건을 적은 주석이 있으면 뺀다), `#pragma` 줄의 지금 키워드 값(§9). `#endif` 힌트는 기본으로 켜고 `#if`와 10줄 이상 떨어졌을 때만 보인다. 매크로 타입 힌트는 기본으로 끈다. URP Core처럼 `real`이 많은 코드에서 화면을 채우기 때문이고, 실제 타입은 호버에서 늘 보인다.
- **전처리 결과 보기**: 명령 "전처리 결과 보기"가 지금 문맥(Pass, 플랫폼, 키워드)의 전처리 출력을 읽기 전용 가상 문서(`TextDocumentContentProvider`)로 연다. Unity의 "Preprocess only"와 비교할 수 있다. 생성 당시 문맥과 출력은 고정하고, 다른 조건으로 갱신하면 새 문서를 연다(10 §3.1).
- **전처리 결과와 원문 사이 이동**(6a-2): 전처리 결과의 줄에서 F12를 누르면 그 줄이 나온 원문으로 간다. 매크로가 만든 줄은 매크로를 부른 줄로 간다. 원문에서는 명령 "이 줄의 전처리 결과로 이동"으로 간다. 한 줄이 여러 번 읽혔으면 첫 자리로 간다.
- **포매터**: "문서 서식"과 "선택 영역 서식"으로 공백만 고친다. 토큰의 괄호 깊이로 들여쓰므로 구문 트리가 필요 없고, 코드가 달라지면 아무것도 고치지 않는다. 사람마다 다르게 쓰는 것(중괄호 위치, `#if`의 자리, 줄 맞춤)은 그대로 둔다. Unity의 셰이더도 한 가지로 쓰지 않기 때문이다. 전처리 결과와 Shader Graph의 코드는 열 때 포맷해 보인다.
- **색 고르기**(6a-2): `Color` 속성의 기본값 `(1, 0.5, 0, 1)` 옆에 색 상자를 보이고, VS Code의 색 고르기로 바꾸면 괄호 안의 수를 고친다. `[HDR]`이거나 0~1을 넘는 값에는 붙이지 않는다. 색 고르기가 밝기를 잃게 하기 때문이다.
- **매크로 펼쳐 보기**: 매크로 호출 위에서 명령으로, 펼친 결과를 peek로.

## 7. 정의와 선언

- **정의로 이동**(F12, `textDocument/definition`): 지금 프로필에서 그 자리가 쓰는 정의 하나. 호출이면 바인더가 고른 오버로드, 매크로면 지금 켜진 `#define`. 맞는 오버로드가 없거나 모호하면 후보 전부.
- 지금 프로필에 정의가 없으면(꺼진 갈래에만 있으면) 그 정의들을 준다. 이동이 아무 데도 가지 않는 것보다 낫다.
- **선언으로 이동**(`textDocument/declaration`): 꺼진 갈래의 정의와 오버로드까지 전부. 여럿이면 VS Code가 peek 목록으로 보인다. "이 이름이 갈래마다 어떻게 정의되나"를 볼 때 쓴다.
- `#pragma vertex X` 같은 진입 함수 이름, `UsePass`·`Fallback`의 셰이더·Pass 이름(07 §5)에서도 정의 이동과 참조가 된다.
- 결과 파일은 실제 파일이다. 패키지 파일의 읽기 전용 처리는 04 §4.

## 8. 호버

위에서 아래로:
1. 선언 코드 블록(` ```hlsl `, 확장의 TextMate 문법으로 칠해진다). 호출이면 맞은 오버로드.
2. 설명: 선언 위 주석. 주석이 없으면 Unity 심볼의 설명 한 문장(사이트 `symbol-descriptions.json`). HLSL 내장 함수(`dot`, `atan2`, `frac`)와 텍스처·버퍼의 메서드는 1에 그 호출의 타입으로 쓴 시그니처를, 여기에 하는 일 한 문장과 Microsoft 문서 링크를 보인다(6a).
3. 위치: `RealtimeLights.hlsl:248 · URP 17 · 읽기 전용`. 파일 이름은 그 줄로 가는 링크.
4. 조건과 전개: 매크로의 지금 프로필 전개, 주입 매크로(`UNITY_VERSION`, `SHADER_API_*`)의 이 프로젝트에서의 값, 프로필이 건너뛰는 `#define`, 버려진 매크로 인자의 효과 있는 정의.
5. 링크 줄: "선언 N개"(오버로드나 다른 갈래의 정의가 있을 때, §7의 선언으로 이동), 심볼 탐색기(10 §4). ‘자세히’는 호버한 원문 위치와 분석 문맥을 넘겨 해당 선언을 선택한다. 정의 이동·Peek만 실행했을 때 탐색기를 열지 않는다.

- **오버로드**: 펼치기 API가 없으므로(§1) 맞은 오버로드 하나만 1에 두고, 나머지는 개수와 앞의 몇 개를 짧은 목록으로 보인다. 전부는 "선언 N개"로.
- **길이**: 매크로 전개는 10줄까지 보이고, 넘으면 "전처리 결과에서 보기"(§6) 링크.
- **꺼진 줄 위**: "이 줄은 `defined(_ADDITIONAL_LIGHTS)`일 때 컴파일된다 · [미리보기에서 켜기]". 켜기는 그 줄을 켜는 가장 작은 키워드 조합(05 §3.3)을 쓴다. 조합을 찾지 못하면 조건만 보인다.
- **키워드 이름 위**(`#pragma` 줄, `#if` 조건): 상태(§9의 다섯 가지), 값을 정한 곳(렌더링 환경, 머티리얼 칸: 새 머티리얼·머티리얼 이름·프리셋, 브리지, 미리보기. 05 §3.4), 선언한 `#pragma` 줄, [켜기] 또는 [끄기].
- **속성 이름 위**: Properties의 표시 이름, 타입, 속성(attribute)(07 §5).
- **ShaderLab 명령 위**: 명령 설명 한 문장과 Unity 매뉴얼 링크. 프로젝트의 에디터(04 §2)에 로컬 문서가 설치돼 있으면 그 파일을, 없으면 그 Unity 버전의 웹 매뉴얼을 연다(로컬 문서 위치는 12 §4).
- 명령 링크는 확장의 명령만 실행되게 한다. 클라이언트가 호버 마크다운에 `isTrusted: { enabledCommands: [...] }`를 준다(`vscode-languageclient`의 `markdown.isTrusted`, 1.91 API에 있음).

## 9. 키워드: 편집기 안에서 보기와 바꾸기

JetBrains Rider의 Unity 셰이더 지원(키워드 상태 표시, 키워드 위 Alt+Enter로 켜고 끄기)과 같은 방식이다. 사이드바와 상태 표시줄의 고르기 UI는 10에서 정한다.

- **인레이 힌트**: `#pragma multi_compile*`, `shader_feature*` 줄 끝에 그 그룹의 지금 값. `◂ _MAIN_LIGHT_SHADOWS_CASCADE`, `_`이면 `◂ 끔`, 키워드 하나짜리 그룹은 `◂ 켬`/`◂ 끔`. 프로젝트 값과 다르면 `· 미리보기`를 붙인다. 힌트를 누르면 그 그룹의 옵션을 QuickPick으로 고른다(인레이 힌트 조각의 `command`, 1.91 API에 있음). `unityShader.inlayHints.keywords`로 끈다.
- CodeLens를 쓰지 않는 이유: CodeLens는 줄 위에 한 줄을 끼워 넣는다. `Lit.shader`처럼 `#pragma` 줄이 수십 개인 셰이더에서 코드가 밀리고, 값이 바뀔 때마다 줄이 움직인다. 인레이 힌트는 줄 끝에 붙어 코드가 움직이지 않는다.
- **코드 액션**(Ctrl+.): 키워드 이름 위(`#pragma` 줄, `#if`, `#ifdef`, `defined(...)`)에서 독립 항목은 켜기·끄기, 배타 그룹은 허용된 선택지와 현재 변경 되돌리기를 제공한다(05 §3.1). 꺼진 구간 안이나 그 `#if` 줄에서는 "이 구간 켜기(+`_X`)"(05 §3.3의 조합). 편집 없이 명령만 가진 코드 액션이다. 취소하면 편집 위치와 선택을 보존한다.
- **모양**: 키워드 이름(`#pragma` 줄, `#if` 조건)에 상태를 보인다. Rider와 같은 구분에 값의 출처를 더했다.

  | 상태 | 뜻 | 모양 |
  |---|---|---|
  | 미리보기로 켬 | 사용자가 미리보기에서 켰다 | 굵게 + 밑줄 |
  | 켬 | 프로젝트 값(렌더링 환경, 머티리얼, 브리지)이 켰다 | 굵게 |
  | 기본으로 켬 | 그룹에 `_`가 없어 Unity가 그룹의 첫 키워드를 쓴다 | 기울임 |
  | 꺼짐 | — | 그대로 |
  | 밀려남 | 켜졌지만 같은 그룹의 다른 키워드에 밀려 쓰이지 않는다 | 취소선 |

  미리보기는 한 그룹에 하나만 켜므로(엔진 `profile/keyword-selection.ts`) 밀려남은 미리보기에서 생기지 않는다. 머티리얼의 `m_ValidKeywords`나 브리지가 준 값이 한 그룹에서 둘 이상을 켤 때만 생긴다. 그 키워드 위의 코드 액션 "충돌하는 키워드 끄기"가 미리보기에서 나머지를 끈다. 둘 이상 켜졌을 때 Unity는 `#pragma`에 먼저 적힌 것을 쓴다(12 D32). 호버는 상태와 함께 값을 정한 곳(렌더링 환경, 머티리얼 이름, 미리보기)을 보인다(§8). 시맨틱 토큰으로는 모든 테마에서 굵게·밑줄을 보장할 수 없으므로 `unityShader/fileView`(03 §4)가 키워드 자리와 그룹의 값을 보내고 클라이언트가 데코레이션으로 그린다.
- **꺼진 갈래 힌트**: 지금 프로필에서 꺼진 `#if`, `#elif`, `#else` 줄 끝에 그 갈래를 켜는 키워드를 보인다: `◂ +_ADDITIONAL_LIGHTS`(`requiredKeywords`, 05 §3.3). 누르면 미리보기에서 켠다. 켜는 조합이 없으면(플랫폼 조건 등) 보이지 않는다. 기본은 프로젝트 파일에서만이다(`unityShader.inlayHints.inactiveBranches`: `project`, `all`, `off`). 패키지 파일에는 꺼진 `#if`가 수백 개라 소음이 된다. Rider의 Code Vision 힌트와 같은 일을 줄을 끼워 넣지 않고 한다.
- **단축키**: Rider가 쓰는 동작은 VS Code에 같은 자리가 있다: 코드 액션(Rider의 Alt+Enter → Ctrl+.), 정의(F12), 참조(Shift+F12), 이름 바꾸기(F2), 호버 열기(Ctrl+K Ctrl+I). 확장은 두 명령에 단축키를 더한다. "키워드 고르기"는 Rider의 Variants 위젯에 해당하고, 지금 셰이더의 키워드 그룹과 옵션을 QuickPick 하나로 고른다. 다른 하나는 "미리보기 되돌리기"다. 셰이더 파일에서만 동작하게 한다(`when: editorLangId == shaderlab || editorLangId == hlsl`). 키는 `Ctrl+K K`와 `Ctrl+K Backspace`(macOS는 `Cmd`)다. VS Code 1.91(Windows)의 기본 단축키 목록에 없는 조합이다(D34).
- **CodeLens**는 Pass 머리에만 둔다: `ForwardLit · UniversalForward`와 `변형 보고서 (최대 N개)`(05 §3.1, §4.2).
- 힌트·코드 액션·호버·CodeLens는 확장이 VS Code 제공자로 만든다(D33). 미리보기가 바뀌어 새 `fileView`가 오면 확장이 힌트와 CodeLens를 다시 그린다.
- 힌트의 명령은 VS Code에서 Ctrl+클릭으로 실행된다. 그냥 클릭은 커서를 옮긴다.

## 10. 비활성 구간 흐리게

- `unityShader/fileView` 알림(03 §4)의 비활성 줄 범위와 꺼진 매크로 이름(지시문이 검사하는데 지금 키워드로 정의되지 않은 이름)을 클라이언트가 데코레이션으로 흐리게 그린다. 정도는 `unityShader.inactiveCode.opacity`. 흐리게 대신 배경색을 원하면 `unityShader.inactiveCode.background`를 켠다. 색은 확장이 정의하는 테마 색 `unityShader.inactiveCodeBackground`라서 테마가 바꿀 수 있다.
- LSP 표준 안인 "진단 + `Unnecessary` 태그"(rust-analyzer의 `inactive-code`)는 쓰지 않는다. 사용자는 그 진단을 끄는 것 말고는 모양을 바꿀 수 없고(`editorUnnecessaryCode.opacity`를 안 쓰는 코드와 함께 쓴다), rust-analyzer 소스에도 "This shouldn't be a diagnostic"라는 주석이 있다. clangd는 17부터 전용 알림(`textDocument/inactiveRegions`)으로 옮겼고, vscode-clangd는 투명도와 배경색 방식을 설정으로 고른다. 같은 길을 간다.
- 클라이언트가 이 알림을 받는다고 알리지 않으면(초기화 때 `capabilities.experimental.unityShaderFileView`), 서버는 같은 비활성 줄을 Hint 심각도 + `Unnecessary` 태그 진단으로 보낸다. Neovim, Zed 같은 클라이언트도 흐리게를 얻는다(shader-validator가 모든 클라이언트에 쓰는 방식). VS Code 확장은 알리므로 이 진단이 생기지 않는다. clangd도 클라이언트가 전용 알림을 지원하면 비활성 구간을 시맨틱 토큰에서 뺀다.

## 11. C# 파일 안의 셰이더 이름, 키워드, 속성 이름

3i는 C#의 직접 `Shader.Find("…")` 호출에서 색인된 셰이더의 정의와 참조를 찾는다. 완성은 현재 열린 C# 버퍼의 리터럴과 마지막 승인 색인의 이름을 사용한다. 색인 범위를 명시한 정보 진단은 현재 리비전에서 게시한다.

| 호출(문자열 인자) | 완성 | 검사 |
|---|---|---|
| `Shader.Find("` | 셰이더 이름(09 §2 셰이더 이름 표). 고르면 그 셰이더로 이동도 된다 | 없는 이름 |
| `EnableKeyword("`, `DisableKeyword("`, `IsKeywordEnabled("`, `SetKeyword`, `new LocalKeyword(…, "` | 셰이더가 읽는 파일의 키워드. `Shader.EnableKeyword`처럼 전역 호출이면 전역 키워드만 | 확인된 셰이더에 없는 키워드(`CS_KEYWORD_NOT_FOUND`) |
| `SetFloat("`, `SetColor("`, `SetVector("`, `SetTexture("`, `HasProperty("`, `Shader.PropertyToID("` | Properties 이름. 호출의 타입에 맞는 속성이 먼저 온다 | 확인된 셰이더에 없는 속성(`CS_PROPERTY_NOT_FOUND`) |

- 스캐너는 `global::UnityEngine.Shader.Find`, `UnityEngine.Shader.Find`, 파일 수준에 `using UnityEngine`이 있는 `Shader.Find`의 직접 문자열 리터럴을 읽는다. 주석·문자열 속 예시, 연결·보간으로 만든 값, 별칭과 동적 호출은 범위 밖이다. 이름 변경은 `global::UnityEngine.Shader.Find`의 리터럴로 한정한다. 바꾸기 전이나 후의 이름을 가진 호출에서 수신자를 확정할 수 없으면 이름 변경 전체를 보류한다. 다른 형태의 C# 호출까지 편집하려면 C#의 실제 바인딩 정보가 필요하다.
- 키워드·속성 호출은 파일이 수신자의 타입을 보여 줄 때만 읽는다. 변수의 선언이 모두 유니티의 `Material`, `MaterialPropertyBlock`, `Renderer` 등이어야 한다. 사용자 타입, 별칭, 람다 매개변수, 다른 파일의 필드, 동적 문자열은 읽지 않는다. 같은 이름의 타입을 프로젝트가 선언했고 그 파일에서 보이면 역시 읽지 않는다.
- 셰이더는 머티리얼의 모든 값이 이 파일의 `new Material(Shader.Find("…"))`에서 올 때만 확정한다. 매개변수, `public`·`internal`·`protected`·`[SerializeField]` 필드, `ref`·`out`으로 넘긴 변수, `shader`를 바꾼 머티리얼은 확정하지 않는다. 확정하지 못하면 프로젝트 전체의 이름을 완성으로 보이고 검사는 하지 않는다.
- 없는 이름은 `Fallback`·`UsePass`로 이어지는 셰이더까지 모두 읽었을 때만 경고한다. 매크로 include, 표면 셰이더, 중복된 셰이더 이름이 있으면 경고하지 않는다. Properties에 없어도 HLSL에 같은 이름이 있으면 경고하지 않는다. 머티리얼은 그런 변수도 설정할 수 있다.
- 키워드·속성 문자열에서 정의로 이동, 참조, 호버를 준다. C#의 속성 문자열은 편집하지 않는다. 속성 이름 변경은 C#이 그 이름을 쓰면 보류한다(§6). 키워드 이름 변경은 C# 문자열도 바꾼다(§5.3).
- C# 확장의 기능을 막지 않는다. 문자열 밖에서는 색인을 기다리지 않고 바로 빈 답을 준다. 이름 변경은 `Shader.Find`의 셰이더 이름만 C#에서 시작한다.
- `unityShader.csharp.enabled`를 끄면 C#의 완성, 검사, 호버가 모두 꺼진다. 정의로 이동과 참조는 남는다.
- 에디터의 내장 셰이더와 Shader Graph가 생성하는 셰이더 이름은 소스 이름 표의 범위 밖이다. 브리지가 연결돼 있으면 `shaders.json`의 이름(05 §5)도 완성에 보이고 있는 이름으로 친다. 이름만 알기 때문에 정의로 이동은 없고, `UsePass`의 Pass 이름은 검사하지 않는다. 미해결 진단은 프로젝트의 색인된 ShaderLab 소스에서 찾지 못했다는 정보다. `Fallback Off`에는 이름 조회를 하지 않는다.
