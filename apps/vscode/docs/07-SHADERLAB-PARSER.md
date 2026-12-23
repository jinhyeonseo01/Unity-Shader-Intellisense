# 07. ShaderLab 파서와 그 위의 기능

0단계에서 줄 스캐너를 손으로 쓴 렉서와 오류 허용 재귀 하강 파서로 바꿨다(`libs/engine/src/shaderlab/`). 파서는 공백·주석까지 담은 CST와 그 위의 타입 있는 보기(Properties, SubShader, Pass, Tags, 렌더 상태, 프로그램 블록, `Fallback`, `CustomEditor`, `PackageRequirements`)를 만들고, Pass 단위 조립, 아웃라인, 그래프의 Pass 고르기, 색인의 `structure` 행이 그것을 쓴다. 지금 구조와 검사는 `docs/architecture/ANALYSIS_AND_INDEX.md`에 있다. 이 문서는 그 위에 남은 것을 적는다: 파서가 여는 기능(§5)과 그 검증(§6).

## 1. 원칙

- ShaderLab의 **언어 기능**(완성, 진단, 호버)은 2단계부터 붙인다(11). Properties ↔ HLSL처럼 HLSL 분석과 잇는 기능은 4단계다.
- 완성·호버·진단은 같은 명령·값 표를 쓴다(§3).
- 프로그램 블록 안쪽은 지금처럼 Pass 단위가 HLSL로 분석한다. ShaderLab 쪽은 그 범위를 불투명 구간으로만 안다.

## 2. Unity가 읽는 방식 (확인한 것과 남은 것)

**확인 결과**(Unity 6000.7.0f1 오라클과 프로브): 키워드·속성 타입·값은 대소문자를 가리지 않는다(URP의 `TerrainLitBasemapGen.shader`가 `Subshader`라고 쓴다). `Vector`·`Color`에 성분 셋이면 w는 1. 숫자에 지수(`1e2`)는 없다. `Int` 타입은 Unity에서 Float, `Integer`가 Int다. 텍스처 기본값 뒤 `{}`는 없어도 된다. `LOD`는 Pass 안에도 쓸 수 있다(URP 후처리 셰이더). 태그 값은 대소문자를 가리지 않는 이름이다. `Queue` 식은 태그 값 문자열이라 파서가 따로 읽을 것이 없다.

**확인 필요**: `PackageRequirements`가 맞지 않을 때 Unity가 그 SubShader·Pass를 정확히 어떻게 빼는지(파서는 블록을 읽기만 하고 판정하지 않는다. 판정은 프로젝트 패키지 표(04 §3)로 한다). 한 SubShader에 같은 `LightMode` Pass가 둘일 때 Unity가 무엇을 쓰는지.

## 3. 명령·값 표

`shaderlab/shaderlab-tables.ts`는 블록별 명령, 값 후보, 속성 참조를 받는 인자 형식과 호버 설명을 담는다. 파서는 실제 명령과 인자 및 기본값의 소스 범위를 기록하고, 닫힌 ShaderLab 블록의 접기 범위를 낸다. 2f는 알 수 없는 명령, 렌더 상태의 알려진 열거 자리, Properties 기본값 모양을 진단한다. VS Code 호버는 명령에 해당하는 Unity 매뉴얼 링크를 연다.

Monaco와 TextMate 문법은 이 표에서 줄 단위 렌더 상태 명령과 Stencil 명령의 이름을 읽는다. 각 문법은 해당 편집기의 토큰화 방식에 맞게 블록 진입과 토큰 종류를 지정한다.

## 4. 번역 단위와의 연결

- `PackageRequirements`가 있는 SubShader·Pass는 프로젝트 패키지 표(04 §3)로 조건을 판정해, 맞지 않으면 Unity처럼 쓰지 않는 것으로 본다(§2의 확인 필요를 먼저 푼다).
- Properties의 이름·타입은 단위 분석 뒤 HLSL 심볼과 연결한다(§5, 4단계).

