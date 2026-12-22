# Unity가 주입하는 define 재검토 (2026-12-01)

렌더링 환경 작업(R11) 0단계의 결과다. 결과 표는 `libs/engine/src/unit/unity-defines.generated.ts`에 있다.
- 기준: `ide-rebuild/unity-6.6-packages`, 패키지 소스 6000.6.8f1(`Packages/UNITY_PACKAGE_SOURCE.json`)
- 실측: Unity 6000.6.11f1 배치 모드(6.8은 이 PC에 더 이상 설치되어 있지 않다), `tools/oracle/unity-project`
- 결과물
  - 실측 fixture: `tools/checks/oracle/unity-defines.json`
  - 코어용 생성 데이터: `libs/engine/src/unit/unity-defines.generated.ts`(손으로 고치지 않는다)
  - 검사: `pnpm check:unity-defines`
    - 전처리 결과로 측정한 프로그램 87개를 코어가 이름·값까지 그대로 다시 만드는지
    - 컴파일 결과로 측정한 프로그램 78개를 코어가 이름까지 그대로 다시 만드는지
- 보강(같은 날): 측정하지 못했던 플랫폼을 컴파일 결과·에디터 응답·문서·소스 대조로 채웠다. 플랫폼은 12개에서 28개가 됐다. 아래 "보강: 측정하지 못했던 플랫폼"
- 재측정(같은 날): tvOS·visionOS·UWP 모듈을 설치하고 다시 쟀다. 추론 15개 중 4개가 실측이 됐다(전처리 16, 컴파일 1, 추론 11). 아래 "재측정: tvOS·visionOS·UWP"

## 먼저 알게 된 것

- "어디서도 정의·선언하지 않는 이름" 300개 중 엔진이 넣는 것은 107개뿐이다. 나머지 193개는 다음과 같다.
  - include하는 쪽이 정하는 옵션
  - Shader Graph·VFX 생성 코드용 이름
  - Built-in RP 키워드
  - GLSL 확장 이름
- 코어가 엔진 주입으로 다루던 `UNITY_REVERSED_Z`, `UNITY_UV_STARTS_AT_TOP`, `UNITY_NEAR_CLIP_VALUE`는 Unity가 넣지 않는다.
  - Core의 `ShaderLibrary/API/*.hlsl`이 `SHADER_API_*`를 보고 정의한다.
  - `UNITY_COMPILER_HLSL`·`UNITY_COMPILER_HLSL2GLSL`도 Unity가 넣지 않는다. Built-in의 `HLSLSupport.cginc`가 정의한다.
- `UNITY_VERSION`의 계산식이 틀려 있었다.
  - 실측 공식: 6000.6.11 → `60060011`, 즉 (major + minor) × 10000 + patch.
  - 따라서 6000.6.8은 `60060008`이다. 코어는 `60000608`이었다.
- 플랫폼 표에는 `d3d`·`gles3` 두 개만 있었고, 그마저 틀린 곳이 있었다.
  - Android GLES3에는 `SHADER_API_GLES30`이 더 붙는다. 그래서 URP `Input.hlsl`의 `MAX_VISIBLE_LIGHTS`는 32가 아니라 16이다(`MAX_VISIBLE_LIGHT_COUNT_LOW_END_MOBILE`).
  - 플랫폼마다 붙는 `BuiltinShaderDefine` 값이 빠져 있었다: `UNITY_PBS_USE_BRDF1/3`, `UNITY_SPECCUBE_*`, `UNITY_NO_RGBM` 등.
- 셰이더 타깃에 따라 붙는 `SHADER_AVAILABLE_*`·`SHADER_REQUIRE_*`가 없었다.
- XR 키워드 네 개(`STEREO_CUBEMAP_RENDER_ON`, `STEREO_INSTANCING_ON`, `STEREO_MULTIVIEW_ON`, `UNITY_SINGLE_PASS_STEREO`)는 pragma 없이 모든 패스에 선언된다(`ShaderData.Pass` 키워드 목록).
  - 기본은 꺼짐이다.
  - 켜면 이름만 define되고 `_KEYWORD_DECLARED`는 생기지 않는다.
  - `STEREO_INSTANCING_ON`·`STEREO_MULTIVIEW_ON`(그리고 `INSTANCING_ON`)은 셰이더 타깃을 3.5로 올린다.
- 플랫폼이 D3D11·Metal만 나오던 원인은 이 PC에 플랫폼 모듈이 두 개만 깔려 있었기 때문이다. Android·iOS·Linux·macOS·WebGL 모듈을 추가한 뒤 12개 구성을 측정했다.
- Built-in RP는 범위 밖이다(사용자 결정, 2026-12-01). Unity가 Built-in RP를 지원 중단할 예정이어서, Built-in RP 전용 키워드·옵션(아래 표의 `builtin-rp-keyword-or-option`)은 지원하지 않는다. CGPROGRAM 앞에 붙는 `HLSLSupport.cginc` 등은 URP 셰이더도 쓸 수 있어서 그대로 둔다.

## 방법

1. 후보 뽑기
   - 스크립트: `tools/oracle/scan-injected-defines.mjs`
   - 대상: URP·URP Config·Core·Built-in 소스에서 `#if`·`#elif`·`#ifdef`·`#ifndef`·`defined()`가 검사하는 이름
   - 그중 어디서도 `#define`되지 않고, `#pragma multi_compile*`·`shader_feature*`·`dynamic_branch*`로도 선언되지 않는 이름을 남긴다. 300개였다.
2. 실측
   - 스크립트: `tools/oracle/unity-project/Assets/Editor/DefineProbe.cs`
   - 탐침 셰이더를 만든다. 후보 300개에 플랫폼·타깃·단계·컴파일러 이름을 더해 1262개를 넣고, 이름마다 `#ifdef N` 안에서 값을 찍는다.
   - 이 셰이더를 `ShaderData.Pass.PreprocessVariant`로 돌린다.
     - 플랫폼: 아래 표의 12개, 그리고 미측정 4개
     - 패스: 기본(2.5)·3.5·4.5·테셀레이션(5.0), pragma별 패스, 단축 지시문별 패스, `instancing_options`별 패스
     - 단계: 플랫폼이 돌려주는 단계 모두
   - 그래픽스 API는 대상 빌드의 API 목록에 있어야 컴파일되므로, 측정하는 동안 `PlayerSettings.SetGraphicsAPIs`로 바꿨다가 되돌린다.
   - 설정 define은 설정을 하나씩 바꿔 가며 같은 탐침을 돌린다.
     - 색 공간
     - 라이트맵 인코딩(플랫폼별)
     - 노멀맵 인코딩
     - 셰이더 정밀도 모델
