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
| — (새로) | `textDocument/foldingRange` | 낮음 | ShaderLab 블록, `#if` 구간, 함수 |
| — (새로) | `textDocument/codeAction` | 중간 | §5, 키워드 켜고 끄기(§9) |
| — (새로) | `textDocument/inlayHint` | 낮음 | §6, `#pragma` 줄의 지금 값(§9) |
| — (새로) | `textDocument/codeLens` | 낮음 | Pass 머리의 요약만(05 §3.1). 키워드는 인레이 힌트와 코드 액션(§9) |

## 2. 자동 완성

### 2.1 원칙

- 엔진의 언어 서비스가 만든다(06 §2). 정규식이 아니라 **분석된 단위 + 스코프 트리 + 식 타입**으로 답한다.
- 서버는 접두어로 너무 많이 거르지 않는다. 후보를 넉넉히 주고(`isIncomplete`로 다시 묻게 하고) 퍼지 일치와 정렬은 VS Code에 맡긴다. 정렬 힌트(`sortText`)만 준다.
- 문서, 오버로드 전부, include 편집 같은 무거운 것은 `completionItem/resolve`에서 채운다. 문서는 호버(§8)와 같은 마크다운이다.
- 항목 모양: `label`은 이름, `labelDetails.detail`은 짧은 시그니처(`(float3 n)`), `labelDetails.description`은 출처(`Lighting.hlsl`, 패키지 이름. 지역·매개변수는 없음). 같은 이름이 여럿이어도 목록에서 바로 구별된다.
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
| 스니펫 | 빈 줄 | SubShader 안에서 URP Lit의 include를 찾으면 Pass 뼈대(ForwardLit, ShadowCaster, DepthOnly, DepthNormals, Meta), Pass 안에서는 `Blend` 프리셋(알파, 미리 곱한 알파, 더하기, 곱하기). HLSL 선언 자리에서 관련 매크로를 찾으면 `CBUFFER_START(UnityPerMaterial)` 블록과 텍스처·샘플러 쌍. Pass 뼈대는 웹 템플릿과 ShaderLab 출력기를 공유하며, 기본 Lit 입력 헤더를 스니펫 탭으로 바꿀 수 있다 |

## 3. 아직 include하지 않은 심볼과 include 자동 추가

### 3.1 후보

- 프로젝트 색인(09)이 이름 → 정의 행(파일, 종류, 시그니처, 오버로드, 설명)을 준다. 이 단위에 없는 이름이면 후보에 넣고 `labelDetails.description`에 "+ include `Lighting.hlsl`"을 붙인다. 오버로드가 여럿이면 하나의 항목에 오버로드 수를 보이고, 시그니처 도움말에서 모두 보인다.
- URP만 해도 이런 심볼이 수천 개라 처음부터 섞으면 목록이 묻힌다. 식별자를 두 글자 이상 입력했을 때만 넣고(그 전에는 `isIncomplete`로 다시 묻게 한다), `sortText`로 이 단위에서 보이는 후보들 뒤에 둔다. `unityShader.completion.autoInclude`를 끄면 넣지 않는다.
- **이미 include했지만 꺼진 심볼**: 단위의 include 닫힘 안에 있지만 지금 프로필의 `#if`로 빠진 심볼은 include를 넣지 않는다. `labelDetails.description`에 "`_ADDITIONAL_LIGHTS`일 때"를 붙이고, 고르면 이름만 넣는다. 취소선(`CompletionItemTag.Deprecated`)은 "쓰면 안 된다"로 읽히므로 쓰지 않는다. 색인의 프로필 마스크로 조건 후보를 찾고 실제 키워드 조합으로 확인한다(09 §5).

### 3.2 어느 헤더를 넣나

선언 파일을 그대로 넣으면 틀리는 경우가 많다. URP 헤더는 혼자 서지 않는다(`Core.hlsl`이 먼저 와야 한다). 예: `GetMainLight`는 `ShaderLibrary/RealtimeLights.hlsl`에 정의되지만 사용자는 보통 그것을 include하는 `ShaderLibrary/Lighting.hlsl`을 넣는다.

