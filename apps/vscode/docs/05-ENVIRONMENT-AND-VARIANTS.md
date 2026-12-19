# 05. 키워드, 환경, 변형

사이트는 사용자가 프리셋과 키워드를 직접 고른다. 확장은 **기본값을 프로젝트의 실제 설정에서 읽고**, 사용자는 그 위에 **미리보기로 잠시 켜고 끈다.** 미리보기는 프로젝트 파일에 쓰지 않는다.

## 1. 키워드가 정해지는 층

| 층 | 예 | 출처 |
|---|---|---|
| 플랫폼 | `SHADER_API_D3D11`, `SHADER_API_MOBILE` | 에디터가 그리는 그래픽 API(Scene·Game 뷰). 빌드는 빌드 타깃의 API |
| URP 설정 | `_MAIN_LIGHT_SHADOWS`, `_ADDITIONAL_LIGHTS`, `_FORWARD_PLUS`, 디퍼드 | 현재 품질 레벨의 URP Asset, Renderer, Renderer Feature |
| 장면 | 포그 모드, 혼합 조명(`LIGHTMAP_SHADOW_MIXING`, `SHADOWS_SHADOWMASK`) | 장면 조명 설정. 장면마다 다르다 |
| 머티리얼, 오브젝트 | `_NORMALMAP`, `_ALPHATEST_ON`, `LIGHTMAP_ON`, `INSTANCING_ON` | 머티리얼 칸(§3.4), 렌더러 상태 |

엔진의 `profile/rendering-environment.ts`가 두 번째 층(URP 설정 → 키워드)을 이미 갖고 있다(근거: 사이트 `docs/reviews/urp-settings-keywords-2026-12-01.md`, 오라클 대조: `docs/reviews/rendering-environment-oracle-2026-12-02.md`). 확장은 이 모델을 그대로 쓰고(06 §7) 입력만 실제 값으로 바꾼다.

## 2. 실제 설정 읽기 A: 정적 읽기 (Unity 실행 불필요, MVP)

Unity 에셋은 기본 직렬화 설정에서 텍스트 YAML이다.
- `ProjectSettings/GraphicsSettings.asset`, `QualitySettings.asset`에서 품질 레벨별 Render Pipeline Asset의 GUID를 읽는다.
- `.meta`로 GUID를 경로로 바꾸고, URP Asset과 Renderer Data의 필드를 읽어 환경 모델에 넣는다.
- 머티리얼 키워드는 `.mat`의 `m_ValidKeywords`에서 읽는다. 셰이더 GUID로 그 셰이더를 쓰는 머티리얼을 찾는다. Assets 전체를 훑으므로 3단계 색인의 머티리얼 표(09 §2)가 하고, 지금은 URP 설정만 읽는다. 어느 머티리얼의 값을 쓰는지는 머티리얼 칸(§3.4)이 정한다.

한계:
- 필드 이름이 URP 버전마다 바뀔 수 있다(04 §6의 버전별 대응표).
- 정적 읽기의 플랫폼은 에디터가 그리는 그래픽 API다: Player 설정(`ProjectSettings.asset`의 `m_BuildTargetGraphicsAPIs`)에서 에디터 OS 목록의 첫 API, Auto Graphics API면 에디터가 버전과 OS로 고르는 API. 설정 `unityShader.platform`이 앞선다. 규칙과 근거는 `docs/architecture/VSCODE_EXTENSION.md` §2.4. 그래픽 하드웨어 때문에 다음 API로 넘어가거나 명령줄로 강제한 것은 모르고, 브리지(§5)가 에디터의 실제 API를 알려 주면 `auto`는 그것을 따른다.
- 활성 빌드 타깃은 `Library/`의 바이너리 파일(`EditorUserBuildSettings.asset`, Unity 6의 `BuildProfileContext.asset`)에 있어 읽지 못한다(6000.7.0f1에서 확인). 빌드 타깃의 갈래는 설정이나 미리보기(§3)로 본다.
- 런타임에 스크립트가 켜는 전역 키워드는 알 수 없다.
- 바이너리 직렬화 프로젝트는 읽지 못한다. "Force Text가 아님"을 알리고 프리셋으로 대신한다.

## 3. 미리보기