3. 요약
   - 스크립트: `tools/oracle/summarize-define-probe.mjs`
   - 측정값을 base, 타깃, 단계, 설정, pragma로 나눠 fixture와 생성 TS로 쓴다.
   - 후보마다 분류를 붙여 `OracleOutput/candidate-classes.json`에 쓴다.
4. 검사
   - 스크립트: `tools/checks/check-unity-defines.mjs`
   - 측정한 기준 프로그램 87개(플랫폼 × 타깃 × 단계)를 `unityPredefines()`가 그대로 다시 만드는지 본다.
   - 생성 TS가 fixture와 같은지 본다.
   - 코어의 소스 에디터 버전이 패키지 소스와 같은지 본다.

## 후보 300개 분류

재측정 뒤의 수다. 보강 전과 달라진 칸은 괄호에 보강 전 수를 적었다.

| 분류 | 수 | 뜻 | 예 |
|---|---|---|---|
| engine-define | 53 (48) | 전처리 결과나 컴파일 결과에서 Unity가 정의했다 | `SHADER_API_*`, `UNITY_PLATFORM_*`(UWP·visionOS 포함), `UNITY_PBS_USE_BRDF1/2`, `UNITY_COMPILER_DXC`, `UNITY_INSTANCED_SH`, `SHADER_API_WEBGPU`, `UNITY_FRAMEBUFFER_FETCH_ENABLED` |
| engine-editor-define | 2 (—) | 에디터가 빌드 타깃의 `BuiltinShaderDefine` 묶음으로 돌려줬다(모듈 없이 측정) | `UNITY_PLATFORM_SUPPORTS_WAVE_32/64`(콘솔) |
| engine-platform-inferred | 7 (—) | 추론한 플랫폼의 식별 이름. 근거는 아래 보강 절 | `SHADER_API_PS4/PS5`, `SHADER_API_PSSL`, `SHADER_API_SWITCH/SWITCH2`, `SHADER_API_GAMECORE`, `UNITY_PLATFORM_META_QUEST` |
| engine-unseen-platform | 15 (25) | 엔진 이름이지만 어느 플랫폼에서도 정의되지 않는다. 판정은 아래 보강 절 | `SHADER_API_D3D12`(D3D12는 `SHADER_API_DX12`를 쓴다), `SHADER_API_GLES`, `SHADER_API_XBOXONE`, `SHADER_STAGE_COMPUTE`, `UNITY_DEVICE_SUPPORTS_WAVE_*` |
| engine-keyword-declared | 13 | 선언된 키워드마다 Unity가 붙이는 `<KW>_KEYWORD_DECLARED` | `_SURFACE_TYPE_TRANSPARENT_KEYWORD_DECLARED` |
| engine-shortcut-keyword | 12 | 단축 지시문(`multi_compile_fwdbase` 등)이 선언하는 키워드 | `POINT`, `SHADOWS_DEPTH`, `UNITY_HDR_ON` |
| engine-setting-define-unseen | 4 (7) | `BuiltinShaderDefine`에 있으나 어느 설정·타깃에서도 켜지지 않았다 | `UNITY_VIRTUAL_TEXTURING`, `UNITY_PRETRANSFORM_TO_DISPLAY_ORIENTATION`, `UNITY_HALF_PRECISION_FRAGMENT_SHADER_REGISTERS`·`UNITY_NO_FULL_STANDARD_SHADER`(Built-in Standard 셰이더 전용) |
| engine-implicit-keyword | 2 | 모든 패스에 묵시적으로 선언되는 XR 키워드 | `STEREO_CUBEMAP_RENDER_ON`, `UNITY_SINGLE_PASS_STEREO` |
| includer-option | 89 | include하는 쪽이 `#define`해서 고르는 옵션 | `A_HLSL_6_2`, `SMAA_PRESET_ULTRA`, `REQUIRE_DEPTH_TEXTURE`, `INTRINSIC_*` |
| generated-code | 59 | Shader Graph·VFX 생성 코드가 정의하는 이름 | `SHADERPASS`, `VFX_VARYING_*`, `URP_USE_*` |
| builtin-rp-keyword-or-option | 35 (36) | Built-in RP 셰이더의 키워드·옵션. 범위 밖(위 결정) | `_ALPHABLEND_ON`, `UNITY_PASS_META`, `SPEEDTREE_Z_UP` |
| glsl-extension | 3 | GLSL 확장 이름 | `GL_EXT_gpu_shader4` |
| other | 6 | 개별 판정 | `PROCEDURAL_INSTANCING_ON`(`instancing_options procedural:`이 선언), `_FORWARD_PLUS`(URP 17에서 `_CLUSTER_LIGHT_LOOP`로 바뀐 옛 이름), `UNITY_PARTICLE_INSTANCE_DATA_NO_*`·`GEOM_TYPE_FACING_LEAF`(include하는 쪽의 옵션) |

`UNITY_DEVICE_SUPPORTS_WAVE_*`와 `UNITY_DEVICE_SUPPORTS_NATIVE_16BIT`는 Unity가 넣는 이름이 아니다. 셰이더가 `multi_compile`로 선언하는 장치 키워드다(STP compute 등).

## 플랫폼별 base define

기본 패스, 타깃 2.5, 기본 설정에서 측정했다. 단계·타깃·설정 define은 빠져 있다. 빈 칸은 정의되지 않음이다.

