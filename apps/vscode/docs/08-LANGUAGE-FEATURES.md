# 08. 언어 기능

## 1. 사이트 기능 → LSP

| 사이트(Monaco) | LSP / VS Code | 난이도 | 비고 |
|---|---|---|---|
| `registerDefinitionProvider` | `textDocument/definition` | 낮음 | 결과가 실제 파일(04 §4). PackageCache 파일은 읽기 전용으로 열린다 |
| `registerReferenceProvider` | `textDocument/references` | 낮음~중간 | 프로젝트 전체는 프로젝트 색인(09). 준비 전에는 열린 단위만 주고 "색인 중"을 알린다 |
| `registerHoverProvider` | `textDocument/hover` | 낮음 | 오버로드 펼치기(Monaco `canIncreaseVerbosity`)에 해당하는 VS Code 정식 API가 있는지 **확인 필요**. 없으면 오버로드를 접힌 목록으로 처음부터 보인다. 호버 코드 블록의 "분석기 타입 색칠"(`setHoverCodeTypes`)은 Monaco 전용이라 빠진다 |
| `registerCompletionItemProvider` | `textDocument/completion` + `completionItem/resolve` | 중간 | 다시 쓴다(§2) |
| `registerSignatureHelpProvider` | `textDocument/signatureHelp` | 낮음 | 구조가 같다. 색인의 오버로드도 보인다(§3) |
| `registerDocumentSymbolProvider` | `textDocument/documentSymbol` | 낮음 | ShaderLab 계층(07 §5)으로 빵부스러기까지 |
| `registerDocumentSemanticTokensProvider` | `textDocument/semanticTokens/full`(+`/delta`) | 낮음 | 엔진이 LSP 형식으로 만든다. 환경이 바뀌면 `workspace/semanticTokens/refresh` |
| 비활성 영역 흐리게(`deltaDecorations`) | `unityShader/fileView` 알림 + 클라이언트 `TextEditorDecorationType`(`opacity`) | 중간 | LSP에 표준이 없다. C/C++ 확장과 같은 방식 |
| `setModelMarkers` | `textDocument/publishDiagnostics`(또는 pull `textDocument/diagnostic`) | 낮음 | 진단 체계는 06 §5 |
| Monarch 문법 | TextMate 문법 | 중간 | 03 §7 |
| 키워드·호스트·환경 선택 UI | 사이드바 뷰, 상태 표시줄, CodeLens | 중간~높음 | 05 §3, 10 |
| include 그래프, 심볼 검색 | Webview 탭, `workspace/symbol`, 트리 뷰 | 중간 | 10 |
| — (새로) | `textDocument/rename`, `prepareRename` | 중간 | 스코프 트리(06 §4). 패키지 파일 안 심볼은 바꾸지 않는다 |
| — (새로) | `callHierarchy/*` | 낮음 | 바인더의 호출 occurrence로 |
| — (새로) | `textDocument/foldingRange` | 낮음 | ShaderLab 블록, `#if` 구간, 함수 |
| — (새로) | `textDocument/codeAction` | 중간 | §5 |
| — (새로) | `textDocument/inlayHint` | 낮음 | §6 |
| — (새로) | `textDocument/codeLens` | 낮음 | 키워드 토글, Pass 요약(05 §3.1) |

## 2. 자동 완성

### 2.1 원칙

- 엔진의 언어 서비스가 만든다(06 §2). 정규식이 아니라 **분석된 단위 + 스코프 트리 + 식 타입**으로 답한다.
- 서버는 접두어로 너무 많이 거르지 않는다. 후보를 넉넉히 주고(`isIncomplete`로 다시 묻게 하고) 퍼지 일치와 정렬은 VS Code에 맡긴다. 정렬 힌트(`sortText`)만 준다.
- 문서, 오버로드 전부, include 편집 같은 무거운 것은 `completionItem/resolve`에서 채운다.
- 커서가 꺼진 `#if` 구간에 있으면 커서 기준 프로필로 답한다(05 §3.3).
- 입력 중 깨진 코드에서도 직전 분석 결과와 지금 텍스트로 답한다. 깨진 문장이 앞 선언을 지우지 않도록 파서를 보강한다(06 §8).