**원칙.** 키워드의 값은 프로젝트가 정한다: 렌더링 환경(URP Asset·Renderer 설정, §2), 머티리얼(`.mat`), 에디터 브리지(§5). 사용자는 그 위에서 미리보기로 바꿔 본다. 다른 도구의 상호작용은 가져온다. JetBrains Rider의 Unity 셰이더 지원에서 키워드 상태 표시, 키워드 위에서 켜고 끄기, 꺼진 갈래 힌트, include 지점 문맥, 되돌리기 범위, 단축키를 가져온다(08 §9). 값을 사용자가 손으로만 고르는 모델(Rider의 Variants 위젯, shader-validator의 변형)은 따르지 않는다.

이 확장만 하는 것:
- 값의 출처가 프로젝트다. Rider의 헤더 문맥 `Auto`는 키워드를 모두 끈 기본 문맥이다.
- 꺼진 구간 안에서도 완성·호버·시그니처가 된다(§3.3). Rider는 꺼진 갈래에 하이라이트와 검사가 없어 문맥을 직접 바꿔야 한다.
- 변형 전체 진단("`_KW`일 때만")과 변형 수 추정(§4).
- 머티리얼 칸(§3.4): 새 머티리얼의 기본 키워드, 프로젝트 머티리얼, Unity로 잰 URP 셰이더 내장 프리셋.
- Unity로 잰 주입 define(버전별), 그룹 기본값과 암묵 키워드, 스테이지별 `<KEYWORD>_KEYWORD_DECLARED`(엔진 `unit/unity-pass-unit.ts`).
- 미리보기는 한 그룹에 하나만 켠다. 미리보기는 변형 하나를 보는 일이기 때문이다. 입력 데이터가 한 그룹에서 둘 이상을 켜면 "밀려남"으로 보인다(08 §9).

### 3.1 상태 표시줄과 뷰

- 상태 표시줄: `Lit.shader › ForwardLit · d3d12 · PC High · Rock.mat · 미리보기 2`. 누르면 사이드바의 문맥 뷰로 간다(10 §2).
- 고를 수 있는 것: 품질 레벨(URP Asset), 플랫폼, 장면 가정(포그, 혼합 조명), 머티리얼 칸(§3.4), 호스트 Pass.
- **키워드 토글**: 지금 파일의 키워드 그룹(`multi_compile*`, `shader_feature*`)을 체크 박스 트리로 켜고 끈다. 한 그룹은 하나만 켜진다(엔진 `profile/keyword-selection.ts`). 프로젝트 값과 다른 항목에는 "미리보기" 표시를 붙인다.
- **편집기 안**: `#pragma` 줄 끝 인레이 힌트(그 그룹의 지금 값, 누르면 고르기), 키워드 이름 위 코드 액션(켜기·끄기), 키워드 이름의 상태 모양, Pass 머리 위 CodeLens "ForwardLit · UniversalForward · 변형 약 N개"(08 §9).
- **"프로젝트 설정으로 되돌리기"** 명령. 범위는 "이 셰이더"와 "전부" 둘이다(Rider의 "이 문맥 / 모든 문맥").

### 3.2 범위와 호스트

- 미리보기는 셰이더 파일 단위로 둔다. 그 셰이더가 include하는 헤더에도 같이 적용된다.
- **호스트 Pass 자동 선택**: 헤더(`.hlsl`)를 열면 그 헤더를 include하는 프로젝트의 `.shader`와 Pass를 역 include 그래프(09 §4)로 찾아 기본 호스트로 쓴다. 엔진의 `autoHostPass` 규칙(Forward 계열 우선)을 그대로 쓴다. 여럿이면 문맥 뷰에서 바꾼다.
- 프로젝트 색인(3단계) 전에는 **열린 `.shader` 파일** 중 그 헤더가 include 닫힘에 든 것에서 같은 규칙으로 고른다. 없으면 호스트 없이 헤더만 분석한다. shader-validator의 `automaticVariantDiscovery`와 같은 방식이다(그쪽은 처음 찾은 파일을 쓴다).
- 호스트 후보는 `Auto`(위 규칙으로 고른 것)와 include 지점 목록으로 보인다: `Lit.shader › ForwardLit (14줄)`. 같은 셰이더의 Pass 여럿이 include하면 Pass마다 한 줄이다(Rider의 Context 위젯과 같은 표기).
- 바뀌면 클라이언트가 `unityShader/setPreview`를 보내고, 서버는 시맨틱 토큰, 흐리게, 진단, 인레이 힌트, CodeLens를 다시 계산한다.