| 이름 | d3d11 | d3d12 | vulkan-windows | glcore-windows | gles3-windows | vulkan-linux | glcore-linux | vulkan-android | gles3-android | metal-ios | metal-macos | gles3-web |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `SHADER_API_D3D11` | 1 | 1 |  |  |  |  |  |  |  |  |  |  |
| `SHADER_API_DX11` | 1 |  |  |  |  |  |  |  |  |  |  |  |
| `SHADER_API_DX12` |  | 1 |  |  |  |  |  |  |  |  |  |  |
| `SHADER_API_VULKAN` |  |  | 1 |  |  | 1 |  | 1 |  |  |  |  |
| `SHADER_API_GLCORE` |  |  |  | 1 |  |  | 1 |  |  |  |  |  |
| `SHADER_API_GLES3` |  |  |  |  | 1 |  |  |  | 1 |  |  | 1 |
| `SHADER_API_GLES30` |  |  |  |  |  |  |  |  | 1 |  |  |  |
| `SHADER_API_METAL` |  |  |  |  |  |  |  |  |  | 1 | 1 |  |
| `SHADER_API_DESKTOP` | 1 | 1 | 1 | 1 | 1 | 1 | 1 |  |  |  | 1 | 1 |
| `SHADER_API_MOBILE` |  |  |  |  |  |  |  | 1 | 1 | 1 |  |  |
| `UNITY_PLATFORM_WINDOWS` | 1 | 1 | 1 | 1 | 1 |  |  |  |  |  |  |  |
| `UNITY_PLATFORM_LINUX` |  |  |  |  |  | 1 | 1 |  |  |  |  |  |
| `UNITY_PLATFORM_ANDROID` |  |  |  |  |  |  |  | 1 | 1 |  |  |  |
| `UNITY_PLATFORM_IOS` |  |  |  |  |  |  |  |  |  | 1 |  |  |
| `UNITY_PLATFORM_OSX` |  |  |  |  |  |  |  |  |  |  | 1 |  |
| `UNITY_PLATFORM_WEBGL` |  |  |  |  |  |  |  |  |  |  |  | 1 |
| `UNITY_PBS_USE_BRDF1` | 1 | 1 | 1 | 1 | 1 | 1 | 1 |  |  |  | 1 | 1 |
| `UNITY_PBS_USE_BRDF3` |  |  |  |  |  |  |  | 1 | 1 | 1 |  |  |
| `UNITY_SPECCUBE_BLENDING` | 1 | 1 | 1 | 1 | 1 | 1 | 1 |  |  |  | 1 | 1 |
| `UNITY_SPECCUBE_BOX_PROJECTION` | 1 | 1 | 1 | 1 | 1 | 1 | 1 |  |  |  | 1 | 1 |
| `UNITY_ENABLE_DETAIL_NORMALMAP` | 1 | 1 | 1 | 1 | 1 | 1 | 1 |  |  |  | 1 | 1 |
| `UNITY_LIGHT_PROBE_PROXY_VOLUME` | 1 | 1 | 1 | 1 | 1 | 1 | 1 |  |  |  | 1 | 1 |
| `UNITY_USE_DITHER_MASK_FOR_ALPHABLENDED_SHADOWS` | 1 | 1 | 1 | 1 | 1 | 1 | 1 |  |  |  | 1 | 1 |
| `UNITY_ENABLE_REFLECTION_BUFFERS` | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |
| `UNITY_PLATFORM_SUPPORTS_DEPTH_FETCH` | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |  |  | 1 |
| `UNITY_FRAMEBUFFER_FETCH_AVAILABLE` |  |  |  |  |  |  |  |  | 1 | 1 | 1 |  |
| `UNITY_NEEDS_RENDERPASS_FBFETCH_FALLBACK` |  |  |  |  |  |  |  |  |  |  | 1 |  |
| `UNITY_NO_RGBM` |  |  |  |  |  |  |  | 1 | 1 | 1 |  |  |
| `UNITY_NO_SCREENSPACE_SHADOWS` |  |  |  |  |  |  |  | 1 | 1 | 1 |  |  |
| `UNITY_NO_CUBEMAP_ARRAY` |  |  |  |  |  |  |  | 1 | 1 |  |  |  |
| `UNITY_INSTANCED_LIGHTMAPSTS`, `UNITY_INSTANCED_LOD_FADE`, `UNITY_INSTANCED_RENDERER_BOUNDS`, `UNITY_INSTANCED_SH` | 빈 값 | 빈 값 | 빈 값 | 빈 값 | 빈 값 | 빈 값 | 빈 값 | 빈 값 | 빈 값 | 빈 값 | 빈 값 | 빈 값 |

모든 프로그램에 붙는 것은 다음 셋이다.
- `SHADER_TARGET`
- `UNITY_VERSION`
- 단계 define 하나: `SHADER_STAGE_VERTEX`, `SHADER_STAGE_FRAGMENT`, `SHADER_STAGE_HULL`, `SHADER_STAGE_DOMAIN`, `SHADER_STAGE_GEOMETRY`

모든 플랫폼에서 버텍스와 프래그먼트의 차이는 단계 define뿐이었다. GLCore·GLES3·WebGPU의 프래그먼트는 컴파일 결과로 확인했다(아래 보강 절).

Unity는 꺼진 `BuiltinShaderDefine` 일부를 프로그램 앞에 `static const int NAME = 0;`으로 넣는다. oracle 프로젝트 설정의 d3d11에서는 18개다. 코어도 생성 구간에 같은 상수를 넣는다(`unityBuiltinConstants`). 목록은 플랫폼별로 17~24개다(아래 한계 참고).

## 셰이더 타깃에 따라 붙는 define

표의 값은 처음 정의되는 타깃이다. "—"는 측정한 타깃(최대 5.0)에서 정의되지 않음이다.

| 이름 | d3d11 | d3d12 | vulkan-win | glcore-win | gles3-win | vulkan-linux | glcore-linux | vulkan-android | gles3-android | metal-ios | metal-macos | gles3-web |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `SHADER_AVAILABLE_2DARRAY`, `_DERIVATIVES`, `_FRAGCOORD`, `_INSTANCING`, `_INTERPOLATORS10`, `_INTERPOLATORS15`, `_MRT4`, `_SAMPLELOD`, `SHADER_REQUIRE_DERIVATIVES` | 2.5 | 2.5 | 2.5 | 2.5 | 2.5 | 2.5 | 2.5 | 2.5 | 2.5 | 2.5 | 2.5 | 2.5 |
| `SHADER_REQUIRE_INTERPOLATORS10` | 3.5 | 3.5 | 3.5 | 3.5 | 3.5 | 3.5 | 3.5 | 3.5 | 3.5 | 3.5 | 3.5 | 3.5 |
| `SHADER_AVAILABLE_COMPUTE`, `_MSAATEX`, `_RANDOMWRITE` | 4.5 | 2.5 | 2.5 | 4.5 | 4.5 | 2.5 | 4.5 | 2.5 | 4.5 | 2.5 | 2.5 | 4.5 |
| `SHADER_AVAILABLE_GEOMETRY` | 2.5 | 2.5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | — | — | 5 |
| `SHADER_AVAILABLE_TESSELLATION`, `_TESSHW` | 5 | 2.5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 | — | — | 5 |
| `SHADER_AVAILABLE_INTERPOLATORS32`, `_MRT8` | 2.5 | 2.5 | — | — | — | — | — | — | — | — | — | — |
| `SHADER_AVAILABLE_CUBEARRAY` | — | 2.5 | — | — | — | — | — | — | — | — | — | — |

