# 심볼 설명 — 목록과 초안 (2026-12-09)

설명은 영어 1~3문장이고 원문 문장을 옮기지 않고 새로 썼다. 검수를 통과한 글만 `libs/engine/data/symbol-descriptions.json`에 넣는다.

## 검수 방법
- 검수는 Claude가 했다(2026-12-09, 사용자 지시: "너가 직접 검수하고 올바른 내용이라고 판단되면 넣도록 하라"). 사람 검수는 거치지 않았다.
- 대조한 것은 정의 코드다. 매뉴얼 문장과 대조하지 않았다. "매뉴얼" 링크는 그 이름이 나온 쪽이다.
- "판정" 칸: `o`는 그대로 넣음, "고쳐서 넣음"은 표의 문장이 고친 뒤의 것이다. 틀린 문장을 찾으면 JSON에서 그 항목을 고치거나 지운다.
- "확인할 점"은 코드만으로 다 확인하지 못했거나 해석이 들어간 부분이다.
- 5차 묶음은 정의의 앞부분을 보고 쓴 짧은 설명이다. 1~4차(모든 정의를 대조)보다 확인 깊이가 얕다.

## 모은 범위
- Unity 6000.6 매뉴얼(docs.unity.com): 셰이더 작성(URP·ShaderLab·Built-in 예제), 키워드, GPU instancing, stereo 렌더링. 심볼 페이지가 있는 이름 103개.
- 나머지 97개: 외부 문서에서 못 찾은 URP·Core 심볼을 사용 파일 수 순으로 채움("소스 코드").
- HLSL 문서: 내장 함수는 소스에 정의가 없어 심볼 페이지가 없으므로 모으지 않았다.
- 스크립팅 레퍼런스(C# API), URP·Core 패키지 문서(docs.unity3d.com/Packages)는 아직 훑지 않았다.

## 1차 묶음 (48개)

| 이름 | 설명 초안 | 근거 | 확인할 점 | 판정 |
|---|---|---|---|---|
| `TEXTURE2D` | Declares a 2D texture in a platform-independent way. Pair it with SAMPLER and read it with SAMPLE_TEXTURE2D. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/writing-shaders-urp/unlit-texture) |  | o |
| `SAMPLER` | Declares a sampler state in a platform-independent way, for use with the SAMPLE_TEXTURE macros. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/writing-shaders-urp/unlit-texture) |  | o |
| `SAMPLE_TEXTURE2D` | Samples a 2D texture with the given sampler at a UV coordinate. URP's definition also applies the global mip bias. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/writing-shaders-urp/unlit-texture) |  | o |
| `CBUFFER_START` | Opens a constant buffer in a platform-independent way; close it with CBUFFER_END. Material properties go in a buffer named UnityPerMaterial for SRP Batcher compatibility. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/writing-shaders-urp/unlit-color) |  | o |
| `CBUFFER_END` | Closes the constant buffer opened with CBUFFER_START. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/writing-shaders-urp/unlit-color) |  | o |
| `TRANSFORM_TEX` | Applies a texture's tiling and offset, read from the name_ST property, to a UV coordinate. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/writing-shaders-urp/unlit-texture) |  | 고쳐서 넣음 |
| `VertexPositionInputs` | Holds one vertex position in world, view, homogeneous clip and normalized device coordinate space. GetVertexPositionInputs fills it. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/shadows) |  | o |
| `GetVertexPositionInputs` | Transforms an object-space position into world, view, clip and normalized device coordinate space and returns them as VertexPositionInputs. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/shadows) |  | o |
| `VertexNormalInputs` | Holds the world-space tangent, bitangent and normal of a vertex. GetVertexNormalInputs fills it. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/transformations) |  | o |
| `GetVertexNormalInputs` | Returns the world-space normal, tangent and bitangent for an object-space normal and optional tangent. Without a tangent, the tangent and bitangent are fixed axes. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/transformations) |  | o |
| `TransformObjectToHClip` | Transforms an object-space position to homogeneous clip space, typically for the SV_POSITION output of a vertex shader. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/shadows) |  | o |
| `TransformObjectToWorldNormal` | Transforms an object-space normal to world space, accounting for non-uniform scale unless uniform scaling is assumed. The result is normalized by default. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/writing-shaders-urp/unlit-normals) |  | o |
| `GetCameraPositionWS` | Returns the world-space position of the camera. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/camera) |  | o |
| `GetViewForwardDir` | Returns the forward direction of the current view in world space. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/camera) |  | o |
| `IsPerspectiveProjection` | Returns true when the current view uses a perspective projection and false when it is orthographic. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/camera) | Meta Quest 분기는 설명에서 뺌 | o |
| `GetWorldSpaceNormalizeViewDir` | Returns the normalized world-space direction from a position toward the viewer, for both perspective and orthographic cameras. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/transformations) |  | o |
| `GetScaledScreenParams` | Returns the screen parameters of the render target after render scaling: width and height in x and y, and 1 + 1/width and 1 + 1/height in z and w. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/camera) | z·w 의미는 사용 코드(zw - 1.0)와 Unity 관례에 근거 | o |
| `GetNormalizedScreenSpaceUV` | Converts a pixel position, such as SV_POSITION in a fragment shader, to a 0–1 screen UV, adjusted for the render target orientation. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/transformations) |  | o |
| `TransformScreenUV` | On platforms where UVs start at the top, applies the render target's scale and bias to the vertical screen coordinate, flipping it where needed. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/camera) |  | 고쳐서 넣음 |
| `ComputeWorldSpacePosition` | Reconstructs a world-space position with an inverse view-projection matrix, either from screen coordinates and device depth or from a clip-space position. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/writing-shaders-urp/reconstruct-world-position) |  | o |
| `LinearDepthToEyeDepth` | Converts a depth value that is already linear between the near and far planes, as with an orthographic camera, to eye-space depth. For perspective depth use LinearEyeDepth. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/camera) | "orthographic" 언급은 소스 주석에는 없는 해석 | o |
| `SampleSceneDepth` | Reads the camera depth texture at a screen UV and returns the raw device depth. Declared in DeclareDepthTexture.hlsl. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/writing-shaders-urp/reconstruct-world-position) |  | o |
| `UNITY_REVERSED_Z` | Defined by platform headers whose depth buffer is reversed, so the near plane maps to 1 and the far plane to 0. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/writing-shaders-urp/reconstruct-world-position) |  | o |
| `UNITY_NEAR_CLIP_VALUE` | The clip-space depth of the near plane on the target graphics API, for example 1 on Direct3D 11 and -1 on OpenGL Core. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/writing-shaders-urp/reconstruct-world-position) |  | o |
| `UNITY_MATRIX_I_VP` | The inverse of the view-projection matrix; transforms clip space back to world space. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/writing-shaders-urp/reconstruct-world-position) |  | o |
| `InputData` | Per-pixel geometry and lighting inputs, such as position, normal, view direction, shadow coordinate and baked lighting, passed to URP's lighting functions. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/shader-keywords-macros) |  | o |
| `GetMainLight` | Returns the main directional light as a Light. Overloads that take a shadow coordinate also fill in its shadow attenuation. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/shadows) |  | o |
| `GetAdditionalLight` | Returns the additional light for a light loop index at a world position. Overloads that take a shadow mask also compute the light's shadow attenuation. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/lighting) |  | o |
| `GetAdditionalLightsCount` | Returns the number of additional lights that affect the object. Returns 0 with the cluster light loop, where LIGHT_LOOP_BEGIN walks the lights instead. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/lighting) |  | o |
| `LIGHT_LOOP_BEGIN` | Opens a loop over the additional lights and declares lightIndex; close it with LIGHT_LOOP_END. The cluster variant ignores the count and needs a variable named inputData in scope. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/shader-keywords-macros) |  | o |
| `LightingLambert` | Computes Lambert diffuse lighting. The URP function returns the light color scaled by N·L; the Built-in version is the surface shader lighting model of the same name. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/lighting) | 페이지 하나에 두 패키지 정의가 있음 | o |
| `TransformWorldToShadowCoord` | Converts a world-space position to a main light shadow coordinate, selecting the shadow cascade, or to screen coordinates when screen-space shadows are used. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/shadows) |  | o |
| `GetShadowCoord` | Returns the main light shadow coordinate for a vertex from its VertexPositionInputs. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/shadows) |  | o |
| `MainLightRealtimeShadow` | Samples the main light's realtime shadow at a shadow coordinate: 1 is fully lit and 0 fully shadowed. Returns 1 when main light shadows are off. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/shadows) |  | o |
| `AdditionalLightRealtimeShadow` | Samples an additional light's realtime shadow at a world position: 1 is lit and 0 shadowed. Returns 1 when additional light shadows are off. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/shadows) |  | o |
| `ApplyShadowBias` | Offsets a world-space position by the shadow depth bias and normal bias to reduce shadow acne. Used in shadow caster passes. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/shadows) | "shadow acne"는 일반 지식 | o |
| `AmbientOcclusionFactor` | Holds the ambient occlusion factors for indirect and for direct lighting. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/lighting) |  | o |
| `GetScreenSpaceAmbientOcclusion` | Returns the screen-space ambient occlusion at a screen UV as an AmbientOcclusionFactor. Both factors are 1 when the effect is off or the surface is transparent. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/lighting) | DEBUG_DISPLAY 분기는 설명에서 뺌 | o |
| `SampleSH` | Evaluates the ambient probe (spherical harmonics) for a world-space normal. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/indirect-lighting) |  | o |
| `GlobalIllumination` | Computes URP's indirect lighting from baked diffuse light and environment reflections for the given BRDF data, optionally including clear coat. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/indirect-lighting) |  | 고쳐서 넣음 |
| `GlossyEnvironmentReflection` | Returns the environment specular reflection for a reflection vector and perceptual roughness, from screen-space reflections or reflection probes, with occlusion applied. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/indirect-lighting) | 긴 함수라 앞부분만 확인 | o |
| `EvaluateAdaptiveProbeVolume` | Evaluates baked diffuse lighting from Adaptive Probe Volumes for a surface normal. Some overloads also return lighting for the back face. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom-shaders-urp/use-built-in-shader-methods/indirect-lighting) | 오버로드 12개 중 2개만 확인 | o |
| `UNITY_VERTEX_INPUT_INSTANCE_ID` | Add to a vertex input or output struct to declare the instance ID used by GPU instancing. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/xr/graphics/stereo-rendering/single-pass-instancing) |  | o |
| `UNITY_SETUP_INSTANCE_ID` | Call at the start of a shader stage to set up the current instance ID from the input, so per-instance data can be read. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/xr/graphics/stereo-rendering/single-pass-instancing) |  | o |
| `UNITY_TRANSFER_INSTANCE_ID` | Copies the instance ID from the input struct to the output struct for the next stage. Expands to nothing when instancing is off. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/analysis/graphics-performance-profiling/birp/gpu-instancing-shader/birp-shader-modifications) |  | o |
| `UNITY_VERTEX_OUTPUT_STEREO` | Add to a vertex output struct to declare the data that single-pass stereo rendering needs to pick the eye. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/xr/graphics/stereo-rendering/single-pass-instancing) |  | o |
| `UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO` | Call in the vertex shader to fill the stereo eye data of the output struct. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/xr/graphics/stereo-rendering/single-pass-instancing) |  | o |
| `UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX` | Call at the start of a later stage, such as the fragment shader, to set the current stereo eye index from its input. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/xr/graphics/stereo-rendering/single-pass-instancing) |  | o |