### 3.3 커서 기준 프로필

문제: 커서가 지금 프로필에서 꺼진 `#if` 구간에 있으면 그 구간에는 분석된 토큰이 없어 자동 완성, 호버, 시그니처가 모두 없다. 키워드 구간 안에서 코드를 쓰는 일은 흔하다(`#if defined(_NORMALMAP)` 안).

해결: **입력 질의(완성, 호버, 시그니처)는 커서 위치를 켜는 프로필로 답한다.**
1. 커서 줄이 지금 프로필에서 비활성이면, 그 줄을 감싼 조건 지시문 사슬을 모은다(엔진에 `inactiveCondition`의 바탕이 있다).
2. 후보 키워드 = 조건에 나오는 이름 ∩ 이 단위가 선언한 키워드.
3. 지금 프로필에 후보를 하나씩(필요하면 둘씩) 더해 그 줄이 켜지는 가장 작은 조합을 찾는다. 키워드 하나짜리 조합은 프로젝트 색인의 프로필 비트(사이트 Index v6와 같은 방식)로 미리 알 수 있다.
4. 그 프로필로 분석해 답한다. 흐리게와 진단은 사용자의 프로필 그대로 둔다(화면이 커서를 따라 바뀌지 않게).
5. 호버와 상태 표시줄에 임시 키워드를 `+_NORMALMAP`처럼 보인다. 상태 표시줄은 현재 커서 줄과 문서 버전에 대해서만 표시하고, 이동하거나 입력하면 이전 표시를 지운다.

둘까지 추가해도 활성화되지 않으면 완성·시그니처는 비우고 호버에 확인한 조건 사슬을 보인다. 다른 플랫폼으로 바꾸거나 같은 그룹의 기존 선택을 해제할 경우는 이 검색 범위 밖이다.

3의 조합은 언어 서비스의 `requiredKeywords`(03 §3)가 준다. "이 구간 켜기" 코드 액션과 꺼진 줄 호버의 [미리보기에서 켜기] 링크(08 §8, §9)는 이 결과를 명령 인자로 싣고, 누르면 그대로 `unityShader/setPreview`로 간다. 클라이언트가 따로 묻는 요청은 두지 않는다. shader-validator의 `textDocument/requiredDefines`는 그 파일의 조건만 보고 복잡한 조건은 무시한다. 여기서는 단위를 다시 분석해 확인하므로 include한 헤더의 조건과 지금 프로필까지 반영된다.

### 3.4 머티리얼 칸

셰이더 하나에 머티리얼 칸 하나를 둔다. 칸의 값이 그 셰이더의 머티리얼 키워드(§1 표의 넷째 층)를 정한다. 헤더는 호스트 셰이더의 칸을 따른다(§3.2).

| 칸의 값 | 키워드 | 쓸 수 있을 때 |
|---|---|---|
| **새 머티리얼**(기본값) | 그 셰이더로 머티리얼을 새로 만들었을 때 켜지는 키워드. Properties의 기본값과 키워드 드로어(이름 규칙은 07 §5)로 계산한다: `[Toggle(_FOO)]`는 기본값이 1이면 `_FOO`, `[ToggleOff]`는 0이면 `<이름>_OFF`, `[KeywordEnum]`은 기본으로 고른 항목의 키워드. `[ToggleUI]`·`[Enum]`은 키워드를 만들지 않는다 | 늘. 프로젝트를 훑지 않아도 답이 하나로 정해진다 |
| **프로젝트 머티리얼** | 고른 `.mat`의 `m_ValidKeywords` 그대로 | 머티리얼 표(09 §2)가 생긴 뒤(3단계) |
| **프리셋** | URP 셰이더 내장 프리셋, 사용자 프리셋(아래) | 4단계 |
| **Unity에서 선택한 머티리얼** | 브리지의 `selection.json`(§5). Unity에서 선택을 바꾸면 따라 바뀐다 | 브리지를 설치했을 때(5단계) |