Metal과 GLCore는 타깃 5.0 패스가 버텍스 프로그램을 돌려주지 않았다. 코어는 이때 4.5의 값을 쓴다.

## 설정이 바꾸는 define

"·"는 아무것도 정의하지 않음이다. 기본값은 Unity·URP의 새 프로젝트 기본값이다(이 oracle 프로젝트 자체는 Gamma다).

| 설정 | 선택 | 데스크톱(d3d·vulkan·glcore·gles3-win·metal-macos) | 모바일(vulkan-android·gles3-android·metal-ios) | gles3-web |
|---|---|---|---|---|
| 색 공간 | Linear(기본) | · | · | · |
| 색 공간 | Gamma | `UNITY_COLORSPACE_GAMMA` | 같음 | 같음 |
| 라이트맵 인코딩 | Low | `UNITY_LIGHTMAP_RGBM_ENCODING` | `UNITY_LIGHTMAP_DLDR_ENCODING` | `UNITY_LIGHTMAP_FULL_HDR` |
| 라이트맵 인코딩 | Normal(기본) | `UNITY_LIGHTMAP_RGBM_ENCODING` | `UNITY_LIGHTMAP_RGBM_ENCODING` | `UNITY_LIGHTMAP_FULL_HDR` |
| 라이트맵 인코딩 | High | `UNITY_LIGHTMAP_FULL_HDR` | 같음 | 같음 |
| 노멀맵 인코딩 | XYZ(기본) | · | `UNITY_NO_DXT5nm` | · |
| 노멀맵 인코딩 | DXT5nm | · | `UNITY_ASTC_NORMALMAP_ENCODING` | · |
| 셰이더 정밀도 | Platform default(기본) | · | · | · |
| 셰이더 정밀도 | Unified | `UNITY_UNIFIED_SHADER_PRECISION_MODEL` | 같음 | 같음 |

배치 모드에서 바꿀 수 없어 측정하지 못한 설정 define은 두 개다.
- `UNITY_VIRTUAL_TEXTURING`
- `UNITY_PRETRANSFORM_TO_DISPLAY_ORIENTATION`

둘 다 코어의 `UNITY_SETTING_DEFINES`에 남겨 두었다. 이름으로 켤 수 있다.

## pragma가 바꾸는 define

| pragma | d3d11 | d3d12, vulkan-*, metal-* | glcore-* | gles3-* |
|---|---|---|---|---|
| `#pragma use_dxc` | 변화 없음(FXC) | `UNITY_COMPILER_DXC` | 변화 없음 | 실패 |
| `#pragma enable_cbuffer` | 변화 없음 | d3d12 변화 없음, vulkan·metal `UNITY_ENABLE_CBUFFER` | `UNITY_ENABLE_CBUFFER` | `UNITY_ENABLE_CBUFFER` |
| `#pragma require Native16Bit` | 실패 | `SHADER_AVAILABLE_NATIVE16BIT` + `UNITY_COMPILER_DXC` | 실패 | 실패 |
| `#pragma require WaveBasic` | 실패 | `SHADER_AVAILABLE_WAVEBASIC` + `UNITY_COMPILER_DXC` | 실패 | 실패 |

`instancing_options`는 D3D11에서 측정했다. 비교 기준은 `multi_compile_instancing` + `INSTANCING_ON`이다.

| 옵션 | 바뀌는 것 |
|---|---|
| `assumeuniformscaling` | `UNITY_ASSUME_UNIFORM_SCALING` |
| `nomatrices` | `UNITY_DONT_INSTANCE_OBJECT_MATRICES` |
| `nolightprobe` | `UNITY_INSTANCED_SH` 없어짐 |
| `nolightmap` | `UNITY_INSTANCED_LIGHTMAPSTS` 없어짐 |
| `renderinglayer` | `UNITY_INSTANCED_RENDERING_LAYER` |
| `maxcount:N` | `UNITY_MAX_INSTANCE_COUNT` = N |
| `procedural:F` | `UNITY_INSTANCING_PROCEDURAL_FUNC` = F, 그리고 키워드 `PROCEDURAL_INSTANCING_ON` 선언 |
| `lodfade` | 변화 없음 |

## 키워드 선언과 단축 지시문

- 선언된 키워드마다 `<KW>_KEYWORD_DECLARED` = `(1 << 0)`이 붙는다. 묵시적 XR 키워드는 예외다.
- `dynamic_branch*`로 선언한 키워드는 `(1 << 1)`이다(2026-12-22, Unity 6000.7.1f1, `PreprocessVariant`, d3d11 정점·프래그먼트). `multi_compile`이나 `shader_feature`로도 선언하면 순서와 관계없이 `(1 << 1)`이고 이름은 `#define`되지 않는다. `dynamic_branch_local_fragment`도 두 스테이지에 모두 붙는다.
- 단축 지시문이 선언하는 키워드는 `ShaderData.Pass` 키워드 목록에서 읽었다.

| 지시문 | 키워드 |
|---|---|
| `multi_compile_instancing` | `INSTANCING_ON` |
| `multi_compile_fog` | `FOG_LINEAR`, `FOG_EXP`, `FOG_EXP2` |
| `multi_compile_fwdbase` | `DIRECTIONAL`, `DIRLIGHTMAP_COMBINED`, `DYNAMICLIGHTMAP_ON`, `LIGHTMAP_ON`, `LIGHTMAP_SHADOW_MIXING`, `LIGHTPROBE_SH`, `SHADOWS_SCREEN`, `SHADOWS_SHADOWMASK`, `VERTEXLIGHT_ON` |
| `multi_compile_fwdadd` | `DIRECTIONAL`, `DIRECTIONAL_COOKIE`, `POINT`, `POINT_COOKIE`, `SPOT` |
| `multi_compile_fwdadd_fullshadows`, `multi_compile_lightpass` | fwdadd + `LIGHTMAP_SHADOW_MIXING`, `SHADOWS_CUBE`, `SHADOWS_DEPTH`, `SHADOWS_SCREEN`, `SHADOWS_SHADOWMASK`, `SHADOWS_SOFT` |
| `multi_compile_shadowcaster` | `SHADOWS_CUBE`, `SHADOWS_DEPTH` |
| `multi_compile_prepassfinal` | `DIRLIGHTMAP_COMBINED`, `DYNAMICLIGHTMAP_ON`, `LIGHTMAP_ON`, `LIGHTPROBE_SH`, `SHADOWS_SHADOWMASK`, `UNITY_HDR_ON` |
| `multi_compile_particles` | `SOFTPARTICLES_ON` |

