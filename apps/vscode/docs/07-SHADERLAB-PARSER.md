# 07. 완전한 ShaderLab 파서

## 1. 결론: 확장 본 개발 전에 한다

사이트 BACKLOG는 이 파서를 "Properties 호버·자동 완성, 머티리얼 속성과 HLSL 변수 연결, 렌더 상태 검사 같은 기능을 넣기로 할 때" 시작한다고 보류했다. 확장을 만들기로 한 것이 그 조건이다. **로드맵 0단계(코어 준비)에 넣는다**(11). 이유:

1. **쓰는 사람에게 `.shader`의 절반은 ShaderLab이다.** Properties, Tags, 렌더 상태, Pass 구성은 셰이더를 쓸 때 매일 고치는 곳인데, 지금은 줄 스캐너가 SubShader·Pass 범위와 `Name`·`LightMode`만 찾는다(02 §4.3).
2. **번역 단위가 이 구조에 기대고 있다.** Pass 단위를 만드는 `unity-pass-unit.ts`, 호스트 선택, 아웃라인, 그래프의 Pass 고르기, 색인의 `structure` 행이 모두 스캐너 결과를 쓴다. 언어 서버를 먼저 만들고 나중에 파서를 바꾸면 이 층을 두 번 고친다.
3. **확장 없이 이 저장소에서 끝까지 검증할 수 있다.** 순수 TS이고, 패키지의 `.shader` 93개가 말뭉치이고, Unity 오라클 도구가 있다(§6).
4. **사이트가 바로 쓴다.** Properties 호버, 더 나은 아웃라인, ShaderLab 구간 시맨틱 토큰. 확장보다 먼저 결과를 낸다.
5. **색인 형식 변경을 한 번에 묶는다.** 파일 ID 변경(06 §6)과 `structure` 행 변경을 같은 색인 버전(v6)에 넣는다.

다만 언어 서버의 뼈대(03)와 프로젝트 모델(04)은 이 파서를 기다리지 않는다. 둘은 동시에 갈 수 있다. ShaderLab의 **언어 기능**(완성, 진단)은 파서가 들어간 뒤 2단계에서 붙인다.

## 2. 범위

| 영역 | 읽을 것 |
|---|---|
| Shader | 이름, `Properties`, `SubShader`들, `Fallback "이름"`/`Fallback Off`, `CustomEditor`, `CustomEditorForRenderPipeline`, `Dependency`, Shader 수준 `HLSLINCLUDE`/`CGINCLUDE` |
| Properties | 항목 `[속성]... _이름 ("표시 이름", 타입) = 기본값`. 타입 `Int`, `Integer`, `Float`, `Range(min, max)`, `Color`, `Vector`, `2D`, `2DArray`, `3D`, `Cube`, `CubeArray`. 기본값(숫자, `(x, y, z, w)`, `"white" {}` 등 텍스처 이름과 옛 `{}` 옵션). 속성(`[HDR]`, `[NoScaleOffset]`, `[Normal]`, `[MainTexture]`, `[MainColor]`, `[Toggle(_KW)]`, `[ToggleOff]`, `[ToggleUI]`, `[KeywordEnum(A, B)]`, `[Enum(...)]`, `[IntRange]`, `[PowerSlider(n)]`, `[Header(...)]`, `[Space]`, `[HideInInspector]`, `[PerRendererData]`, `[Gamma]`, 사용자 정의 drawer 이름) |
| SubShader | `Tags`, `LOD`, `PackageRequirements`, 렌더 상태, 포함 블록, `Pass`, `UsePass`, `GrabPass` |
| Pass | `Name`, `Tags`, 렌더 상태, `PackageRequirements`, 포함 블록, 프로그램 블록 |
| Tags | SubShader: `RenderPipeline`, `Queue`(`Geometry+1` 같은 식 포함), `RenderType`, `DisableBatching`, `ForceNoShadowCasting`, `IgnoreProjector`, `PreviewType` 등. Pass: `LightMode` 등. 모르는 태그도 받는다 |
| 렌더 상태 | `Cull`, `ZWrite`, `ZTest`, `ZClip`, `Blend`(렌더 타깃 번호 포함, `Off`), `BlendOp`, `ColorMask`, `Offset`, `AlphaToMask`, `Conservative`, `Stencil { ... }`. 값 자리에 `[_Property]` 참조 |
| 옛 고정 기능 명령 | `Lighting`, `Material`, `SetTexture`, `Fog` 등. 알려진 명령으로만 받고 분석하지 않는다 |
| 주석 | `//`, `/* */`(지금 스캐너는 블록 주석을 모른다) |
| 프로그램 블록 | `HLSLPROGRAM`…`ENDHLSL`, `CGPROGRAM`…`ENDCG`, `HLSLINCLUDE`, `CGINCLUDE`. 안쪽은 불투명 구간(오프셋 범위)으로만 둔다. HLSL 분석은 지금처럼 Pass 단위가 한다 |