## 5. 이 파서가 여는 기능

언어 기능 쪽 상세는 08. 여기에는 ShaderLab 데이터가 있어야만 되는 것만 적는다.

| 기능 | 내용 |
|---|---|
| 아웃라인·빵부스러기 | `Shader › SubShader › Pass(ForwardLit · UniversalForward) › 함수`. 접기 범위 |
| ShaderLab 자동 완성 | 블록 키워드, 명령, 열거 값, 태그 이름과 값, 속성 타입과 속성(attribute), 속성 참조를 받는 인자의 `[` 뒤에 Properties 이름 |
| 호버 | 명령·태그·속성 설명, 렌더 상태 값의 뜻, `[_Cull]` 참조의 속성 정의 |
| Properties ↔ HLSL | HLSL의 `_BaseColor`에서 Properties 항목으로 이동, 그 반대로 HLSL 선언으로 이동. 속성 이름 바꾸기가 둘 다 바꾼다. 호버에 표시 이름과 속성(attribute) |
| 타입 대응 검사 | `Color`·`Vector` ↔ 벡터, `Float`·`Range`·`Int`·`Integer` ↔ 스칼라, 텍스처 ↔ 같은 종류의 텍스처. 어긋나면 Unity는 오류 없이 0이나 회색을 읽는다. 성분 수와 int·half 차이는 문제가 아니다. 텍스처의 `_X_ST`를 `TRANSFORM_TEX`가 쓰는데 선언이 없으면 오류 |
| SRP Batcher 호환 | 같은 SubShader의 Pass에서 `UnityPerMaterial`의 크기와 멤버 자리가 같은가. 머티리얼 속성이 그 버퍼 밖에 선언됐는가. 버퍼에 Properties에 없는 이름이 있는가. 실제로 읽는 멤버만 따지고, 순서만 다른 것은 Unity도 받아들인다. Unity 인스펙터의 "SRP Batcher: not compatible"을 편집 중에 알린다 |
| 키워드 연결 | `[Toggle(_KW)]`, `[KeywordEnum]`(만들어지는 키워드 이름 규칙 포함), `[ToggleOff]`가 만드는 키워드가 어느 Pass의 `shader_feature`/`multi_compile`에도 없으면 경고. 반대 방향은 정보. 같은 이름 규칙과 Properties 기본값으로 새 머티리얼의 키워드를 계산한다(05 §3.4) |
| Pass 검사 | 한 SubShader에 같은 `LightMode`가 둘이면 경고(**확인 필요**: Unity가 무엇을 쓰는지), 알 수 없는 `LightMode` 값은 정보 |
| 이동 | `UsePass "셰이더/PASS"`와 `Fallback "이름"`에서 그 셰이더·Pass로(셰이더 이름 색인, 09 §2), `CustomEditor "클래스"`에서 C# 클래스로(선택) |

## 6. 검증

- **말뭉치**: 패키지의 `.shader` 93개. 파스 오류 0을 계속 지킨다(`pnpm test:core`). ShaderLab 진단(2f)이 생기면 error 0도 같은 검사에 넣는다.
- **오라클**(Unity 배치 모드, `pnpm oracle:shaderlab`): Properties와 SubShader·Pass·태그는 이미 파서 결과와 대조한다. 렌더 상태를 공개 API로 읽을 수 있는지는 **확인 필요**.
- **잘못된 입력**: 일부러 깨뜨린 셰이더 묶음을 Unity로 가져와 나오는 오류(줄, 메시지)를 기록하고, ShaderLab 진단(2f)의 위치가 맞는지 본다. §2의 확인 필요 항목도 이 묶음으로 정한다.
- **입력 중 스냅숏**: `.shader` 한 개를 한 글자씩 잘라 넣으며 앞쪽 노드가 유지되는지(06 §8과 같은 방식).