## 코어에서 고친 것

| 항목 | 전 | 후 |
|---|---|---|
| 플랫폼 | `d3d`, `gles3` 두 개(손으로 적은 일부) | 측정한 12개. 옛 이름 `d3d` → `d3d11`, `gles3` → `gles3-android`로 읽는다 |
| 엔진이 넣지 않는 이름 | `UNITY_REVERSED_Z`, `UNITY_UV_STARTS_AT_TOP`, `UNITY_NEAR_CLIP_VALUE`, `UNITY_COMPILER_HLSL*`를 미리 정의 | 미리 정의하지 않는다. Core API 헤더가 정의한다 |
| `UNITY_VERSION` | `60000608` | `60060008`(실측 공식 + 패키지 소스 버전) |
| 단계 | vertex, fragment | hull, domain, geometry 추가 |
| 타깃 define | 없음 | `#pragma target`과 키워드의 최소 타깃(3.5)에 따라 측정값 |
| 설정 define | 이름으로 켜면 1 | 측정한 기본값을 미리 넣는다(Linear, 라이트맵 Normal, XYZ, Platform default). 이름으로 켜는 방식은 R11 1단계 전까지 유지 |
| 꺼진 builtin 상수 | 없음 | `static const int NAME = 0;`을 생성 구간에 넣는다 |
| pragma | `target`만 | `use_dxc`, `enable_cbuffer`, `require`, `instancing_options`, 단축 지시문 키워드 |
| XR 키워드 | 묵시적 선언을 몰랐다. `UNITY_SINGLE_PASS_STEREO`는 설정 define으로 다뤘다 | 모든 패스에 선언된 것으로 본다. 꺼짐이 기본이다. 켜면 define만 생기고, `STEREO_INSTANCING_ON`·`STEREO_MULTIVIEW_ON`은 타깃을 3.5로 올린다 |
| 독립 `.hlsl` 분석 | `d3d` 표 | d3d11, fragment, 타깃 4.5 |

키워드 목록에서 빼는 옛 이름(`LEGACY_NON_KEYWORD_MACROS`)은 두 묶음으로 나눴다.
- **플랫폼·기기 define**: 이번에 설정 목록에서 빠진 `UNITY_DEVICE_SUPPORTS_*`, `UNITY_PLATFORM_SUPPORTS_WAVE_*`, `UNITY_NEEDS_RENDERPASS_FBFETCH_FALLBACK`, `UNITY_NO_CUBEMAP_ARRAY`를 추가했다.
- **어느 패스도 선언하지 않는 키워드**

`UNITY_SINGLE_PASS_STEREO`는 더 이상 설정 define이 아니라 묵시적 키워드다.

테스트 하나를 실측에 맞게 고쳤다. `golden.test.ts`의 `MAX_VISIBLE_LIGHTS`는 Android GLES3에서 16이다. 32 분기는 Vulkan Android로 본다.

## 키워드 그룹 재평가 (1차)

### 판단 기준

같은 그룹에는 같은 곳이 켜는 키워드를 둔다. 같은 곳이란 같은 화면, 또는 같은 URP C# 코드를 말한다. R11 1단계의 설정 모델이 이 묶음을 그대로 쓴다. C#에서 키워드를 켜는 곳(`CoreUtils.SetKeyword`, `cmd.EnableShaderKeyword`, `ShaderKeywordStrings`)을 URP 소스에서 따라갔다.

### 잘못 묶여 있던 것