**확인 필요**: ShaderLab 명령·키워드의 대소문자 구분 여부(지금 스캐너는 `Fallback`/`FallBack`만 둘 다 받는다), Unity가 받는 기본값 모양(예: `Vector`에 성분 셋), `Queue` 식 문법. §6의 오라클로 정한다.

**확인 결과**(0e, Unity 6000.7.0f1 오라클과 프로브): 키워드·속성 타입·값은 대소문자를 가리지 않는다(URP의 `TerrainLitBasemapGen.shader`가 `Subshader`라고 쓰는데 옛 스캐너는 이 SubShader를 놓쳤다). `Vector`·`Color`에 성분 셋이면 w는 1. 숫자에 지수(`1e2`)는 없다. `Int` 타입은 Unity에서 Float, `Integer`가 Int다. 텍스처 기본값 뒤 `{}`는 없어도 된다. `LOD`는 Pass 안에도 쓸 수 있다(URP 후처리 셰이더). 태그 값은 대소문자를 가리지 않는 이름이다. `Queue` 식은 태그 값 문자열이라 파서가 따로 읽을 것이 없다.

## 3. 설계

- **손으로 쓴 렉서 + 재귀 하강 파서**, 오류 허용. ShaderLab 바깥은 전처리가 없으므로 **손실 없는 CST**(토큰 + 공백·주석 trivia, 모든 노드에 범위)를 만든다. 나중에 정렬·포매팅·리팩터링(속성 이름 바꾸기)이 가능하다.
- CST 위에 타입 있는 보기(`ShaderDocument`)를 둔다.

```ts
type ShaderDocument = {
  name: StringLit | null;
  properties: PropertyDecl[];        // 이름, 표시 이름, 타입, 기본값, 속성들, 각 범위
  subShaders: SubShaderNode[];       // tags, lod, commands, includes, passes
  fallbacks: FallbackNode[];         // 문자열 또는 Off
  customEditors: CustomEditorNode[];
  dependencies: DependencyNode[];
  programBlocks: ProgramBlock[];     // 지금과 같은 의미(kind, language, 범위)
  errors: ShaderLabError[];
};
```

- **명령·값 표는 데이터다**(엔진의 `builtin-signatures.ts`처럼): 명령 이름, 인자 모양, 열거 값, 태그 이름과 알려진 값(URP `LightMode`: `UniversalForward`, `UniversalForwardOnly`, `UniversalGBuffer`, `ShadowCaster`, `DepthOnly`, `DepthNormals`, `DepthNormalsOnly`, `Meta`, `Universal2D`, `SRPDefaultUnlit`, `MotionVectors`, `XRMotionVectors` 등. 목록은 URP 소스에서 모아 근거를 단다), 설명, 처음 생긴 Unity 버전. 완성·호버·진단이 같은 표를 쓴다.
- **교체이지 병행이 아니다.** `scanShaderStructure`와 그 타입을 지우고 모든 사용처(`unit/unity-pass-unit.ts`, `unit/workspace-analyzer.ts`, `unit/package-units.ts`, `shaderlab/shaderlab-outline.ts`, 워커, 그래프의 `shaderPasses`, 색인 생성기의 `structure` 행)를 새 문서 모델로 옮긴다. `passListLabel`과 Pass 이름 규칙(`Name`, 없으면 `Pass N`, 같은 이름의 n번째는 `#n`)은 유지한다.

## 4. 번역 단위와의 연결

- Pass 단위 조립(`HLSLINCLUDE` 순서, `#pragma` 위치)은 지금 규칙 그대로, 입력만 CST의 `programBlocks`와 Pass 노드로 바꾼다.
- `PackageRequirements` 블록이 있는 SubShader·Pass는 프로젝트 패키지 표(04 §3)로 조건을 판정한다. 조건이 맞지 않으면 Unity처럼 그 SubShader·Pass를 쓰지 않는 것으로 본다(**확인 필요**: Unity의 정확한 동작).
- Properties의 이름·타입은 단위 분석 뒤 HLSL 심볼과 연결한다(§5).