- **합치지 않고, 말없이 고르지 않는다.** 여러 머티리얼의 키워드를 합치면 어느 머티리얼도 쓰지 않는 조합(`_ALPHATEST_ON`과 `_SURFACE_TYPE_TRANSPARENT`)이나 한 그룹의 둘(Lit의 `shader_feature_local _ _DETAIL_MULX2 _DETAIL_SCALED`)이 함께 켜진다. 머티리얼이 하나뿐이어도 저절로 고르지 않는다. 두 번째 머티리얼이 생기면 보기가 말없이 바뀌기 때문이다. 대신 칸의 도움말과 문맥 뷰에 "이 셰이더를 쓰는 머티리얼 N개"를 보여 한 번에 고르게 한다.
- **미리보기는 칸 위에서 바꾼다.** 순서는 미리보기 > 머티리얼 칸이다. 프리셋에 없는 조합은 프리셋을 고른 뒤 미리보기로 더 켠다(투명 프리셋 + `_NORMALMAP`). "프로젝트 설정으로 되돌리기"(§3.1)는 미리보기만 지운다. 칸은 칸에서 바꾼다.
- **Pass마다**: 칸의 키워드 중 그 Pass가 선언한 것만 켜진다. Unity에서도 Pass가 선언하지 않은 머티리얼 키워드는 그 Pass에 아무 일도 하지 않는다.
- **보이는 곳**: 상태 표시줄 `… · Rock.mat`(프리셋이면 그 이름, 새 머티리얼이면 표시 없음. 도움말에는 늘 적는다), 문맥 뷰의 머티리얼 항목(누르면 QuickPick: 새 머티리얼 / 프로젝트 머티리얼(경로와 함께) / 프리셋), 키워드 호버의 "값을 정한 곳"(08 §8).
- **남기는 곳**: 셰이더마다 고른 값을 프로젝트 파일에는 쓰지 않는다. 고른 `.mat`이 지워지거나 다른 셰이더로 바뀌면 새 머티리얼로 돌아가고 한 번 알린다. 작업 공간 상태에 둘지는 미리보기를 남기는 곳과 함께 정한다(12 §2).

새 머티리얼의 한계:
- `CustomEditor`(ShaderGUI)가 있는 셰이더는 C# 코드가 키워드를 정한다. URP Lit의 `_NORMALMAP`은 노멀 맵을 넣을 때 ShaderGUI가 켠다. 확장은 C#을 실행하지 않으므로 드로어로 계산한 값을 쓰고 도움말에 "드로어 기준"이라고 적는다. URP 셰이더는 아래 내장 프리셋의 "기본"이 측정값이라 그것을 쓴다.
- Unity가 새 머티리얼에 드로어의 키워드를 실제로 넣는지는 확인 필요(12 §4).

**URP 내장 프리셋.**
- 대상: Lit, ComplexLit, SimpleLit, BakedLit, Unlit. 셰이더마다 머티리얼 인스펙터의 흔한 설정 묶음: 기본(새 머티리얼), 알파 클립, 투명(알파, 프리멀티플라이, 가산, 곱하기), 스페큘러 워크플로, 노멀 맵, 디테일 맵, 에미션. 셰이더에 없는 설정은 뺀다.
- 손으로 쓰지 않고 오라클로 잰다(사이트 `tools/oracle/`의 방식). URP의 키워드는 머티리얼 인스펙터의 C# 코드가 정하고 버전마다 바뀌기 때문이다. Unity 배치 모드에서 묶음마다 머티리얼을 만들고, 인스펙터에서 하는 일(표면 형식 고르기, 텍스처 넣기)을 속성 값으로 흉내 낸 뒤 ShaderGUI의 키워드 설정을 거쳐 키워드를 읽는다. 쓸 API(`ShaderGUI.ValidateMaterial`, URP의 `BaseShaderGUI.SetMaterialKeywords` 계열)는 측정 때 정한다.
- 결과는 URP 버전별 엔진 데이터(생성 파일)로 둔다. 사이트의 키워드 고르기도 같은 데이터를 쓸 수 있다. 프로젝트의 URP 버전에 측정값이 없으면 가장 가까운 버전을 쓰고 도움말에 그 버전을 적는다.

**사용자 프리셋.** 칸의 값과 미리보기를 합친 지금의 키워드 선택에 이름을 붙여 저장하고, 같은 셰이더의 칸에서 고른다. 어디에 둘지(작업 공간 상태, 사용자 설정, 프로젝트 안 파일)는 12 §2.