### 2.2 문맥별 후보

| 문맥 | 판정 | 후보 |
|---|---|---|
| 식별자 | 기본 | 커서에서 보이는 지역·매개변수(스코프 트리), 전역 함수·변수·구조체, 매크로, intrinsic, 타입 이름(`float3`, `half4x4`, `Texture2D`, `SamplerState` ...), HLSL 키워드, include하지 않은 심볼(§3) |
| 멤버 `식.` | 파서의 빈 Member 노드 | 바인더가 계산한 `식`의 타입으로: 구조체 필드·메서드, 벡터 스위즐(`xyzw`/`rgba`, 성분 수만큼), 객체 메서드(`Sample`, `Load`, `GetDimensions` ... 그 타입에 있는 것만). `a.b.`, `arr[i].`, `GetMainLight().`도 된다 |
| 타입 자리 | 선언 시작, 캐스트, 매개변수 | 타입 이름만(내장 + 구조체 + typedef + 타입 매크로 `real3` 등) |
| 생성자 `float3(` | — | 시그니처 도움말로 성분 조합(`float3(float2, float)` ...)을 보인다 |
| 시맨틱 `: ` | 매개변수·필드·함수 뒤 `:` | `SV_POSITION`, `SV_Target[n]`, `SV_Depth`, `SV_VertexID`, `SV_InstanceID`, `SV_IsFrontFace`, `TEXCOORDn`, `NORMAL`, `TANGENT`, `COLOR` ... 스테이지에 맞는 것을 위로 |
| 전처리 지시문 `#` | 줄 첫 `#` 뒤 | 지시문 이름, Unity 전용(`#include_with_pragmas`, `#pragma`) |
| `#include "` | 문자열 안 | 프로젝트와 패키지의 논리 경로(04 §4). 폴더 단위로 이어 간다 |
| `#pragma ` | — | `vertex`, `fragment`, `target`, `require`, `multi_compile*`, `shader_feature*`, `dynamic_branch*`, `instancing_options`, `prefer_hlslcc`, `exclude_renderers`, `only_renderers` ... 그 뒤 인자: 진입 함수 이름, target 값, URP가 쓰는 키워드 집합(색인의 `keywords.json` 대응) |
| `defined(`, `#if ` | 조건 지시문 | 이 단위와 프로젝트가 선언한 키워드, 매크로 |
| `[` 렌더 상태 값 | ShaderLab | Properties 이름(07 §5) |
| ShaderLab | ShaderLab CST 위치 | 블록 키워드, 명령, 열거 값, 태그 이름·값, 속성 타입·속성(attribute) |
| 스니펫 | 빈 줄 | URP Pass 뼈대(ForwardLit, ShadowCaster, DepthOnly, DepthNormals, Meta), `CBUFFER_START(UnityPerMaterial)` 블록, 텍스처·샘플러 쌍. 사이트의 URP 템플릿에서 만든다 |

## 3. 아직 include하지 않은 심볼과 include 자동 추가

### 3.1 후보

- 프로젝트 색인(09)이 이름 → 정의 행(파일, 종류, 시그니처, 오버로드, 설명)을 준다. 이 단위에 없는 이름이면 후보에 넣고 `detail`에 "include 추가: `Lighting.hlsl`"을 붙인다. 오버로드가 여럿이면 하나의 항목에 오버로드 수를 보이고, 시그니처 도움말에서 모두 보인다.
- **이미 include했지만 꺼진 심볼**: 단위의 include 닫힘 안에 있지만 지금 프로필의 `#if`로 빠진 심볼은 include를 넣지 않는다. "`_ADDITIONAL_LIGHTS`일 때만"을 붙이고, 고르면 이름만 넣는다. 어떤 키워드가 켜는지는 색인의 프로필 마스크로 안다(사이트 Index v5와 같은 방식).