규칙(결정적, 점수 없음):
1. 후보 = 선언 파일 F와 F를 (간접적으로) include하는 파일들.
2. **진입 헤더**를 고른다: 패키지 셰이더(`.shader`)의 프로그램 블록이 직접 include하는 헤더 중, 그 셰이더들의 Pass 단위에서 실제로 S를 보이게 하는 것. 그런 헤더가 여럿이면 직접 include하는 셰이더 수가 많은 것, 같으면 include 닫힘이 작은 것, 같으면 경로순.
3. 진입 헤더가 없으면 F.
4. 넣을 헤더의 **선행 조건**(그 헤더를 include하는 패키지 셰이더들이 늘 먼저 include하는 헤더, 예: `Core.hlsl`)이 지금 단위에 없으면 함께 넣는다.
5. 진입 헤더 표는 처음 색인을 만들 때 계산하고 선언이나 include 관계가 바뀌면 영향을 받는 행을 다시 계산한다(09 §6).

### 3.3 어디에 넣나

- `.hlsl`: 마지막 `#include` 줄 뒤. 없으면 include guard 안 첫 줄.
- `.shader`: 커서가 있는 프로그램 블록(`HLSLPROGRAM`) 또는 그 Pass가 쓰는 `HLSLINCLUDE` 중, 같은 패키지의 include가 이미 있는 블록. 여러 Pass가 함께 쓰는 블록에 넣으면 다른 Pass에도 들어간다는 것을 `detail`에 적는다. ShaderLab CST가 블록 위치를 준다(07).
- 자동 추가와 빠른 수정은 최신 버퍼에 후보 편집을 가상으로 적용해 확인한다. 원하는 선언으로 연결되고 공유 블록을 쓰는 다른 Pass에도 새 오류가 없을 때만 `additionalTextEdits`나 빠른 수정을 제공한다. 확인하지 못하면 이름 완성만 제공한다.

## 4. 진단

### 4.1 HLSL (바인더·파서에서, 06 §5)

| 코드 | 내용 | 심각도(제안) | 지금 |
|---|---|---|---|
| `HLSL_UNKNOWN_TYPE` | 알 수 없는 타입 이름(`Vector3 p`) | error | 파스 오류 + 미해결 둘 |
| `HLSL_UNRESOLVED` | 선언을 못 찾은 이름. 진입 헤더를 추가해 해당 선언으로 연결됨을 확인하면 "include하지 않음"으로 바꿔 말한다 | warning(설정) | 있음 |
| `HLSL_NOT_INCLUDED` | 프로젝트에 있지만 include하지 않은 심볼 | error | 없음 |
| `HLSL_INACTIVE_SYMBOL` | include했지만 지금 프로필에서 꺼진 심볼 | warning | 없음 |
| `HLSL_NO_OVERLOAD` | 맞는 오버로드 없음, 후보 목록을 관련 위치로 | error | 바인더만 안다 |
| `HLSL_AMBIGUOUS_CALL` | 모호한 호출 | error | 바인더만 안다 |
| `HLSL_ARG_COUNT` | 인자 수 | error | 없음 |
| `HLSL_CONSTRUCTOR_ARITY` | `float3(1, 2)` 성분 수 | error | 없음 |
| `HLSL_SWIZZLE_RANGE` | `float3`에 `.w` | error | 없음 |
| `HLSL_IMPLICIT_TRUNCATION` | `float3 = float4` | warning | 없음 |
| `HLSL_MISSING_RETURN` | 값 반환 함수의 끝에 return 없음 | error(**확인 필요**: FXC/DXC 동작 차이) | 없음 |
| `HLSL_ENTRY_NOT_FOUND` | `#pragma vertex X`의 X가 없음 | error | 없음 |
| `HLSL_ENTRY_SEMANTIC` | 프래그먼트 반환에 `SV_Target` 없음 등 | error | 없음 |
| `HLSL_SHADER_MODEL` | `#pragma target`보다 높은 Shader Model의 intrinsic(`WaveActiveSum` 등) | warning | 없음 |
| `HLSL_CSHARP_HABIT` | C# 습관(§5.2) | error + 빠른 수정 | 없음 |
| `HLSL_PARSE` | 그 밖의 파스 오류 | error | warning으로 있음 |
| `PP_*` | 전처리 진단(정의되지 않은 매크로 함수 호출, include 못 찾음 ...) | 지금 규칙 | 있음 |

### 4.2 ShaderLab과 프로젝트 (07 §5)