## 4. 변형 전체 진단과 변형 수

### 4.1 변형 전체 진단

지금 프로필에서 꺼진 코드는 검사되지 않는다. `_NORMALMAP` 구간의 오타는 그 키워드를 켜기 전까지 보이지 않는다. Unity에서는 그 머티리얼이 쓰일 때 터진다.

- 단위마다 **기본 프로필 + 선언한 키워드 하나씩 켠 프로필**로 분석한다. 사이트 색인 생성기가 이미 같은 방식으로 프로필을 돈다(비트 0 = 키워드 없음, 비트 k = 키워드 k 하나).
- 각 프로필의 진단을 모아 같은 진단은 합치고, 일부 프로필에서만 나는 것은 메시지에 "`_NORMALMAP`일 때만"을 붙인다. 관련 위치(`relatedInformation`)에 그 키워드를 선언한 `#pragma` 줄을 단다.
- 작업 스레드에서 돈다(03 §2). 설정 `unityShader.diagnostics.variants`: `off`, `onSave`(기본), `background`.
- 이 진단은 단일 키워드 표본만 검사하므로 여러 키워드를 함께 켜야 발생하는 오류는 놓칠 수 있다. 검사 범위를 문서와 설정 설명에 적는다. 표본에 없다는 이유로 참조를 제외하거나 이름 변경이 안전하다고 판단하지 않는다(09 §5, 08 §5.3).

### 4.2 변형 수 추정

Pass마다 `multi_compile*` 그룹 크기의 곱, `shader_feature*`는 "프로젝트 머티리얼이 실제로 쓰는 조합"(정적 읽기의 `.mat` 키워드)으로 센다. URP 빌드 단계의 제거 규칙(`ShaderBuildPreprocessor`, `ShaderScriptableStripper`. 근거 표가 사이트 `urp-settings-keywords` 보고서의 "빌드에 남는가" 층에 있다)을 적용한 추정치도 함께 보인다. 정확한 값이 아니라 "많다"를 알리는 용도다.

## 5. 에디터 브리지 (정확, 선택)

작은 Unity 에디터 패키지(C#, UPM)가 현재 상태를 `Library/<확장 이름>/` 아래 파일로 쓰고, 확장이 그 파일을 감시한다. Unity의 IDE 패키지가 `.sln`을 만드는 것과 같은 방식이다. 소켓이나 HTTP를 열지 않는다.

| 파일 | 쓰는 때 | 내용 |
|---|---|---|
| `environment.json` | 에디터 로드, 품질 레벨·Render Pipeline·빌드 타깃 변경 | 에디터의 그래픽 API(`SystemInfo.graphicsDeviceType`), 활성 빌드 타깃, 품질 레벨, URP Asset·Renderer 값, 전역 키워드(`Shader.enabledGlobalKeywords`) |
| `selection.json` | 머티리얼 선택 | 고른 머티리얼의 셰이더와 키워드("이 머티리얼로 보기") |
| `compile-messages.json` | 셰이더 가져오기(import) 뒤 | 셰이더별 컴파일 오류·경고(파일, 줄, 메시지, 플랫폼). `ShaderUtil.GetShaderMessages` 계열(**확인 필요**: 지원 버전과 줄 정보) |
| `defines.json` | 에디터 버전이 바뀔 때 | 그 에디터의 주입 define(사이트 `tools/oracle/`의 DefineProbe와 같은 측정) |

쓸 수 있는 API의 선례가 사이트 저장소에 있다. `tools/oracle/unity-project/Assets/Editor/`가 `ShaderUtil.GetShaderData`, `ShaderUtil.GetPassKeywords`, `GetShaderPlatformKeywordsForBuildTarget`(리플렉션), `PreprocessVariant`를 쓴다.

배포: 저장소 루트의 `unity-bridge/`를 Package Manager의 Git URL로 설치하고, 쓰는 사람이 늘면 OpenUPM에 올린다(12 §1 D7, 13 §6.2).

**권장**: 정적 읽기(§2)로 시작하고, 브리지 파일이 있으면 그것을 우선한다. 두 방법 모두 같은 환경 모델을 채운다. 브리지의 컴파일 오류는 정적 분석 진단과 함께 Problems에 보이되 출처(`unity`)를 구별한다(08 §4.3).