### 3.2 어느 헤더를 넣나

선언 파일을 그대로 넣으면 틀리는 경우가 많다. URP 헤더는 혼자 서지 않는다(`Core.hlsl`이 먼저 와야 한다). 예: `GetMainLight`는 `ShaderLibrary/RealtimeLights.hlsl`에 정의되지만 사용자는 보통 그것을 include하는 `ShaderLibrary/Lighting.hlsl`을 넣는다.

규칙(결정적, 점수 없음):
1. 후보 = 선언 파일 F와 F를 (간접적으로) include하는 파일들.
2. **진입 헤더**를 고른다: 패키지 셰이더(`.shader`)의 프로그램 블록이 직접 include하는 헤더 중, 그 셰이더들의 Pass 단위에서 실제로 S를 보이게 하는 것. 그런 헤더가 여럿이면 직접 include하는 셰이더 수가 많은 것, 같으면 include 닫힘이 작은 것, 같으면 경로순.
3. 진입 헤더가 없으면 F.
4. 넣을 헤더의 **선행 조건**(그 헤더를 include하는 패키지 셰이더들이 늘 먼저 include하는 헤더, 예: `Core.hlsl`)이 지금 단위에 없으면 함께 넣는다.
5. 진입 헤더 표는 프로젝트 색인을 만들 때 한 번 계산한다(09 §3).

### 3.3 어디에 넣나

- `.hlsl`: 마지막 `#include` 줄 뒤. 없으면 include guard 안 첫 줄.
- `.shader`: 커서가 있는 프로그램 블록(`HLSLPROGRAM`) 또는 그 Pass가 쓰는 `HLSLINCLUDE` 중, 같은 패키지의 include가 이미 있는 블록. 여러 Pass가 함께 쓰는 블록에 넣으면 다른 Pass에도 들어간다는 것을 `detail`에 적는다. ShaderLab CST가 블록 위치를 준다(07).
- 편집은 `additionalTextEdits`로 준다. 같은 것을 빠른 수정(§5)으로도 준다.

## 4. 진단

### 4.1 HLSL (바인더·파서에서, 06 §5)

| 코드 | 내용 | 심각도(제안) | 지금 |
|---|---|---|---|
| `HLSL_UNKNOWN_TYPE` | 알 수 없는 타입 이름(`Vector3 p`) | error | 파스 오류 + 미해결 둘 |
| `HLSL_UNRESOLVED` | 선언을 못 찾은 이름. 색인에 있으면 "include하지 않음"으로 바꿔 말한다 | warning(설정) | 있음 |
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

- 이름 바꾸기: 지역·매개변수·구조체·함수·Properties(HLSL 쪽 같이). 패키지(읽기 전용) 심볼은 거절한다.
- "함수로 추출"은 범위 밖으로 둔다.

## 6. 그 밖의 표시

- **인레이 힌트**: 매크로 타입의 실제 타입(`real3` → `half3`/`float3`, 지금 프로필 기준), 호출 인자 이름(긴 인자 목록에서만), `#endif` 뒤 짝 `#if` 조건.
- **호버 보강**: 프로젝트 색인의 심볼 설명(사이트 `symbol-descriptions.json`), 매크로의 지금 프로필 전개 결과, 비활성 줄의 "`<조건>`일 때 컴파일" 문구, 속성 이름의 Properties 정보.
- **전처리 결과 보기**: 명령 "전처리 결과 열기"가 지금 문맥(Pass, 플랫폼, 키워드)의 전처리 출력을 읽기 전용 가상 문서(`TextDocumentContentProvider`)로 연다. Unity의 "Preprocess only"와 비교할 수 있다.
- **매크로 펼쳐 보기**: 매크로 호출 위에서 명령으로, 펼친 결과를 peek로.