`SL_UNKNOWN_COMMAND`, `SL_BAD_VALUE`(열거 값), `SL_PROPERTY_DEFAULT`(기본값 모양), `SL_PROPERTY_TYPE_MISMATCH`(Properties ↔ HLSL 타입), `SL_MISSING_ST`(`TRANSFORM_TEX`에 `_X_ST` 없음), `SL_SRP_BATCHER`(Pass 사이 `UnityPerMaterial` 다름, 버퍼 밖 머티리얼 속성), `SL_TOGGLE_KEYWORD`(토글 키워드가 어느 Pass에도 선언되지 않음), `SL_DUPLICATE_LIGHTMODE`, `SL_USEPASS_NOT_FOUND`, `SL_FALLBACK_NOT_FOUND`.

### 4.3 출처와 시점

| 출처 | 시점 | 비고 |
|---|---|---|
| 분석기(지금 프로필) | 입력 중(디바운스) | 열린 파일 |
| 분석기(변형 전체) | 저장 때 또는 백그라운드 | "`_KW`일 때만" 표시(05 §4.1) |
| Unity 컴파일러(에디터 브리지) | Unity가 셰이더를 가져온 뒤 | `source: "unity"`. 분석기와 같은 위치·같은 뜻이면 Unity 것을 남긴다 |

## 5. 코드 액션

### 5.1 빠른 수정

| 진단 | 수정 |
|---|---|
| `HLSL_NOT_INCLUDED` | `#include "…"` 추가(§3.2, §3.3) |
| `HLSL_INACTIVE_SYMBOL` | 미리보기에서 그 키워드 켜기 / 코드를 그 키워드의 `#if`로 감싸기 |
| `HLSL_UNKNOWN_TYPE`, `HLSL_UNRESOLVED` | 비슷한 이름(편집 거리)으로 바꾸기 |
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

- 2g는 열린 Assets 파일의 지역 변수와 매개변수, `.shader` 안의 함수와 구조체를 바꾼다. 해당 구문을 분석한 단위의 바인딩과 원본 토큰을 대조한다. 다른 파일의 편집에는 3h의 프로젝트 검증이 필요하다. Properties와 HLSL을 함께 바꾸는 기능은 4단계 연결 검사와 함께 넣는다.
- 진입 함수는 현재 분석되는 `#pragma vertex`, `#pragma fragment` 같은 단계 지시문도 함께 바꾼다. Built-in Surface Shader 진입 함수는 표면 셰이더의 생성 Pass 분석이 필요하다.
- Pass 이름(`Name "ForwardLit"`)을 바꾸면 `UsePass "셰이더/PASS"` 참조도 바꾸고, `UsePass` 쪽은 대문자로 쓴다(Unity가 대문자로 비교한다, 09 §2). 셰이더 이름(`Shader "…"`)을 바꾸면 `Fallback`, `UsePass`, C#의 `Shader.Find`(§11)를 함께 바꾼다.

**이름 변경을 허용하는 조건**

1. `prepareRename`에서 대상 선언과 편집 가능한 원문 범위를 확인한다. 읽기 전용 패키지와 원문 위치를 하나로 정할 수 없는 매크로 전개는 거절한다.
2. `rename`에서 현재 문서와 분석 단위를 다시 확인한다. 같은 선언에 바인딩된 원본 위치를 고르고 가려진 동명 심볼과 다른 오버로드를 유지한다. 조건부 코드가 호출의 인자 타입을 바꿀 수 있는 오버로드 이름 변경, 바인딩을 확인할 수 없는 참조, 새 이름의 충돌은 편집 전체를 보류한다.
3. 3h의 프로젝트 전체 변경에서는 색인으로 다른 파일과 프로필의 참조를 확인한 뒤, 가상 편집 후 이름 충돌과 참조 대상 변경을 검사한다. 변경안 반환 직전에 문서 버전과 닫힌 파일 내용, 분석 환경을 대조한다.

- "함수로 추출"은 범위 밖으로 둔다.

## 6. 그 밖의 표시