## 2차 묶음 (51개)

| 이름 | 설명 초안 | 근거 | 확인할 점 | 판정 |
|---|---|---|---|---|
| `UNITY_UV_STARTS_AT_TOP` | Defined on graphics APIs where texture coordinates start at the top of the image, such as Direct3D. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom/shader-writing/sl/writing-shader-writing-shader-programs-hlsl/sl-platform-differences) |  | o |
| `UnityObjectToClipPos` | Built-in pipeline function that transforms an object-space position to homogeneous clip space. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom/shader-writing/sl/writing-shader-writing-shader-programs-hlsl/sl-sampler-states) |  | o |
| `Luminance` | Returns the luminance (perceived brightness) of an RGB color. The Core versions use Rec. 709 weights. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/use-built-in-shader-methods-birp/sl-builtin-functions) |  | 고쳐서 넣음 |
| `UNITY_BRANCH` | Asks the compiler to use real dynamic branching for the following if statement, on platforms that support the attribute. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom/shader-writing/shader-branching-built-in-macros/platform) |  | o |
| `UNITY_INITIALIZE_OUTPUT` | Zero-initializes a struct variable of the given type. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom/shader-writing/sl/writing-shader-writing-shader-programs-hlsl/sl-platform-differences) | Built-in 정의만 있음 | o |
| `LinearEyeDepth` | Converts a perspective depth buffer value to linear eye-space depth. It does not work with orthographic projection. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/use-built-in-shader-methods-birp/sl-builtin-functions) |  | o |
| `UnityGI` | Built-in pipeline struct that holds the direct light and the indirect lighting passed to lighting functions. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/writing-surface/sl-surface-shader-lighting) |  | o |
| `DecodeHDR` | Decodes an HDR value stored in a texture. The Built-in version handles dLDR and RGBM using decode instructions. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom/shader-writing/writing-shader-change-properties/material-properties-texture-properties) | Bloom.shader에 같은 이름의 지역 함수가 있어 페이지에 함께 나옴 | o |
| `UnityGIInput` | Built-in pipeline struct with the inputs for global illumination, such as the pixel light, world position, view direction, attenuation, ambient and lightmap UVs. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/writing-surface/sl-surface-shader-lighting) |  | o |
| `UNITY_FLATTEN` | Asks the compiler to evaluate both sides of the following if statement instead of branching, on platforms that support the attribute. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom/shader-writing/shader-branching-built-in-macros/platform) |  | o |
| `UNITY_LOOP` | Asks the compiler to keep the following loop as a real loop rather than unrolling it, on platforms that support the attribute. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom/shader-writing/shader-branching-built-in-macros/platform) |  | o |
| `UnityGlobalIllumination` | Built-in pipeline function that computes indirect lighting into a UnityGI. The overload with glossy environment data also computes indirect specular. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/writing-surface/sl-surface-shader-lighting) |  | o |
| `DecodeLightmap` | Decodes a lightmap texel according to the platform's lightmap encoding (RGBM, double LDR or full HDR). | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/use-built-in-shader-methods-birp/sl-builtin-functions) |  | o |
| `SHADOW_COORDS` | Declares a shadow coordinate member in an interpolator struct. The Built-in version expands to nothing when shadows are not used. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/built-in-shader-examples/receive-shadows) |  | 고쳐서 넣음 |
| `SurfaceOutputStandard` | Output struct of a Built-in surface shader that uses the Standard (metallic) lighting model. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/writing-surface/sl-surface-shaders-output) |  | o |
| `UNITY_APPLY_FOG` | Built-in macro that blends a color toward the scene fog color (black in forward add passes). Does nothing when no fog mode is enabled. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/built-in-shader-examples/fog) |  | 고쳐서 넣음 |
| `UNITY_APPLY_FOG_COLOR` | Built-in macro that blends a color toward the given fog color. Does nothing when fog is off. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/built-in-shader-examples/fog) |  | 고쳐서 넣음 |
| `UNITY_HW_SUPPORTS_WAVE` | Defined when the target platform or device supports wave intrinsics. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom/shader-writing/writing-shader-tags/sl-shader-compile-targets) |  | o |
| `UNITY_TRANSFER_FOG` | Built-in macro that stores fog data in the vertex output: the fog factor on mobile or low shader targets, otherwise the fog depth. Does nothing when fog is off. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/built-in-shader-examples/fog) |  | 고쳐서 넣음 |
| `UnityObjectToWorldNormal` | Built-in pipeline function that transforms an object-space normal to world space, accounting for non-uniform scale. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/built-in-shader-examples/environment-reflections) |  | o |
| `SHADOW_ATTENUATION` | Built-in macro that returns the shadow attenuation in the fragment shader. It is 1 when shadows are not used. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/built-in-shader-examples/receive-shadows) |  | o |
| `SHADOW_CASTER_FRAGMENT` | Built-in macro that writes the output of a shadow caster fragment shader: the encoded distance for point light cubemap shadows, 0 for directional and spot shadows. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/built-in-shader-examples/shadow-casting) |  | 고쳐서 넣음 |
| `ShadeSH9` | Built-in function that evaluates spherical harmonics ambient lighting for a normalized world-space normal, in the active color space. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/built-in-shader-examples/receive-shadows) |  | o |
| `TRANSFER_SHADOW` | Built-in macro that computes the shadow coordinate in the vertex shader. It expands to nothing when shadows are not used. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/built-in-shader-examples/receive-shadows) |  | o |
| `UNITY_DECLARE_TEX2D` | Built-in macro that declares a 2D texture together with its sampler. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom/shader-writing/sl/writing-shader-writing-shader-programs-hlsl/sl-sampler-states) |  | o |
| `UNITY_DEFINE_INSTANCED_PROP` | Declares a per-instance property inside an instancing buffer. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/analysis/graphics-performance-profiling/birp/gpu-instancing-shader/birp-shader-modifications) |  | o |
| `UNITY_FOG_COORDS` | Built-in macro that declares the fog coordinate member of an interpolator struct. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/built-in-shader-examples/fog) | 색인에 보이는 정의는 빈 정의 | o |
| `UNITY_INSTANCING_BUFFER_END` | Closes the per-instance property block opened with UNITY_INSTANCING_BUFFER_START. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/analysis/graphics-performance-profiling/birp/gpu-instancing-shader/birp-shader-modifications) |  | o |
| `UNITY_INSTANCING_BUFFER_START` | Opens a named constant buffer for per-instance properties; declare each one with UNITY_DEFINE_INSTANCED_PROP. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/analysis/graphics-performance-profiling/birp/gpu-instancing-shader/birp-shader-modifications) |  | o |
| `UnityObjectToViewPos` | Built-in pipeline function that transforms an object-space position to view space. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/use-built-in-shader-methods-birp/sl-builtin-functions) |  | o |
| `UnpackNormal` | Decodes a normal sampled from a normal map into a vector, according to the platform's normal map encoding. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/built-in-shader-examples/environment-reflections) | URP의 deprecated GBuffer용 UnpackNormal도 같은 페이지에 있음 | o |
| `ComputeScreenPos` | Converts a clip-space position to screen-space coordinates that still need the divide by w. In URP it is deprecated; use the normalized device coordinates from GetVertexPositionInputs. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/use-built-in-shader-methods-birp/sl-builtin-functions) |  | o |
| `DecodeFloatRG` | Reconstructs a float in the 0–1 range from two 8-bit channels written by EncodeFloatRG. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/use-built-in-shader-methods-birp/sl-builtin-functions) |  | o |
| `DecodeViewNormalStereo` | Reconstructs a view-space normal from its two-component stereographic encoding. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/use-built-in-shader-methods-birp/sl-builtin-functions) |  | o |
| `EncodeFloatRG` | Packs a float in the 0 to just under 1 range into two 8-bit channels. A value of exactly 1 is not encoded correctly. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/use-built-in-shader-methods-birp/sl-builtin-functions) |  | o |
| `EncodeViewNormalStereo` | Encodes a view-space normal into two components with a stereographic projection. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/use-built-in-shader-methods-birp/sl-builtin-functions) |  | o |
| `LightingStandard` | Built-in surface shader lighting function for the Standard (metallic) model. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/writing-surface/sl-surface-shader-examples/global-illumination) |  | o |
| `LightingStandard_GI` | Built-in function that fills the global illumination terms for the Standard surface shader lighting model. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/writing-surface/sl-surface-shader-examples/global-illumination) |  | o |
| `Linear01Depth` | Converts a perspective depth buffer value to linear depth from 0 at the camera to 1 at the far plane. It does not work with orthographic projection. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/use-built-in-shader-methods-birp/sl-builtin-functions) |  | o |
| `SurfaceOutput` | Output struct of a Built-in surface shader that uses the Lambert or Blinn-Phong lighting models. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/writing-surface/sl-surface) |  | o |
| `SurfaceOutputStandardSpecular` | Output struct of a Built-in surface shader that uses the Standard specular lighting model. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/writing-surface/sl-surface-shaders-output) |  | o |
| `UNITY_ACCESS_INSTANCED_PROP` | Reads a per-instance property for the current instance. Without instancing it reads the plain variable. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/analysis/graphics-performance-profiling/birp/gpu-instancing-shader/birp-shader-modifications) |  | o |
| `UNITY_CAN_COMPILE_TESSELLATION` | Defined when the target can compile hull and domain shaders. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom/shader-writing/shader-branching-built-in-macros/platform) |  | o |
| `UNITY_COMPILER_CG` | Legacy name kept for compatibility, defined during surface shader analysis. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom/shader-writing/shader-branching-built-in-macros/platform) |  | 고쳐서 넣음 |
| `UNITY_DECLARE_TEX2D_NOSAMPLER` | Built-in macro that declares a 2D texture without a sampler of its own, to be sampled with another texture's sampler. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom/shader-writing/sl/writing-shader-writing-shader-programs-hlsl/sl-sampler-states) |  | o |
| `UNITY_MATRIX_MV` | The model-view matrix, transforming object space to view space. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/use-built-in-shader-methods-birp/sl-builtin-functions) |  | o |
| `UNITY_NO_LINEAR_COLORSPACE` | Legacy macro defined in gamma color space; superseded by UNITY_COLORSPACE_GAMMA. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom/shader-writing/shader-branching-built-in-macros/platform) |  | 고쳐서 넣음 |
| `UNITY_PROJ_COORD` | Legacy macro for projective texture sampling coordinates; the current definition returns the coordinate unchanged. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom/shader-writing/shader-branching-built-in-macros/platform) |  | 고쳐서 넣음 |
| `UNITY_SAMPLE_TEX2D` | Built-in macro that samples a texture declared with UNITY_DECLARE_TEX2D using its own sampler. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom/shader-writing/sl/writing-shader-writing-shader-programs-hlsl/sl-sampler-states) |  | o |
| `UNITY_SAMPLE_TEX2D_SAMPLER` | Built-in macro that samples a 2D texture with the sampler of another texture. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom/shader-writing/sl/writing-shader-writing-shader-programs-hlsl/sl-sampler-states) |  | o |
| `UNITY_USE_RGBA_FOR_POINT_SHADOWS` | Defined when point light shadow maps are stored in an RGBA color format. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-custom/shader-writing/shader-branching-built-in-macros/platform) |  | o |