## 5. 이 파서가 여는 기능

언어 기능 쪽 상세는 08. 여기에는 ShaderLab 데이터가 있어야만 되는 것만 적는다.

| 기능 | 내용 |
|---|---|
| 아웃라인·빵부스러기 | `Shader › SubShader › Pass(ForwardLit · UniversalForward) › 함수`. 접기 범위 |
| ShaderLab 자동 완성 | 블록 키워드, 명령, 열거 값, 태그 이름과 값, 속성 타입과 속성(attribute), `[` 뒤 Properties 이름 |
| 호버 | 명령·태그·속성 설명, 렌더 상태 값의 뜻, `[_Cull]` 참조의 속성 정의 |
| Properties ↔ HLSL | HLSL의 `_BaseColor`에서 Properties 항목으로 이동, 그 반대로 HLSL 선언으로 이동. 속성 이름 바꾸기가 둘 다 바꾼다. 호버에 표시 이름과 속성(attribute) |
| 타입 대응 검사 | `Color` ↔ `float4`/`half4`, `Float`·`Range` ↔ 스칼라, `Integer` ↔ `int`, 텍스처 ↔ `TEXTURE2D(_X)`. 텍스처의 `_X_ST`를 `TRANSFORM_TEX`가 쓰는데 선언이 없으면 오류 |
| SRP Batcher 호환 | 모든 Pass의 `CBUFFER_START(UnityPerMaterial)` 멤버가 같은 순서로 같은가. 머티리얼 속성이 그 버퍼 밖에 선언됐는가. Unity 인스펙터의 "SRP Batcher: not compatible"을 편집 중에 알린다 |
| 키워드 연결 | `[Toggle(_KW)]`, `[KeywordEnum]`(만들어지는 키워드 이름 규칙 포함), `[ToggleOff]`가 만드는 키워드가 어느 Pass의 `shader_feature`/`multi_compile`에도 없으면 경고. 반대 방향은 정보. 같은 이름 규칙과 Properties 기본값으로 새 머티리얼의 키워드를 계산한다(05 §3.4) |
| Pass 검사 | 한 SubShader에 같은 `LightMode`가 둘이면 경고(**확인 필요**: Unity가 무엇을 쓰는지), 알 수 없는 `LightMode` 값은 정보 |
| 이동 | `UsePass "셰이더/PASS"`와 `Fallback "이름"`에서 그 셰이더·Pass로(셰이더 이름 색인, 09 §2), `CustomEditor "클래스"`에서 C# 클래스로(선택) |

## 6. 검증

- **말뭉치**: 사이트 저장소 `Packages/`의 `.shader` 93개. 파스 오류 0, 교체 때 한 번 옛 스캐너 결과(Pass 수, 이름, LightMode, 프로그램 범위)와 모두 같은지 비교한다.
- **오라클**(Unity 배치 모드, 사이트 `tools/oracle/unity-project`): 셰이더마다 `Shader.GetPropertyCount`/`GetPropertyName`/`GetPropertyType`/`GetPropertyAttributes`/`GetPropertyDefault*`, `ShaderUtil.GetShaderData`의 SubShader·Pass와 Pass 태그를 뽑아 파서 결과와 대조한다. 렌더 상태를 공개 API로 읽을 수 있는지는 **확인 필요**.
- **잘못된 입력**: 일부러 깨뜨린 셰이더 묶음을 Unity로 가져와 나오는 오류(줄, 메시지)를 기록하고, 파서 진단의 위치가 맞는지 본다. 대소문자, 기본값 모양 같은 §2의 확인 필요 항목도 이 묶음으로 정한다.
- **입력 중 스냅숏**: `.shader` 한 개를 한 글자씩 잘라 넣으며 앞쪽 노드가 유지되는지(06 §8과 같은 방식).

## 7. 규모

파서와 CST 1,200~1,800줄, 명령·태그·속성 표 400~700줄(데이터), 사용처 교체 300~500줄, 테스트·오라클 확장 500~800줄. 사이트 쪽 Properties 호버와 아웃라인은 따로 작다.