- **인레이 힌트**: 매크로 타입의 실제 타입(`real3` → `half3`/`float3`, 지금 프로필 기준), 호출 인자 이름(긴 인자 목록에서만), `#endif` 뒤 짝 `#if` 조건, `#pragma` 줄의 지금 키워드 값(§9).
- **전처리 결과 보기**: 명령 "전처리 결과 열기"가 지금 문맥(Pass, 플랫폼, 키워드)의 전처리 출력을 읽기 전용 가상 문서(`TextDocumentContentProvider`)로 연다. Unity의 "Preprocess only"와 비교할 수 있다.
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
2. 설명 한 문장: 프로젝트 색인의 심볼 설명(사이트 `symbol-descriptions.json`), builtin 설명, 선언 위 주석.
3. 위치: `RealtimeLights.hlsl:248 · URP 17 · 읽기 전용`. 파일 이름은 그 줄로 가는 링크.
4. 조건과 전개: 매크로의 지금 프로필 전개, 주입 매크로(`UNITY_VERSION`, `SHADER_API_*`)의 이 프로젝트에서의 값, 프로필이 건너뛰는 `#define`, 버려진 매크로 인자의 효과 있는 정의.
5. 링크 줄: "선언 N개"(오버로드나 다른 갈래의 정의가 있을 때, §7의 선언으로 이동), 심볼 상세(10 §3).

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
- **코드 액션**(Ctrl+.): 키워드 이름 위(`#pragma` 줄, `#if`, `#ifdef`, `defined(...)`)에서 "미리보기에서 `_X` 켜기" 또는 "끄기". 꺼진 구간 안이나 그 `#if` 줄에서는 "이 구간 켜기(+`_X`)"(05 §3.3의 조합). 편집 없이 명령만 가진 코드 액션이다.
- **모양**: 키워드 이름(`#pragma` 줄, `#if` 조건)에 상태를 보인다. Rider와 같은 구분에 값의 출처를 더했다.

  | 상태 | 뜻 | 모양 |
  |---|---|---|
  | 미리보기로 켬 | 사용자가 미리보기에서 켰다 | 굵게 + 밑줄 |
  | 켬 | 프로젝트 값(렌더링 환경, 머티리얼, 브리지)이 켰다 | 굵게 |
  | 기본으로 켬 | 그룹에 `_`가 없어 Unity가 그룹의 첫 키워드를 쓴다 | 기울임 |
  | 꺼짐 | — | 그대로 |
  | 밀려남 | 켜졌지만 같은 그룹의 다른 키워드에 밀려 쓰이지 않는다 | 취소선 |

  미리보기는 한 그룹에 하나만 켜므로(엔진 `profile/keyword-selection.ts`) 밀려남은 미리보기에서 생기지 않는다. 머티리얼의 `m_ValidKeywords`나 브리지가 준 값이 한 그룹에서 둘 이상을 켤 때만 생긴다. 그 키워드 위의 코드 액션 "충돌하는 키워드 끄기"가 미리보기에서 나머지를 끈다. 둘 이상 켜졌을 때 Unity가 어느 것을 쓰는지는 오라클 프로젝트로 확인한다(12 §4). 호버는 상태와 함께 값을 정한 곳(렌더링 환경, 머티리얼 이름, 미리보기)을 보인다(§8). 시맨틱 토큰으로는 모든 테마에서 굵게·밑줄을 보장할 수 없으므로 `unityShader/fileView`(03 §4)가 키워드 자리와 상태를 보내고 클라이언트가 데코레이션으로 그린다.
- **꺼진 갈래 힌트**: 지금 프로필에서 꺼진 `#if`, `#elif`, `#else` 줄 끝에 그 갈래를 켜는 키워드를 보인다: `◂ +_ADDITIONAL_LIGHTS`(`requiredKeywords`, 05 §3.3). 누르면 미리보기에서 켠다. 켜는 조합이 없으면(플랫폼 조건 등) 보이지 않는다. 기본은 프로젝트 파일에서만이다(`unityShader.inlayHints.inactiveBranches`: `project`, `all`, `off`). 패키지 파일에는 꺼진 `#if`가 수백 개라 소음이 된다. Rider의 Code Vision 힌트와 같은 일을 줄을 끼워 넣지 않고 한다.
- **단축키**: Rider가 쓰는 동작은 VS Code에 같은 자리가 있다: 코드 액션(Rider의 Alt+Enter → Ctrl+.), 정의(F12), 참조(Shift+F12), 이름 바꾸기(F2), 호버 열기(Ctrl+K Ctrl+I). 확장은 두 명령에 단축키를 더한다. "키워드 고르기"는 Rider의 Variants 위젯에 해당하고, 지금 셰이더의 키워드 그룹과 옵션을 QuickPick 하나로 고른다. 다른 하나는 "미리보기 되돌리기"다. 셰이더 파일에서만 동작하게 한다(`when: editorLangId == shaderlab || editorLangId == hlsl`). 키 조합은 VS Code 기본 단축키와 겹치지 않는 것으로 4단계에서 정한다(12 §4).
- **CodeLens**는 Pass 머리에만 둔다: `ForwardLit · UniversalForward · 변형 약 N개`(05 §3.1, §4.2).
- 미리보기가 바뀌면 서버는 인레이 힌트와 CodeLens도 다시 그리게 한다(`workspace/inlayHint/refresh`, `workspace/codeLens/refresh`).