## 3차 묶음 (51개)

| 이름 | 설명 초안 | 근거 | 확인할 점 | 판정 |
|---|---|---|---|---|
| `UnityGI_Base` | Built-in function that computes the direct light and indirect diffuse part of global illumination, including baked lighting. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/writing-surface/sl-surface-shader-lighting) | 긴 함수라 앞부분만 확인 | o |
| `UnityWorldSpaceViewDir` | Built-in function returning the world-space vector from a position toward the camera. The result is not normalized. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/built-in-shader-examples/environment-reflections) |  | o |
| `WorldSpaceLightDir` | Legacy Built-in function that returns the world-space light direction for an object-space position. Prefer UnityWorldSpaceLightDir. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/use-built-in-shader-methods-birp/sl-builtin-functions) |  | o |
| `WorldSpaceViewDir` | Legacy Built-in function that returns the world-space view direction for an object-space position. Prefer UnityWorldSpaceViewDir. | [매뉴얼](https://docs.unity.com/en-us/engine/6000.6/manual/materials-and-shaders/shaders/writing-shaders-birp/use-built-in-shader-methods-birp/sl-builtin-functions) |  | o |
| `Varyings` | Conventional name for the struct passed from the vertex shader to the next stage. Each pass declares its own members. | 소스 코드 |  | o |
| `Attributes` | Conventional name for the vertex shader input struct. Each pass declares its own members. | 소스 코드 |  | o |
| `SurfaceData` | URP struct describing a surface's material: albedo, specular, metallic, smoothness, tangent-space normal, emission, occlusion, alpha and clear coat values. | 소스 코드 | clear coat 필드는 코드 앞부분 밖 | o |
| `TEXTURE2D_X` | Declares a screen-space texture that may be a texture array in single-pass stereo rendering, and a plain 2D texture otherwise. | 소스 코드 |  | o |
| `SAMPLE_TEXTURE2D_X` | Samples a texture declared with TEXTURE2D_X, selecting the slice for the current eye when it is an array. | 소스 코드 |  | o |
| `NormalizeNormalPerPixel` | Renormalizes an interpolated world-space normal in the fragment shader. | 소스 코드 |  | o |
| `UnityStereoTransformScreenSpaceTex` | Adjusts a screen-space UV for stereo rendering. In URP it returns the UV unchanged. | 소스 코드 |  | o |
| `InitializeInputData` | Fills the InputData struct of a pass from its interpolators before lighting. Each pass has its own version. | 소스 코드 |  | o |
| `USE_APV_PROBE_OCCLUSION` | Enables probe occlusion data in Adaptive Probe Volume sampling. | 소스 코드 |  | o |
| `SAMPLE_TEXTURE2D_LOD` | Samples a 2D texture at an explicit mip level. | 소스 코드 |  | o |
| `TEXTURE2D_ARGS` | Passes a texture and its sampler as two arguments to a function declared with TEXTURE2D_PARAM. | 소스 코드 |  | o |
| `MAIN_LIGHT_CALCULATE_SHADOWS` | Defined when the current keywords require main light shadows to be calculated. | 소스 코드 |  | o |
| `OUTPUT_SH4` | Writes the per-vertex spherical harmonics or probe lighting data to the vertex output. It does nothing for lightmapped variants. | 소스 코드 |  | o |
| `REQUIRES_VERTEX_SHADOW_COORD_INTERPOLATOR` | Defined when the shadow coordinate is computed in the vertex shader and passed as an interpolator. | 소스 코드 |  | o |
| `SafeNormalize` | Normalizes a vector without producing invalid values when its length is zero. | 소스 코드 |  | o |
| `AlphaDiscard` | With alpha testing on, discards the pixel when alpha is below the cutoff plus offset; returns the alpha value. | 소스 코드 |  | o |
| `Max3` | Returns the largest of three values; one overload takes the components of a float3. | 소스 코드 |  | o |
| `LOAD_TEXTURE2D_X` | Reads a texel by integer pixel coordinate from a texture declared with TEXTURE2D_X. | 소스 코드 |  | o |
| `UNITY_STEREO_INSTANCING_ENABLED` | Defined when single-pass instanced stereo rendering is active. | 소스 코드 |  | o |
| `SAMPLE_TEXTURE2D_X_LOD` | Samples a texture declared with TEXTURE2D_X at an explicit mip level. | 소스 코드 |  | o |
| `TEXTURE2D_ARRAY` | Declares a 2D texture array in a platform-independent way. | 소스 코드 |  | o |
| `MixFog` | Blends a fragment color toward the scene fog color by the fog factor. | 소스 코드 |  | o |
| `PositivePow` | Raises the absolute value of the base to a power, avoiding warnings and invalid results for negative bases. | 소스 코드 |  | o |
| `SAMPLE_GI` | Samples baked or screen-space indirect diffuse lighting. Which source and arguments it uses depends on the lightmap and probe keywords. | 소스 코드 |  | o |
| `TEXTURECUBE` | Declares a cube map texture in a platform-independent way. | 소스 코드 |  | o |
| `UNITY_STEREO_MULTIVIEW_ENABLED` | Defined when multiview stereo rendering is active. | 소스 코드 |  | o |
| `DECLARE_LIGHTMAP_OR_SH` | Declares an interpolator holding either a lightmap UV or per-vertex spherical harmonics, depending on whether lightmaps are on. | 소스 코드 |  | o |
| `Light` | URP struct describing one light at a surface point: direction, color, distance attenuation, shadow attenuation and layer mask. | 소스 코드 |  | o |
| `UNITY_MATRIX_M` | The model matrix, transforming object space to world space. Instancing variants redefine it per instance. | 소스 코드 |  | o |
| `USING_STEREO_MATRICES` | Defined when the shader reads per-eye view and projection matrices. | 소스 코드 |  | o |
| `BRDFData` | URP struct with the precomputed material terms used by its BRDF, such as diffuse and specular color, reflectivity and roughness values. | 소스 코드 |  | o |
| `GBufferFragOutput` | Fragment output struct of URP's G-buffer pass, one member per render target. | 소스 코드 |  | o |
| `GetFullScreenTriangleVertexPosition` | Returns the clip-space position of a full-screen triangle vertex from its vertex ID. | 소스 코드 |  | o |
| `OutputAlpha` | Returns the alpha to write: the given alpha for transparent surfaces, otherwise 1, except that alpha-tested surfaces keep it when alpha-to-mask is available. | 소스 코드 |  | o |
| `SAMPLER_CMP` | Declares a comparison sampler, used for example for shadow map sampling. | 소스 코드 |  | o |
| `TEXTURE2D_PARAM` | Declares a texture and sampler pair as function parameters; pass them with TEXTURE2D_ARGS. | 소스 코드 |  | o |
| `TEXTURE3D` | Declares a 3D texture in a platform-independent way. | 소스 코드 |  | o |
| `TEXTURECUBE_ARRAY` | Declares a cube map array in a platform-independent way. | 소스 코드 |  | o |
| `UNITY_DOTS_INSTANCING_ENABLED` | Defined when DOTS instancing is active for the variant. | 소스 코드 |  | o |
| `AlphaModulate` | With the alpha modulate blend mode, fades the albedo toward white as alpha decreases; otherwise returns it unchanged. | 소스 코드 |  | o |
| `FLT_MAX` | Largest finite 32-bit floating-point value. | 소스 코드 |  | o |
| `GetParticleVertexPositionInputs` | Like GetVertexPositionInputs, but applies the per-particle transform when particle instancing is on. | 소스 코드 |  | o |
| `InitializeInputDataFog` | Returns the fog factor for InputData, computing it per pixel from the world position or using the value from the vertex shader. | 소스 코드 | 함수 앞부분만 확인 | o |
| `IsSurfaceTypeTransparent` | Returns true for a transparent surface, either from a surface type value or from the material's keyword. | 소스 코드 |  | o |
| `OUTPUT_LIGHTMAP_UV` | Applies the lightmap scale and offset to the lightmap UV. It does nothing when lightmaps are off. | 소스 코드 |  | o |
| `SUPPORTS_FOVEATED_RENDERING_NON_UNIFORM_RASTER` | Marks that the variant supports foveated rendering with non-uniform rasterization. | 소스 코드 |  | o |
| `UNITY_PARTICLE_INSTANCING_ENABLED` | Defined when particle system GPU instancing is active. | 소스 코드 |  | o |

## 4차 묶음 (50개)

| 이름 | 설명 초안 | 근거 | 확인할 점 | 판정 |
|---|---|---|---|---|
| `UNITY_UNROLL` | Asks the compiler to unroll the following loop, on platforms that support the attribute. | 소스 코드 |  | o |
| `GetFullScreenTriangleTexCoord` | Returns the UV of a full-screen triangle vertex from its vertex ID, respecting the platform's UV origin. | 소스 코드 |  | o |
| `GetParticleVertexNormalInputs` | Like GetVertexNormalInputs, but applies the per-particle transform when particle instancing is on. | 소스 코드 |  | o |
| `ParticleParams` | URP particle shaders' struct that gathers per-pixel particle values such as position, vertex color, base color and UVs. | 소스 코드 |  | o |
| `SampleAlbedoAlpha` | Samples a base map and returns its color and alpha. | 소스 코드 |  | o |
| `TWO_PI` | The constant 2π. | 소스 코드 |  | o |
| `ZERO_INITIALIZE` | Zero-initializes a variable of an arbitrary type in a platform-independent way. | 소스 코드 |  | o |
| `COORD_TEXTURE2D_X` | Builds the integer coordinate for a TEXTURE2D_X texture, adding the slice index when it is an array. | 소스 코드 |  | o |
| `GetParticleTexcoords` | Computes particle UVs, including flipbook animation frames and blending when particle instancing is on. | 소스 코드 | 긴 함수라 앞부분만 확인 | o |
| `InitializeBakedGIData` | Fills the baked lighting and shadow mask fields of InputData from lightmaps, probes or screen-space irradiance. Each pass has its own version. | 소스 코드 |  | o |
| `Min3` | Returns the smallest of three values. | 소스 코드 |  | 고쳐서 넣음 |
| `PARTICLES_EDITOR_META_PASS` | Defined by the editor-only passes of particle shaders; particle structs drop members those passes do not need. | 소스 코드 |  | 고쳐서 넣음 |
| `PackGBuffersSurfaceData` | Packs SurfaceData, InputData and the global illumination color into URP's G-buffer outputs. | 소스 코드 |  | o |
| `RW_TEXTURE2D_X` | Declares a read-write screen-space texture that may be an array in single-pass stereo rendering. | 소스 코드 |  | o |
| `SAMPLE_SHADOWMASK` | Returns the baked shadow mask value, from the lightmap shadow mask or probe occlusion, or fully lit when there is none. | 소스 코드 |  | o |
| `UNITY_INSTANCING_ENABLED` | Defined when GPU instancing is active for the variant. | 소스 코드 |  | o |
| `UNITY_MATRIX_VP` | The view-projection matrix, transforming world space to clip space. | 소스 코드 |  | o |
| `VaryingsParticle` | Struct passed from the vertex to the fragment shader in URP particle shaders. | 소스 코드 |  | o |
| `VertexLighting` | Accumulates diffuse lighting from additional lights per vertex when per-vertex additional lights are enabled; otherwise returns black. | 소스 코드 |  | o |
| `AttributesParticle` | Vertex input struct of URP particle shaders. | 소스 코드 |  | o |
| `COMMON_2D_INPUTS` | Declares the common vertex input members of URP 2D shaders: position, UV, normal and instance ID. | 소스 코드 |  | o |
| `COMMON_2D_OUTPUTS` | Declares the common vertex output members of URP 2D shaders. | 소스 코드 |  | o |
| `ClampAndScaleUVForBilinear` | Clamps a UV so bilinear filtering stays inside the rendered area and scales it for dynamic resolution. | 소스 코드 |  | o |
| `GBUFFER_FEATURE_RENDERING_LAYERS` | Defined when the G-buffer layout includes a rendering layers target. | 소스 코드 |  | o |
| `GBUFFER_FEATURE_SHADOWMASK` | Defined when the G-buffer layout includes a shadow mask target. | 소스 코드 |  | o |
| `GetParticleColor` | Returns the particle color, combined with per-instance particle color when particle instancing is on. | 소스 코드 |  | o |
| `GetRank` | Returns the rank stored in bits 8 to 15 of a patch counter set. | 소스 코드 |  | o |
| `HALF_MIN` | Smallest positive normal value of the half type, 2^-14. | 소스 코드 |  | o |
| `LOAD_TEXTURE2D_X_LOD` | Reads a texel at an explicit mip level from a texture declared with TEXTURE2D_X. | 소스 코드 |  | o |
| `LowBiasHash32` | Hashes a 32-bit unsigned integer, with an optional seed, using a low-bias integer hash. | 소스 코드 |  | o |
| `PatchGeometry` | Struct holding a position and a normal, used by the patch utilities. | 소스 코드 | 용도 확인 필요 | o |
| `PerceptualRoughnessToRoughness` | Squares perceptual roughness to get the roughness used by the BRDF. | 소스 코드 |  | o |
| `SCENESELECTIONPASS` | Marks the pass that renders objects for selection highlighting in the editor. | 소스 코드 | 용도는 정의 위치로 추정 | o |
| `SampleSHPixel` | Completes spherical harmonics ambient lighting in the fragment shader; how much is computed there depends on the SH evaluation mode. | 소스 코드 |  | o |
| `TEXTURE2D_X_HALF` | Half-precision variant of TEXTURE2D_X. | 소스 코드 |  | o |
| `TYPED_TEXTURE2D_X` | Variant of TEXTURE2D_X with an explicit element type. | 소스 코드 |  | o |
| `TransformWorldToHClip` | Transforms a world-space position to homogeneous clip space. | 소스 코드 |  | o |
| `UNITY_MATRIX_I_V` | The inverse view matrix, transforming view space to world space. | 소스 코드 |  | o |
| `UNITY_MATRIX_V` | The view matrix, transforming world space to view space. | 소스 코드 |  | o |
| `USE_CLUSTER_LIGHT_LOOP` | 1 when additional lights are iterated through the light cluster, 0 when they are iterated per object. | 소스 코드 |  | o |
| `UnityFlipSprite` | Flips a sprite vertex position horizontally or vertically by the given signs. | 소스 코드 |  | o |
| `Aabb` | Axis-aligned bounding box defined by its minimum and maximum corners. | 소스 코드 |  | o |
| `GrowAabb` | Expands a bounding box so that it contains a point or another box. | 소스 코드 |  | o |
| `MaterialEntry` | Struct describing one material in a material pool: texture indices, flags and UV scales and offsets. | 소스 코드 |  | o |
| `STP_16BIT` | Selects the 16-bit precision path of Spatial-Temporal Post-processing (STP). | 소스 코드 |  | o |
| `STP_32BIT` | Selects the 32-bit precision path of Spatial-Temporal Post-processing (STP). | 소스 코드 |  | o |
| `UINT_MAX` | Largest 32-bit unsigned integer value. | 소스 코드 |  | o |
| `UNITY_RAW_FAR_CLIP_VALUE` | Device depth of the far plane on the target graphics API, for values that skip projection matrix conversion. | 소스 코드 |  | o |
| `UnityBuildTexture2DStructNoScaleNoTexelSize` | Builds a UnityTexture2D from a texture and its sampler, with identity scale and offset and no texel size. | 소스 코드 |  | o |
| `UnityTexture2D` | Struct bundling a 2D texture, sampler state, texel size, scale and offset and HDR decode values, with sampling methods. | 소스 코드 |  | o |

## 5차 묶음 (283개)

URP·Core·Built-in 심볼 중 앞의 200개에 없는 것을 사용 빈도 순으로 300개 고르고, 뜻이 정의마다 갈리거나 한 문장으로 확정하기 어려운 17개는 뺐다: `GROUP_SIZE`, `ENABLE_WIND`, `USE_DYNAMIC_BRANCH_FOG_KEYWORD`, `SSAO_COMMON_SAMPLE_BASEMAP_R`, `DIRECTIONAL`, `SAMPLE_COUNT`, `SPEEDTREE_ALPHATEST`, `HDR_INPUT`, `SampleNormal`, `Input`, `GROUP_SIZE_X`, `InitializeData`, `SHADOW_CASTER`, `KEYS_PER_THREAD`, `GROUP_SIZE_Y`, `GBUFFER`, `MSAA_SAMPLES`.

| 이름 | 설명 | 근거 | 확인할 점 | 판정 |
|---|---|---|---|---|
| `SV_Target` | Built-in compatibility define that maps SV_Target to COLOR if the compiler has not defined it, except on Xbox One. | 소스 코드 |  | o |
| `RGBL1` | Struct holding an RGB constant term and one first-order lighting vector per color channel. | 소스 코드 |  | o |
| `Hit` | Ray hit record of the unified ray tracing library: instance, primitive, barycentrics, distance and facing. | 소스 코드 |  | o |
| `PatchStatisticsSet` | Struct with the mean, variance and counters of a patch. | 소스 코드 |  | o |
| `Ray` | Ray with an origin, a direction and a valid distance range from tMin to tMax. | 소스 코드 |  | o |
| `DispatchInfo` | Compute dispatch information, such as the thread IDs and the dispatch size in threads. | 소스 코드 |  | o |
| `VolumeParamSet` | Parameters of a cascaded voxel volume: spatial resolution, minimum voxel size, target position and cascade offsets. | 소스 코드 |  | o |
| `RayTracingAccelStruct` | Acceleration structure of the unified ray tracing library, backed by hardware ray tracing or by compute buffers depending on the backend. | 소스 코드 |  | o |
| `GATHER_RED_TEXTURE2D_X` | Gathers the red channel of the four texels around a coordinate from a screen-space texture that may be a stereo array. | 소스 코드 |  | o |
| `GATHER_BLUE_TEXTURE2D_X` | Gathers the blue channel of the four texels around a coordinate from a screen-space texture that may be a stereo array. | 소스 코드 |  | o |
| `GATHER_GREEN_TEXTURE2D_X` | Gathers the green channel of the four texels around a coordinate from a screen-space texture that may be a stereo array. | 소스 코드 |  | o |
| `SAMPLE_TEXTURE2D_ARRAY` | Samples a slice of a 2D texture array. URP's definition also applies the global mip bias. | 소스 코드 |  | o |
| `GetCellIndex` | Computes the linear index of a cell from its grid coordinates. | 소스 코드 |  | o |
| `UNITY_MATRIX_P` | The projection matrix, transforming view space to clip space. | 소스 코드 |  | o |
| `UNITY_SKINNED_VERTEX_COMPUTE` | Applies sprite skinning to the input position when GPU sprite skinning is on; otherwise does nothing. | 소스 코드 |  | o |
| `UNITY_SKINNED_VERTEX_INPUTS` | Declares the blend weight and bone index vertex inputs for sprite skinning, when it is on. | 소스 코드 |  | o |
| `IsPositionInUse` | Returns whether an index of a ring buffer currently holds data. | 소스 코드 |  | o |
| `MixRealtimeAndBakedGI` | With subtractive mixed lighting, removes the main light's contribution from the baked lighting where realtime shadows fall. | 소스 코드 |  | o |
| `Alpha` | Computes a material's final alpha from the base map and color, applying alpha clipping. | 소스 코드 |  | o |
| `SampleAlbedo` | Samples a particle shader's base map with flipbook blending and combines it with the particle color. | 소스 코드 |  | o |
| `CommonUnlitFragment` | Shared fragment shader of URP 2D unlit shaders: multiplies the main texture by a color. | 소스 코드 |  | o |
| `CommonUnlitVertex` | Shared vertex shader of URP 2D unlit shaders. | 소스 코드 |  | o |
| `InitializeBRDFData` | Fills BRDFData from material parameters, handling both the metallic and the specular workflow. | 소스 코드 |  | o |
| `NormalizeNormalPerVertex` | Normalizes a world-space normal in the vertex shader. | 소스 코드 |  | o |
| `UniversalFragmentBlinnPhong` | URP's Blinn-Phong lighting: computes the final color of a pixel from InputData and surface values. | 소스 코드 |  | o |
| `UniversalFragmentPBR` | URP's physically based lighting: computes the final color of a pixel from InputData and surface values. | 소스 코드 |  | o |
| `InstanceData` | Per-instance data of the unified ray tracing library, including current and previous transforms and the rendering layer mask. | 소스 코드 |  | o |
| `UnityLight` | Built-in pipeline struct describing a light: color, direction and N·L. | 소스 코드 |  | o |
| `MAX_VISIBLE_LIGHTS` | Maximum number of visible lights URP handles on the current platform. | 소스 코드 |  | o |
| `REQUIRES_TANGENT_SPACE_VIEW_DIR_INTERPOLATOR` | Defined when a pass needs the tangent-space view direction as an interpolator. | 소스 코드 |  | o |
| `SpeedTreeVertexDepthNormalOutput` | Vertex output of the SpeedTree 7 depth-normals pass. | 소스 코드 |  | o |
| `SpeedTreeVertexOutput` | Vertex output of the SpeedTree 7 forward pass. | 소스 코드 |  | o |
| `SpeedTreeVertexDepthOutput` | Vertex output of the SpeedTree 7 depth-only pass. | 소스 코드 |  | o |
| `SpeedTreeVertexInput` | Vertex input struct of SpeedTree 7 shaders. | 소스 코드 |  | o |
| `LoadSceneDepth` | Reads the raw device depth from the camera depth texture at integer pixel coordinates. | 소스 코드 |  | o |
| `GBufferData` | URP G-buffer contents after unpacking: base color, smoothness, specular color, occlusion, normal, material flags and depth. | 소스 코드 |  | o |
| `unity_LODFade` | Under DOTS instancing, loads the per-instance LOD cross-fade value. | 소스 코드 |  | o |
| `unity_LightmapST` | Under DOTS instancing, reads the per-instance lightmap scale and offset. | 소스 코드 |  | o |
| `TerrainInstancing` | Rebuilds terrain vertex position, normal and UV from the heightmap when the terrain is drawn with instancing. | 소스 코드 |  | o |
| `GetCurrentViewPosition` | Returns the world-space position of the current view, such as the camera or a shadow-casting light. | 소스 코드 |  | o |
| `InitializeSurfaceData` | Fills a pass's surface data struct from material inputs. Each shader family has its own version. | 소스 코드 |  | o |
| `AngleAttenuation` | Computes the angular falloff of a spot light. | 소스 코드 |  | o |
| `ComputeFogFactorZ0ToFar` | Computes the fog factor from a depth measured from the near plane, for the active fog mode. | 소스 코드 |  | o |
| `GEOM_TYPE_FROND` | SpeedTree 8 geometry type value for fronds. | 소스 코드 |  | o |
| `GEOM_TYPE_LEAF` | SpeedTree 8 geometry type value for leaves. | 소스 코드 |  | o |
| `GetMeshRenderingLayer` | Returns the rendering layer mask of the object being drawn. | 소스 코드 |  | o |
| `MetaInput` | URP's name for the UnityMetaInput struct used by the meta pass. | 소스 코드 |  | o |
| `SampleNormalTS` | Samples a particle normal map with flipbook blending and returns the tangent-space normal. | 소스 코드 |  | o |
| `UnpackGBufferNormal` | Returns the world-space normal stored in the URP G-buffer. | 소스 코드 |  | o |
| `ComputeFogFactor` | Computes the fog factor from a clip-space z value, usually in the vertex shader. | 소스 코드 |  | o |
| `InitParticleParams` | Fills ParticleParams from the interpolated particle shader inputs. | 소스 코드 |  | o |
| `TEXTURE2D_X_FLOAT` | Full-precision variant of TEXTURE2D_X. | 소스 코드 |  | o |
| `unity_eyeIndex` | Eye index, defined as 0 where there is no stereo eye selection. | 소스 코드 |  | o |
| `SLICE_ARRAY_INDEX` | Texture array slice used by the TEXTURE2D_X macros; 0 when they are plain 2D textures. | 소스 코드 |  | o |
| `CompareNormal` | Returns a smooth similarity weight between two normals, falling to 0 as they diverge. | 소스 코드 |  | o |
| `UNITY_STANDARD_SIMPLE` | Built-in Standard shader setting that selects its simplified code path when set to 1. | 소스 코드 |  | o |
| `USE_STRUCTURED_BUFFER_FOR_LIGHT_DATA` | Whether URP reads light data from structured buffers instead of constant buffer arrays. | 소스 코드 |  | o |
| `UintToFloat01` | Converts an unsigned integer to a float in the range from 0 to less than 1. | 소스 코드 |  | o |
| `Unity_GlossyEnvironmentData` | Built-in pipeline struct with the roughness and reflection direction used to sample the environment. | 소스 코드 |  | o |
| `GTAOConfig` | Parameters of the ground-truth ambient occlusion method used by URP's SSAO. | 소스 코드 |  | o |
| `PackAOAndNormal` | Packs an ambient occlusion value and a normal remapped to 0–1 into one half4. | 소스 코드 |  | o |
| `kDielectricSpec` | Specular reflectance assumed for non-metals (0.04), with one minus it in the alpha component. | 소스 코드 |  | o |
| `DYNAMIC_SCALING_APPLY_SCALEBIAS` | Applies the blit scale and bias to a UV for dynamic resolution. | 소스 코드 |  | o |
| `IsLightingFeatureEnabled` | Returns whether a lighting feature is enabled by the Rendering Debugger; always true outside debug display. | 소스 코드 |  | o |
| `OrthoBasisFromVector` | Builds an orthonormal basis around a unit vector. | 소스 코드 |  | o |
| `REQUIRES_WORLD_SPACE_TANGENT_INTERPOLATOR` | Defined when a pass needs the world-space tangent as an interpolator. | 소스 코드 |  | o |
| `GetLinearEyeDepth` | SSAO helper that converts raw depth to eye depth for both perspective and orthographic cameras. | 소스 코드 |  | o |
| `LoadNdcDepth` | Reads a depth buffer value, returning an invalid marker where nothing was written. | 소스 코드 |  | o |
| `QrngKronecker2D` | Quasi-random sample generator based on a Kronecker sequence. | 소스 코드 |  | o |
| `REAL_IS_HALF` | Whether the real type resolves to half precision. | 소스 코드 |  | o |
| `SampleDepth` | SSAO helper that samples the scene depth. | 소스 코드 |  | o |
| `UnityMetaInput` | Material values, such as albedo and emission, handed to the meta pass for baking. | 소스 코드 |  | o |
| `BlendTexture` | Samples a texture and blends two flipbook frames when flipbook blending is on. | 소스 코드 |  | o |
| `GetVoxelSize` | Returns the voxel size of a cascade: the minimum size doubled once per cascade level. | 소스 코드 |  | o |
| `MixParticleColor` | Combines the base color with the particle color according to the particle color mode. | 소스 코드 |  | o |
| `SetUpSpriteInstanceProperties` | Sets sprite flip properties from per-instance data when sprites are instanced. | 소스 코드 |  | o |
| `SurfaceData2D` | Surface values of URP 2D lighting: albedo, alpha, mask and tangent-space normal. | 소스 코드 |  | o |
| `InputData2D` | Per-pixel inputs of URP 2D lighting, such as UV and lighting UV. | 소스 코드 |  | o |
| `CopySign` | Returns the magnitude of the first value with the sign of the second. | 소스 코드 |  | o |
| `CreateAmbientOcclusionFactor` | Builds the ambient occlusion factors for a pixel from screen-space occlusion and the material occlusion. | 소스 코드 |  | o |
| `GBUFFER_FEATURE_DEPTH` | Defined when the G-buffer layout includes a depth target. | 소스 코드 |  | o |
| `GetCurrentExposureMultiplier` | Returns the current exposure multiplier; the URP version returns 1. | 소스 코드 |  | o |
| `GetPositionVS` | SSAO helper that reconstructs a view-space position from screen position and depth. | 소스 코드 |  | o |
| `InitializeBRDFDataDirect` | Fills BRDFData from already computed diffuse and specular colors and reflectivity. | 소스 코드 |  | o |
| `SAMPLE_TEXTURECUBE_ARRAY` | Samples a slice of a cube map array. URP's definition also applies the global mip bias. | 소스 코드 |  | o |
| `SAMPLE_TEXTURECUBE_ARRAY_BIAS` | Samples a slice of a cube map array with a mip bias. URP's definition adds the global mip bias to it. | 소스 코드 |  | o |
| `UNITY_MATRIX_IT_MV` | Inverse transpose of the model-view matrix, used to transform normals to view space. | 소스 코드 |  | o |
| `UnpackGBuffers` | Loads the G-buffer at a pixel and unpacks it into GBufferData. | 소스 코드 |  | o |
| `unity_SHAb` | Spherical harmonics coefficients for the blue channel, read per instance under instancing. | 소스 코드 |  | o |
| `unity_SHAg` | Spherical harmonics coefficients for the green channel, read per instance under instancing. | 소스 코드 |  | o |
| `unity_SHAr` | Spherical harmonics coefficients for the red channel, read per instance under instancing. | 소스 코드 |  | o |
| `InitializeSimpleLitSurfaceData` | Fills SurfaceData for URP's Simple Lit shading from the material's textures and properties. | 소스 코드 |  | o |
| `InitializeStandardLitSurfaceData` | Fills SurfaceData for URP's Lit shading from the material's textures and properties. | 소스 코드 |  | o |
| `IsOnlyAOLightingFeatureEnabled` | Returns whether the Rendering Debugger shows only ambient occlusion; always false outside debug display. | 소스 코드 |  | o |
| `OneOverPaperWhite` | HDR output parameter: the reciprocal of the paper white level. | 소스 코드 |  | o |
| `PackGBuffersBRDFData` | Packs BRDFData, InputData, smoothness and global illumination into URP's G-buffer outputs. | 소스 코드 |  | o |
| `SampleEmission` | Returns the emission color from the emission map when emission is on, otherwise black. | 소스 코드 |  | o |
| `SampleSpecularSmoothness` | Returns the specular color and smoothness from a map or a color property, depending on the material keywords. | 소스 코드 |  | o |
| `UniversalFragmentMeta` | Shared fragment shader of URP meta passes: outputs the material values the lightmap baker asks for. | 소스 코드 |  | o |
| `UniversalFragmentUnlit` | URP's unlit shading: outputs the surface albedo plus emission, with alpha. | 소스 코드 |  | o |
| `ClampUVForBilinear` | Clamps a UV so that bilinear filtering does not read past the rendered area. | 소스 코드 |  | o |
| `EvaluateCurve` | Samples a color grading curve texture at a value and clamps the result to 0–1. | 소스 코드 |  | o |
| `A_GPU` | Selects the HLSL (GPU) code path of the AMD FidelityFX headers. | 소스 코드 |  | o |
| `GetPackedAO` | Reads the ambient occlusion value from a packed AO and normal sample. | 소스 코드 |  | o |
| `GetPackedNormal` | Reads and expands the normal from a packed AO and normal sample. | 소스 코드 |  | o |
| `SAMPLE_TEXTURECUBE_LOD` | Samples a cube map at an explicit mip level. | 소스 코드 |  | o |
| `DOWNSAMPLE` | The SSAO downsampling factor parameter. | 소스 코드 |  | o |
| `INV_PI` | The constant 1/π. | 소스 코드 |  | o |
| `FetchVertex` | Reads a vertex position from a raw vertex buffer. | 소스 코드 |  | o |
| `HitGeomAttributes` | Geometry attributes at a ray hit: position, normals and UVs. | 소스 코드 |  | o |
| `LightingData` | URP struct that accumulates lighting parts: global illumination, main, additional and vertex lights, and emission. | 소스 코드 |  | o |
| `LinearToSRGB` | Converts a linear color value to sRGB. | 소스 코드 |  | o |
| `SAMPLE_TEXTURE3D_LOD` | Samples a 3D texture at an explicit mip level. | 소스 코드 |  | o |
| `SRGBToLinear` | Converts an sRGB color value to linear. | 소스 코드 |  | o |
| `SubgroupMergeDepths` | Depth pyramid helper that merges depth values between threads of a group through group shared memory. | 소스 코드 |  | o |
| `FLT_EPS` | A very small 32-bit float constant, 2^-24. | 소스 코드 |  | o |
| `MaterialProperties` | Material values read from the material pool, such as base color and metalness. | 소스 코드 |  | o |
| `ENABLE_TERRAIN_PERPIXEL_NORMAL` | Enables per-pixel normals from the terrain normal map. | 소스 코드 |  | o |
| `VolumePositionResolution` | Result of locating a position in a cascaded volume: cascade index and cell position, or invalid. | 소스 코드 |  | o |
| `LOAD_TEXTURE2D` | Reads a texel of mip 0 by integer pixel coordinate, without a sampler. | 소스 코드 |  | o |
| `RW_TEXTURE2D` | Declares a read-write 2D texture of a given element type. | 소스 코드 |  | o |
| `UNITY_PROCEDURAL_INSTANCING_ENABLED` | Defined when procedural instancing is active for the variant. | 소스 코드 |  | o |
| `UnityStandardData` | Built-in Standard shader surface values stored in the G-buffer. | 소스 코드 |  | o |
| `CreateEmptyAabb` | Returns an empty bounding box, ready to be grown. | 소스 코드 |  | o |
| `EFFECT_BACKSIDE_NORMALS` | SpeedTree option that corrects normals on back faces. | 소스 코드 |  | o |
| `HDR_ENCODING` | Defined when the shader encodes its output for an HDR display. | 소스 코드 |  | o |
| `LightingPhysicallyBased` | Computes the direct lighting of one light with URP's physically based BRDF. | 소스 코드 |  | o |
| `MulPure` | Multiplies all terms of an RGBL1 by a factor and returns the result. | 소스 코드 |  | o |
| `PixelPosToUvPos` | Returns the UV of a pixel's center from its integer position and the reciprocal screen size. | 소스 코드 |  | o |
| `SampleAtlas` | Samples a texture from an atlas array, keeping the UV inside its rectangle. | 소스 코드 |  | o |
| `UNITY_LIGHT_PROBE_PROXY_VOLUME` | Built-in setting that enables Light Probe Proxy Volume support. | 소스 코드 |  | o |
| `UNITY_PI` | The constant π in the Built-in shader library. | 소스 코드 |  | o |
| `UNITY_POSITION` | Built-in macro that declares a position member with the SV_POSITION semantic. | 소스 코드 |  | o |
| `ConvertVolumeSpaceToStorageSpace` | Converts a cell position in a volume to its wrapped position in storage, using the cascade offset. | 소스 코드 |  | o |
| `FetchHitGeomAttributes` | Reads and interpolates the geometry attributes at a ray hit. | 소스 코드 |  | o |
| `GetLuminance` | Returns the luminance of a linear color, using the ACES weights with ACES tonemapping. | 소스 코드 |  | o |
| `REQUIRES_WORLD_SPACE_POS_INTERPOLATOR` | Defined when a pass needs the world-space position as an interpolator. | 소스 코드 |  | o |
| `ResolveVolumePosition` | Finds the finest cascade of a volume that contains a position. | 소스 코드 |  | o |
| `SHEvalLinearL0L1` | Evaluates the constant and linear spherical harmonics bands for a normal. | 소스 코드 |  | o |
| `SHEvalLinearL1` | Evaluates the linear spherical harmonics band for a normal. | 소스 코드 |  | o |
| `SHEvalLinearL2` | Evaluates the quadratic spherical harmonics band for a normal. | 소스 코드 |  | o |
| `TERRAIN_SPLAT_BASEPASS` | Marks the terrain base pass shader. | 소스 코드 |  | o |
| `TERRAIN_SPLAT_ADDPASS` | Marks the terrain add pass shader used for additional splat layers. | 소스 코드 |  | o |
| `TERRAIN_GBUFFER` | Marks the terrain G-buffer pass. | 소스 코드 |  | o |
| `TerrainWaveGrass` | Animates a terrain grass vertex with a wind wave and returns the tinted vertex color. | 소스 코드 |  | o |
| `BlueNoiseOffset` | SSAO parameter: offset of the blue noise texture coordinates. | 소스 코드 |  | o |
| `BlueNoiseScale` | SSAO parameter: scale of the blue noise texture coordinates. | 소스 코드 |  | o |
| `CreateGTAOConfig` | Builds the GTAOConfig from the SSAO parameter vectors. | 소스 코드 |  | o |
| `GetDirectionIndex` | Maps a direction to the index of a bin in a square angular grid. | 소스 코드 |  | o |
| `GetInstance` | Returns the instance data of an instance in the ray tracing acceleration structure. | 소스 코드 |  | o |
| `GetQuadTexCoord` | Returns the UV of a full-screen quad vertex from its vertex ID. | 소스 코드 |  | o |
| `GetQuadVertexPosition` | Returns the position of a full-screen quad vertex, in the 0–1 range, from its vertex ID. | 소스 코드 |  | o |
| `GetWorldToViewMatrix` | Returns the view matrix. | 소스 코드 |  | o |
| `OneMinusReflectivityFromMetallic` | Built-in function that returns one minus the reflectivity for a metallic value. | 소스 코드 |  | o |
| `SAMPLE_TEXTURE2D_BIAS` | Samples a 2D texture with a mip bias. URP's definition adds the global mip bias to it. | 소스 코드 |  | o |
| `SAMPLE_TEXTURECUBE` | Samples a cube map. URP's definition also applies the global mip bias. | 소스 코드 |  | o |
| `SAMPLE_TEXTURECUBE_BIAS` | Samples a cube map with a mip bias. URP's definition adds the global mip bias to it. | 소스 코드 |  | o |
| `TransformObjectToWorld` | Transforms an object-space position to world space. | 소스 코드 |  | o |
| `USING_DIRECTIONAL_LIGHT` | Built-in define marking that the pass is lit by a directional light. | 소스 코드 |  | o |
| `APVResourcesRW` | Read-write textures of the Adaptive Probe Volume data. | 소스 코드 |  | o |
| `Blur` | SSAO blur step that filters the occlusion while respecting geometry edges. | 소스 코드 |  | o |
| `CalculateFinalColor` | Combines the accumulated LightingData into the final color and alpha. | 소스 코드 |  | o |
| `CreateLightingData` | Initializes LightingData from the global illumination and emission of a surface. | 소스 코드 |  | o |
| `DECL_SV_TARGET` | Forms the SV_Target semantic for a render target index. | 소스 코드 |  | o |
| `GEOM_TYPE_FACINGLEAF` | SpeedTree 8 geometry type value for camera-facing leaves. | 소스 코드 |  | o |
| `Group` | Threading helper holding the system values of one compute thread group member. | 소스 코드 |  | o |
| `REQUIRES_UV_INTERPOLATOR` | Defined when a pass needs the UV as an interpolator. | 소스 코드 |  | o |
| `SAMPLE_TEXTURE2D_ARRAY_BIAS` | Samples a slice of a 2D texture array with a mip bias. URP's definition adds the global mip bias to it. | 소스 코드 |  | o |
| `SAMPLE_TEXTURE2D_GRAD` | Samples a 2D texture with explicit derivatives. URP's definition scales them by the global mip bias factor. | 소스 코드 |  | o |
| `SampleSceneNormals` | Samples the camera normals texture at a screen UV. Needs DeclareNormalsTexture.hlsl. | 소스 코드 |  | o |
| `ShouldSkipAO` | Returns whether ambient occlusion can be skipped for a pixel: sky, or farther than the falloff distance. | 소스 코드 |  | o |
| `StpDitF1` | Reads a blue noise dither value for STP at a pixel. | 소스 코드 |  | o |
| `TEXTURE2D_FLOAT` | Declares a 2D texture sampled at full precision where the platform distinguishes it. | 소스 코드 |  | o |
| `TEXTURE2D_HALF` | Declares a 2D texture sampled at half precision where the platform distinguishes it. | 소스 코드 |  | o |
| `UnityMetaVertexPosition` | Computes the meta pass vertex position, laying the mesh out in lightmap UV space. | 소스 코드 |  | o |
| `UnpackGBufferMaterialFlags` | Decodes the material flags stored in the G-buffer. | 소스 코드 |  | o |
| `PackGBufferMaterialFlags` | Encodes material flags for storage in a G-buffer channel. | 소스 코드 |  | o |
| `PackGBufferNormal` | Returns the world-space normal in the form stored in the URP G-buffer. | 소스 코드 |  | o |
| `VignetteIntensity` | Vignette intensity parameter of the post-processing shader. | 소스 코드 |  | o |
| `unity_SpecCube0_HDR` | Under DOTS instancing, reads the HDR decode values of the first reflection probe. | 소스 코드 |  | o |
| `CalculateShadowMask` | Chooses the shadow mask for a pixel from baked data, probe occlusion or a fully lit default. | 소스 코드 |  | o |
| `ComputeFogIntensity` | Converts a fog factor to the fog blend intensity for the active fog mode. | 소스 코드 |  | o |
| `DirectBRDFSpecular` | Computes the scalar specular term of URP's simplified Cook-Torrance BRDF. | 소스 코드 |  | o |
| `GBUFFER_FBFETCH_AVAILABLE` | Defined when the G-buffer can be read with framebuffer fetch. | 소스 코드 |  | o |
| `LOAD_FRAMEBUFFER_INPUT_X_MS` | Reads one MSAA sample of a framebuffer input attachment, with stereo array support. | 소스 코드 |  | o |
| `LOAD_FRAMEBUFFER_X_INPUT` | Reads a framebuffer input attachment at the current pixel. | 소스 코드 |  | o |
| `MaxRadius` | Depth of field parameter: the maximum circle of confusion radius. | 소스 코드 |  | o |
| `TerrainBillboardGrass` | Expands a terrain grass billboard vertex toward the camera, collapsing it beyond the draw distance. | 소스 코드 |  | o |
| `UNITY_LIGHTMODEL_AMBIENT` | The ambient light color of the scene's lighting settings. | 소스 코드 |  | o |
| `USE_STRUCTURED_BUFFER_FOR_LIGHT2D_DATA` | Whether URP 2D lighting reads light data from a structured buffer. | 소스 코드 |  | o |
| `VERTEX_COLOR` | SpeedTree 7 option that passes vertex color through to the fragment shader. | 소스 코드 |  | o |
| `unity_DynamicLightmapST` | Under DOTS instancing, reads the per-instance scale and offset of the dynamic lightmap. | 소스 코드 |  | o |
| `AdditionalLightShadow` | Returns the shadow attenuation of an additional light, combining realtime and baked shadows. | 소스 코드 |  | o |
| `ApplyColorGrading` | Applies post exposure, the internal grading LUT and an optional user LUT to a color. | 소스 코드 |  | o |
| `ApplyShadowClamping` | For directional lights, clamps a shadow caster's clip-space depth to the near plane. | 소스 코드 |  | o |
| `ApplyVignette` | Darkens or tints a color toward the screen edges. | 소스 코드 |  | o |
| `COMMON_2D_LIT_OUTPUTS` | Declares the vertex outputs shared by URP 2D lit shaders, including the lighting UV. | 소스 코드 |  | o |
| `COMMON_2D_NORMALS_INPUTS` | Declares the vertex inputs of URP 2D normals passes, including the tangent. | 소스 코드 |  | o |
| `COMMON_2D_NORMALS_OUTPUTS` | Declares the vertex outputs of URP 2D normals passes. | 소스 코드 |  | o |
| `CommonLitFragment` | Shared fragment shader of URP 2D lit shaders. | 소스 코드 |  | o |
| `CommonLitVertex` | Shared vertex shader of URP 2D lit shaders. | 소스 코드 |  | o |
| `CommonNormalsFragment` | Shared fragment shader of URP 2D normals passes. | 소스 코드 |  | o |
| `CommonNormalsVertex` | Shared vertex shader of URP 2D normals passes. | 소스 코드 |  | o |
| `CoordInTileByIndex` | Maps a linear index to 2D coordinates inside a tile in an interleaved order. | 소스 코드 |  | o |
| `DECL_OPT_GBUFFER_TARGET` | Declares an optional G-buffer output member bound to the render target after a given index. | 소스 코드 |  | o |
| `DistanceAttenuation` | Computes a punctual light's falloff with distance: inverse square with a smooth fade at the range limit. | 소스 코드 |  | o |
| `EvaluateGTAOValue` | Computes the ground-truth ambient occlusion value of a pixel. | 소스 코드 |  | o |
| `GBUFFER_IDX_AFTER` | Returns the G-buffer index that follows a given index. | 소스 코드 |  | o |
| `GEOM_TYPE_BRANCH` | SpeedTree geometry type for branches. | 소스 코드 |  | o |
| `GetLightCookieAtlasUVRect` | Returns the rectangle of an additional light's cookie in the cookie atlas. | 소스 코드 |  | o |
| `GetLightCookieWorldToLightMatrix` | Returns the world-to-light matrix used to project an additional light's cookie. | 소스 코드 |  | o |
| `GetSSRMipLevelFromPerceptualRoughness` | Chooses the mip level of the reflection color for screen space reflections from the surface roughness. | 소스 코드 |  | o |
| `GetViewVectorVS` | Returns the view direction in view space, constant for orthographic cameras. | 소스 코드 |  | o |
| `InitializeParticleLitSurfaceData` | Fills SurfaceData for URP's particle Lit shader. | 소스 코드 |  | o |
| `IsAdditionalLightsCookieAtlasTextureAlphaFormat` | Returns whether the additional lights cookie atlas stores alpha-only data. | 소스 코드 |  | o |
| `IsAdditionalLightsCookieAtlasTextureRGBFormat` | Returns whether the additional lights cookie atlas stores RGB data. | 소스 코드 |  | o |
| `LoadSceneNormals` | Reads the world-space normal from the camera normals texture at integer pixel coordinates. | 소스 코드 |  | o |
| `LutParams` | Post-processing parameters of the internal color grading LUT. | 소스 코드 |  | o |
| `MetallicFromReflectivity` | Converts a reflectivity value back to a metallic value. | 소스 코드 |  | o |
| `PaperWhite` | HDR output parameter: the paper white level. | 소스 코드 |  | o |
| `PostExposure` | Post-processing parameter: the exposure multiplier applied before color grading. | 소스 코드 |  | o |
| `ReflectivitySpecular` | Returns the reflectivity of a specular color: its largest channel. | 소스 코드 |  | o |
| `SampleAdditionalLightsCookieAtlasTexture` | Samples the cookie atlas of the additional lights. | 소스 코드 |  | o |
| `SampleMetallicSpecGloss` | Returns the metallic or specular value and smoothness from the material's map or properties. | 소스 코드 |  | o |
| `SampleProbeSHVertex` | Samples probe lighting per vertex, from Adaptive Probe Volumes when enabled and spherical harmonics otherwise. | 소스 코드 |  | o |
| `UNITY_MATRIX_I_M` | The inverse model matrix, transforming world space to object space. | 소스 코드 |  | o |
| `UNITY_PREV_MATRIX_M` | The model matrix of the previous frame, used for motion vectors. | 소스 코드 |  | o |
| `UNITY_Z_0_FAR_FROM_CLIPSPACE` | Converts a clip-space z value to a distance in the range from 0 to the far plane, as used for fog. | 소스 코드 |  | o |
| `UniversalFragmentBakedLit` | URP's baked lit shading: lights a surface with baked lighting only. | 소스 코드 |  | o |
| `UserLutContribution` | Post-processing parameter: how strongly the user LUT is applied. | 소스 코드 |  | o |
| `UserLutParams` | Post-processing parameters of the user color lookup texture. | 소스 코드 |  | o |
| `VignetteCenter` | Vignette center parameter of the post-processing shader. | 소스 코드 |  | o |
| `VignetteColor` | Vignette color parameter of the post-processing shader. | 소스 코드 |  | o |
| `VignetteRoundness` | Vignette roundness parameter of the post-processing shader. | 소스 코드 |  | o |
| `VignetteSmoothness` | Vignette smoothness parameter of the post-processing shader. | 소스 코드 |  | o |
| `kMaterialFlagReceiveShadowsOff` | G-buffer material flag: the surface does not receive shadows. | 소스 코드 |  | o |
| `kMaterialFlagSpecularSetup` | G-buffer material flag: the surface uses the specular workflow. | 소스 코드 |  | o |
| `unity_BillboardCameraXZAngle` | The camera's horizontal angle used to select a billboard image. | 소스 코드 |  | o |
| `unity_MotionVectorsParams` | Under DOTS instancing, loads the per-instance motion vector settings. | 소스 코드 |  | o |
| `unity_ProbesOcclusion` | Under DOTS instancing, loads the per-instance probe occlusion values. | 소스 코드 |  | o |
| `unity_RenderingLayer` | The per-instance rendering layer data of the object. | 소스 코드 |  | o |
| `unity_SHBb` | Second-order spherical harmonics coefficients for the blue channel, read per instance under instancing. | 소스 코드 |  | o |
| `unity_SHBg` | Second-order spherical harmonics coefficients for the green channel, read per instance under instancing. | 소스 코드 |  | o |
| `unity_SHBr` | Second-order spherical harmonics coefficients for the red channel, read per instance under instancing. | 소스 코드 |  | o |
| `unity_SHC` | Final second-order spherical harmonics coefficient, read per instance under instancing. | 소스 코드 |  | o |
| `unity_WorldTransformParams` | Under DOTS instancing, loads per-instance transform parameters such as the winding sign. | 소스 코드 |  | o |
| `PositionInputs` | Positions of a pixel in several spaces, with tile coordinate and depth. | 소스 코드 |  | o |
| `GraniteTilesetConstantBuffer` | Constant buffer data of one tile set in the Granite virtual texturing library. | 소스 코드 |  | o |
| `GraniteStreamingTextureConstantBuffer` | Constant buffer data of one streaming texture in the Granite virtual texturing library. | 소스 코드 |  | o |
| `PTLight` | Light description used by the path tracing library. | 소스 코드 |  | o |
| `APVSample` | Lighting data sampled from Adaptive Probe Volumes, as spherical harmonics. | 소스 코드 |  | o |
| `APVResources` | Buffers and 3D textures holding the Adaptive Probe Volume data. | 소스 코드 |  | o |
| `gra_Level0NumTilesX` | Granite tile set value: the number of tiles along X at mip level 0. | 소스 코드 |  | o |
| `gra_NumTilesYScale` | Granite tile set value: the scale applied to the number of tiles along Y. | 소스 코드 |  | o |
| `SampleHDR` | Bloom helper that samples the source texture at an offset and decodes the HDR value. | 소스 코드 |  | o |
| `SMAA_RT_METRICS` | Render target size values required by the SMAA library. | 소스 코드 |  | o |
| `SMAASamplePoint` | SMAA library hook that samples a texture with point filtering. | 소스 코드 |  | o |
| `SMAASampleLevelZero` | SMAA library hook that samples mip level 0 with linear filtering. | 소스 코드 |  | o |
| `SMAATexturePass2D` | SMAA library hook that passes a texture to a function. | 소스 코드 |  | o |
| `SMAATexture2D` | SMAA library hook that declares a screen-space texture. | 소스 코드 |  | o |
| `ASU2` | AMD FidelityFX type name for a vector of two signed integers. | 소스 코드 |  | o |
| `A_HALF` | Enables the 16-bit types of the AMD FidelityFX headers. | 소스 코드 |  | o |
| `FXAA_QUALITY__PRESET` | Selects the quality preset of the FXAA 3.11 code. | 소스 코드 |  | o |
| `STP_GROUP_SIZE` | Compute thread group size constant of STP. | 소스 코드 |  | o |
| `SSAO_GROUP_SIZE` | Compute thread group size of the ambient occlusion shader. | 소스 코드 |  | o |
| `ShadowSamplingData` | Shadow map filtering parameters: sample offsets, shadow map size and soft shadow quality. | 소스 코드 |  | o |
| `ViewSpacePosAtPixelPosition` | Reconstructs the view-space position of a pixel from its pixel coordinates. | 소스 코드 |  | o |
| `GRA_LOAD_INSTR` | Granite library switch for using load instructions. | 소스 코드 |  | o |
| `PatchCounterSet` | Counters of a patch packed into one unsigned integer. | 소스 코드 |  | o |
| `GeoPoolVertex` | Vertex stored in the geometry pool: position, UVs and normal. | 소스 코드 |  | o |
| `GranitePrivate_MakeResolveOutput` | Builds the value Granite writes to the resolve buffer to request a tile. | 소스 코드 |  | o |
| `SSAO_COMMON_SAMPLE_BASEMAP` | Samples the blit source texture in the SSAO passes. | 소스 코드 |  | o |
| `SAMPLE_TEXTURE2D_ARRAY_LOD` | Samples a slice of a 2D texture array at an explicit mip level. | 소스 코드 |  | o |
| `SampleColorPoint` | Temporal anti-aliasing helper that point-samples the source color at a texel offset. | 소스 코드 |  | o |
| `CellPatchIndexBufferType` | Buffer type of the cell-to-patch index buffer. | 소스 코드 |  | o |
| `GetRawDepth` | Returns the raw scene depth at a UV. | 소스 코드 |  | o |
| `GrassVertexOutput` | Vertex output of the terrain waving grass passes. | 소스 코드 |  | o |
| `PostFxSpaceToLinear` | Converts a color from the post-processing space back to linear. | 소스 코드 |  | o |
| `ADDITIONAL_LIGHT_CALCULATE_SHADOWS` | Defined when shadows are calculated for additional lights. | 소스 코드 |  | o |
| `AdjustBestDepthOffset` | Temporal anti-aliasing helper that keeps the offset of the closest depth among neighbors. | 소스 코드 |  | o |
| `EvaluateAmbientProbe` | Evaluates the ambient probe for a normal; some definitions return black. | 소스 코드 |  | o |
| `HALF_MAX` | The largest finite 16-bit float value, 65504. | 소스 코드 |  | o |
| `Load1Pixel` | Color pyramid helper that reads one pixel back from group shared memory. | 소스 코드 |  | o |