| 키워드 | 전 | 켜는 곳 | 후 |
|---|---|---|---|
| `_GBUFFER_NORMALS_OCT`, `_RENDER_PASS_ENABLED` | Material | Renderer(Accurate G-buffer normals, Native RenderPass) | URP Asset / Renderer |
| `_ENABLE_ALPHA_OUTPUT` | Material | URP Asset(알파 처리) | URP Asset / Renderer |
| `_WRITE_RENDERING_LAYERS`, `LOD_FADE_CROSSFADE` | Engine | Renderer(렌더링 레이어), URP Asset(LOD Cross Fade) | URP Asset / Renderer |
| `_SCREEN_SPACE_OCCLUSION`, `_SCREEN_SPACE_IRRADIANCE` | GI | Renderer Feature(SSAO 등) | Renderer Feature(새 그룹) |
| `_DBUFFER_MRT1/2/3` | URP Lighting | Decal Renderer Feature | Renderer Feature |
| `_MAIN_LIGHT_SHADOWS_SCREEN` | URP Lighting | Screen Space Shadows Renderer Feature | Renderer Feature |
| `_SCREEN_SPACE_REFLECTION`, `_WRITE_SMOOTHNESS` | URP Lighting | 화면 공간 반사(C#에서 켜는 곳을 이 URP 버전에서 찾지 못했다) | Renderer Feature |
| `LIGHTMAP_ON`, `DIRLIGHTMAP_COMBINED`, `DYNAMICLIGHTMAP_ON` | GI | 엔진(오브젝트가 라이트맵을 가졌는지) | 오브젝트 / 엔진 상태 |
| `_CASTING_PUNCTUAL_LIGHT_SHADOW` | URP Lighting | 추가광 그림자 패스가 그릴 때 | 오브젝트 / 엔진 상태 |
| `STEREO_CUBEMAP_RENDER_ON`, `UNITY_SINGLE_PASS_STEREO` | 없음 | 엔진(XR), 모든 패스에 묵시적 선언 | 오브젝트 / 엔진 상태 |

### 남는 것

- `_DISTORTION_ON`은 파티클 머티리얼 키워드다. 이름이 비슷한 `_DISTORTION`은 후처리 키워드다. 둘 다 지금 그룹에 맞다.
- `_SCREENSPACEREFLECTIONS_OFF`는 머티리얼 쪽 이름이지만, C#에서 켜는 곳을 찾지 못했다. Material에 둔다.
- 섹션 제목을 바꿨다: "URP Asset / Renderer", "GI / 프로브", "Renderer Feature", "오브젝트 / 엔진 상태", "머티리얼", "Unity Player 설정".
- 섹션 순서는 인스펙터 순서를 따랐다: 에셋 → GI → Renderer Feature → 엔진 → 머티리얼 → Player 설정.

## 보강: 측정하지 못했던 플랫폼

0단계를 마칠 때 남은 것은 세 가지였다: 콘솔(모듈 라이선스), WebGPU(`PreprocessVariant`가 헤더만 돌려준다), GLCore·GLES3의 프래그먼트(버텍스 값에서 추론). 사용자 요청(2026-12-01)은 "Unity로 빌드할 수 있는 플랫폼은 모두 지원한다. 측정할 수 없으면 추론, 외부 자료, 기본 구조와의 대조로 채운다"였다. 다음 순서로 채웠다. 앞의 것일수록 강한 근거다.

### 1. 컴파일 결과로 측정 (WebGPU, GL 프래그먼트)

`tools/oracle/unity-project/Assets/Editor/DefineProbeExtra.cs`(`DefineProbe.RunExtra`)
- 탐침 셰이더에서 이름 하나가 상수 하나의 비트 하나를 맡는다: 값 = 2^23 + (슬롯 + 64 × 버텍스 여부) × 2^16 + 마스크(슬롯당 이름 16개).
- 값이 2^24보다 작은 정수라 float로 정확하다. 컴파일러가 상수로 접어 출력에 남는다. 텍스트 출력(GLSL·MSL·WGSL)은 리터럴로, 바이너리(DXBC·SPIR-V)는 float32로 찾는다.
- `ShaderData.Pass.CompileVariant`로 측정한 13개 구성(12개 + WebGPU)을 타깃 2.5·3.5·4.5로 컴파일했다. GL 계열과 WebGPU는 버텍스 요청 하나에 두 단계 프로그램이 다 들어 있다.
- 검증: 전처리 결과가 있는 프로그램 모두에서 컴파일 결과와 정의된 이름이 같았다(`compileMismatches` 0).
- 하나 다른 것이 있다. 데스크톱·웹 GLES3(gles3-windows, gles3-web)는 실제 컴파일에서만 `UNITY_FRAMEBUFFER_FETCH_ENABLED`가 붙는다. 코어는 이것도 넣고(`compileOnly`), 검사는 전처리 비교에서만 이것을 뺀다.
- 결과
  - GLCore·GLES3 프래그먼트: 버텍스와의 차이는 `SHADER_STAGE_*`뿐이다. 추론이 아니라 측정이 됐다.
  - WebGPU(`webgpu-web`): `SHADER_API_WEBGPU`, `SHADER_API_DESKTOP`, `UNITY_PLATFORM_WEBGL`. 타깃 2.5부터 compute·MSAA 텍스처·random write가 있고, geometry·테셀레이션은 없다. `UNITY_COMPILER_DXC`는 붙지 않는다.
  - WebGPU에서 측정하지 못한 것: 값(정의 여부만 안다. 값은 다른 플랫폼의 같은 이름을 따른다), 설정 define(같은 WebGL 타깃이고 에디터 묶음도 같은 gles3-web의 표를 쓴다), pragma(측정하지 않았다).

### 2. 에디터 응답 (BuiltinShaderDefine 묶음)

`ShaderUtil.GetShaderPlatformKeywordsForBuildTarget`은 플랫폼 모듈이 없어도 답한다. 측정한 12개에서는 이 묶음이 전처리 결과의 `BuiltinShaderDefine` 이름과 같았다. 그래서 측정하지 못한 타깃의 다음 이름은 측정값으로 본다.
- `SHADER_API_DESKTOP`·`SHADER_API_MOBILE`
- 티어 define(`UNITY_PBS_USE_BRDF*` 등)
- `UNITY_PLATFORM_SUPPORTS_WAVE_32/64`
- `UNITY_NO_DXT5nm` 등

이 묶음의 라이트맵 인코딩 이름은 플랫폼 상수가 아니다. 그 빌드 타깃에 이 프로젝트가 저장해 둔 설정값이다(아래 재측정에서 확인). 그래서 쓰지 않는다.

추측과 다른 결과가 많았다.
- tvOS는 `UNITY_PBS_USE_BRDF2`다.
- visionOS는 DESKTOP도 MOBILE도 아니다.
- UWP는 DESKTOP인데 `UNITY_PBS_USE_BRDF3`이고 `UNITY_PLATFORM_SUPPORTS_DEPTH_FETCH`가 없다.
- Embedded Linux·QNX는 MOBILE이다.
- 콘솔은 DESKTOP도 MOBILE도 아니다. wave 크기는 PlayStation·Xbox가 64, Switch가 32다.

### 3. 문서와 소스 대조로 추론한 식별 이름

`SHADER_API_*`·`UNITY_PLATFORM_*` 같은 식별 이름은 에디터가 알려 주지 않는다. Unity 매뉴얼(셰이더 분기 내장 매크로 페이지, 6000.6)과 패키지 소스의 분기 구조로 정했다. 나머지 표(타깃, pragma, 값)는 컴파일러가 가장 가까운 측정 플랫폼(template)의 것을 쓴다.

| 플랫폼 | 출처 | template | 식별 이름 | DESKTOP/MOBILE | BRDF | 인코딩 패턴 | wave |
|---|---|---|---|---|---|---|---|
| webgpu-web | 컴파일 | — | `WEBGPU`, `PLATFORM_WEBGL` | DESKTOP | 1 | gles3-web | — |
| vulkan-quest | 추론 | vulkan-android | `VULKAN`, `PLATFORM_ANDROID`, `PLATFORM_META_QUEST` | MOBILE | 3 | 모바일 | — |
| metal-tvos | 실측(재측정) | — | `METAL`, `PLATFORM_TVOS` | MOBILE | 2 | 모바일 | — |
| metal-visionos | 실측(재측정) | — | `METAL`, `PLATFORM_VISIONOS` | — | 1 | 모바일(DXT5nm에 ASTC 없음) | — |
| d3d11-uwp | 실측(재측정) | — | `D3D11`, `DX11`, `DESKTOP`, `PLATFORM_UWP` | DESKTOP | 3 | 데스크톱 | — |
| d3d12-uwp | 실측(재측정) | — | `D3D11`, `DX12`, `DESKTOP`, `PLATFORM_UWP` | DESKTOP | 3 | 데스크톱 | — |
| vulkan-embedded-linux, gles3-embedded-linux | 추론 | vulkan-linux, gles3-windows | API, `PLATFORM_EMBEDDED_LINUX` | MOBILE | 1 | 모바일 | — |
| vulkan-qnx, gles3-qnx | 추론 | vulkan-linux, gles3-windows | API, `PLATFORM_QNX` | MOBILE | 1 | 모바일 | — |
| ps4 | 추론 | d3d11 | `PS4`, `PSSL`, `PLATFORM_PS4` | — | 1 | 데스크톱 | 64 |
| ps5 | 추론 | d3d12 | `PS5`, `PSSL`, `PLATFORM_PS5` | — | 1 | 데스크톱 | 64 |
| gamecore-xboxone | 추론 | d3d12 | `GAMECORE`, `D3D11`, `PLATFORM_GAMECORE_XBOXONE` | — | 1 | 데스크톱 | 64 |
| gamecore-xboxseries | 추론 | d3d12 | `GAMECORE`, `D3D11` | — | 1 | 데스크톱 | 64 |
| switch | 추론 | vulkan-windows | `SWITCH`, `GLCORE`, `PLATFORM_SWITCH` | — | 1 | 데스크톱 | 32 |
| switch2 | 추론 | vulkan-windows | `SWITCH2`, `GLCORE`, `PLATFORM_SWITCH2` | — | 1 | 데스크톱 | 32 |

인코딩 패턴: 라이트맵·노멀맵 인코딩 설정 표를 어느 측정 플랫폼에서 가져오는가. 모바일은 vulkan-android(Low = DLDR, Normal = RGBM, High = FULL_HDR, DXT5nm = ASTC), 데스크톱은 d3d11(Low·Normal = RGBM, High = FULL_HDR). 웹만 셋 다 FULL_HDR이다. 에디터 묶음에 `UNITY_NO_DXT5nm`이 있으면 모바일로 본다.

이름 앞의 `SHADER_API_`·`UNITY_`는 줄였다. 근거(fixture의 `evidence`에 그대로 있다):
- **Meta Quest**: 매뉴얼은 Meta Quest를 타깃으로 하면 `UNITY_PLATFORM_ANDROID`도 정의된다고 적는다. Meta Quest는 Android 빌드 프로필이므로 에디터 묶음은 Android의 것이다.
- **PS4·PS5**: 2021 매뉴얼은 "PS4에서는 `SHADER_API_PS4`와 함께 `SHADER_API_PSSL`도 정의된다"고 적는다. PS5의 `SHADER_API_PSSL`은 같은 계열로 본 추론이다. 소스의 `SHADER_API_PSSL` 38곳은 PlayStation 계열 전체를 가리킨다.
- **GameCore**: Core `TextureXR.hlsl`의 `defined(SHADER_API_D3D11) && !defined(SHADER_API_GAMECORE)`는 GameCore에서도 `SHADER_API_D3D11`이 정의될 때만 의미가 있다. Common.hlsl도 API 헤더를 고를 때 GAMECORE를 D3D11보다 먼저 검사한다. 매뉴얼에 Xbox Series용 `UNITY_PLATFORM_*`는 없어서 넣지 않았다.
- **Switch·Switch 2**: Core Common.hlsl의 주석("switch defines GLCORE when it shouldn't")과, `SHADER_API_GLCORE && !SHADER_API_SWITCH && !SHADER_API_SWITCH2` 꼴의 가드 19곳 때문에 `SHADER_API_GLCORE`도 넣었다.
- **UWP**: `UNITY_PLATFORM_WINDOWS`도 붙는지는 근거가 없어 넣지 않았다. 재측정에서 붙지 않음을 확인했다.

### 콘솔 API 헤더

Common.hlsl은 콘솔에서 `UnityPlatforms/<플랫폼>/ShaderLibrary/API/*.hlsl`을 include한다. 이 파일은 라이선스가 있어야 받는 플랫폼 패키지에 있고 공개 소스에는 없다. 그대로 두면 `TEXTURE2D`·`CBUFFER_START` 같은 매크로가 모두 정의되지 않는다.

그래서 분석기는 Core의 `API/D3D11.hlsl`을 대신 읽는다(`include-resolver.ts`의 `PLATFORM_API_HEADER_STAND_INS`). 근거는 두 가지다.
- 공개된 콘솔 헤더 `API/Switch.hlsl`이 스스로 "D3D11.hlsl을 그대로 복사해 시작했다"고 적는다.
- GameCore는 `SHADER_API_D3D11`도 정의한다.

콘솔 전용 매크로(예: PSSL 고유 문법)는 이 대역에 없다.

### 어느 플랫폼에서도 정의되지 않는 이름 (15개)

| 이름 | 판정 |
|---|---|
| `SHADER_API_D3D11_9X`, `SHADER_API_GLES`(GLES2), `SHADER_API_N3DS`, `SHADER_API_XBOXONE`(XDK) | Unity 6에서 빌드할 수 없는 옛 API·플랫폼. 소스의 분기는 죽은 분기다. 에디터도 UWP에 `D3D11_9X`를 주지 않았다 |
| `SHADER_API_D3D12` | D3D12도 `SHADER_API_D3D11` + `SHADER_API_DX12`다(측정). Core Common.hlsl의 한 곳만 검사한다 |
| `SHADER_STAGE_COMPUTE`, `SHADER_STAGE_RAY_TRACING` | `.compute`·`.raytrace` 파일의 단계. 셰이더 패스에는 없다. 분석기는 이 파일들을 아직 프래그먼트 단계로 읽는다(남은 일) |
| `SHADER_TARGET_SURFACE_ANALYSIS`, `..._MOJOSHADER` | Built-in RP 서피스 셰이더 분석용. 범위 밖 |
| `UNITY_DEVICE_SUPPORTS_WAVE_*`(6개) | Unity가 넣는 이름이 아니다. 셰이더가 `multi_compile`로 선언하는 장치 키워드다 |

### 검증

- `pnpm check:unity-defines`: 28개 플랫폼(전처리 16, 컴파일 1, 추론 11), 전처리 프로그램 121개, 컴파일 프로그램 102개
- 코어 테스트: 28개 플랫폼 모두에서 URP Lit ForwardLit이 전처리 진단 0, 파싱 오류 0으로 읽힌다. PS5는 D3D11.hlsl 대역을 읽는다
- Meta Quest 분기 테스트는 `UNITY_PLATFORM_META_QUEST`를 손으로 넣는 대신 `vulkan-quest` 플랫폼으로 바꿨다

## 재측정: tvOS·visionOS·UWP

사용자가 tvOS·visionOS·UWP 모듈을 설치한 뒤 두 탐침을 다시 돌렸다(2156개 경우, 오류 0). metal-tvos, metal-visionos, d3d11-uwp, d3d12-uwp가 추론에서 실측이 됐다.

- **추론과 맞은 것**: base define, 타깃 표, pragma 표가 네 플랫폼 모두 추론과 같았다.
  - UWP는 `SHADER_API_D3D11`, `SHADER_API_DESKTOP`, `UNITY_PLATFORM_UWP`, `UNITY_PLATFORM_SUPPORTS_DEPTH_FETCH`에 D3D11은 `SHADER_API_DX11`, D3D12는 `SHADER_API_DX12`가 붙는다. `UNITY_PLATFORM_WINDOWS`는 없다.
  - visionOS에는 `SHADER_API_MOBILE`이 없다(tvOS에는 있다).
  - 실패하는 패스도 형제 플랫폼과 같다(Metal의 테셀레이션, D3D11의 Native16Bit·Wave).
- **틀린 것: 라이트맵 인코딩 Low·Normal**
  - 추론은 에디터 묶음의 라이트맵 이름을 그 플랫폼의 기본값으로 읽었다. 실제로는 이 프로젝트가 그 빌드 타깃에 저장해 둔 설정값이었다. tvOS·visionOS는 Low(DLDR), UWP는 High(FULL_HDR)가 저장되어 있었다.
  - 측정해 보니 인코딩 표는 플랫폼 묶음마다 같다. 모바일(iOS·tvOS·visionOS·Android)은 Low = DLDR, Normal = RGBM, 데스크톱은 둘 다 RGBM이다. High는 모두 FULL_HDR이다.
  - 그래서 추론 플랫폼은 인코딩 표를 측정한 패턴 플랫폼에서 가져온다(위 "인코딩 패턴"). 에디터 묶음의 라이트맵 이름은 쓰지 않는다.
- **visionOS의 DXT5nm 설정**: `{}`로 측정됐다. iOS·Android와 달리 ASTC define이 붙지 않는다.
- **탐침의 기준 설정**: 첫 재측정에서 `check:unity-defines`가 24개 프로그램에서 전처리와 컴파일 결과가 다르다고 했다.
  - 원인: `DefineProbe.Run`의 기준 측정은 빌드 타깃별 저장 설정을 그대로 썼고, `RunExtra`는 `Run`이 Normal로 되돌린 뒤에 돌았다.
  - 고침: 두 탐침이 측정 전에 `ApplySettingDefaults()`로 같은 기준 설정(Linear, XYZ, Platform default, 라이트맵 Normal)을 모든 대상 타깃에 넣는다. 다시 측정한 뒤 차이는 0이다.

## 한계

- **측정 버전**: 6000.6.11f1에서 측정했고, 분석하는 소스는 6000.6.8f1이다.
  - `UNITY_VERSION`은 측정한 공식에 소스 버전(6.8)을 넣어 만든다.
  - 6.8과 6.11 사이에 플랫폼 define이 바뀌었는지는 확인하지 못했다.
- **추론한 플랫폼 11개**(위 보강 절)
  - 식별 이름은 문서·소스 근거로 정했다.
  - 타깃·pragma 표와 값은 template의 것이다. 재측정한 4개 플랫폼에서는 이 방식이 맞았다.
  - 라이트맵·노멀맵 인코딩 표는 모바일·데스크톱 패턴에서 가져왔다. 콘솔이 데스크톱 패턴을 따르는지는 측정하지 못했다.
  - 콘솔 모듈이나 Embedded Linux·QNX 모듈을 설치하면 `DefineProbe.Run`이 실측으로 바꿀 수 있다.
- **WebGPU**: 정의 여부만 측정했다. 값과 pragma는 측정하지 못했다.
- **콘솔 API 헤더**: D3D11.hlsl이 대신한다. 콘솔 고유 매크로는 없다.
- **Vulkan 출력**: 두 프로그램이 바이너리 헤더 뒤에 이어져 나온다. 탐침은 `SHADER_STAGE_*` 표지로 프로그램을 나눈다. 헤더에 걸려 깨진 상수 이름(`UNNO_DXT5nm` 등)은 `BuiltinShaderDefine` 열거형에 있는 이름만 남겨 걸렀다.
- **꺼진 builtin 상수**: 꺼진 상수 목록은 oracle 프로젝트의 설정에서 읽었다(Gamma, RGBM).
  - 측정에서 꺼져 있던 설정 define은 모두 상수로 나왔다(DLDR, FULL_HDR, `UNITY_NO_DXT5nm`, ASTC, Unified).
  - `UNITY_LIGHTMAP_RGBM_ENCODING`이 꺼진 gles3-web에서는 그것도 상수로 나왔다.
  - 그래서 설정 define은 모두 상수 목록에 넣고, 켜져 있으면 뺀다. `UNITY_COLORSPACE_GAMMA`는 꺼진 상태를 측정하지 못했으니 추론이다.
- **설정 define을 켜는 방식**: 설정 define은 아직 키워드처럼 이름으로 켠다. 라이트맵 인코딩처럼 하나를 고르는 설정을 컨트롤로 만드는 일은 R11 1단계에서 한다.

## 다시 측정하는 법

1. 후보를 뽑는다.

   ```
   node tools/oracle/scan-injected-defines.mjs
   ```

2. 탐침을 돌린다.

   ```
   "<Unity>/Editor/Unity.exe" -batchmode -nographics -projectPath tools/oracle/unity-project -executeMethod DefineProbe.Run -quit -logFile <log>
   ```

   - 플랫폼 모듈이 설치되어 있어야 그 플랫폼을 측정한다.
   - 설정 변형은 색 공간 등을 바꾸기 때문에 셰이더를 다시 임포트한다. 수십 분 걸린다.

   그 다음 보강 탐침을 돌린다(수 분). 에디터 응답과 컴파일 결과를 `define-probe-extra.json`에 쓴다.

   ```
   "<Unity>/Editor/Unity.exe" -batchmode -nographics -projectPath tools/oracle/unity-project -executeMethod DefineProbe.RunExtra -quit -logFile <log>
   ```

3. 요약한다. fixture, 생성 TS, 후보 분류를 쓴다. 추론 플랫폼의 근거는 `summarize-define-probe.mjs`의 `INFERRED_PLATFORMS`에 있다.

   ```
   node tools/oracle/summarize-define-probe.mjs
   ```

4. 검사한다.

   ```
   pnpm check:unity-defines
   ```