## 10. 비활성 구간 흐리게

- `unityShader/fileView` 알림(03 §4)의 비활성 줄 범위와 꺼진 매크로 이름(지시문이 검사하는데 지금 키워드로 정의되지 않은 이름)을 클라이언트가 데코레이션으로 흐리게 그린다. 정도는 `unityShader.inactiveCode.opacity`. 흐리게 대신 배경색을 원하면 `unityShader.inactiveCode.background`를 켠다. 색은 확장이 정의하는 테마 색 `unityShader.inactiveCodeBackground`라서 테마가 바꿀 수 있다.
- LSP 표준 안인 "진단 + `Unnecessary` 태그"(rust-analyzer의 `inactive-code`)는 쓰지 않는다. 사용자는 그 진단을 끄는 것 말고는 모양을 바꿀 수 없고(`editorUnnecessaryCode.opacity`를 안 쓰는 코드와 함께 쓴다), rust-analyzer 소스에도 "This shouldn't be a diagnostic"라는 주석이 있다. clangd는 17부터 전용 알림(`textDocument/inactiveRegions`)으로 옮겼고, vscode-clangd는 투명도와 배경색 방식을 설정으로 고른다. 같은 길을 간다.
- 클라이언트가 이 알림을 받는다고 알리지 않으면(초기화 때 `capabilities.experimental.unityShaderFileView`), 서버는 같은 비활성 줄을 Hint 심각도 + `Unnecessary` 태그 진단으로 보낸다. Neovim, Zed 같은 클라이언트도 흐리게를 얻는다(shader-validator가 모든 클라이언트에 쓰는 방식). VS Code 확장은 알리므로 이 진단이 생기지 않는다. clangd도 클라이언트가 전용 알림을 지원하면 비활성 구간을 시맨틱 토큰에서 뺀다.

## 11. C# 파일 안의 셰이더 이름, 키워드, 속성 이름

Rider는 C#의 `Shader.Find("…")`에서 셰이더 이름을 완성하고 그 셰이더로 이동한다. 같은 자리를 키워드와 속성 이름까지 넓힌다. 키워드 이름 오타는 컴파일 오류 없이 "아무 일도 안 일어나는" 흔한 버그다.

| 호출(문자열 인자) | 완성 | 검사 |
|---|---|---|
| `Shader.Find("` | 셰이더 이름(09 §2 셰이더 이름 표). 고르면 그 셰이더로 이동도 된다 | 없는 이름 |
| `EnableKeyword("`, `DisableKeyword("`, `IsKeywordEnabled("`, `SetKeyword`, `new LocalKeyword(…, "` | 프로젝트가 선언한 키워드(09 §2 키워드 목록). `Shader.EnableKeyword`(전역)이면 전역 키워드(`_local`이 아닌 것)만 | 어느 셰이더도 선언하지 않은 키워드 |
| `SetFloat("`, `SetColor("`, `SetVector("`, `SetTexture("`, `HasProperty("`, `Shader.PropertyToID("` | Properties 이름(07 §5) | 어느 셰이더에도 없는 이름 |

- C# 분석은 하지 않는다. 문자열 리터럴 바로 앞의 호출 이름만 본다. 받는 쪽 머티리얼의 셰이더를 모르므로 후보는 프로젝트 전체에서 오고, 검사는 information 심각도로 둔다.
- 서버는 C# 문서(`csharp`)를 이것만을 위해 받는다. 다른 C# 기능(C# Dev Kit 등)과 겹치지 않는다. `unityShader.csharp.enabled`로 끈다.
