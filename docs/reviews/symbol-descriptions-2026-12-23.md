# 심볼 설명 — 시작하기 파일 전체 (2026-12-23)

`symbol-descriptions-2026-12-10.md`에 이어, 설명 942개를 더했다(647 → 1589). 설명은 영어 1~3문장이고 원문 문장을 옮기지 않고 새로 썼다. 이번부터 전역 변수도 다룬다.

## 고른 기준
시작하기(Quick start, `bootstrap/quick-start.ts`) 파일을 읽다가 실제로 만나고, 설명이 있어야 뜻을 알 수 있는 심볼.

- 넣은 것: 시작하기 파일이 정의하거나 직접 쓰는 함수, 구조체, 매크로, 주요 전역 변수.
- 뺀 것:
  - 파일 하나 안에서만 쓰는 별칭(`GrainScale` 등).
  - DOTS가 만드는 캐시 변수(`*_DOTSInstancingOverrideMode`, `unity_DOTS_Sampled_*`).
  - 파일마다 뜻이 다른 이름(`T`, `RADIUS` 등).
  - 호출한 함수가 다시 부르는 두 번째 단계의 심볼. 개수를 채우려고 넓히지 않았다.
- `_SPECGLOSSMAP`과 `_CLEARCOATMAP`: 심볼 페이지는 대소문자를 무시하고 이름을 묶고 가장 많이 쓰는 철자의 설명을 보인다. 텍스처 `_SpecGlossMap`, `_ClearCoatMap`과 한 페이지가 되는 키워드라 함께 썼다.

## 검수 방법
- 검수는 Claude가 했다. 사람 검수는 거치지 않았고 매뉴얼과 대조하지 않았다.
- 각 정의의 코드(`Packages/`의 원문)를 읽고 썼다. 키워드는 그것을 정의하거나 검사하는 `#if`를 읽었다. 성분별 뜻이 있는 전역 변수(`_ScreenParams`, `_AdditionalShadowParams` 등)는 선언 주석이나 쓰는 코드를 확인했다.
- 모든 이름이 색인에 있는지, 심볼 페이지로 이어지는지, 설명에 나오는 다른 이름이 소스에 있는지는 스크립트로 확인했다.
- 값을 C# 쪽에서 채우는 전역 변수와 머티리얼 키워드가 켜지는 조건은 셰이더 코드만으로 다 확인할 수 없어 Unity 관례에 기댔다.
- 틀린 문장을 찾으면 JSON에서 그 항목을 고치거나 지운다.

## 목록
함수 389, 매크로 305, 구조체 14, 전역 변수 255. 두 종류로 정의된 이름은 양쪽에 셌다.

| 이름 | 종류 | 설명 | 정의 |
|---|---|---|---|
| `ACES_to_ACEScg` | 함수 | Converts a color from ACES2065-1 (AP0) to ACEScg (AP1). | `core/ShaderLibrary/ACES.hlsl:296` |
| `AGX_INSET_MAT` | 전역 변수 | Matrix that AgX tonemapping applies before its curve, which pulls saturated colors toward neutral. | `core/ShaderLibrary/Color.hlsl:810` |
| `AGX_OUTSET_MAT` | 전역 변수 | Matrix that AgX tonemapping applies after its curve, which brings saturation back. | `core/ShaderLibrary/Color.hlsl:815` |
| `AP1_2_XYZ_MAT` | 전역 변수 | Matrix from the ACEScg primaries (AP1) to CIE XYZ. | `core/ShaderLibrary/ACES.hlsl:106` |
| `AP1_RGB2Y` | 전역 변수 | Weights that give the luminance of an ACEScg (AP1) color. | `core/ShaderLibrary/ACES.hlsl:142` |
| `API_HAS_GUARANTEED_R16_SUPPORT` | 매크로 | True on graphics APIs where 16-bit single-channel textures are always supported, so heightmaps need no packing. | `<BUILTIN>/UnityCG.cginc:1221` |
| `API_PREFERS_UBO_OVER_SSBO` | 매크로 | Defined on graphics APIs where constant buffers are preferred to structured buffers. | `core/ShaderLibrary/API/GLCore.hlsl:38` 외 2 |
| `APPLICATION_SPACE_WARP_MOTION` | 매크로 | Defined by the motion vector pass for Application SpaceWarp on Meta Quest. | `universal/Shaders/BakedLit.shader:405` 외 5 |
| `APV_VERTEX_SAMPLING_SUPPORTED` | 매크로 | 1 where Adaptive Probe Volumes can be sampled in the vertex shader; 0 on OpenGL ES 3. | `universal/ShaderLibrary/GlobalIllumination.hlsl:140` |
| `AcesLuminance` | 함수 | Returns the luminance of a color in ACEScg (AP1) primaries. | `core/ShaderLibrary/Color.hlsl:183` 외 1 |
| `AcesTonemap` | 함수 | ACES filmic tonemapping: a contrasty curve that desaturates bright colors. Takes a color in ACES2065-1 (AP0). | `core/ShaderLibrary/Color.hlsl:708` |
| `AdditionalLightShadowsAvailable` | 함수 | Returns whether the variant has realtime shadows of additional lights. | `universal/ShaderLibrary/Shadows.deprecated.hlsl:77` 외 1 |
| `AgxAdjustableCurve` | 함수 | Tone curve of AgX tonemapping, with adjustable contrast and output maximum. Its toe and slope constants are computed in C#. | `core/ShaderLibrary/Color.hlsl:827` |
| `AgxTonemap` | 함수 | AgX tonemapping of a linear Rec. 709 color. Compared with ACES it keeps the hue of bright saturated colors better. | `core/ShaderLibrary/Color.hlsl:854` |
| `AlphaClip` | 함수 | Discards the pixel when alpha is below the cutoff, or returns a sharpened alpha when alpha-to-coverage can be used. | `universal/ShaderLibrary/ShaderVariablesFunctions.hlsl:206` |
| `AnyIsInf` | 함수 | Returns whether any component of a vector is infinite. | `core/ShaderLibrary/Common.hlsl:632` 외 2 |
| `AnyIsNaN` | 함수 | Returns whether any component of a vector is not a number. | `core/ShaderLibrary/Common.hlsl:612` 외 2 |
| `ApplyAlphaModulate` | 함수 | Blends the albedo toward white as alpha drops, for the Multiply blending mode. | `universal/ShaderLibrary/ShaderVariablesFunctions.deprecated.hlsl:25` 외 1 |
| `ApplyAlphaPremultiply` | 함수 | Multiplies the albedo by alpha, for the Premultiply blending mode. | `universal/ShaderLibrary/ShaderVariablesFunctions.deprecated.hlsl:26` 외 1 |
| `ApplyDecalToSurfaceData` | 함수 | Blends the decals of the DBuffer into the color, normal, metallic, smoothness and occlusion of a surface. | `universal/ShaderLibrary/DBuffer.deprecated.hlsl:13` 외 2 |
| `ApplyDetailAlbedo` | 함수 | Multiplies the detail albedo map into a color, where the detail mask allows it. | `universal/Shaders/Utils/DetailMap.hlsl:95` |
| `ApplyDetailNormal` | 함수 | Blends the detail normal map into a tangent-space normal, where the detail mask allows it. | `universal/Shaders/Utils/DetailMap.hlsl:115` |
| `ApplyDithering` | 함수 | Adds blue noise of about one 8-bit step, which hides color banding. | `universal/Shaders/PostProcessing/Common.hlsl:203` |
| `ApplyFXAA` | 함수 | Applies fast approximate anti-aliasing (FXAA) to a color; returns it unchanged without the _FXAA keyword. | `universal/Shaders/PostProcessing/Common.hlsl:229` |
| `ApplyGrain` | 함수 | Adds film grain from a texture; the response setting makes it weaker in bright areas. | `universal/Shaders/PostProcessing/Common.hlsl:184` |
| `ApplyLut2D` | 함수 | Applies a color grading LUT stored as a 2D strip; uvw is the color and scaleOffset describes the strip's size. | `core/ShaderLibrary/Color.hlsl:557` |
| `ApplyPerPixelDisplacement` | 함수 | Moves a UV by the height map to fake depth; leaves it unchanged when the material has none. | `universal/Shaders/Utils/ParallaxMap.hlsl:42` |
| `ApplyRCAS` | 함수 | Applies the RCAS sharpening filter of AMD FidelityFX Super Resolution 1 at a pixel. | `core/Runtime/PostProcessing/Shaders/FSRCommon.hlsl:227` |
| `ApplyTonemap` | 함수 | Applies the tonemapping chosen in the Volume (ACES, Neutral, AgX or none) and clamps the result to 0-1. | `universal/Shaders/PostProcessing/Common.hlsl:104` 외 1 |
| `Avg3` | 함수 | Returns the average of three values. | `core/ShaderLibrary/Common.hlsl:517` 외 7 |
| `BEYOND_SHADOW_FAR` | 매크로 | True when a shadow coordinate lies outside the depth range of the shadow map, where nothing is shadowed. | `universal/ShaderLibrary/Shadows.hlsl:281` |
| `BLOOM` | 매크로 | Defined in UberPost when one of the bloom keywords is on. | `universal/Shaders/PostProcessing/UberPost.shader:41` |
| `BLOOM_DIRT` | 매크로 | Defined in UberPost when bloom uses a lens dirt texture. | `universal/Shaders/PostProcessing/UberPost.shader:43` |
| `BUMP_SCALE_NOT_SUPPORTED` | 매크로 | Defined by shaders without a normal map strength; normal maps are then unpacked without scaling. | `universal/Shaders/BakedLit.shader:287` 외 2 |
| `BakedShadow` | 함수 | Returns a light's baked shadow from the shadow mask channel it uses, with the shadow strength applied. | `universal/ShaderLibrary/Shadows.hlsl:698` 외 1 |
| `BakedShadowsAvailable` | 함수 | Returns whether the variant can have baked shadows from a lightmap or shadow mask. | `universal/ShaderLibrary/Shadows.hlsl:191` |
| `BinarySearchRow` | 함수 | Finds a value in one sorted row of a texture by binary search. | `core/ShaderLibrary/ImageBasedLighting.hlsl:588` |
| `BlendDistanceFog` | 함수 | Blends a color toward the scene's fog color, by the distance taken from the fragment's SV_Position. Computes fog per pixel. | `universal/ShaderLibrary/DistanceFog.hlsl:152` 외 1 |
| `BlendDistanceFogColor` | 함수 | Blends a color toward a given fog color, by the distance taken from the fragment's SV_Position. | `universal/ShaderLibrary/DistanceFog.hlsl:102` 외 1 |
| `BlendDistanceFogColorFromEyeDepth` | 함수 | Blends a color toward a given fog color, by an eye depth. | `universal/ShaderLibrary/DistanceFog.hlsl:127` 외 1 |
| `BlendDistanceFogExposed` | 함수 | BlendDistanceFog for a color that is already pre-exposed: the fog color gets the same exposure. | `universal/ShaderLibrary/DistanceFog.hlsl:174` |
| `BlendDistanceFogFromEyeDepth` | 함수 | Blends a color toward the scene's fog color, by an eye depth. | `universal/ShaderLibrary/DistanceFog.hlsl:164` 외 1 |
| `BlendNormalRNM` | 함수 | Blends two tangent-space normals with Reoriented Normal Mapping, which keeps the detail of both. Both must be unpacked and normalized. | `core/ShaderLibrary/CommonMaterial.hlsl:305` |
| `BlurHorizontally` | 함수 | Blurs two neighboring pixels along x with values from the thread group's shared memory. | `universal/Runtime/MipGen/Shaders/ColorPyramid.compute:115` |
| `BlurPixels` | 함수 | Weighted sum of nine pixels in a row, the Gaussian blur of the color pyramid. | `universal/Runtime/MipGen/Shaders/ColorPyramid.compute:61` |
| `BlurSmall` | 함수 | Small ambient occlusion blur that keeps edges, by comparing the normals of five samples. | `universal/ShaderLibrary/SSAO.hlsl:484` |
| `BlurVertically` | 함수 | Blurs one pixel along y with values from the thread group's shared memory and writes it to the target. | `universal/Runtime/MipGen/Shaders/ColorPyramid.compute:128` |
| `BoxProjectedCubemapDirection` | 함수 | Corrects a reflection direction for the probe's box, so that reflections line up with the walls of a room. | `<BUILTIN>/UnityStandardUtils.cginc:231` 외 2 |
| `CALCULATE_TEXTURE2D_LOD` | 매크로 | Returns the mip level the hardware would pick for a 2D texture at a UV. Works only where derivatives exist. | `core/ShaderLibrary/API/D3D11.hlsl:45` 외 7 |
| `CALL_MERGE_NAME` | 매크로 | Joins two names after expanding macros in them, which MERGE_NAME alone does not do. | `core/ShaderLibrary/Macros.hlsl:7` |
| `CENTIMETERS_PER_METER` | 매크로 | Number of centimeters in a meter (100). | `core/ShaderLibrary/Macros.hlsl:46` |
| `CLEAR_COAT_IETA` | 매크로 | Inverse of the clear coat's index of refraction, used to bend the view direction into the coat. | `core/ShaderLibrary/CommonMaterial.hlsl:16` |
| `CLEAR_COAT_IOR` | 매크로 | Index of refraction assumed for a clear coat layer (1.5). | `core/ShaderLibrary/CommonMaterial.hlsl:15` |
| `CLEAR_COAT_ROUGHNESS` | 매크로 | Roughness assumed for a clear coat layer whose own value is not stored (0.01). | `core/ShaderLibrary/CommonMaterial.hlsl:18` |
| `CLUSTER_HAS_REFLECTION_PROBES` | 매크로 | True when reflection probes are found through the light clusters and sampled from the probe atlas. | `universal/ShaderLibrary/Clustering.hlsl:9` |
| `CLUSTER_LIGHT_LOOP_SUBTRACTIVE_LIGHT_CHECK` | 매크로 | Skips a light in the cluster loop when its light is already in the lightmap (subtractive mixed lighting). | `universal/ShaderLibrary/RealtimeLights.hlsl:18` 외 1 |
| `COC_LUMA_WEIGHTING` | 매크로 | Set to 1 to weigh samples by brightness in bokeh depth of field, which reduces flicker but also the bokeh's energy. | `universal/Shaders/PostProcessing/BokehDepthOfField.shader:16` |
| `COMPARE_DEVICE_DEPTH_CLOSER` | 매크로 | True when the first depth buffer value is closer to the camera, whichever way the platform's depth runs. | `core/ShaderLibrary/Macros.hlsl:193` |
| `COMPARE_DEVICE_DEPTH_CLOSEREQUAL` | 매크로 | True when the first depth buffer value is closer to the camera or equal, whichever way the platform's depth runs. | `core/ShaderLibrary/Macros.hlsl:194` |
| `COMPUTE_DEPTH_01` | 매크로 | Gives the linear depth of the vertex named v, from 0 at the camera to 1 at the far plane. | `<BUILTIN>/UnityCG.cginc:768` |
| `COMPUTE_EYEDEPTH` | 매크로 | Stores the eye depth of the vertex named v in the given variable. | `<BUILTIN>/UnityCG.cginc:767` |
| `COMPUTE_LIGHT_COORDS` | 매크로 | Vertex shader macro that fills the member declared by DECLARE_LIGHT_COORDS. Empty for a plain directional light. | `<BUILTIN>/AutoLight.cginc:281` |
| `COMPUTE_VIEW_NORMAL` | 매크로 | Gives the normalized view-space normal of the vertex named v. | `<BUILTIN>/UnityCG.cginc:769` |
| `CUBEMAPFACE_NEGATIVE_X` | 매크로 | Index of a cubemap's -X face (1). | `core/ShaderLibrary/Common.hlsl:578` |
| `CUBEMAPFACE_NEGATIVE_Y` | 매크로 | Index of a cubemap's -Y face (3). | `core/ShaderLibrary/Common.hlsl:580` |
| `CUBEMAPFACE_NEGATIVE_Z` | 매크로 | Index of a cubemap's -Z face (5). | `core/ShaderLibrary/Common.hlsl:582` |
| `CUBEMAPFACE_POSITIVE_X` | 매크로 | Index of a cubemap's +X face (0). | `core/ShaderLibrary/Common.hlsl:577` |
| `CUBEMAPFACE_POSITIVE_Y` | 매크로 | Index of a cubemap's +Y face (2). | `core/ShaderLibrary/Common.hlsl:579` |
| `CUBEMAPFACE_POSITIVE_Z` | 매크로 | Index of a cubemap's +Z face (4). | `core/ShaderLibrary/Common.hlsl:581` |
| `CalculateBlinnPhong` | 함수 | Blinn-Phong lighting of a surface by one light: diffuse and an optional highlight. The Simple Lit shader uses it. | `universal/ShaderLibrary/Lighting.deprecated.hlsl:21` 외 2 |
| `CalculateIrradianceFromReflectionProbes` | 함수 | Samples and blends the reflection probes around a position, and fills up with the sky reflection where they do not cover it. | `universal/ShaderLibrary/GlobalIllumination.hlsl:396` |
| `CalculateLightingColor` | 함수 | Adds up the parts of a LightingData and applies the albedo; the Rendering Debugger can leave parts out. | `universal/ShaderLibrary/Lighting.hlsl:153` |
| `CalculateProbeVolumeSqrMagnitude` | 함수 | Returns the squared diagonal of a reflection probe's box, to prefer the smaller of two probes. | `universal/ShaderLibrary/GlobalIllumination.hlsl:390` |
| `CalculateProbeWeight` | 함수 | Returns how strongly a reflection probe counts at a position: 1 inside its box, fading to 0 over the blend distance. | `universal/ShaderLibrary/GlobalIllumination.hlsl:375` |
| `CanDebugOverrideOutputColor` | 함수 | Returns whether the Rendering Debugger replaces the final color, and gives the color to show instead. | `universal/ShaderLibrary/Debug/Debugging3D.hlsl:299` 외 2 |
| `CharlieL` | 함수 | Fitted helper curve of the Charlie visibility term. | `core/ShaderLibrary/BSDF.hlsl:587` |
| `ClampExposed` | 함수 | Limits a pre-exposed color to the largest 16-bit float. Returns it unchanged when exposure is off. | `universal/ShaderLibrary/ExposureFunctions.hlsl:51` 외 1 |
| `ClampRoughnessForAnalyticalLights` | 함수 | Deprecated. Kept roughness above 1/1024 so that point-like lights gave no infinite highlight. | `core/ShaderLibrary/CommonMaterial.hlsl:107` |
| `ClusterInit` | 함수 | Finds a pixel's screen tile and depth bin and starts a walk over its lights (0) or reflection probes (1). | `universal/ShaderLibrary/Clustering.hlsl:26` |
| `ClusterIterator` | 구조체 | State of a walk over the lights or reflection probes in a pixel's cluster. Used by the cluster light loop. | `universal/ShaderLibrary/Clustering.hlsl:16` |
| `ClusterNext` | 함수 | Gets the next light or reflection probe of a cluster walk; returns false when there are no more. | `universal/ShaderLibrary/Clustering.hlsl:118` |
| `CombinedShapeLightShared` | 함수 | Combines a sprite's color with the 2D light textures, in multiplied and additive parts. The core of URP's 2D lighting. | `universal/Shaders/2D/Include/CombinedShapeLightShared.hlsl:10` |
| `CompensateDebugColorForPreExposure` | 함수 | Cancels pre-exposure in a Rendering Debugger color, so that it looks the same at any exposure. | `universal/ShaderLibrary/Debug/Debugging3D.hlsl:291` |
| `ComputeCascadeIndex` | 함수 | Returns the shadow cascade that covers a world position; 4 when it is beyond all cascades. | `universal/ShaderLibrary/Shadows.hlsl:564` |
| `ComputeCubeToSphereMapSqMagnitude` | 함수 | Returns the squared length of the vector that MapCubeToSphere would give, without computing the vector. | `core/ShaderLibrary/CommonLighting.hlsl:27` |
| `ComputeFresnel0` | 함수 | Returns the reflectance at normal incidence: the non-metal value blended toward the base color by metallic. | `core/ShaderLibrary/CommonMaterial.hlsl:278` |
| `ComputeGrabScreenPos` | 함수 | Computes the texture coordinate for sampling a GrabPass texture from a clip-space position. Divide it by w, or sample with tex2Dproj. | `<BUILTIN>/UnityCG.cginc:834` |
| `ComputeMainLightFogAttenuation` | 함수 | Returns how much of the main light reaches a position through volumetric fog; 1 when the variant has none. | `universal/ShaderLibrary/VolumetricFog.hlsl:19` |
| `ComputeNonStereoScreenPos` | 함수 | Computes the projected screen position of a clip-space position, without the stereo adjustment that ComputeScreenPos adds. | `<BUILTIN>/UnityCG.cginc:810` |
| `ComputeNormalizedDeviceCoordinates` | 함수 | Projects a position with a clip-space transform and returns its screen UV from 0 to 1. Pass UNITY_MATRIX_VP for a world-space position. | `core/ShaderLibrary/Common.hlsl:1385` |
| `ComputeViewFacingNormal` | 함수 | Returns the normal perpendicular to a hair strand or fiber that faces the viewer most. | `core/ShaderLibrary/ImageBasedLighting.hlsl:73` |
| `ConstructFloat` | 함수 | Turns the low 23 bits of an integer into a float from 0 up to, but not including, 1. | `core/ShaderLibrary/Random.hlsl:44` 외 1 |
| `ConvertAnisotropyToRoughness` | 함수 | Turns perceptual roughness and anisotropy into roughness along the tangent and along the bitangent. | `core/ShaderLibrary/CommonMaterial.hlsl:131` |
| `ConvertEquiarealToCubemap` | 함수 | Converts coordinates on an equal-area map of the sphere to a cubemap direction. | `core/ShaderLibrary/Sampling/Sampling.hlsl:44` |
| `ConvertF0ForAirInterfaceToF0ForClearCoat15Fast` | 함수 | Cheaper version of ConvertF0ForAirInterfaceToF0ForClearCoat15: the base reflectance as seen under a clear coat with an index of refraction of 1.5. | `core/ShaderLibrary/BSDF.hlsl:162` 외 7 |
| `ConvertF0ForClearCoat15` | 함수 | Adjusts the base layer's reflectance for lying under a clear coat with an index of refraction of 1.5. | `universal/ShaderLibrary/BRDF.hlsl:92` |
| `ConvertValueAnisotropyToValueTB` | 함수 | Splits a value into one along the tangent and one along the bitangent by an anisotropy from -1 to 1. | `core/ShaderLibrary/CommonMaterial.hlsl:123` |
| `CreateEmptyBRDFData` | 함수 | Returns a zeroed BRDFData that is safe to pass where a feature, such as clear coat, is off. | `universal/ShaderLibrary/BRDF.deprecated.hlsl:14` 외 1 |
| `CubeMapFaceID` | 함수 | Returns the index of the cubemap face that a direction points at. Point light shadows use it to pick the shadow slice. | `core/ShaderLibrary/Common.hlsl:585` |
| `D60_2_D65_CAT` | 전역 변수 | Chromatic adaptation matrix from the ACES white point (D60) to D65. | `core/ShaderLibrary/ACES.hlsl:156` |
| `DEBUGLIGHTINGFEATUREFLAGS_ADDITIONAL_LIGHTS` | 매크로 | Rendering Debugger flag: show the light of additional lights. | `universal/ShaderLibrary/Debug/DebugViewEnums.cs.hlsl:25` |
| `DEBUGLIGHTINGFEATUREFLAGS_EMISSION` | 매크로 | Rendering Debugger flag: show emission. | `universal/ShaderLibrary/Debug/DebugViewEnums.cs.hlsl:27` |
| `DEBUGLIGHTINGFEATUREFLAGS_VERTEX_LIGHTING` | 매크로 | Rendering Debugger flag: show the light computed per vertex. | `universal/ShaderLibrary/Debug/DebugViewEnums.cs.hlsl:26` |
| `DEBUGLIGHTINGMODE_LIGHTING_WITHOUT_NORMAL_MAPS` | 매크로 | Rendering Debugger mode that shows lighting on plain surfaces without normal maps. | `universal/ShaderLibrary/Debug/DebugViewEnums.cs.hlsl:35` |
| `DEBUGLIGHTINGMODE_LIGHTING_WITH_NORMAL_MAPS` | 매크로 | Rendering Debugger mode that shows lighting on plain surfaces with normal maps. | `universal/ShaderLibrary/Debug/DebugViewEnums.cs.hlsl:36` |
| `DECLARE_LIGHT_COORDS` | 매크로 | Declares the light-space coordinate member that point lights, spot lights and cookies need. Empty for a plain directional light. | `<BUILTIN>/AutoLight.cginc:280` |
| `DECODE_EYEDEPTH` | 매크로 | Converts a depth buffer value to eye depth in world units. Same as LinearEyeDepth. | `<BUILTIN>/UnityCG.cginc:766` |
| `DEFAULT_SPECULAR_VALUE` | 매크로 | Reflectance of a typical non-metal at normal incidence (0.04). | `core/ShaderLibrary/CommonMaterial.hlsl:12` |
| `DEFINED_NONZERO` | 매크로 | True in an #if when a macro is defined with nothing or with a value other than 0. | `core/ShaderLibrary/Macros.hlsl:14` |
| `DIRLIGHTMAP_COMBINED` | 매크로 | Keyword for lightmaps baked in Directional mode, which also store the main light direction of each texel. | `universal/ShaderLibrary/Lightmaps.hlsl:33` |
| `DV_SmithJointGGX` | 함수 | GGX distribution times the joint Smith visibility term, computed together because it is cheaper. Multiply by Fresnel for the specular BRDF. | `core/ShaderLibrary/BSDF.hlsl:256` 외 1 |
| `DV_SmithJointGGXAniso` | 함수 | Anisotropic GGX distribution times its visibility term, computed together because it is cheaper. | `core/ShaderLibrary/BSDF.hlsl:346` 외 1 |
| `DYNAMICLIGHTMAP_ON` | 매크로 | Keyword that Unity turns on for objects with a realtime (Enlighten) lightmap. | `universal/ShaderLibrary/Lightmaps.hlsl:24` |
| `D_Charlie` | 함수 | Charlie sheen distribution, used for the soft edge highlight of cloth. | `core/ShaderLibrary/BSDF.hlsl:582` |
| `D_CharlieNoPI` | 함수 | Charlie sheen distribution for cloth, without the 1/π factor. | `core/ShaderLibrary/BSDF.hlsl:573` |
| `D_GGX` | 함수 | GGX (Trowbridge-Reitz) normal distribution: how many microfacets face the half vector. Takes roughness, not perceptual roughness. | `core/ShaderLibrary/BSDF.hlsl:204` |
| `D_GGXAnisoNoPI` | 함수 | Anisotropic GGX normal distribution without the 1/π factor, with one roughness along the tangent and one along the bitangent. | `core/ShaderLibrary/BSDF.hlsl:308` |
| `D_GGXNoPI` | 함수 | GGX normal distribution without the 1/π factor. Takes roughness, not perceptual roughness. | `core/ShaderLibrary/BSDF.hlsl:194` |
| `DecodeDepthNormal` | 함수 | Unpacks the depth and view-space normal that EncodeDepthNormal packed; use it on _CameraDepthNormalsTexture samples. | `<BUILTIN>/UnityCG.cginc:662` |
| `DecodeDirectionalLightmap` | 함수 | Adjusts a decoded lightmap color to the pixel's normal with the dominant light direction from the directional lightmap. | `<BUILTIN>/UnityCG.cginc:586` |
| `DecodeDirectionalSpecularLightmap` | 함수 | Splits a lightmap into a light with the dominant baked direction and the remaining ambient light, so that baked light can have highlights. | `<BUILTIN>/UnityGlobalIllumination.cginc:10` |
| `DecodeExposedProbe` | 함수 | Decodes an HDR reflection probe sample and applies the exposure it was captured with. | `universal/ShaderLibrary/GlobalIllumination.hlsl:384` |
| `DecodeFloatRGBA` | 함수 | Unpacks a float that EncodeFloatRGBA packed into four 8-bit channels. | `<BUILTIN>/UnityCG.cginc:610` |
| `DecodeHDREnvironment` | 함수 | Decodes an HDR reflection cubemap sample with the decode instructions of its texture. | `core/ShaderLibrary/EntityLighting.hlsl:194` |
| `DecodeLightmapDoubleLDR` | 함수 | Decodes a lightmap color stored as double LDR, by multiplying it with the scale in the decode instructions. | `<BUILTIN>/UnityCG.cginc:545` |
| `DecodeLightmapRGBM` | 함수 | Decodes a lightmap color stored as RGBM or dLDR with the decode instructions of the lightmap. | `<BUILTIN>/UnityCG.cginc:530` |
| `DecodeLogarithmicDepthGeneralized` | 함수 | Decodes a depth that EncodeLogarithmicDepthGeneralized encoded. Volumetric fog slices use it. | `core/ShaderLibrary/Common.hlsl:1267` |
| `DecodeRealtimeLightmap` | 함수 | Decodes the realtime (Enlighten) lightmap, whose RGBM format differs from that of baked lightmaps. | `<BUILTIN>/UnityCG.cginc:576` |
| `DiffuseGGXNoPI` | 함수 | Diffuse BRDF that matches a GGX surface with Smith shadowing, without the 1/π factor. The albedo is needed for multiple scattering. | `core/ShaderLibrary/BSDF.hlsl:436` |
| `DirLightmapDiffuse` | 함수 | Deprecated. Now decodes only the flat lightmap and ignores its directional arguments. | `<BUILTIN>/Lighting.cginc:152` |
| `DirectBRDF` | 함수 | Returns URP's BRDF for one light: diffuse plus the specular highlight, which can be turned off. | `universal/ShaderLibrary/BRDF.deprecated.hlsl:16` 외 2 |
| `DisneyDiffuse` | 함수 | Disney diffuse BRDF, which darkens or brightens grazing angles by roughness. The Core version includes 1/π, the Built-in one does not. | `<BUILTIN>/UnityStandardBRDF.cginc:97` 외 1 |
| `DistanceFogAvailable` | 함수 | Returns whether the variant has one of the fog modes turned on. | `universal/ShaderLibrary/DistanceFog.hlsl:39` |
| `DistanceFogNearToFarZ` | 함수 | Returns the view depth measured from the near plane, from the fragment's SV_Position. | `universal/ShaderLibrary/DistanceFog.hlsl:73` |
| `DistanceFogOcclusionFactor` | 함수 | Returns how much of the object stays visible through fog at a distance from the near plane: 1 for no fog, 0 for full fog. | `universal/ShaderLibrary/DistanceFog.hlsl:47` |
| `DistanceWindowing` | 함수 | Fade that takes a light to 0 at its range, from the squared distance. Not physically based. Square it for a softer end. | `core/ShaderLibrary/CommonLighting.hlsl:82` |
| `DistortUV` | 함수 | Bends a screen UV for the Lens Distortion effect; unchanged without the _DISTORTION keyword. | `universal/Shaders/PostProcessing/UberPost.shader:130` |
| `DoTemporalAA` | 함수 | URP's temporal anti-aliasing: blends the current frame with the moved previous one, limited to nearby colors. | `universal/Shaders/PostProcessing/TemporalAA.hlsl:285` |
| `DynamicLightmapAvailable` | 함수 | Returns whether the object is drawn with a realtime (Enlighten) lightmap. | `universal/ShaderLibrary/Lightmaps.hlsl:99` |
| `EMISSIVE_RGBM_SCALE` | 매크로 | Largest value RGBM-encoded emission can store (97). | `<BUILTIN>/UnityCG.cginc:56` 외 1 |
| `EncodeDepthNormal` | 함수 | Packs a view-space normal (xy) and a 0-1 depth (zw) into one RGBA8 value, the format of _CameraDepthNormalsTexture. | `<BUILTIN>/UnityCG.cginc:654` |
| `EncodeFloatRGBA` | 함수 | Packs a float in [0, 1) into four 8-bit channels. 1.0 is not encoded correctly. | `<BUILTIN>/UnityCG.cginc:601` |
| `EncodeHDR` | 함수 | Prepares a bloom color for the bloom texture; takes a square root in gamma color space. | `universal/Shaders/PostProcessing/Bloom.shader:29` |
| `EncodeLogarithmicDepthGeneralized` | 함수 | Encodes an eye depth on a logarithmic scale, which gives more precision near the camera. | `core/ShaderLibrary/Common.hlsl:1253` |
| `EncodeMeshRenderingLayer` | 함수 | Returns the object's rendering layers, limited to the bits that the rendering layers texture can store. | `universal/ShaderLibrary/ShaderVariablesFunctions.hlsl:410` |
| `EnvironmentBRDF` | 함수 | Combines indirect diffuse light and reflections into the indirect light of a surface. | `universal/ShaderLibrary/BRDF.hlsl:155` 외 1 |
| `EnvironmentBRDFClearCoat` | 함수 | Returns the reflection of the clear coat layer, scaled by the coat mask. | `universal/ShaderLibrary/BRDF.hlsl:163` |
| `EnvironmentBRDFSpecular` | 함수 | Returns how strongly a surface reflects its environment, from its roughness and Fresnel term. | `universal/ShaderLibrary/BRDF.hlsl:145` |
| `EvalCustomCurve` | 함수 | Evaluates the custom tonemapping curve at a value, picking the toe, middle or shoulder segment it falls in. | `core/ShaderLibrary/Color.hlsl:653` |
| `EvalCustomSegment` | 함수 | Evaluates one segment of the custom tonemapping curve (toe, middle or shoulder). | `core/ShaderLibrary/Color.hlsl:639` |
| `EvalSensitivity` | 함수 | Evaluates the color sensitivity curves for a path difference in thin-film interference, as a linear sRGB color. | `core/ShaderLibrary/BSDF.hlsl:461` |
| `EvaluateGTAO` | 함수 | Computes ground-truth ambient occlusion for a pixel and packs it with the normal for the blur. | `universal/ShaderLibrary/SSAOCommon.hlsl:491` |
| `FEATURES_DETAILMAP` | 매크로 | True when the variant may use detail maps, so that the code and data for them are compiled in. | `universal/Shaders/Utils/DetailMap.hlsl:39` |
| `FEATURES_NORMALMAP` | 매크로 | 1 when the variant may use a normal map, so that tangents must be passed to the fragment shader. | `universal/Shaders/Utils/NormalMap.hlsl:14` |
| `FEATURES_PARALLAXMAP` | 매크로 | 1 when the variant may use a height map, so that the tangent-space view direction is needed. | `universal/Shaders/Utils/ParallaxMap.hlsl:14` |
| `FLT_INF` | 매크로 | Positive infinity as a float. | `core/Runtime/UnifiedRayTracing/Compute/RadeonRays/kernels/math.hlsl:27` 외 1 |
| `FOG_EXP` | 매크로 | Fog keyword: fog grows exponentially with distance. | `universal/ShaderLibrary/DistanceFog.hlsl:26` |
| `FOG_EXP2` | 매크로 | Fog keyword: fog grows with the exponential of the squared distance, so it starts slower than FOG_EXP. | `universal/ShaderLibrary/DistanceFog.hlsl:35` |
| `FOG_LINEAR` | 매크로 | Fog keyword: fog grows linearly between a start and an end distance. | `universal/ShaderLibrary/DistanceFog.hlsl:17` |
| `FORCE_VIRTUAL_TEXTURING_OFF` | 매크로 | Makes virtual texturing nodes sample normal textures, because URP does not support virtual texturing. | `universal/ShaderLibrary/Core.hlsl:6` |
| `FOUR_PI` | 매크로 | 4π, the solid angle of a sphere in steradians. | `core/ShaderLibrary/Macros.hlsl:34` |
| `FRAMEBUFFER_INPUT_FLOAT` | 매크로 | Declares a float render target of an earlier subpass as input of this one. Falls back to a texture without native render passes. | `core/ShaderLibrary/Common.hlsl:381` |
| `FRAMEBUFFER_INPUT_FLOAT_MS` | 매크로 | Multisampled form of FRAMEBUFFER_INPUT_FLOAT. | `core/ShaderLibrary/Common.hlsl:388` |
| `FRAMEBUFFER_INPUT_HALF` | 매크로 | Declares a half-precision render target of an earlier subpass as input of this one. | `core/ShaderLibrary/Common.hlsl:382` |
| `FRAMEBUFFER_INPUT_HALF_MS` | 매크로 | Multisampled form of FRAMEBUFFER_INPUT_HALF. | `core/ShaderLibrary/Common.hlsl:389` |
| `FRAMEBUFFER_INPUT_INT` | 매크로 | Declares a signed integer render target of an earlier subpass as input of this one. | `core/ShaderLibrary/Common.hlsl:383` |
| `FRAMEBUFFER_INPUT_INT_MS` | 매크로 | Multisampled form of FRAMEBUFFER_INPUT_INT. | `core/ShaderLibrary/Common.hlsl:390` |
| `FRAMEBUFFER_INPUT_UINT` | 매크로 | Declares an unsigned integer render target of an earlier subpass as input of this one. | `core/ShaderLibrary/Common.hlsl:384` |
| `FRAMEBUFFER_INPUT_UINT_MS` | 매크로 | Multisampled form of FRAMEBUFFER_INPUT_UINT. | `core/ShaderLibrary/Common.hlsl:391` |
| `FRAMEBUFFER_INPUT_X_FLOAT` | 매크로 | Declares a float framebuffer input that also works for stereo rendering. | `core/ShaderLibrary/TextureXR.hlsl:199` 외 1 |
| `FRAMEBUFFER_INPUT_X_FLOAT_MS` | 매크로 | Multisampled form of FRAMEBUFFER_INPUT_X_FLOAT. | `core/ShaderLibrary/TextureXR.hlsl:204` 외 1 |
| `FRAMEBUFFER_INPUT_X_HALF` | 매크로 | Declares a half-precision framebuffer input that also works for stereo rendering. | `core/ShaderLibrary/TextureXR.hlsl:198` 외 1 |
| `FRAMEBUFFER_INPUT_X_HALF_MS` | 매크로 | Multisampled form of FRAMEBUFFER_INPUT_X_HALF. | `core/ShaderLibrary/TextureXR.hlsl:205` 외 1 |
| `FSR_INPUT_SAMPLER` | 매크로 | Sampler that the FidelityFX Super Resolution 1 code reads with; define it before including the header. | `universal/Shaders/PostProcessing/EdgeAdaptiveSpatialUpsampling.shader:12` 외 1 |
| `FSR_INPUT_TEXTURE` | 매크로 | Texture that the FidelityFX Super Resolution 1 code reads from; define it before including the header. | `universal/Shaders/PostProcessing/EdgeAdaptiveSpatialUpsampling.shader:11` 외 1 |
| `F_Schlick` | 함수 | Schlick's Fresnel approximation: reflectance from f0 at normal incidence to f90 (1 by default) at grazing angles. | `core/ShaderLibrary/BSDF.hlsl:32` 외 3 |
| `F_Transm_Schlick` | 함수 | Light transmitted through a surface, 1 minus Schlick's Fresnel term. Does not handle total internal reflection. | `core/ShaderLibrary/BSDF.hlsl:59` 외 3 |
| `FabricLambertNoPI` | 함수 | Empirical diffuse term for fabric, without the 1/π factor: 1 for smooth and 0.5 for fully rough. | `core/ShaderLibrary/BSDF.hlsl:618` |
| `FastACosPos` | 함수 | Fast approximation of acos for inputs from 0 to 1. | `core/ShaderLibrary/Common.hlsl:692` |
| `FastATan` | 함수 | Fast approximation of atan for any input. | `core/ShaderLibrary/Common.hlsl:736` |
| `FastATanPos` | 함수 | Fast approximation of atan for inputs of 0 or more. | `core/ShaderLibrary/Common.hlsl:723` |
| `FastAtan2` | 함수 | Fast approximation of atan2, the angle of the vector (x, y). Mind the order: y comes first. | `core/ShaderLibrary/Common.hlsl:742` |
| `FastLinearToSRGB` | 함수 | Converts linear to sRGB with a cheap approximation and clamps the result to 0-1. LinearToSRGB is the exact version. | `core/ShaderLibrary/Color.hlsl:145` 외 3 |
| `FastSRGBToLinear` | 함수 | Converts sRGB to linear with a cheap polynomial. SRGBToLinear is the exact version. | `core/ShaderLibrary/Color.hlsl:125` 외 3 |
| `FinalBlur` | 함수 | Fragment shader of the last ambient occlusion blur; also inverts the result, so 1 means not occluded. | `universal/ShaderLibrary/SSAO.hlsl:528` |
| `FragGTAO` | 함수 | Fragment shader of URP's ground-truth ambient occlusion: searches the depth for the horizon in several directions. | `universal/ShaderLibrary/SSAO.hlsl:399` |
| `FragSSAO` | 함수 | Fragment shader of URP's screen-space ambient occlusion: tests random points around each pixel against the depth. | `universal/ShaderLibrary/SSAO.hlsl:295` |
| `Fresnel0ToIor` | 함수 | Returns the index of refraction for a reflectance at normal incidence, assuming air on the other side. | `core/ShaderLibrary/BSDF.hlsl:151` 외 7 |
| `GATHER_ALPHA_TEXTURE2D_X` | 매크로 | Returns the alpha channel of the four texels around a UV of a screen texture, for the current eye. | `core/ShaderLibrary/TextureXR.hlsl:78` 외 1 |
| `GATHER_TEXTURE2D_X` | 매크로 | Returns the red channel of the four texels around a UV of a screen texture, for the current eye. | `core/ShaderLibrary/TextureXR.hlsl:74` 외 1 |
| `GATHER_TEXTURECUBE` | 매크로 | Returns the red channel of the four texels that bilinear filtering of a cubemap would use. | `core/ShaderLibrary/API/D3D11.hlsl:159` 외 7 |
| `GBUFFER_IDX_AFTER_2` | 매크로 | Index of the G-buffer target that follows target 2. | `universal/ShaderLibrary/GBufferCommon.hlsl:44` |
| `GBUFFER_IDX_RGBA_SHADOWMASK` | 매크로 | Index of the G-buffer target with the shadow mask; it depends on which optional targets exist. | `universal/ShaderLibrary/GBufferCommon.hlsl:78` |
| `GBUFFER_IDX_RGB_BASECOLOR_A_FLAGS` | 매크로 | Index of the G-buffer target with the base color and the material flags (0). | `universal/ShaderLibrary/GBufferCommon.hlsl:36` |
| `GBUFFER_IDX_RGB_NORMALS_A_SMOOTHNESS` | 매크로 | Index of the G-buffer target with the normal and smoothness (2). | `universal/ShaderLibrary/GBufferCommon.hlsl:38` |
| `GBUFFER_IDX_RGB_SPECULAR_R_METALLIC_A_OCCLUSION` | 매크로 | Index of the G-buffer target with specular color or metallic, and occlusion (1). | `universal/ShaderLibrary/GBufferCommon.hlsl:37` |
| `GBUFFER_TEX2D_NAME` | 매크로 | Gives the texture name of a G-buffer target from its index, such as _GBuffer0. | `universal/ShaderLibrary/GBufferInput.hlsl:36` |
| `GBufferDataToBRDFData` | 함수 | Builds the BRDFData of a Lit surface from unpacked G-buffer data. | `universal/ShaderLibrary/GBufferInput.hlsl:149` |
| `GIParams` | 구조체 | Inputs of InitializeBakedGI. Set it to zero and fill in what the pass has. | `universal/ShaderLibrary/GlobalIllumination.hlsl:276` |
| `GLOBAL_CBUFFER_START` | 매크로 | Opens a constant buffer that every shader shares. In Core it can be bound to a fixed register for ray tracing. | `<BUILTIN>/HLSLSupport.cginc:367` 외 1 |
| `GTAO_DIRECTION_COUNT` | 전역 변수·매크로 | Number of directions searched per pixel in ground-truth ambient occlusion. | `universal/ShaderLibrary/SSAO.hlsl:8` 외 3 |
| `GTAO_STEP_COUNT` | 전역 변수·매크로 | Number of depth samples taken along each direction in ground-truth ambient occlusion. | `universal/ShaderLibrary/SSAO.hlsl:7` 외 3 |
| `GammaToLinearSpace` | 함수 | Converts an sRGB color to linear with a cheap polynomial approximation. | `<BUILTIN>/UnityCG.cginc:105` |
| `GammaToLinearSpaceExact` | 함수 | Converts one sRGB value to linear with the exact piecewise curve. GammaToLinearSpace is the cheaper approximation. | `<BUILTIN>/UnityCG.cginc:95` |
| `GaussianBlur` | 함수 | Gaussian blur along one direction for ambient occlusion, without regard to edges. | `universal/ShaderLibrary/SSAO.hlsl:543` |
| `GeometricNormalVariance` | 함수 | Estimates from screen derivatives how much the mesh normal varies within a pixel, as input for NormalFiltering. | `core/ShaderLibrary/CommonMaterial.hlsl:209` |
| `GetAdditionalLightShadowFade` | 함수 | Returns how far the realtime shadows of additional lights have faded out with distance: 0 is full shadow, 1 none. | `universal/ShaderLibrary/Shadows.hlsl:675` |
| `GetAdditionalLightShadowParams` | 함수 | Returns the shadow settings of an additional light: x strength, y soft shadow quality, z 1 for a point light, w its first slice or -1. | `universal/ShaderLibrary/Shadows.deprecated.hlsl:78` 외 1 |
| `GetAdditionalLightShadowSamplingData` | 함수 | Collects the shadow map size, sample offsets and soft shadow quality of an additional light. | `universal/ShaderLibrary/Shadows.hlsl:298` |
| `GetAdditionalPerObjectLight` | 함수 | Returns an additional light by its index in the global light arrays, without shadows or cookie. | `universal/ShaderLibrary/RealtimeLights.hlsl:154` |
| `GetAnisotropicModifiedNormal` | 함수 | Bends the normal so that a reflection probe sample looks stretched, as on brushed metal. For anisotropy of 0 or more. | `core/ShaderLibrary/ImageBasedLighting.hlsl:81` |
| `GetBSDFAngle` | 함수 | Computes the angle terms that BSDFs share (L·V, N·H, L·H) from the view and light directions, without building the half vector. | `core/ShaderLibrary/CommonLighting.hlsl:449` |
| `GetGTAOCenterEyeDepth` | 함수 | Returns the eye depth of the pixel that ground-truth ambient occlusion is computing, from the depth pyramid when there is one. | `universal/ShaderLibrary/SSAOCommon.hlsl:351` |
| `GetInvPreExposureMultiplier` | 함수 | Returns the inverse of the pre-exposure factor, to get original brightness back. 1 when exposure is off. | `universal/ShaderLibrary/DeclareExposureTexture.hlsl:19` 외 1 |
| `GetLinearToSRGB` | 함수 | Converts linear to sRGB, with the fast approximation when the project's URP asset asks for it. | `universal/Shaders/PostProcessing/Common.hlsl:69` 외 1 |
| `GetLutStripValue` | 함수 | Returns the neutral color for a position on a 2D strip LUT, the start for baking a grading LUT. | `core/ShaderLibrary/Color.hlsl:574` |
| `GetMainLightShadowFade` | 함수 | Returns how far the main light's realtime shadow has faded out with distance: 0 is full shadow, 1 none. | `universal/ShaderLibrary/Shadows.hlsl:666` |
| `GetMainLightShadowParams` | 함수 | Returns the shadow settings of the main light; x is the strength and y the soft shadow quality. | `universal/ShaderLibrary/Shadows.hlsl:319` |
| `GetMainLightShadowSamplingData` | 함수 | Collects the shadow map size, sample offsets and soft shadow quality of the main light. | `universal/ShaderLibrary/Shadows.hlsl:283` |
| `GetMainLightShadowStrength` | 함수 | Deprecated. Returns the main light's shadow strength; use GetMainLightShadowParams. | `universal/ShaderLibrary/Shadows.hlsl:819` |
| `GetMipCount` | 함수 | Returns the number of mip levels of a 2D texture, or 0 where the graphics API cannot tell. | `core/ShaderLibrary/Common.hlsl:1041` |
| `GetPerObjectLightIndex` | 함수 | Turns a loop index into the light's index in the global light arrays, from the object's light list. | `universal/ShaderLibrary/RealtimeLights.hlsl:202` |
| `GetPositionVSFromEyeDepth` | 함수 | Rebuilds a view-space position from a pixel position and an eye depth, for ambient occlusion. | `universal/ShaderLibrary/SSAOCommon.hlsl:176` |
| `GetPreExposureMultiplier` | 함수 | Returns the factor that lighting is multiplied by before it is written, to fit bright scenes in 16-bit floats. 1 when exposure is off. | `universal/ShaderLibrary/DeclareExposureTexture.hlsl:10` 외 1 |
| `GetQuadOffset` | 함수 | Returns whether a pixel is on the left or right and on the top or bottom of its 2x2 quad, as -1 or 1 per axis. For pixel shaders. | `core/ShaderLibrary/Common.hlsl:520` |
| `GetRandomVal` | 함수 | Returns a value from the ambient occlusion table of random numbers. | `universal/ShaderLibrary/SSAO.hlsl:137` |
| `GetReflectionProbeCenter` | 함수 | Returns the center of a reflection probe's box. | `universal/ShaderLibrary/GlobalIllumination.hlsl:330` |
| `GetRotatedPoint` | 함수 | Rotates a point around a center by a quaternion. | `universal/ShaderLibrary/GlobalIllumination.hlsl:335` |
| `GetSRGBToLinear` | 함수 | Converts sRGB to linear, with the fast approximation when the project's URP asset asks for it. | `universal/Shaders/PostProcessing/Common.hlsl:51` 외 1 |
| `GetScreenSpaceReflection` | 함수 | Returns the screen-space reflection for a surface, or 0 when the variant has none. | `universal/ShaderLibrary/SampleScreenSpaceReflection.hlsl:34` |
| `GetShadowFade` | 함수 | Deprecated. Use GetMainLightShadowFade or GetAdditionalLightShadowFade. | `universal/ShaderLibrary/Shadows.hlsl:802` |
| `GetShadowPositionHClip` | 함수 | Returns the clip-space position of a vertex in URP's ShadowCaster pass, moved by the shadow bias and kept in front of the near plane. | `universal/Shaders/ShadowCasterPass.hlsl:33` |
| `GetSmithJointGGXAnisoPartLambdaV` | 함수 | View-dependent part of the anisotropic Smith joint GGX term, to compute once and share between lights. | `core/ShaderLibrary/BSDF.hlsl:324` |
| `GetSmithJointGGXPartLambdaVApprox` | 함수 | View-dependent part of the approximate Smith joint GGX term, to compute once and share between lights. | `core/ShaderLibrary/BSDF.hlsl:284` |
| `GetViewDirectionTangentSpace` | 함수 | Returns the view direction in tangent space, as parallax mapping needs it. The tangent's w must include the negative-scale sign. | `core/ShaderLibrary/ParallaxMapping.hlsl:5` |
| `GetWaveID` | 매크로 | Returns the ID of the current wave on platforms that have it; a compile error where wave operations are not supported. | `core/ShaderLibrary/Common.hlsl:424` |
| `GetWorldSpaceViewDir` | 함수 | Returns the direction from a world-space position to the camera, not normalized. Use GetWorldSpaceNormalizeViewDir for a unit vector. | `universal/ShaderLibrary/ShaderVariablesFunctions.hlsl:108` |
| `HALF_EPS` | 매크로 | Machine epsilon of a 16-bit float (2^-11). | `core/ShaderLibrary/Macros.hlsl:56` |
| `HALF_IS_FLOAT` | 매크로 | True where half is compiled as a 32-bit float. | `core/ShaderLibrary/Common.hlsl:154` |
| `HALF_MIN_SQRT` | 매크로 | Smallest half (2^-7) whose square is still a normal 16-bit float. | `core/ShaderLibrary/Macros.hlsl:58` |
| `HAS_HALF` | 매크로 | Tells whether the shading language of the platform has a real half type. | `core/ShaderLibrary/Common.hlsl:127` |
| `HDR_INPUT` | 매크로 | Defined when post-processing gets colors above 1 for an HDR display. | `universal/Shaders/PostProcessing/FinalPost.shader:20` 외 2 |
| `Hammersley2d` | 함수 | Returns a point of the evenly spread Hammersley sequence, from a table for 16, 32, 64 and 256 samples. | `core/ShaderLibrary/Sampling/Hammersley.hlsl:421` |
| `HsvToRgb` | 함수 | Converts hue, saturation and value to RGB. | `core/ShaderLibrary/Color.hlsl:322` |
| `HsvToRgb2` | 함수 | Converts hue, saturation and value to RGB; the counterpart of RgbToHsv2. | `core/ShaderLibrary/Color.hlsl:331` 외 1 |
| `INT_MAX` | 매크로 | Largest signed 32-bit integer. | `core/ShaderLibrary/Macros.hlsl:61` |
| `INV_FOUR_PI` | 매크로 | 1/(4π). | `core/ShaderLibrary/Macros.hlsl:37` |
| `INV_SQRT2` | 매크로 | 1/√2. | `core/ShaderLibrary/Macros.hlsl:41` |
| `ImportanceSampleGGX` | 함수 | Picks a random light direction for a GGX surface, with its weight. Multiply by the Fresnel term. | `core/ShaderLibrary/ImageBasedLighting.hlsl:265` |
| `ImportanceSampleLambert` | 함수 | Picks a random light direction for a diffuse surface, with its weight. Multiply by the diffuse albedo. | `core/ShaderLibrary/ImageBasedLighting.hlsl:234` |
| `InitializeBRDFDataClearCoat` | 함수 | Builds the BRDFData of the clear coat layer and adjusts the base layer's data for being seen through it. | `universal/ShaderLibrary/BRDF.deprecated.hlsl:15` 외 2 |
| `InitializeBakedGI` | 함수 | Gets the baked indirect light and shadow mask of a surface point from whichever source is active: lightmaps, probes or screen-space GI. | `universal/ShaderLibrary/GlobalIllumination.hlsl:291` 외 1 |
| `IorToFresnel0` | 함수 | Returns the reflectance at normal incidence for an index of refraction, against air by default. | `core/ShaderLibrary/BSDF.hlsl:137` 외 8 |
| `IsAlphaDiscardEnabled` | 함수 | Returns whether alpha clipping should discard pixels; the Rendering Debugger's overdraw and wireframe views turn it off. | `universal/ShaderLibrary/Debug/DebuggingCommon.hlsl:255` |
| `IsAlphaToMaskAvailable` | 함수 | Returns whether alpha-to-coverage could be on for this draw. It does not promise that it is. | `universal/ShaderLibrary/ShaderVariablesFunctions.hlsl:191` |
| `IsFinite` | 함수 | Returns whether a float is neither infinite nor not-a-number. | `core/ShaderLibrary/Common.hlsl:647` |
| `IsFogEnabled` | 함수 | Returns whether fog should be applied; it is off while the Rendering Debugger shows any debug view. | `universal/ShaderLibrary/Debug/DebuggingCommon.hlsl:264` |
| `IsGammaSpace` | 함수 | Returns whether the project uses the gamma color space. | `<BUILTIN>/UnityCG.cginc:86` |
| `IsInf` | 함수 | Returns whether a float is positive or negative infinity, by testing its bits. | `core/ShaderLibrary/Common.hlsl:627` |
| `IsLightProbeSamplingEnabled` | 매크로 | Returns whether the renderer's Light Probes setting allows sampling probes. | `universal/ShaderLibrary/UnityInput.hlsl:162` |
| `IsMatchingLightLayer` | 함수 | Returns whether a light affects an object: whether their rendering layer masks have a bit in common. | `core/ShaderLibrary/CommonLighting.hlsl:550` 외 1 |
| `IsNaN` | 함수 | Returns whether a float is not a number. Works by testing bits, since the compiler may remove a plain isnan. | `core/ShaderLibrary/Common.hlsl:607` |
| `IsPositiveFinite` | 함수 | Returns whether a float is finite and not negative. | `core/ShaderLibrary/Common.hlsl:657` |
| `IsSpecularSetup` | 함수 | Returns whether the material uses the specular workflow instead of the metallic one (_SPECULAR_SETUP). | `universal/Shaders/Utils/MetallicSpecGloss.hlsl:54` |
| `JenkinsHash` | 함수 | Hashes one to four integers into one with Bob Jenkins' one-at-a-time method, for random seeds. | `core/ShaderLibrary/Random.hlsl:16` 외 3 |
| `KawaseBlur` | 함수 | Fragment shader of the Kawase blur of ambient occlusion, the cheapest blur setting; also inverts the result. | `universal/ShaderLibrary/SSAO.hlsl:641` |
| `KawaseBlurFilter` | 함수 | One step of the Kawase blur for ambient occlusion: averages four samples whose distance grows with the iteration. | `universal/ShaderLibrary/SSAO.hlsl:604` |
| `LIGHTING_COORDS` | 매크로 | Older form of UNITY_LIGHTING_COORDS, without shadow mask support. Pair it with TRANSFER_VERTEX_TO_FRAGMENT. | `<BUILTIN>/AutoLight.cginc:298` |
| `LIGHTMAP_ON` | 매크로 | Keyword that Unity turns on for objects with a baked lightmap. | `universal/ShaderLibrary/Lightmaps.hlsl:15` |
| `LIGHTMAP_RGBM_SCALE` | 매크로 | Largest value an RGBM-encoded lightmap can store (5). | `<BUILTIN>/UnityCG.cginc:55` |
| `LIGHTMAP_SHADOW_MIXING` | 매크로 | Keyword of mixed lighting where baked and realtime shadows are combined: the Subtractive and Shadowmask modes. | `universal/ShaderLibrary/Shadows.deprecated.hlsl:18` |
| `LIGHT_ATTENUATION` | 매크로 | Older Built-in macro that returns light attenuation multiplied by shadow. Prefer UNITY_LIGHT_ATTENUATION, which uses the world position. | `<BUILTIN>/AutoLight.cginc:282` |
| `LIGHT_LOOP_END` | 매크로 | Closes the loop over additional lights opened by LIGHT_LOOP_BEGIN. | `universal/ShaderLibrary/RealtimeLights.hlsl:36` 외 1 |
| `LMSToLinear` | 함수 | Converts a color from LMS cone space back to linear. | `core/ShaderLibrary/Color.hlsl:264` |
| `LOAD_FRAMEBUFFER_INPUT` | 매크로 | Reads the current pixel of a framebuffer input declared with one of the FRAMEBUFFER_INPUT macros. | `core/ShaderLibrary/Common.hlsl:386` |
| `LOAD_FRAMEBUFFER_INPUT_MS` | 매크로 | Reads one sample of the current pixel from a multisampled framebuffer input. | `core/ShaderLibrary/Common.hlsl:393` |
| `LOAD_FRAMEBUFFER_INPUT_X` | 매크로 | Reads the current pixel of a framebuffer input, for the current eye in stereo rendering. | `core/ShaderLibrary/TextureXR.hlsl:202` 외 1 |
| `LOAD_TEXTURE2D_X_MSAA` | 매크로 | Reads one sample of a pixel from a multisampled screen texture, for the current eye in stereo rendering. | `core/ShaderLibrary/TextureXR.hlsl:70` 외 1 |
| `LOAD_TEXTURE3D_LOD` | 매크로 | Reads one texel of a 3D texture at integer coordinates and a mip level, without filtering. | `core/ShaderLibrary/API/D3D11.hlsl:154` 외 7 |
| `LODFadeCrossFade` | 함수 | Discards pixels in a dither pattern while the object fades between LOD levels. Does nothing without LOD_FADE_CROSSFADE. | `universal/ShaderLibrary/LODCrossFade.hlsl:24` |
| `LOD_FADE_CROSSFADE` | 매크로 | Keyword for LOD Groups with cross-fade: pixels are discarded in a pattern while two LOD levels blend. | `universal/ShaderLibrary/LODCrossFade.hlsl:13` |
| `LambertTerm` | 함수 | Deprecated. Returns N·L clamped to 0-1. Use DotClamped. | `<BUILTIN>/UnityDeprecated.cginc:99` |
| `Length2` | 함수 | Returns the squared length of a vector, cheaper than length when only comparing. | `core/ShaderLibrary/Common.hlsl:900` |
| `LerpWhiteTo` | 함수 | Blends from white (1) to a value; t is the strength. Often used to apply occlusion. | `<BUILTIN>/UnityStandardUtils.cginc:92` 외 2 |
| `LightLayersAvailable` | 함수 | Returns whether the variant limits lights by rendering layers. | `universal/ShaderLibrary/Lighting.hlsl:23` |
| `LightingBlinnPhong` | 함수 | Lighting function of the Built-in BlinnPhong surface shader model: UnityBlinnPhongLight plus indirect diffuse. | `<BUILTIN>/Lighting.cginc:95` |
| `LightingBlinnPhong_Deferred` | 함수 | Writes a Blinn-Phong surface to the Built-in G-buffer and returns its emission with indirect light added. | `<BUILTIN>/Lighting.cginc:107` |
| `LightingBlinnPhong_GI` | 함수 | Computes the global illumination of the BlinnPhong surface shader lighting model. | `<BUILTIN>/Lighting.cginc:128` |
| `LightingLambert_Deferred` | 함수 | Writes a Lambert surface to the Built-in G-buffer and returns its emission with indirect light added. | `<BUILTIN>/Lighting.cginc:49` |
| `LightingLambert_GI` | 함수 | Computes the global illumination of the Lambert surface shader lighting model. | `<BUILTIN>/Lighting.cginc:69` |
| `LightingSpecular` | 함수 | Blinn-Phong highlight of one light. Here smoothness is the exponent, not the 0-1 material value. | `universal/ShaderLibrary/Lighting.hlsl:45` |
| `LightmapAvailable` | 함수 | Returns whether the object is drawn with a baked lightmap. | `universal/ShaderLibrary/Lightmaps.hlsl:94` |
| `LightmapShadowMixingAvailable` | 함수 | Returns whether the variant combines baked and realtime shadows. | `universal/ShaderLibrary/Shadows.hlsl:186` |
| `LinearEyeDepthOrtho` | 함수 | Converts a depth buffer value to eye depth for an orthographic camera, from its near and far planes. | `core/ShaderLibrary/Common.hlsl:1237` |
| `LinearRgbToLuminance` | 함수 | Returns the luminance of a linear sRGB color with the Rec. 709 weights. | `<BUILTIN>/UnityCG.cginc:482` |
| `LinearToGamma20` | 함수 | Converts linear to gamma 2.0 with a square root. | `core/ShaderLibrary/Color.hlsl:30` 외 2 |
| `LinearToGammaSpace` | 함수 | Converts a linear color to sRGB with a cheap approximation; negative values become 0. | `<BUILTIN>/UnityCG.cginc:126` |
| `LinearToGammaSpaceExact` | 함수 | Converts one linear value to sRGB with the exact piecewise curve. LinearToGammaSpace is the cheaper approximation. | `<BUILTIN>/UnityCG.cginc:114` |
| `LinearToLMS` | 함수 | Converts a linear color to LMS cone space, where white balance is applied. | `core/ShaderLibrary/Color.hlsl:252` |
| `LinearToLogC` | 함수 | Converts a linear HDR color to Alexa LogC, the space in which the color grading LUT is sampled. | `core/ShaderLibrary/Color.hlsl:444` |
| `Load2Pixels` | 함수 | Reads the two pixels that Store2Pixels packed into the thread group's shared memory. | `universal/Runtime/MipGen/Shaders/ColorPyramid.compute:80` |
| `LoadGBuffers` | 함수 | Reads the raw G-buffer targets of a pixel. Use UnpackGBuffers unless you change the packed values. | `universal/ShaderLibrary/GBufferInput.hlsl:63` |
| `LoadSceneNormalsRaw` | 함수 | Reads the camera normals texture at a pixel without decoding, so octahedral normals stay packed. | `universal/ShaderLibrary/DeclareNormalsTexture.hlsl:13` |
| `LoadTileWord` | 매크로 | Reads one 32-bit word of the Forward+ tile masks from a buffer or constant buffer. | `universal/ShaderLibrary/Input.hlsl:171` |
| `LoadZBin` | 매크로 | Reads one entry of the Forward+ depth bins from a buffer or constant buffer. | `universal/ShaderLibrary/Input.hlsl:170` |
| `LogC` | 전역 변수 | Constants of the Alexa LogC curve, which color grading LUTs use to store HDR colors. | `core/ShaderLibrary/Color.hlsl:422` |
| `LogCToLinear` | 함수 | Converts an Alexa LogC color back to linear. | `core/ShaderLibrary/Color.hlsl:468` |
| `MAX3_DEPTH` | 매크로 | Returns the farthest of three depth buffer values, whichever way the platform's depth runs. | `universal/Runtime/MipGen/Shaders/DepthPyramid.compute:18` |
| `MAX_DEPTH` | 매크로 | Returns the farther of two depth buffer values, whichever way the platform's depth runs. | `universal/Runtime/MipGen/Shaders/DepthPyramid.compute:17` |
| `MAX_LIGHTS_PER_TILE` | 매크로 | Most lights that one screen tile of the Forward+ or Deferred+ light clusters can hold. | `universal/ShaderLibrary/Input.hlsl:35` |
| `MAX_REFLECTION_PROBES` | 매크로 | Most reflection probes that the light clusters can hold. | `universal/ShaderLibrary/Input.hlsl:37` |
| `MAX_VISIBLE_LIGHT_COUNT_DESKTOP` | 매크로 | Most lights URP can show at once on desktop and console (256), from the URP config package. | `universal-config/Runtime/ShaderConfig.cs.hlsl:12` |
| `MILLIMETERS_PER_METER` | 매크로 | Number of millimeters in a meter (1000). | `core/ShaderLibrary/Macros.hlsl:44` |
| `MIN3_DEPTH` | 매크로 | Returns the closest of three depth buffer values, whichever way the platform's depth runs. | `universal/Runtime/MipGen/Shaders/DepthPyramid.compute:16` |
| `MIN_DEPTH` | 매크로 | Returns the closer of two depth buffer values, whichever way the platform's depth runs. | `universal/Runtime/MipGen/Shaders/DepthPyramid.compute:15` |
| `MIP_COUNT_SUPPORTED` | 매크로 | Defined on graphics APIs where a shader can ask a texture for its number of mip levels. | `core/ShaderLibrary/Common.hlsl:1030` |
| `Mad24` | 함수 | Multiplies and adds integers (a * b + c) with the GPU's fast 24-bit instruction where there is one. | `core/ShaderLibrary/Common.hlsl:507` 외 7 |
| `MainLightScreenShadowsAvailable` | 함수 | Returns whether the main light's shadows come from a screen-space texture. | `universal/ShaderLibrary/Shadows.hlsl:144` |
| `MainLightShadowsAvailable` | 함수 | Returns whether the variant has realtime shadows of the main light, in any form. | `universal/ShaderLibrary/Shadows.hlsl:139` |
| `MixRealtimeAndBakedShadows` | 함수 | Combines the realtime and baked shadow of a light, going over to the baked one as the realtime one fades out. | `universal/ShaderLibrary/Shadows.hlsl:690` |
| `MixVolumetricFog` | 함수 | Applies URP's volumetric or analytic fog to a color; transparent colors are handled by their blending mode. | `universal/ShaderLibrary/VolumetricFog.hlsl:102` |
| `MixedLightingSubtractive` | 함수 | Returns whether the variant uses mixed lighting in Subtractive mode. | `universal/ShaderLibrary/Shadows.hlsl:196` |
| `MultiplyUV` | 함수 | Transforms a UV by a 4x4 matrix. | `<BUILTIN>/UnityCG.cginc:789` |
| `NORMALMAP_HIGHEST_VARIANCE` | 매크로 | Largest normal variance (0.03125) that normal map filtering takes into account. | `core/ShaderLibrary/CommonMaterial.hlsl:175` |
| `NeutralCurve` | 함수 | Filmic curve with adjustable parameters that NeutralTonemap is built on. | `core/ShaderLibrary/Color.hlsl:598` |
| `NeutralTonemap` | 함수 | Neutral tonemapping: compresses highlights with little change to hue and saturation. Input is linear RGB. | `core/ShaderLibrary/Color.hlsl:608` |
| `NormalFiltering` | 함수 | Lowers smoothness where the normal varies within a pixel, which removes sparkling highlights (specular anti-aliasing). | `core/ShaderLibrary/CommonMaterial.hlsl:183` |
| `ODT_SAT_FACTOR` | 전역 변수 | Saturation factor of the ACES output device transform (0.93). | `core/ShaderLibrary/ACES.hlsl:814` |
| `OETF` | 함수 | Encodes a color in nits for the HDR display: PQ, gamma 2.2, sRGB or linear, as the display needs. | `core/ShaderLibrary/HDROutput.hlsl:478` |
| `ObjSpaceLightDir` | 함수 | Returns the direction from an object-space vertex to the current light, in object space and not normalized. | `<BUILTIN>/UnityCG.cginc:210` |
| `ObjSpaceViewDir` | 함수 | Returns the direction from an object-space vertex to the camera, in object space and not normalized. | `<BUILTIN>/UnityCG.cginc:239` |
| `OneMinusReflectivityMetallic` | 함수 | Returns the share of light that a metallic surface reflects diffusely: 0.96 for non-metals and 0 for metals. | `universal/ShaderLibrary/BRDF.hlsl:20` |
| `OptimizeProjectionMatrix` | 함수 | Sets entries of a projection matrix that are always 0, so that the compiler can drop their math. | `universal/ShaderLibrary/UnityInput.hlsl:280` |
| `Orthonormalize` | 함수 | Makes a tangent perpendicular to a normal and normalizes it (Gram-Schmidt). The normal must be normalized already. | `core/ShaderLibrary/Common.hlsl:847` |
| `PREFER_HALF` | 매크로 | Set to 0 before including Common.hlsl to make the real type full precision even where half is available. | `core/ShaderLibrary/Common.hlsl:131` |
| `PUNCTUAL_LIGHT_THRESHOLD` | 매크로 | Closest distance (1 cm) used for a light's attenuation, so that it does not grow without limit. | `core/ShaderLibrary/CommonLighting.hlsl:99` |
| `PackByte` | 함수 | Packs an integer from 0 to 255 into a 0-1 value. | `core/ShaderLibrary/Packing.hlsl:358` |
| `PackFloat2To888` | 함수 | Packs two 0-1 floats, 12 bits each, into an RGB8 color. URP stores octahedral normals this way. | `core/ShaderLibrary/Packing.hlsl:538` |
| `PackFloat2To888UInt` | 함수 | Packs two 0-1 floats, 12 bits each, into three 8-bit integers. | `core/ShaderLibrary/Packing.hlsl:527` |
| `PackFloatInt` | 함수 | Packs a small integer and a 0-1 float together into one 0-1 value. | `core/ShaderLibrary/Packing.hlsl:421` |
| `PackFloatToUInt` | 함수 | Packs a 0-1 float into some bits of an unsigned integer, at an offset. | `core/ShaderLibrary/Packing.hlsl:481` |
| `PackInt` | 함수 | Packs an integer of the given number of bits into a 0-1 value. | `core/ShaderLibrary/Packing.hlsl:344` |
| `PackNormalWSToTexture` | 함수 | Prepares a normalized world-space normal for the camera normals texture, with octahedral packing when that is on. | `universal/ShaderLibrary/PackNormalsTexture.hlsl:18` |
| `PackShort` | 함수 | Packs an integer from 0 to 65535 into a 0-1 value. | `core/ShaderLibrary/Packing.hlsl:370` |
| `PackShortHi` | 함수 | Packs the high 8 bits of a 16-bit integer into a 0-1 value. | `core/ShaderLibrary/Packing.hlsl:389` |
| `PackShortLo` | 함수 | Packs the low 8 bits of a 16-bit integer into a 0-1 value. | `core/ShaderLibrary/Packing.hlsl:382` |
| `ParallaxOffset` | 함수 | Returns a UV offset for simple parallax mapping, from a height value, its scale and the tangent-space view direction. | `<BUILTIN>/UnityCG.cginc:466` |
| `ParamsLogC` | 구조체 | Parameters of the Alexa LogC curve. | `core/ShaderLibrary/Color.hlsl:416` |
| `PerceptualRoughnessToPerceptualSmoothness` | 함수 | Converts perceptual roughness to perceptual smoothness (1 - roughness). | `core/ShaderLibrary/CommonMaterial.hlsl:98` |
| `PerceptualSmoothnessToRoughness` | 함수 | Converts perceptual smoothness, the value of the material slider, to roughness: (1 - smoothness)². | `core/ShaderLibrary/CommonMaterial.hlsl:45` |
| `PickSamplePoint` | 함수 | Picks a random point around a surface at which ambient occlusion tests the depth. | `universal/ShaderLibrary/SSAO.hlsl:143` |
| `ProjectedSpaceNormalFiltering` | 함수 | Like NormalFiltering, but adds the variance in projected space, which behaves better at high roughness. | `core/ShaderLibrary/CommonMaterial.hlsl:192` |
| `QuadReadAcrossDiagonal` | 함수 | Returns the value that the diagonal neighbor in the 2x2 pixel quad has. For pixel shaders. | `core/ShaderLibrary/Common.hlsl:536` |
| `QuadReadAcrossX` | 함수 | Returns the value that the horizontal neighbor in the 2x2 pixel quad has. For pixel shaders. | `core/ShaderLibrary/Common.hlsl:526` |
| `QuadReadAcrossY` | 함수 | Returns the value that the vertical neighbor in the 2x2 pixel quad has. For pixel shaders. | `core/ShaderLibrary/Common.hlsl:531` |
| `READ_SHADOW_COORDS` | 매크로 | Reads the _ShadowCoord member of the fragment input, or gives 0 when the variant has no shadows. | `<BUILTIN>/AutoLight.cginc:260` 외 1 |
| `RRT_GLOW_GAIN` | 전역 변수 | Strength of the glow step in the ACES reference rendering transform. | `core/ShaderLibrary/ACES.hlsl:658` |
| `RRT_GLOW_MID` | 전역 변수 | Mid point of the glow step in the ACES reference rendering transform. | `core/ShaderLibrary/ACES.hlsl:659` |
| `RRT_RED_HUE` | 전역 변수 | Hue that the red modifier of the ACES reference rendering transform is centered on. | `core/ShaderLibrary/ACES.hlsl:663` |
| `RRT_RED_PIVOT` | 전역 변수 | Pivot of the red modifier in the ACES reference rendering transform. | `core/ShaderLibrary/ACES.hlsl:662` |
| `RRT_RED_SCALE` | 전역 변수 | Scale of the red modifier in the ACES reference rendering transform. | `core/ShaderLibrary/ACES.hlsl:661` |
| `RRT_RED_WIDTH` | 전역 변수 | Range of hues, in degrees, that the red modifier of the ACES reference rendering transform affects. | `core/ShaderLibrary/ACES.hlsl:664` |
| `RRT_SAT_FACTOR` | 전역 변수 | Saturation factor of the ACES reference rendering transform (0.96). | `core/ShaderLibrary/ACES.hlsl:666` |
| `ReceiveShadows` | 함수 | Returns whether the material receives shadows. | `universal/Shaders/Utils/ReceiveShadows.hlsl:34` |
| `ReconstructNormal` | 함수 | Rebuilds the surface normal from depth when no normals texture is available. More samples give better edges. | `universal/ShaderLibrary/SSAO.hlsl:223` |
| `ReconstructViewPos` | 함수 | Returns the vector from the camera to the surface at a screen UV and eye depth, in world space. | `universal/ShaderLibrary/SSAO.hlsl:186` |
| `Remap` | 함수 | Maps a value from one range to another linearly, without clamping. | `core/ShaderLibrary/Common.hlsl:955` |
| `Remap10` | 함수 | Maps a range to 1-0, clamped, from precomputed range values: 1 at the start and 0 at the end. | `core/ShaderLibrary/Common.hlsl:857` 외 7 |
| `RepeatOctahedralUV` | 함수 | Wraps a UV that lies outside an octahedral map to the place it continues at, for filtering across the edges. | `core/ShaderLibrary/Common.hlsl:1715` |
| `ResetUnityGI` | 함수 | Fills a UnityGI with no light: black direct light and zero indirect light. | `<BUILTIN>/UnityGlobalIllumination.cginc:79` |
| `ResetUnityLight` | 함수 | Fills a UnityLight with a black light that points up. | `<BUILTIN>/UnityGlobalIllumination.cginc:42` |
| `RgbToHsv` | 함수 | Converts a non-negative RGB color to hue, saturation and value. It slightly desaturates the darkest colors; RgbToHsv2 does not. | `core/ShaderLibrary/Color.hlsl:277` |
| `RgbToHsv2` | 함수 | Converts a non-negative RGB color to hue, saturation and value, also accurate for dark colors. | `core/ShaderLibrary/Color.hlsl:290` 외 1 |
| `RotateHue2` | 함수 | Wraps a hue that went past its range back between the given limits. | `core/ShaderLibrary/Color.hlsl:360` 외 1 |
| `RotateRec709ToOutputSpace` | 함수 | Converts a color from Rec. 709 to the color space of the HDR display. | `core/ShaderLibrary/HDROutput.hlsl:176` |
| `RotateVectorByQuat` | 함수 | Rotates a vector by a unit quaternion (xyzw, w is the real part). | `core/ShaderLibrary/Common.hlsl:960` |
| `RoughnessToPerceptualSmoothness` | 함수 | Converts roughness to perceptual smoothness, the value of the material slider. | `core/ShaderLibrary/CommonMaterial.hlsl:40` |
| `RoughnessToVariance` | 함수 | Converts roughness to a variance, in which layers of a coated material can be added. | `core/ShaderLibrary/CommonMaterial.hlsl:164` |
| `SAMPLE_TEXTURE2D_ARRAY_GRAD` | 매크로 | Samples a slice of a 2D texture array with explicit UV derivatives. | `core/ShaderLibrary/API/D3D11.hlsl:129` 외 7 |
| `SAMPLE_TEXTURE2D_ARRAY_SHADOW` | 매크로 | Samples a slice of a shadow map array with depth comparison: xy is the UV and z the depth to compare. | `core/ShaderLibrary/API/D3D11.hlsl:140` 외 7 |
| `SAMPLE_TEXTURE2D_LIGHTMAP` | 매크로 | Samples a lightmap, which is a texture array with DOTS instancing and a 2D texture otherwise. | `core/ShaderLibrary/EntityLighting.hlsl:209` 외 1 |
| `SCALED_NORMAL` | 매크로 | Old name for v.normal, kept for old shaders. | `<BUILTIN>/UnityCG.cginc:51` |
| `SETUP_DEBUG_TEXTURE_DATA_2D_NO_TS` | 매크로 | Fills the texture data that the Rendering Debugger shows for 2D shaders without texture streaming. Empty without DEBUG_DISPLAY. | `universal/ShaderLibrary/Debug/Debugging2D.hlsl:158` |
| `SHADOWMASK_NAME` | 매크로 | Name of the shadow mask texture: an array with DOTS instancing, a single texture otherwise. | `universal/ShaderLibrary/Shadows.hlsl:169` 외 1 |
| `SHADOWMASK_SAMPLER_NAME` | 매크로 | Name of the sampler that belongs to SHADOWMASK_NAME. | `universal/ShaderLibrary/Shadows.hlsl:170` 외 1 |
| `SHADOWMASK_SAMPLE_EXTRA_ARGS` | 매크로 | Extra argument for sampling the shadow mask: the slice when it is a texture array, nothing otherwise. | `universal/ShaderLibrary/Shadows.hlsl:171` 외 1 |
| `SHADOWS_CUBE_IN_DEPTH_TEX` | 매크로 | Defined on platforms that can store point light shadows in a depth cubemap. | `<BUILTIN>/UnityCG.cginc:48` |
| `SHADOWS_SHADOWMASK` | 매크로 | Keyword of mixed lighting in Shadowmask mode: the baked shadows of mixed lights are read from a texture or probes. | `universal/ShaderLibrary/Shadows.hlsl:99` |
| `SHADOWS_SOFT_DYNAMIC_BRANCH` | 매크로 | 1 when the soft shadow quality is chosen by a branch at run time instead of by separate variants. | `universal/ShaderLibrary/Shadows.hlsl:91` |
| `SHEvalLinearL0L1_SampleProbeVolume` | 함수 | Evaluates the L0 and L1 bands of spherical harmonics from a Light Probe Proxy Volume at a world position. | `<BUILTIN>/UnityCG.cginc:390` |
| `SKIP_SHADOWS_LIGHT_INDEX_CHECK` | 매크로 | Set to 1 to leave out the check for a negative light index when shadow settings are read. | `universal/Shaders/Nature/SpeedTree7.shader:71` |
| `SKY_DEPTH_VALUE` | 전역 변수 | Depth below which ambient occlusion treats a pixel as sky and skips it. | `universal/ShaderLibrary/SSAOCommon.hlsl:65` |
| `SOFT_SHADOW_QUALITY_HIGH` | 매크로 | Soft shadow quality value for high quality, a 7x7 tent filter (3). | `universal/ShaderLibrary/Shadows.hlsl:163` |
| `SOFT_SHADOW_QUALITY_MEDIUM` | 매크로 | Soft shadow quality value for medium quality, a 5x5 tent filter (2). | `universal/ShaderLibrary/Shadows.hlsl:162` |
| `SOFT_SHADOW_QUALITY_OFF` | 매크로 | Soft shadow quality value for hard shadows (0). | `universal/ShaderLibrary/Shadows.hlsl:160` |
| `SSAO_COMMON_FETCH_DEPTH` | 매크로 | Reads the scene depth at a sample position for ambient occlusion. | `universal/ShaderLibrary/SSAO.hlsl:25` 외 1 |
| `SSAO_COMMON_LOAD_PYRAMID_DEPTH` | 매크로 | Reads one depth from the ground-truth ambient occlusion depth pyramid. | `universal/ShaderLibrary/SSAO.hlsl:42` |
| `SSAO_COMMON_PYRAMID_MIP_OFFSET` | 매크로 | Returns the pixel offset of a mip level in the ground-truth ambient occlusion depth pyramid. | `universal/ShaderLibrary/SSAO.hlsl:43` |
| `SSAO_COMMON_SAMPLE_BASEMAP_R` | 매크로 | Samples the red channel of the ambient occlusion source texture. | `universal/ShaderLibrary/SSAO.hlsl:23` 외 1 |
| `SSAO_COMMON_SAMPLE_BLUE_NOISE` | 매크로 | Samples the blue noise texture for ambient occlusion. | `universal/ShaderLibrary/SSAO.hlsl:24` 외 1 |
| `STP_TAA` | 매크로 | Selects the temporal anti-aliasing entry points of the STP header. | `core/Runtime/STP/StpTaa.compute:16` |
| `SafePositivePow` | 함수 | pow for a base of 0 or more that never gives NaN. A base of 0 is replaced by a tiny number, so 0 to a small power is not 0. | `core/ShaderLibrary/Common.hlsl:791` 외 7 |
| `SafeSqrt` | 함수 | Square root that treats negative input as 0 instead of returning NaN. | `core/ShaderLibrary/Common.hlsl:1594` |
| `SampleAdditionalLightCookie` | 함수 | Returns an additional light's cookie color at a world position; white when it has none. | `universal/ShaderLibrary/LightCookie/LightCookie.hlsl:94` |
| `SampleAdditionalLightRealtimeShadow` | 함수 | Returns the realtime shadow of an additional light at a world position: 1 is lit, 0 shadowed. Does not include baked shadows. | `universal/ShaderLibrary/Shadows.deprecated.hlsl:72` 외 3 |
| `SampleAmbientOcclusion` | 함수 | Reads the screen-space ambient occlusion at a screen UV; 1 means not occluded. | `universal/ShaderLibrary/AmbientOcclusion.hlsl:27` |
| `SampleAndGetLinearEyeDepth` | 함수 | Samples the camera depth for ambient occlusion and converts it to eye depth. | `universal/ShaderLibrary/SSAO.hlsl:179` |
| `SampleAnisoGGXDir` | 함수 | Picks a random half vector and light direction that follow the anisotropic GGX distribution. | `core/ShaderLibrary/ImageBasedLighting.hlsl:167` |
| `SampleAnisoGGXVisibleNormal` | 함수 | Picks a random microfacet normal among those the viewer can see, for anisotropic GGX. Gives less noise than SampleAnisoGGXDir. | `core/ShaderLibrary/ImageBasedLighting.hlsl:187` |
| `SampleBaseMap` | 함수 | Samples the material's base map at a UV, before tinting. | `universal/Shaders/BakedLitInput.hlsl:66` 외 9 |
| `SampleBumpMap` | 함수 | Samples the material's normal map at a UV without unpacking it. | `universal/Shaders/BakedLitInput.hlsl:67` 외 6 |
| `SampleClearCoat` | 함수 | Returns the clear coat mask (r) and smoothness (g) of a surface, from the properties and the clear coat map. | `universal/Shaders/Utils/ClearCoat.hlsl:68` |
| `SampleClearCoatMap` | 함수 | Samples the material's clear coat map at a UV: red is the mask, green the smoothness. | `universal/Shaders/LitInput.hlsl:171` 외 1 |
| `SampleConeStrata` | 함수 | Returns evenly spread directions inside a cone, in a golden-angle spiral. | `core/ShaderLibrary/Sampling/Sampling.hlsl:314` |
| `SampleDetailAlbedoMap` | 함수 | Samples the material's detail albedo map at a UV. | `universal/Shaders/LitInput.hlsl:167` 외 1 |
| `SampleDetailMask` | 함수 | Samples the material's detail mask at a UV. | `universal/Shaders/LitInput.hlsl:166` |
| `SampleDetailNormalMap` | 함수 | Samples the material's detail normal map at a UV without unpacking it. | `universal/Shaders/LitInput.hlsl:168` 외 1 |
| `SampleEmissionMap` | 함수 | Samples the material's emission map at a UV. | `universal/Shaders/LitInput.hlsl:163` 외 2 |
| `SampleGGXDir` | 함수 | Picks a random light direction that follows the GGX distribution, from two random numbers, and returns the angle terms. | `core/ShaderLibrary/ImageBasedLighting.hlsl:127` |
| `SampleHemisphereCosine` | 함수 | Picks a direction on the hemisphere that is denser toward the normal, for diffuse light. | `core/ShaderLibrary/Sampling/Sampling.hlsl:156` 외 1 |
| `SampleLightmap` | 함수 | Returns the light from the baked and realtime lightmaps, using the normal when the lightmaps are directional. | `universal/ShaderLibrary/Lightmaps.hlsl:128` 외 1 |
| `SampleLightmapBicubic` | 함수 | Samples a lightmap with smooth bicubic filtering, which hides the blocky look of low-resolution lightmaps. | `core/ShaderLibrary/EntityLighting.hlsl:245` 외 1 |
| `SampleLightmapOrSH` | 함수 | Returns baked indirect light: from the lightmaps when the object has them, from spherical harmonics otherwise. | `universal/ShaderLibrary/GlobalIllumination.hlsl:230` |
| `SampleMainLightCookie` | 함수 | Returns the main light's cookie color at a world position; white when it has none. | `universal/ShaderLibrary/LightCookie/LightCookie.hlsl:77` |
| `SampleMainLightRealtimeShadow` | 함수 | Returns the realtime shadow of the main light at a shadow coordinate: 1 is lit, 0 shadowed. Does not include baked shadows. | `universal/ShaderLibrary/Shadows.deprecated.hlsl:70` 외 3 |
| `SampleMetallicGlossMap` | 함수 | Samples the material's metallic map at a UV: red is metallic, alpha smoothness. | `universal/Shaders/LitInput.hlsl:169` 외 1 |
| `SampleOcclusion` | 함수 | Returns a surface's occlusion from the occlusion map and its strength; 1 when it has no map. | `universal/Shaders/Utils/OcclusionMap.hlsl:43` |
| `SampleOcclusionMap` | 함수 | Samples the material's occlusion map at a UV, before its strength is applied. | `universal/Shaders/LitInput.hlsl:165` 외 1 |
| `SampleParallaxMap` | 함수 | Samples the material's height map at a UV. | `universal/Shaders/LitInput.hlsl:164` 외 1 |
| `SamplePrefilter` | 함수 | Samples the source color for bloom at an offset in texels, multiplied by alpha when alpha is processed. | `universal/Shaders/PostProcessing/Bloom.shader:55` |
| `SampleProbeVolumePixel` | 함수 | Returns the light from Adaptive Probe Volumes in the fragment shader, or the value from the vertex shader when it was computed there. | `universal/ShaderLibrary/GlobalIllumination.hlsl:175` 외 1 |
| `SampleProbeVolumeVertex` | 함수 | Vertex shader part of the light from Adaptive Probe Volumes; 0 when it is sampled per pixel. | `universal/ShaderLibrary/GlobalIllumination.hlsl:143` |
| `SampleSHVertex` | 함수 | Vertex shader part of the ambient light from spherical harmonics: all of it, only the L2 band or nothing, by quality setting. | `universal/ShaderLibrary/GlobalIllumination.hlsl:93` |
| `SampleSceneColor` | 함수 | Samples the scene color behind a transparent object at a screen UV. Needs Opaque Texture in the URP asset. | `universal/ShaderLibrary/DeclareOpaqueTexture.hlsl:10` |
| `SampleSceneNormalsRaw` | 함수 | Samples the camera normals texture at a screen UV without decoding, so octahedral normals stay packed. | `universal/ShaderLibrary/DeclareNormalsTexture.hlsl:18` 외 1 |
| `SampleScreenSpaceGI` | 함수 | Reads screen-space global illumination at a pixel position. | `universal/ShaderLibrary/GlobalIllumination.hlsl:24` |
| `SampleScreenSpaceShadowmap` | 함수 | Reads the main light's shadow from the screen-space shadow texture. | `universal/ShaderLibrary/Shadows.hlsl:346` |
| `SampleShadowMask` | 함수 | Returns the baked shadows of up to four mixed lights: from the shadow mask texture on lightmapped objects, from light probes otherwise. | `universal/ShaderLibrary/Shadows.hlsl:201` |
| `SampleShadow_GetTexelAreas_Tent_3x3` | 함수 | Areas that a 3-texel-wide tent covers on each of four texels, for an offset within the texel. | `core/ShaderLibrary/Shadow/ShadowSamplingTent.hlsl:27` |
| `SampleShadow_GetTexelWeights_Tent_3x3` | 함수 | Weights of four texels for the 3x3 tent shadow filter. | `core/ShaderLibrary/Shadow/ShadowSamplingTent.hlsl:53` |
| `SampleShadow_GetTexelWeights_Tent_5x5` | 함수 | Weights of six texels for the 5x5 tent shadow filter. | `core/ShaderLibrary/Shadow/ShadowSamplingTent.hlsl:65` |
| `SampleShadow_GetTexelWeights_Tent_7x7` | 함수 | Weights of eight texels for the 7x7 tent shadow filter. | `core/ShaderLibrary/Shadow/ShadowSamplingTent.hlsl:88` |
| `SampleShadow_GetTriangleTexelArea` | 함수 | Area under a 45° triangle within one texel, a step of the tent shadow filters. | `core/ShaderLibrary/Shadow/ShadowSamplingTent.hlsl:15` |
| `SampleShadow_TentAxis` | 함수 | Weights and offsets of the tent shadow filter along one axis, for quality chosen at run time. | `universal/ShaderLibrary/Shadows.hlsl:420` |
| `SampleShadowmap` | 함수 | Samples a shadow map with hard or soft filtering and applies the shadow strength: 1 is lit, 0 fully shadowed. | `universal/ShaderLibrary/Shadows.hlsl:502` 외 1 |
| `SampleShadowmapFiltered` | 함수 | Soft shadow in the quality stored in the light's shadow sampling data. | `universal/ShaderLibrary/Shadows.hlsl:497` |
| `SampleShadowmapFilteredHighQuality` | 함수 | Soft shadow in high quality: a 7x7 tent filter in sixteen samples. | `universal/ShaderLibrary/Shadows.hlsl:394` |
| `SampleShadowmapFilteredLowQuality` | 함수 | Soft shadow in low quality: averages four shadow map samples. | `universal/ShaderLibrary/Shadows.hlsl:366` |
| `SampleShadowmapFilteredMediumQuality` | 함수 | Soft shadow in medium quality: a 5x5 tent filter in nine samples. | `universal/ShaderLibrary/Shadows.hlsl:377` |
| `SampleShadowmapFilteredRuntimeQuality` | 함수 | Soft shadow whose quality is chosen by a value at run time. | `universal/ShaderLibrary/Shadows.hlsl:436` |
| `SampleSpecGlossMap` | 함수 | Samples the material's specular map at a UV: rgb is the specular color, alpha smoothness. | `universal/Shaders/LitInput.hlsl:170` 외 2 |
| `SampleTexture2DBicubic` | 함수 | Samples a 2D texture with smooth bicubic filtering, in four bilinear samples. texSize is width, height and their inverses. | `core/ShaderLibrary/Filtering.hlsl:111` 외 1 |
| `SceneUIComposition` | 함수 | Draws the UI over the scene for an HDR display, with the UI at paper-white brightness. | `core/ShaderLibrary/HDROutput.hlsl:855` |
| `ScotopicLuminance` | 함수 | Approximates the brightness seen by night vision, from a color in CIE XYZ. Results are roughly 0 to 4. | `core/ShaderLibrary/Color.hlsl:197` 외 1 |
| `ScreenSpaceOcclusionAvailable` | 함수 | Returns whether the variant uses the screen-space ambient occlusion texture. | `universal/ShaderLibrary/AmbientOcclusion.hlsl:19` |
| `SelectProbeExposureMultiplier` | 함수 | Returns a reflection probe's exposure factor, or 1 when exposure is off. | `universal/ShaderLibrary/ExposureFunctions.hlsl:39` |
| `SetGTAODepthPyramidConfig` | 함수 | Copies the depth pyramid settings into the ground-truth ambient occlusion configuration. | `universal/ShaderLibrary/SSAOCommon.hlsl:118` |
| `SetupDOTSLitMaterialPropertyCaches` | 함수 | Reads the per-instance Lit properties once and keeps them, so that DOTS instancing does not load them again at each use. | `universal/Shaders/LitInput.hlsl:91` |
| `Shade4PointLights` | 함수 | Diffuse light of four point lights at once, with positions and attenuation packed by component. Used for vertex lights in the ForwardBase pass. | `<BUILTIN>/UnityCG.cginc:253` |
| `ShadeSH12Order` | 함수 | Evaluates the L0 and L1 bands of the ambient spherical harmonics, in the project's color space. | `<BUILTIN>/UnityCG.cginc:429` |
| `ShadeSH3Order` | 함수 | Obsolete. Returns only the L2 band of the spherical harmonics ambient light. | `<BUILTIN>/UnityCG.cginc:375` |
| `ShadeSHPerPixel` | 함수 | Per-pixel part of the ambient spherical harmonics in the Built-in pipeline, added to the part computed per vertex. | `<BUILTIN>/UnityStandardUtils.cginc:184` |
| `ShadeVertexLights` | 함수 | Diffuse light of four vertex lights plus ambient, for the Vertex pass; none is treated as a spot light. | `<BUILTIN>/UnityCG.cginc:322` |
| `ShadeVertexLightsFull` | 함수 | Diffuse light of the given number of lights plus ambient, for the Vertex pass; optionally treats the lights as spot lights. | `<BUILTIN>/UnityCG.cginc:293` |
| `ShadowCoordInterpolatorAvailable` | 함수 | Returns whether the fragment shader gets the main light's shadow coordinate from the vertex shader. With cascades it does not. | `universal/ShaderLibrary/Shadows.hlsl:130` |
| `ShadowMaskAvailable` | 함수 | Returns whether the variant uses mixed lighting in Shadowmask mode. | `universal/ShaderLibrary/Shadows.hlsl:181` |
| `SharpenAlphaStrict` | 함수 | Sharpens alpha around the cutoff to about one pixel wide, for smooth alpha-to-coverage edges. | `universal/ShaderLibrary/ShaderVariablesFunctions.hlsl:198` |
| `SmoothDistanceWindowing` | 함수 | DistanceWindowing squared, for a softer fade at the end of a light's range. | `core/ShaderLibrary/CommonLighting.hlsl:93` |
| `SmoothWindowedDistanceAttenuation` | 함수 | Inverse-square light falloff that also reaches 0 at the light's range. | `core/ShaderLibrary/CommonLighting.hlsl:102` |
| `Smootherstep01` | 함수 | Smooth curve from 0 to 1 that starts and ends flatter than smoothstep. The input must be 0-1; it is not clamped. | `core/ShaderLibrary/Common.hlsl:883` |
| `SoftLight` | 함수 | Soft-light blend of two colors, used for split toning. The base may be HDR but the blend color must be 0-1. | `core/ShaderLibrary/Color.hlsl:400` |
| `SphericalCapIntersectionSolidArea` | 함수 | Approximates the solid angle that two cones share, from their half angles and the angle between them (as cosines). | `core/ShaderLibrary/CommonLighting.hlsl:299` |
| `Store1Pixel` | 함수 | Stores one full-precision pixel in the thread group's shared memory. | `universal/Runtime/MipGen/Shaders/ColorPyramid.compute:94` |
| `Store2Pixels` | 함수 | Packs two pixels as 16-bit floats and stores them in the thread group's shared memory. | `universal/Runtime/MipGen/Shaders/ColorPyramid.compute:70` |
| `StpRemapLaneTo8x16F` | 함수 | Maps a compute lane index to a pixel in an 8x16 group, keeping lanes of a wave quad next to each other. | `core/Runtime/STP/StpCommon.hlsl:127` |
| `SubtractDirectMainLightFromLightmap` | 함수 | Subtractive mixed lighting: removes the main light's estimated part from the lightmap where realtime shadows fall. | `universal/ShaderLibrary/GlobalIllumination.hlsl:622` 외 1 |
| `SubtractMainLightWithRealtimeAttenuationFromLightmap` | 함수 | Subtractive mixed lighting: removes the main light's estimated part from the lightmap where realtime shadows fall, limited by the shadow color. | `<BUILTIN>/UnityGlobalIllumination.cginc:49` |
| `TAA_YCOCG` | 매크로 | Set to 1 to compare colors in YCoCg in temporal anti-aliasing, which reduces ghosting but costs more. | `universal/Shaders/PostProcessing/TemporalAA.shader:24` |
| `TANGENT_SPACE_ROTATION` | 매크로 | Declares a float3x3 named rotation that takes object-space vectors to tangent space. It reads the vertex input named v. | `<BUILTIN>/UnityCG.cginc:246` |
| `TEMPLATE_1_FLT` | 매크로 | Defines a function with one parameter for float to float4, from one body. | `core/ShaderLibrary/Macros.hlsl:68` |
| `TEMPLATE_1_INT` | 매크로 | Defines a function with one parameter for int and uint and their vectors, from one body. | `core/ShaderLibrary/Macros.hlsl:90` |
| `TEMPLATE_2_FLT` | 매크로 | Defines a function with two parameters for float to float4, from one body. | `core/ShaderLibrary/Macros.hlsl:100` |
| `TEMPLATE_2_HALF` | 매크로 | Defines a function with two parameters for the 16-bit float types, from one body. | `core/ShaderLibrary/Macros.hlsl:116` |
| `TEMPLATE_2_INT` | 매크로 | Defines a function with two parameters for int and uint and their vectors, from one body. | `core/ShaderLibrary/Macros.hlsl:122` |
| `TEMPLATE_3_FLT` | 매크로 | Defines a function with three parameters for float to float4, from one body. | `core/ShaderLibrary/Macros.hlsl:132` |
| `TEMPLATE_3_FLT_HALF` | 매크로 | Defines a function with three parameters for both the float and the 16-bit float types, from one body. | `core/ShaderLibrary/Macros.hlsl:138` |
| `TEMPLATE_3_INT` | 매크로 | Defines a function with three parameters for int and uint and their vectors, from one body. | `core/ShaderLibrary/Macros.hlsl:154` |
| `TEMPLATE_SWAP` | 매크로 | Defines a function that swaps two values, for every scalar and vector type. | `core/ShaderLibrary/Macros.hlsl:164` |
| `TEXTURE2D_SHADOW` | 매크로 | Declares a 2D texture that is sampled with depth comparison, such as a shadow map. Pair it with SAMPLER_CMP. | `core/ShaderLibrary/API/D3D11.hlsl:67` 외 7 |
| `TEXTURE2D_SHADOW_ARGS` | 매크로 | Passes a shadow map and its comparison sampler to a function whose parameters use TEXTURE2D_SHADOW_PARAM. | `core/ShaderLibrary/API/D3D11.hlsl:100` 외 7 |
| `TEXTURE2D_SHADOW_PARAM` | 매크로 | Declares a shadow map and its comparison sampler as function parameters; pass them with TEXTURE2D_SHADOW_ARGS. | `core/ShaderLibrary/API/D3D11.hlsl:89` 외 7 |
| `TEXTURE2D_X_ARGS` | 매크로 | Passes a screen texture and its sampler to a function whose parameters use TEXTURE2D_X_PARAM. | `core/ShaderLibrary/TextureXR.hlsl:61` 외 1 |
| `TEXTURE2D_X_PARAM` | 매크로 | Declares a screen texture and its sampler as function parameters; a texture array when rendering stereo. | `core/ShaderLibrary/TextureXR.hlsl:60` 외 1 |
| `TEXTURECUBE_ARGS` | 매크로 | Passes a cubemap and its sampler to a function whose parameters use TEXTURECUBE_PARAM. | `core/ShaderLibrary/API/D3D11.hlsl:96` 외 7 |
| `TEXTURECUBE_ARRAY_ARGS` | 매크로 | Passes a cubemap array and its sampler to a function whose parameters use TEXTURECUBE_ARRAY_PARAM. | `core/ShaderLibrary/API/D3D11.hlsl:97` 외 7 |
| `TEXTURECUBE_ARRAY_PARAM` | 매크로 | Declares a cubemap array and its sampler as function parameters; pass them with TEXTURECUBE_ARRAY_ARGS. | `core/ShaderLibrary/API/D3D11.hlsl:86` 외 7 |
| `THREADING_BLOCK_SIZE` | 매크로 | Number of threads per compute group that the threading helpers of the Core library are set up for. | `core/Runtime/Lighting/SurfaceCache/Defrag.compute:36` 외 3 |
| `TONEMAPPING_USE_FULL_ACES` | 매크로 | Set to 1 to use the full ACES reference transforms for tonemapping. Unity's default of 0 uses a cheaper fit. | `core/ShaderLibrary/Color.hlsl:705` |
| `TRANSFER_SHADOW_CASTER` | 매크로 | Older vertex shader macro of a ShadowCaster pass, without normal bias. Prefer TRANSFER_SHADOW_CASTER_NORMALOFFSET. | `<BUILTIN>/UnityCG.cginc:992` |
| `TRANSFER_SHADOW_CASTER_NOPOS_LEGACY` | 매크로 | Vertex shader part of TRANSFER_SHADOW_CASTER, without normal bias; the position goes to a separate argument. | `<BUILTIN>/UnityCG.cginc:973` |
| `TRANSFER_SHADOW_CASTER_NORMALOFFSET` | 매크로 | Vertex shader macro of a ShadowCaster pass, with normal bias. The input named v needs a position and a normal. | `<BUILTIN>/UnityCG.cginc:988` |
| `TRANSFER_SHADOW_WPOS` | 매크로 | Vertex shader macro like TRANSFER_SHADOW that takes the world position as an argument, so it does not have to be computed again. Empty when the variant has no shadows. | `<BUILTIN>/AutoLight.cginc:42` 외 1 |
| `TRANSFER_VERTEX_TO_FRAGMENT` | 매크로 | Vertex shader macro that fills the members declared by LIGHTING_COORDS. | `<BUILTIN>/AutoLight.cginc:300` |
| `TRANSFORM_UV` | 매크로 | Deprecated. Once applied a fixed-function texture matrix; now just gives v.texcoord.xy. | `<BUILTIN>/UnityCG.cginc:445` |
| `TextureNormalVariance` | 함수 | Estimates how much a normal map varies within a pixel from the length of its averaged normal, as input for NormalFiltering. | `core/ShaderLibrary/CommonMaterial.hlsl:241` |
| `TransformLightmapUV` | 함수 | Applies an object's lightmap scale and offset to its lightmap UV. | `universal/ShaderLibrary/Lightmaps.hlsl:109` |
| `TransformNormalizedScreenUV` | 함수 | Flips a 0-1 screen UV vertically on platforms where the texture's top is at 0. | `universal/ShaderLibrary/ShaderVariablesFunctions.hlsl:364` |
| `TransformStereoScreenSpaceTex` | 매크로 | Moves a screen UV to the current eye's half of a double-wide target. Does nothing without single-pass stereo. | `<BUILTIN>/UnityCG.cginc:760` |
| `TransformViewToProjection` | 함수 | Transforms a view-space vector (not a position) by the projection matrix. Often used for outlines. | `<BUILTIN>/UnityCG.cginc:873` 외 1 |
| `UNDO_TRANSFORM_TEX` | 매크로 | Undoes the tiling and offset of TRANSFORM_TEX to get the original UV, for the Rendering Debugger. Returns the UV unchanged without DEBUG_DISPLAY. | `universal/ShaderLibrary/Debug/DebuggingCommon.hlsl:55` 외 1 |
| `UNITY_ACCESS_DOTS_INSTANCED_PROP_WITH_DEFAULT` | 매크로 | Reads a per-instance property with DOTS instancing, or the material's value when the instance does not override it. | `core/ShaderLibrary/UnityDOTSInstancing.hlsl:160` 외 1 |
| `UNITY_APPLY_DITHER_CROSSFADE` | 매크로 | Discards pixels in a dither pattern to fade between LOD levels, from the pixel position. Does nothing without LOD_FADE_CROSSFADE. | `<BUILTIN>/UnityCG.cginc:1145` |
| `UNITY_CALC_FOG_FACTOR` | 매크로 | Declares unityFogFactor from a clip-space z value, with the formula of the active fog mode. | `<BUILTIN>/UnityCG.cginc:1048` |
| `UNITY_CALC_FOG_FACTOR_RAW` | 매크로 | Declares unityFogFactor from a distance, with the formula of the active fog mode (linear, exponential or exponential squared). | `<BUILTIN>/UnityCG.cginc:1037` 외 3 |
| `UNITY_CORRECT_TBN_B_SIGN` | 매크로 | Multiplies the computed bitangent by the tangent sign stored in tSpace1.y. | `<BUILTIN>/UnityCG.cginc:1116` |
| `UNITY_DECLARE_SCREENSPACE_SHADOWMAP` | 매크로 | Declares the Built-in screen-space shadow texture, as an array for stereo instancing and multiview. | `<BUILTIN>/HLSLSupport.cginc:968` |
| `UNITY_DIRBASIS` | 매크로 | Deprecated. Declares the three basis directions of the old directional lightmap format. | `<BUILTIN>/Lighting.cginc:144` |
| `UNITY_DITHER_CROSSFADE_COORDS` | 매크로 | Empty macro kept for old shaders; LOD cross-fade no longer needs a vertex output member. | `<BUILTIN>/UnityCG.cginc:1129` |
| `UNITY_DITHER_CROSSFADE_COORDS_IDX` | 매크로 | Empty macro kept for old shaders; LOD cross-fade no longer needs a vertex output member. | `<BUILTIN>/UnityCG.cginc:1130` |
| `UNITY_DOTS_INSTANCED_PROP` | 매크로 | Declares one per-instance property inside a DOTS instancing block. | `core/ShaderLibrary/UnityDOTSInstancing.hlsl:147` 외 1 |
| `UNITY_DOTS_INSTANCING_END` | 매크로 | Closes the block opened by UNITY_DOTS_INSTANCING_START. | `core/ShaderLibrary/UnityDOTSInstancing.hlsl:133` 외 1 |
| `UNITY_DOTS_INSTANCING_START` | 매크로 | Opens the block of per-instance properties for DOTS instancing, which the GPU Resident Drawer and Entities use. | `core/ShaderLibrary/UnityDOTSInstancing.hlsl:132` 외 1 |
| `UNITY_EXTRACT_FOG` | 매크로 | Reads the fog coordinate from the fragment input's fogCoord member into _unity_fogCoord. | `<BUILTIN>/UnityCG.cginc:1087` 외 1 |
| `UNITY_EXTRACT_FOG_FROM_EYE_VEC` | 매크로 | Reads the fog coordinate from the fragment input's eyeVec.w into _unity_fogCoord. | `<BUILTIN>/UnityCG.cginc:1090` 외 1 |
| `UNITY_EXTRACT_FOG_FROM_TSPACE` | 매크로 | Reads the fog coordinate from the fragment input's tSpace2.y into _unity_fogCoord. | `<BUILTIN>/UnityCG.cginc:1088` 외 1 |
| `UNITY_EXTRACT_FOG_FROM_WORLD_POS` | 매크로 | Reads the fog coordinate from the fragment input's worldPos.w into _unity_fogCoord. | `<BUILTIN>/UnityCG.cginc:1089` 외 1 |
| `UNITY_EXTRACT_TBN` | 매크로 | Reads the tangent-to-world matrix of a surface shader from the fragment input, as three rows. | `<BUILTIN>/UnityCG.cginc:1111` |
| `UNITY_EXTRACT_TBN_0` | 매크로 | Reads the first row of the tangent-to-world matrix from tSpace0 into _unity_tbn_0. | `<BUILTIN>/UnityCG.cginc:1107` |
| `UNITY_EXTRACT_TBN_1` | 매크로 | Reads the second row of the tangent-to-world matrix from tSpace1 into _unity_tbn_1. | `<BUILTIN>/UnityCG.cginc:1108` |
| `UNITY_EXTRACT_TBN_2` | 매크로 | Reads the third row of the tangent-to-world matrix from tSpace2 into _unity_tbn_2. | `<BUILTIN>/UnityCG.cginc:1109` |
| `UNITY_EXTRACT_TBN_B` | 매크로 | Computes the bitangent as the cross product of the extracted normal and tangent. | `<BUILTIN>/UnityCG.cginc:1115` |
| `UNITY_EXTRACT_TBN_N` | 매크로 | Reads the world-space normal from the z components of tSpace0 to tSpace2. | `<BUILTIN>/UnityCG.cginc:1114` |
| `UNITY_EXTRACT_TBN_T` | 매크로 | Reads the world-space tangent from the x components of tSpace0 to tSpace2. | `<BUILTIN>/UnityCG.cginc:1113` |
| `UNITY_FOG_COORDS_PACKED` | 매크로 | Declares a fogCoord member of the given vector type, so that other data can share its unused components. | `<BUILTIN>/UnityCG.cginc:1050` |
| `UNITY_FOG_LERP_COLOR` | 매크로 | Blends a color toward the fog color; a factor of 1 keeps the color and 0 gives full fog. | `<BUILTIN>/UnityCG.cginc:1076` |
| `UNITY_FOUR_PI` | 매크로 | 4π, the solid angle of a sphere in steradians. | `<BUILTIN>/UnityCG.cginc:6` |
| `UNITY_HALF_MIN` | 매크로 | Smallest normalized 16-bit float (2^-14), a safe lower limit for half values that are divided by. | `<BUILTIN>/UnityCG.cginc:13` |
| `UNITY_HALF_PI` | 매크로 | π/2, a quarter turn in radians. | `<BUILTIN>/UnityCG.cginc:10` |
| `UNITY_INV_FOUR_PI` | 매크로 | 1/(4π). | `<BUILTIN>/UnityCG.cginc:9` |
| `UNITY_INV_HALF_PI` | 매크로 | 2/π, the inverse of UNITY_HALF_PI. | `<BUILTIN>/UnityCG.cginc:11` |
| `UNITY_INV_PI` | 매크로 | 1/π. | `<BUILTIN>/UnityCG.cginc:7` |
| `UNITY_INV_TWO_PI` | 매크로 | 1/(2π). | `<BUILTIN>/UnityCG.cginc:8` |
| `UNITY_LIGHTING_COORDS` | 매크로 | Declares the light and shadow coordinate members of a vertex output struct, at two TEXCOORD indices. Pair it with UNITY_TRANSFER_LIGHTING. | `<BUILTIN>/AutoLight.cginc:297` |
| `UNITY_LIGHT_ATTENUATION` | 매크로 | Built-in pipeline macro that declares a variable and stores in it the light's distance attenuation, cookie and shadow. Arguments: variable name, fragment input, world position. | `<BUILTIN>/AutoLight.cginc:199` |
| `UNITY_LIGHT_FUNCTION_APPLY_INDIRECT` | 매크로 | Defined when Built-in lighting functions should add indirect diffuse light: with spherical harmonics or a lightmap. | `<BUILTIN>/Lighting.cginc:24` |
| `UNITY_MATRIX_MVP` | 매크로 | Object-to-clip matrix. In new code prefer TransformObjectToHClip (SRP) or UnityObjectToClipPos (Built-in). | `<BUILTIN>/UnityInstancing.cginc:416` 외 2 |
| `UNITY_MATRIX_T_MV` | 매크로 | Transpose of the object-to-view matrix. | `<BUILTIN>/UnityInstancing.cginc:418` 외 2 |
| `UNITY_OPAQUE_ALPHA` | 매크로 | Sets the output alpha to 1, for opaque surfaces. | `<BUILTIN>/UnityCG.cginc:998` |
| `UNITY_OUTPUT_DEPTH` | 매크로 | Legacy macro that just returns 0; every platform now has native depth textures. | `<BUILTIN>/UnityCG.cginc:1217` |
| `UNITY_PASS_TEXCUBE_SAMPLER` | 매크로 | Passes a cubemap together with the sampler of another cubemap as function arguments, to share one sampler. | `<BUILTIN>/HLSLSupport.cginc:490` |
| `UNITY_PREV_MATRIX_I_M` | 매크로 | World-to-object matrix of the previous frame, used for motion vectors. | `core/ShaderLibrary/UnityInstancing.hlsl:462` 외 2 |
| `UNITY_READ_SHADOW_COORDS` | 매크로 | Reads the shadow coordinate of the fragment input, or gives 0 when the coordinate is computed from the world position instead. | `<BUILTIN>/AutoLight.cginc:118` |
| `UNITY_RECONSTRUCT_TBN` | 매크로 | Gets the tangent-to-world matrix when fog shares tSpace: the bitangent is computed again from normal, tangent and sign. | `<BUILTIN>/UnityCG.cginc:1122` 외 1 |
| `UNITY_RECONSTRUCT_TBN_0` | 매크로 | Declares the first row of the tangent-to-world matrix from the rebuilt tangent, bitangent and normal. | `<BUILTIN>/UnityCG.cginc:1117` |
| `UNITY_RECONSTRUCT_TBN_1` | 매크로 | Declares the second row of the tangent-to-world matrix from the rebuilt tangent, bitangent and normal. | `<BUILTIN>/UnityCG.cginc:1118` |
| `UNITY_RECONSTRUCT_TBN_2` | 매크로 | Declares the third row of the tangent-to-world matrix from the rebuilt tangent, bitangent and normal. | `<BUILTIN>/UnityCG.cginc:1119` |
| `UNITY_SAMPLE_SCREEN_SHADOW` | 매크로 | Samples the Built-in screen-space shadow texture with a projected screen position. | `<BUILTIN>/HLSLSupport.cginc:969` |
| `UNITY_SETUP_DOTS_MATERIAL_PROPERTY_CACHES` | 매크로 | Loads per-instance material properties once at the start of a shader stage. Does nothing by default. | `core/ShaderLibrary/UnityDOTSInstancing.hlsl:176` 외 2 |
| `UNITY_SHADOW_ATTENUATION` | 매크로 | Returns the shadow attenuation of a pixel, realtime and baked, from the fragment input and the world position. | `<BUILTIN>/AutoLight.cginc:137` 외 1 |
| `UNITY_SHADOW_COORDS` | 매크로 | Declares the shadow coordinate in a vertex output struct, at the given TEXCOORD index. Newer form of SHADOW_COORDS that also covers shadow masks. | `<BUILTIN>/AutoLight.cginc:135` 외 1 |
| `UNITY_SHADOW_W` | 매크로 | Passes the w component to a shadow lookup on platforms whose shader compiler needs it. | `<BUILTIN>/AutoLight.cginc:112` |
| `UNITY_TRANSFER_DEPTH` | 매크로 | Empty legacy macro; every platform now has native depth textures. | `<BUILTIN>/UnityCG.cginc:1215` |
| `UNITY_TRANSFER_DITHER_CROSSFADE` | 매크로 | Empty macro kept for old shaders; LOD cross-fade no longer needs vertex shader code. | `<BUILTIN>/UnityCG.cginc:1131` |
| `UNITY_TRANSFER_DITHER_CROSSFADE_HPOS` | 매크로 | Empty macro kept for old shaders; LOD cross-fade no longer needs vertex shader code. | `<BUILTIN>/UnityCG.cginc:1132` |
| `UNITY_TRANSFER_FOG_COMBINED_WITH_EYE_VEC` | 매크로 | Vertex shader macro that stores the fog factor in eyeVec.w. | `<BUILTIN>/UnityCG.cginc:1060` 외 1 |
| `UNITY_TRANSFER_FOG_COMBINED_WITH_TSPACE` | 매크로 | Vertex shader macro that stores the fog factor in the unused part of the tangent-space vectors (tSpace). | `<BUILTIN>/UnityCG.cginc:1058` 외 1 |
| `UNITY_TRANSFER_FOG_COMBINED_WITH_WORLD_POS` | 매크로 | Vertex shader macro that stores the fog factor in worldPos.w. | `<BUILTIN>/UnityCG.cginc:1059` 외 1 |
| `UNITY_TRANSFER_LIGHTING` | 매크로 | Vertex shader macro that fills the members declared by UNITY_LIGHTING_COORDS. The second argument is the lightmap UV. | `<BUILTIN>/AutoLight.cginc:299` |
| `UNITY_TRANSFER_SHADOW` | 매크로 | Vertex shader macro that fills the member declared by UNITY_SHADOW_COORDS. The second argument is the lightmap UV, used with shadow masks. | `<BUILTIN>/AutoLight.cginc:136` 외 1 |
| `UNITY_TWO_PI` | 매크로 | 2π, the number of radians in a full turn. | `<BUILTIN>/UnityCG.cginc:5` |
| `UNROLL_ONELIGHT` | 매크로 | Loop attribute that unrolls the light loop on Meta Quest when one light is expected; empty elsewhere. | `universal/ShaderLibrary/RealtimeLights.hlsl:26` |
| `URP_FP_DIRECTIONAL_LIGHTS_COUNT` | 매크로 | Number of additional directional lights in Forward+. They come first in the light arrays, because they are in every cluster. | `universal/ShaderLibrary/Input.hlsl:124` |
| `URP_FP_TILE_COUNT_X` | 매크로 | Forward+ setting: number of screen tiles in a row. | `universal/ShaderLibrary/Input.hlsl:128` |
| `URP_FP_TILE_COUNT_Y` | 매크로 | Forward+ setting: number of screen tiles in a column. | `universal/ShaderLibrary/Input.hlsl:129` |
| `URP_FP_TILE_SCALE` | 매크로 | Forward+ setting: scale from a 0-1 screen UV to tile coordinates. | `universal/ShaderLibrary/Input.hlsl:127` |
| `URP_FP_WORDS_PER_TILE` | 매크로 | Forward+ setting: number of 32-bit words that hold one tile's light mask. | `universal/ShaderLibrary/Input.hlsl:130` |
| `URP_FP_ZBIN_COUNT` | 매크로 | Forward+ setting: number of depth bins. | `universal/ShaderLibrary/Input.hlsl:132` |
| `URP_FP_ZBIN_OFFSET` | 매크로 | Forward+ setting: offset from view depth to a depth bin. | `universal/ShaderLibrary/Input.hlsl:120` |
| `URP_FP_ZBIN_SCALE` | 매크로 | Forward+ setting: scale from view depth to a depth bin. | `universal/ShaderLibrary/Input.hlsl:119` |
| `URP_LIGHT_ACCUM3` | 매크로 | Type in which URP adds up light: float3 with exposure on, half3 otherwise. | `universal/ShaderLibrary/ExposureFunctions.hlsl:30` 외 1 |
| `URP_LIGHT_ACCUM4` | 매크로 | Type in which URP adds up light with an alpha: float4 with exposure on, half4 otherwise. | `universal/ShaderLibrary/ExposureFunctions.hlsl:31` 외 1 |
| `USE_DYNAMICLIGHTMAP_UV_INTERPOLATOR` | 매크로 | 1 when the vertex shader must pass the realtime lightmap UV to the fragment shader. | `universal/ShaderLibrary/Lightmaps.hlsl:55` 외 1 |
| `USE_FULL_PRECISION_BLIT_TEXTURE` | 매크로 | Define it before including Blit.hlsl to declare _BlitTexture in full precision. | `universal/Shaders/PostProcessing/SubpixelMorphologicalAntialiasing.shader:33` 외 1 |
| `USE_LIGHTMAP_UV_INTERPOLATOR` | 매크로 | 1 when the vertex shader must pass the lightmap UV to the fragment shader. | `universal/ShaderLibrary/Lightmaps.hlsl:45` 외 1 |
| `USE_PRECISE_LOGC` | 매크로 | Set to 1 to use the exact but slower Alexa LogC conversions. Unity leaves it at 0. | `core/ShaderLibrary/Color.hlsl:414` |
| `USE_VERTEX_SHADOW_COORD_INTERPOLATOR` | 매크로 | 1 when the vertex shader must pass the main light's shadow coordinate to the fragment shader. | `universal/ShaderLibrary/Shadows.hlsl:125` 외 9 |
| `USE_VERTEX_SH_INTERPOLATOR` | 매크로 | 1 when the vertex shader must pass spherical harmonics lighting to the fragment shader. | `universal/ShaderLibrary/Lightmaps.hlsl:47` 외 1 |
| `USING_LIGHT_MULTI_COMPILE` | 매크로 | Defined when the pass was compiled with one of the Built-in light type keywords (DIRECTIONAL, POINT, SPOT and their cookie forms). | `<BUILTIN>/UnityCG.cginc:43` |
| `UnityApplyLinearShadowBias` | 함수 | Applies the light's depth bias to a shadow caster's clip-space position and keeps it in front of the near plane. | `<BUILTIN>/UnityCG.cginc:934` |
| `UnityBlinnPhongLight` | 함수 | Blinn-Phong lighting of a SurfaceOutput by one light: diffuse plus a highlight colored by _SpecColor, without indirect light. | `<BUILTIN>/Lighting.cginc:79` |
| `UnityBuildSamplerStateStructInternal` | 함수 | Fills a UnitySamplerState. Called through the UnityBuildSamplerStateStruct macro. | `core/ShaderLibrary/Texture.hlsl:13` |
| `UnityBuildTexture2DArrayStructInternal` | 함수 | Fills a UnityTexture2DArray. Called through a macro. | `core/ShaderLibrary/Texture.hlsl:108` |
| `UnityBuildTexture2DStructInternal` | 함수 | Fills a UnityTexture2D with a texture, its sampler, texel size, tiling and HDR decode values. Called through a macro. | `core/ShaderLibrary/Texture.hlsl:67` |
| `UnityBuildTexture2DStructNoTexelSizeInternal` | 함수 | Fills a UnityTexture2D whose texel size is not known, using 1 instead. Called through a macro. | `core/ShaderLibrary/Texture.hlsl:80` |
| `UnityBuildTexture3DStructInternal` | 함수 | Fills a UnityTexture3D. Called through a macro. | `core/ShaderLibrary/Texture.hlsl:173` |
| `UnityBuildTextureCubeStructInternal` | 함수 | Fills a UnityTextureCube. Called through a macro. | `core/ShaderLibrary/Texture.hlsl:144` |
| `UnityClipSpaceShadowCasterPos` | 함수 | Returns the clip-space position of a shadow caster vertex, moved along the normal by the light's normal bias. | `<BUILTIN>/UnityCG.cginc:902` 외 1 |
| `UnityComputeForwardShadows` | 함수 | Built-in forward pass function that combines realtime shadows, shadow distance fade and baked shadow masks into one attenuation value. | `<BUILTIN>/AutoLight.cginc:61` |
| `UnityDecodeCubeShadowDepth` | 함수 | Decodes a depth that UnityEncodeCubeShadowDepth stored in a point light's shadow cubemap. | `<BUILTIN>/UnityCG.cginc:892` |
| `UnityEncodeCubeShadowDepth` | 함수 | Encodes a depth for a point light's shadow cubemap, packed into RGBA where the platform needs it. | `<BUILTIN>/UnityCG.cginc:883` |
| `UnityEncodeRGBM` | 함수 | Encodes an HDR color as RGBM: rgb holds the scaled color and alpha its multiplier, up to the given maximum. | `<BUILTIN>/UnityCG.cginc:487` |
| `UnityGI_IndirectSpecular` | 함수 | Returns the Built-in pipeline's reflection: samples and blends the reflection probes, with box projection when enabled, and applies occlusion. | `<BUILTIN>/UnityGlobalIllumination.cginc:149` 외 1 |
| `UnityLambertLight` | 함수 | Diffuse (Lambert) lighting of a SurfaceOutput by one light, without indirect light. | `<BUILTIN>/Lighting.cginc:27` |
| `UnityObjectToWorldDir` | 함수 | Transforms a direction from object to world space and normalizes it. For normals use UnityObjectToWorldNormal. | `<BUILTIN>/UnityCG.cginc:165` |
| `UnityPixelSnap` | 함수 | Moves a clip-space position to the nearest screen pixel, for pixel-perfect sprites. | `<BUILTIN>/UnityCG.cginc:859` |
| `UnitySamplerState` | 구조체 | Shader Graph's sampler state, wrapped in a struct so that it can be passed to functions. | `core/ShaderLibrary/Texture.hlsl:6` |
| `UnityStereoClamp` | 매크로 | Clamps a screen UV to the current eye's half of a double-wide target. Does nothing without single-pass stereo. | `<BUILTIN>/UnityCG.cginc:762` |
| `UnityStereoScreenSpaceUVAdjust` | 매크로 | Applies a per-eye scale and offset to a screen UV, for single-pass stereo render targets. | `<BUILTIN>/UnityCG.cginc:737` |
| `UnityStereoScreenSpaceUVAdjustInternal` | 함수 | Applies a scale and offset to one or two UVs. Called through UnityStereoScreenSpaceUVAdjust. | `<BUILTIN>/UnityCG.cginc:727` 외 1 |
| `UnityTessellationFactors` | 구조체 | Patch constant output for triangle tessellation in the Built-in pipeline: three edge factors and one inside factor. | `<BUILTIN>/Lighting.cginc:137` |
| `UnityTexture2DArray` | 구조체 | Shader Graph's 2D texture array with its sampler and HDR decode values; custom function nodes receive this type. | `core/ShaderLibrary/Texture.hlsl:86` |
| `UnityTexture3D` | 구조체 | Shader Graph's 3D texture with its sampler and HDR decode values; custom function nodes receive this type. | `core/ShaderLibrary/Texture.hlsl:154` |
| `UnityTextureCube` | 구조체 | Shader Graph's cubemap with its sampler and HDR decode values; custom function nodes receive this type. | `core/ShaderLibrary/Texture.hlsl:118` |
| `UnityViewToClipPos` | 함수 | Transforms a view-space position to clip space. | `<BUILTIN>/UnityCG.cginc:143` |
| `UnityWorldSpaceLightDir` | 함수 | Returns the direction from a world-space position to the current light, not normalized. For a directional light it is the light's direction. | `<BUILTIN>/UnityCG.cginc:188` |
| `UnityWorldToClipPos` | 함수 | Transforms a world-space position to clip space. | `<BUILTIN>/UnityCG.cginc:137` |
| `UnityWorldToObjectDir` | 함수 | Transforms a direction from world to object space and normalizes it. | `<BUILTIN>/UnityCG.cginc:171` |
| `UnityWorldToViewPos` | 함수 | Transforms a world-space position to view space. | `<BUILTIN>/UnityCG.cginc:159` |
| `Unpack888ToFloat2` | 함수 | Unpacks two 12-bit floats from an RGB8 color; the inverse of PackFloat2To888. | `core/ShaderLibrary/Packing.hlsl:555` |
| `Unpack888UIntToFloat2` | 함수 | Unpacks two 12-bit floats from three 8-bit integers. | `core/ShaderLibrary/Packing.hlsl:544` |
| `UnpackByte` | 함수 | Unpacks a 0-1 value into an integer from 0 to 255. | `core/ShaderLibrary/Packing.hlsl:364` |
| `UnpackFloatInt` | 함수 | Splits a value that PackFloatInt packed into its integer and its float. | `core/ShaderLibrary/Packing.hlsl:431` |
| `UnpackHeightmap` | 함수 | Returns a terrain height from a heightmap sample, joining two 8-bit channels where 16-bit textures are not guaranteed. | `<BUILTIN>/UnityCG.cginc:1233` 외 1 |
| `UnpackInt` | 함수 | Unpacks a 0-1 value into an integer of the given number of bits. | `core/ShaderLibrary/Packing.hlsl:351` |
| `UnpackNormalAG` | 함수 | Unpacks a tangent-space normal stored in the alpha and green channels, rebuilds z and scales xy. | `core/ShaderLibrary/Packing.hlsl:181` |
| `UnpackNormalDXT5nm` | 함수 | Unpacks a tangent-space normal stored in the w and y channels (DXT5nm) and rebuilds z. | `<BUILTIN>/UnityCG.cginc:668` |
| `UnpackNormalOctQuadEncode` | 함수 | Turns two octahedral coordinates from -1 to 1 back into a unit normal. | `core/ShaderLibrary/Packing.hlsl:71` |
| `UnpackNormalRGB` | 함수 | Unpacks a tangent-space normal stored in rgb and scales its xy. Used where normal maps are not stored as DXT5nm. | `core/ShaderLibrary/Packing.hlsl:168` |
| `UnpackNormalRGBNoScale` | 함수 | Unpacks a tangent-space normal stored in rgb. | `core/ShaderLibrary/Packing.hlsl:176` |
| `UnpackNormalScale` | 함수 | Unpacks a normal map sample with a bump scale, whatever format the platform uses. The usual choice for normal maps. | `core/ShaderLibrary/Packing.hlsl:220` |
| `UnpackNormalWSFromTexture` | 함수 | Turns a sample of the camera normals texture back into a world-space normal. | `universal/ShaderLibrary/PackNormalsTexture.hlsl:33` |
| `UnpackNormalWithScale` | 함수 | Unpacks a tangent-space normal and scales its xy by the bump scale. z is rebuilt afterwards. | `<BUILTIN>/UnityCG.cginc:699` |
| `UnpackShort` | 함수 | Unpacks a 0-1 value into an integer from 0 to 65535. | `core/ShaderLibrary/Packing.hlsl:376` |
| `UnpackUIntToFloat` | 함수 | Reads a 0-1 float from some bits of an unsigned integer, at an offset. | `core/ShaderLibrary/Packing.hlsl:486` |
| `UseAlphaModulate` | 함수 | Returns whether the material uses the Multiply blending mode (_ALPHAMODULATE_ON). | `universal/Shaders/Utils/AlphaBlend.hlsl:51` |
| `UseAlphaPremultiply` | 함수 | Returns whether the material multiplies its color by alpha (_ALPHAPREMULTIPLY_ON). | `universal/Shaders/Utils/AlphaBlend.hlsl:39` |
| `UseClearCoat` | 함수 | Returns whether the material has a clear coat (_CLEARCOAT). | `universal/Shaders/Utils/ClearCoat.hlsl:39` |
| `UseClearCoatMap` | 함수 | Returns whether the material has a clear coat texture (_CLEARCOATMAP). | `universal/Shaders/Utils/ClearCoat.hlsl:51` |
| `UseDetailMap` | 함수 | Returns whether the material uses detail maps, in either form. | `universal/Shaders/Utils/DetailMap.hlsl:70` |
| `UseEmission` | 함수 | Returns whether the material has emission (_EMISSION). | `universal/Shaders/Utils/Emission.hlsl:26` |
| `UseEnvironmentReflections` | 함수 | Returns whether the material shows reflections of its environment. | `universal/Shaders/Utils/EnvironmentReflections.hlsl:26` |
| `UseGlossinessFromBaseAlpha` | 함수 | Returns whether Simple Lit takes smoothness from the base map's alpha. | `universal/Shaders/Utils/SpecGloss.hlsl:78` |
| `UseMetallicSpecGlossMap` | 함수 | Returns whether the material has a metallic or specular texture (_METALLICSPECGLOSSMAP). | `universal/Shaders/Utils/MetallicSpecGloss.hlsl:66` |
| `UseNormalMap` | 함수 | Returns whether the material has a normal map (_NORMALMAP). | `universal/Shaders/Utils/NormalMap.hlsl:23` |
| `UseSmoothnessTextureAlbedoChannelA` | 함수 | Returns whether smoothness comes from the base map's alpha. | `universal/Shaders/Utils/MetallicSpecGloss.hlsl:78` |
| `UseSpecularHighlights` | 함수 | Returns whether the material shows specular highlights. | `universal/Shaders/Utils/SpecularHighlights.hlsl:29` |
| `V2F_SHADOW_CASTER` | 매크로 | Declares everything a Built-in ShadowCaster pass outputs from its vertex shader, including the clip-space position. | `<BUILTIN>/UnityCG.cginc:984` |
| `V2F_SHADOW_CASTER_NOPOS_IS_EMPTY` | 매크로 | Defined when V2F_SHADOW_CASTER_NOPOS declares nothing, so that code can avoid an empty struct. | `<BUILTIN>/UnityCG.cginc:972` |
| `VT_GLOBAL_MIP_BIAS_MULTIPLIER` | 매크로 | Factor for the global mip bias in virtual texturing code; URP takes it from _GlobalMipBias. | `universal/ShaderLibrary/Core.hlsl:259` |
| `V_SmithJointGGXApprox` | 함수 | Cheaper joint Smith visibility term for GGX, with a linear approximation instead of square roots. | `core/ShaderLibrary/BSDF.hlsl:290` 외 1 |
| `VarianceToRoughness` | 함수 | Converts a variance back to roughness; the inverse of RoughnessToVariance. | `core/ShaderLibrary/CommonMaterial.hlsl:169` |
| `VertexLight` | 함수 | Combines the main texture with the diffuse and specular vertex light of a v2f_vertex_lit input. | `<BUILTIN>/UnityCG.cginc:455` |
| `VerticalGaussianBlur` | 함수 | Fragment shader of the vertical Gaussian blur of ambient occlusion; also inverts the result. | `universal/ShaderLibrary/SSAO.hlsl:583` |
| `WaveActiveAllTrue` | 매크로 | Wave intrinsic: true when the condition holds in every active lane. Core turns it into a compile error where wave operations are not supported. | `core/ShaderLibrary/Common.hlsl:420` |
| `WaveActiveAnyTrue` | 매크로 | Wave intrinsic: true when the condition holds in at least one active lane. Core turns it into a compile error where wave operations are not supported. | `core/ShaderLibrary/Common.hlsl:421` |
| `WaveActiveBallot` | 매크로 | Wave intrinsic: a bit mask of the active lanes in which the condition holds. Core turns it into a compile error where wave operations are not supported. | `core/ShaderLibrary/Common.hlsl:427` |
| `WaveActiveBitAnd` | 매크로 | Wave intrinsic: bitwise AND of a value over all active lanes. Core turns it into a compile error where wave operations are not supported. | `core/ShaderLibrary/Common.hlsl:429` |
| `WaveActiveBitOr` | 매크로 | Wave intrinsic: bitwise OR of a value over all active lanes. Core turns it into a compile error where wave operations are not supported. | `core/ShaderLibrary/Common.hlsl:430` |
| `WaveActiveMax` | 매크로 | Wave intrinsic: largest value over all active lanes. Core turns it into a compile error where wave operations are not supported. | `core/ShaderLibrary/Common.hlsl:426` |
| `WaveActiveMin` | 매크로 | Wave intrinsic: smallest value over all active lanes. Core turns it into a compile error where wave operations are not supported. | `core/ShaderLibrary/Common.hlsl:425` |
| `WaveActiveSum` | 매크로 | Wave intrinsic: sum of a value over all active lanes. Core turns it into a compile error where wave operations are not supported. | `core/ShaderLibrary/Common.hlsl:428` |
| `WaveGetLaneCount` | 매크로 | Wave intrinsic: number of lanes in a wave on this GPU. Core turns it into a compile error where wave operations are not supported. | `core/ShaderLibrary/Common.hlsl:431` |
| `WaveGetLaneIndex` | 매크로 | Wave intrinsic: index of the current lane in its wave. Core turns it into a compile error where wave operations are not supported. | `core/ShaderLibrary/Common.hlsl:422` |
| `WaveIsFirstLane` | 매크로 | Wave intrinsic: true only in the active lane with the lowest index. Core turns it into a compile error where wave operations are not supported. | `core/ShaderLibrary/Common.hlsl:423` |
| `WaveIsHelperLane` | 매크로 | Wave intrinsic: true in a pixel shader lane that runs only to provide derivatives. Core turns it into a compile error where wave operations are not supported. | `core/ShaderLibrary/Common.hlsl:432` |
| `XYZ_2_REC709_MAT` | 전역 변수 | Matrix from CIE XYZ to linear Rec. 709 (sRGB primaries). | `core/ShaderLibrary/ACES.hlsl:118` |
| `XYZtoxy` | 함수 | Returns the CIE xy chromaticity of a CIE XYZ color; the luminance is dropped. | `core/ShaderLibrary/Color.hlsl:393` |
| `_AdditionalLightsAttenuation` | 전역 변수 | Attenuation values of additional lights: x and y for distance, z and w for the spot angle. | `universal/ShaderLibrary/Input.hlsl:144` |
| `_AdditionalLightsColor` | 전역 변수 | Colors of additional lights multiplied by their intensity. In Forward+ alpha marks subtractive mixed lights. | `universal/ShaderLibrary/Input.hlsl:143` |
| `_AdditionalLightsCount` | 전역 변수 | Most additional lights per object, set in the URP asset (x). | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:101` |
| `_AdditionalLightsLayerMasks` | 전역 변수 | Rendering layers that each additional light affects, stored as the bits of a float. | `universal/ShaderLibrary/Input.hlsl:153` |
| `_AdditionalLightsOcclusionProbes` | 전역 변수 | Selects the shadow mask channel that holds each additional light's baked shadow. | `universal/ShaderLibrary/Input.hlsl:146` |
| `_AdditionalLightsPosition` | 전역 변수 | World-space positions of additional lights; for directional lights xyz is the direction and w is 0. Prefer GetAdditionalLight. | `universal/ShaderLibrary/Input.hlsl:141` |
| `_AdditionalLightsShadowmapTexture` | 전역 변수 | Shadow atlas of the additional lights. | `universal/ShaderLibrary/Shadows.hlsl:238` |
| `_AdditionalLightsSpotDir` | 전역 변수 | World-space directions of additional spot lights. | `universal/ShaderLibrary/Input.hlsl:145` |
| `_AdditionalLightsWorldToShadow` | 전역 변수 | World-to-shadow-atlas matrices of the additional lights, one per shadow slice. | `universal/ShaderLibrary/Shadows.hlsl:254` |
| `_AdditionalShadowFadeParams` | 전역 변수 | Scale and offset for fading the shadows of additional lights with distance (x and y). | `universal/ShaderLibrary/Shadows.hlsl:242` |
| `_AdditionalShadowOffset0` | 전역 변수 | First two sample offsets for low-quality soft shadows of additional lights. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:116` |
| `_AdditionalShadowOffset1` | 전역 변수 | Last two sample offsets for low-quality soft shadows of additional lights. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:117` |
| `_AdditionalShadowParams` | 전역 변수 | Shadow settings of each additional light: x strength, y soft shadow quality, z 1 for a point light, w its first slice or -1 for no shadow. | `universal/ShaderLibrary/Shadows.hlsl:255` |
| `_AdditionalShadowmapSize` | 전역 변수 | Texel size of the additional lights' shadow atlas: 1/width, 1/height, width and height. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:118` |
| `_AgxParams` | 전역 변수 | Settings of AgX tonemapping: contrast, mid grey, toe and slope. | `universal/Runtime/RendererFeatures/OnTileUberPost.shader:43` 외 2 |
| `_AlphaToMaskAvailable` | 전역 변수 | 1 when this draw could use alpha-to-coverage, 0 otherwise. AlphaClip uses it to pick between coverage and discard. | `universal/ShaderLibrary/Input.hlsl:104` |
| `_AmbientOcclusionParam` | 전역 변수 | Settings of screen-space ambient occlusion: x tells whether it is on, w how much it darkens direct light. | `universal/ShaderLibrary/Input.hlsl:109` |
| `_BaseMap` | 전역 변수 | Base color texture of URP materials; its alpha can hold opacity or smoothness. | `universal/ShaderLibrary/SurfaceInput.deprecated.hlsl:9` 외 7 |
| `_BaseMap_TexelSize` | 전역 변수 | Texel size of the base map: 1/width, 1/height, width and height. | `universal/Shaders/BakedLitInput.hlsl:19` 외 6 |
| `_Blend` | 전역 변수·매크로 | Blending mode of a transparent URP material: Alpha, Premultiply, Additive or Multiply. | `universal/Shaders/BakedLitInput.hlsl:24` 외 8 |
| `_BlitCubeTexture` | 전역 변수 | Source cubemap of a blit from a cubemap. | `core/Runtime/Utilities/Blit.hlsl:16` |
| `_BlitMipLevel` | 전역 변수 | Mip level of the source texture that a blit reads. | `core/Runtime/Utilities/Blit.hlsl:21` 외 1 |
| `_BlitPaddingSize` | 전역 변수 | Width in pixels of the border that a padded blit adds. | `core/Runtime/Utilities/Blit.hlsl:23` |
| `_BlitScaleBias` | 전역 변수 | Scale (xy) and offset (zw) for the UV of a blit's source texture. | `core/Runtime/Utilities/Blit.hlsl:18` 외 1 |
| `_BlitScaleBiasRt` | 전역 변수 | Scale (xy) and offset (zw) for the area of the target that a quad blit covers. | `core/Runtime/Utilities/Blit.hlsl:19` |
| `_BlitTexture` | 전역 변수 | Source texture of a blit, bound by the Blitter API. Sample it in fullscreen shaders with SAMPLE_TEXTURE2D_X. | `core/Runtime/Utilities/Blit.hlsl:14` 외 1 |
| `_BlitTextureSize` | 전역 변수 | Size in pixels of the texture that a padded blit copies. | `core/Runtime/Utilities/Blit.hlsl:22` |
| `_BlitTexture_TexelSize` | 전역 변수 | Texel size of _BlitTexture: 1/width, 1/height, width and height. | `core/Runtime/Utilities/Blit.hlsl:20` |
| `_Bloom_Params` | 전역 변수 | Bloom settings in UberPost: x is the intensity and yzw the tint. | `universal/Shaders/PostProcessing/UberPost.shader:58` |
| `_Bloom_Texture` | 전역 변수 | Finished bloom, added to the image in UberPost. | `universal/Shaders/PostProcessing/UberPost.shader:47` |
| `_BlueNoiseTexture` | 전역 변수 | Blue noise texture that spreads sample patterns evenly, so that noise is easier to blur away. | `universal/ShaderLibrary/SSAO.hlsl:20` 외 1 |
| `_BlueNoise_Texture` | 전역 변수 | Blue noise texture used for dithering in post-processing. | `universal/Runtime/RendererFeatures/OnTileUberPost.shader:26` 외 2 |
| `_BokehConstants` | 전역 변수 | Constants of bokeh depth of field that depend on the resolution. | `universal/Shaders/PostProcessing/BokehDepthOfField.shader:25` |
| `_BokehKernel` | 전역 변수 | Sample positions of the bokeh shape, computed in C# from the aperture blades. | `universal/Shaders/PostProcessing/BokehDepthOfField.shader:24` |
| `_BumpMap` | 전역 변수 | Normal map of a material. Unpack its samples with UnpackNormalScale or UnpackNormal. | `<BUILTIN>/TextCoreProperties.cginc:21` 외 13 |
| `_CLEARCOATMAP` | 매크로 | Shader keyword that is on when the clear coat uses a texture for its mask and smoothness. | `universal/ShaderLibrary/BRDF.deprecated.hlsl:50` 외 2 |
| `_CLUSTER_LIGHT_LOOP` | 매크로 | Keyword of Forward+ and Deferred+: lights are found through screen tiles and depth bins instead of a list per object. | `universal/Shaders/Utils/ClusterDeferred.shader:55` |
| `_CameraDepthTexture` | 전역 변수 | Depth of the scene as the camera sees it. In URP read it with SampleSceneDepth, and turn on Depth Texture in the URP asset. | `<BUILTIN>/UnityDeferredLibrary.cginc:38` 외 6 |
| `_CameraDepthTexture_TexelSize` | 전역 변수 | Texel size of the camera depth texture: 1/width, 1/height, width and height. | `universal/ShaderLibrary/DeclareDepthTexture.hlsl:7` |
| `_CameraNormalsTexture` | 전역 변수 | World-space normals of the scene, written by the DepthNormals pass. Read it with SampleSceneNormals. | `universal/ShaderLibrary/DeclareNormalsTexture.hlsl:7` |
| `_CameraNormalsTexture_TexelSize` | 전역 변수 | Texel size of the camera normals texture: 1/width, 1/height, width and height. | `universal/ShaderLibrary/DeclareNormalsTexture.hlsl:8` |
| `_CameraOpaqueTexture` | 전역 변수 | Copy of the scene color after opaque objects, for refraction and similar effects. Turn on Opaque Texture in the URP asset. | `universal/ShaderLibrary/DeclareOpaqueTexture.hlsl:6` |
| `_CameraOpaqueTexture_TexelSize` | 전역 변수 | Texel size of the camera opaque texture: 1/width, 1/height, width and height. | `universal/ShaderLibrary/DeclareOpaqueTexture.hlsl:8` |
| `_CameraViewProjections` | 전역 변수 | View-projection matrix of each eye, for projecting samples in screen-space effects. | `universal/ShaderLibrary/ComputeScreenSpaceReflection.hlsl:28` 외 1 |
| `_CameraViewTopLeftCorner` | 전역 변수 | Vector from the camera to the top left of the view, per eye, for rebuilding positions from depth. | `universal/ShaderLibrary/SSAO.hlsl:49` |
| `_CameraViewXExtent` | 전역 변수 | Vector across the width of the view, per eye, for rebuilding positions from depth. | `universal/ShaderLibrary/SSAO.hlsl:52` |
| `_CameraViewYExtent` | 전역 변수 | Vector across the height of the view, per eye, for rebuilding positions from depth. | `universal/ShaderLibrary/SSAO.hlsl:53` |
| `_CameraViewZExtent` | 전역 변수 | Vector along the depth of the view, per eye, for rebuilding positions from depth with an orthographic camera. | `universal/ShaderLibrary/SSAO.hlsl:54` |
| `_CascadeShadowSplitSphereRadii` | 전역 변수 | Squared radii of the four cascade spheres, used to pick the shadow cascade of a position. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:111` |
| `_CascadeShadowSplitSpheres0` | 전역 변수 | Culling sphere of shadow cascade 0, with its center in xyz. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:107` |
| `_CascadeShadowSplitSpheres1` | 전역 변수 | Culling sphere of shadow cascade 1, with its center in xyz. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:108` |
| `_CascadeShadowSplitSpheres2` | 전역 변수 | Culling sphere of shadow cascade 2, with its center in xyz. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:109` |
| `_CascadeShadowSplitSpheres3` | 전역 변수 | Culling sphere of shadow cascade 3, with its center in xyz. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:110` |
| `_Chroma_Params` | 전역 변수 | Strength of chromatic aberration. | `universal/Shaders/PostProcessing/UberPost.shader:63` |
| `_ClearCoatMap` | 전역 변수 | Clear coat texture: red is the mask and green the smoothness. | `universal/Shaders/LitInput.hlsl:139` |
| `_ClearCoatMask` | 전역 변수·매크로 | Strength of the clear coat layer, from 0 to 1. | `universal/Shaders/LitInput.hlsl:36` 외 1 |
| `_ClearCoatSmoothness` | 전역 변수·매크로 | Smoothness of the clear coat layer. | `universal/Shaders/LitInput.hlsl:37` 외 1 |
| `_CoCParams` | 전역 변수 | Focus settings of depth of field, from which the circle of confusion is computed. | `universal/Shaders/PostProcessing/BokehDepthOfField.shader:23` 외 1 |
| `_Color` | 전역 변수 | Tint of a material: the default for material.color in older shaders. URP Lit uses _BaseColor. | `<BUILTIN>/SpeedTree8Common.cginc:30` 외 15 |
| `_DIRECTIONAL` | 매크로 | Defined in the deferred lighting passes for directional lights. | `universal/Shaders/Utils/StencilDeferred.shader:256` |
| `_DISTORTION_ON` | 매크로 | Keyword of particle shaders that offsets the scene color behind the particle with the normal map. | `<BUILTIN>/UnityStandardParticles.cginc:9` |
| `_DebugLightingMode` | 전역 변수 | Lighting mode chosen in the Rendering Debugger; one of the DEBUGLIGHTINGMODE values. | `universal/ShaderLibrary/Debug/DebuggingCommon.hlsl:30` |
| `_DepthMipChain` | 전역 변수 | Depth pyramid texture that holds all its mip levels side by side. | `universal/Runtime/MipGen/Shaders/DepthPyramid.compute:12` |
| `_DetailAlbedoMap` | 전역 변수 | Repeating texture that adds fine color detail; mid grey leaves the base color unchanged. | `<BUILTIN>/UnityStandardInput.cginc:26` 외 1 |
| `_DetailAlbedoMapScale` | 전역 변수·매크로 | Strength of the detail albedo map. | `universal/Shaders/LitInput.hlsl:38` 외 1 |
| `_DetailAlbedoMap_ST` | 전역 변수 | Tiling (xy) and offset (zw) of the detail albedo map. | `<BUILTIN>/UnityStandardInput.cginc:27` 외 1 |
| `_DetailMask` | 전역 변수 | Texture whose alpha says where the detail maps show. | `<BUILTIN>/UnityStandardInput.cginc:32` 외 1 |
| `_DetailNormalMap` | 전역 변수 | Repeating normal map that adds fine surface detail. | `<BUILTIN>/UnityStandardInput.cginc:33` 외 1 |
| `_DetailNormalMapScale` | 전역 변수·매크로 | Strength of the detail normal map. | `<BUILTIN>/UnityStandardInput.cginc:34` 외 2 |
| `_Distortion_Params1` | 전역 변수 | Lens distortion settings: xy is the center and zw the strength per axis. | `universal/Shaders/PostProcessing/UberPost.shader:61` |
| `_Distortion_Params2` | 전역 변수 | Lens distortion settings: angle, sigma, scale and intensity. | `universal/Shaders/PostProcessing/UberPost.shader:62` |
| `_Dithering_Params` | 전역 변수 | Scale and offset for the UV of the dithering noise. | `universal/Runtime/RendererFeatures/OnTileUberPost.shader:41` 외 2 |
| `_DofTexture` | 전역 변수 | Blurred result of bokeh depth of field, before it is combined with the sharp image. | `universal/Shaders/PostProcessing/BokehDepthOfField.shader:18` |
| `_DownSampleScaleFactor` | 전역 변수 | Scale between the full-size and the downsampled image in depth of field. | `universal/Shaders/PostProcessing/BokehDepthOfField.shader:22` 외 1 |
| `_EMISSION` | 매크로 | Material keyword that turns on emission. | `universal/ShaderLibrary/SurfaceInputFunctions.deprecated.hlsl:46` 외 3 |
| `_EmissionMap` | 전역 변수 | Texture with the color that a surface emits. | `<BUILTIN>/UnityStandardInput.cginc:50` 외 7 |
| `_EnableProbeVolumes` | 전역 변수 | Whether Adaptive Probe Volumes are on for the camera; not 0 when they are. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:123` |
| `_FOG` | 매크로 | Defined in the deferred pass that applies fog. | `universal/Shaders/Utils/ClusterDeferred.shader:176` 외 1 |
| `_FPParams0` | 전역 변수 | Forward+ settings, first vector. Read them through the URP_FP macros. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:91` |
| `_FPParams1` | 전역 변수 | Forward+ settings, second vector. Read them through the URP_FP macros. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:92` |
| `_FPParams2` | 전역 변수 | Forward+ settings, third vector. Read them through the URP_FP macros. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:93` |
| `_FullCoCTexture` | 전역 변수 | Full-resolution circle of confusion: how out of focus each pixel is. | `universal/Shaders/PostProcessing/BokehDepthOfField.shader:19` 외 1 |
| `_GAMMA_20` | 매크로 | Keyword: the color is stored in gamma 2.0 between post-processing passes, for better precision in dark areas. | `universal/Shaders/PostProcessing/ScalingSetup.shader:9` |
| `_GlobalMipBias` | 전역 변수 | Global mip bias for textures when upscaling: x is the bias and y is 2 to the power of it. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:64` |
| `_GlossyEnvironmentColor` | 전역 변수 | Ambient color used for reflections when environment reflections are turned off on a material. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:73` |
| `_GlossyEnvironmentCubeMap` | 전역 변수 | Sky reflection cubemap, used where no reflection probe covers the surface. | `universal/ShaderLibrary/Input.hlsl:98` |
| `_GlossyEnvironmentCubeMap_HDR` | 전역 변수 | Decode values for the sky reflection cubemap. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:75` |
| `_Grain_Params` | 전역 변수 | Film grain settings: x is the intensity and y the response. | `universal/Runtime/RendererFeatures/OnTileUberPost.shader:39` 외 2 |
| `_Grain_Texture` | 전역 변수 | Film grain texture of the Film Grain effect. | `universal/Runtime/RendererFeatures/OnTileUberPost.shader:27` 외 2 |
| `_Grain_TilingParams` | 전역 변수 | Scale and offset for the UV of the film grain texture. | `universal/Runtime/RendererFeatures/OnTileUberPost.shader:40` 외 2 |
| `_HDROutputLuminanceParams` | 전역 변수 | Brightness settings of the HDR display: x is the least nits, y the most nits, z the paper white and w its inverse. | `universal/Runtime/RendererFeatures/OnTileUberPost.shader:42` 외 6 |
| `_InternalLut` | 전역 변수 | Color grading LUT that URP bakes each frame from the Volume settings. | `universal/Runtime/RendererFeatures/OnTileUberPost.shader:23` 외 1 |
| `_InvViewProjMatrix` | 전역 변수 | Clip-to-world matrix of the camera. | `universal/ShaderLibrary/UnityInput.hlsl:274` |
| `_LIGHT_LAYERS` | 매크로 | Keyword that makes lights affect only objects on matching rendering layers. Turn on Use Rendering Layers in the URP asset. | `universal/ShaderLibrary/Lighting.hlsl:19` |
| `_LIT` | 매크로 | Defined in the deferred lighting passes that shade Lit materials. | `universal/Shaders/Utils/ClusterDeferred.shader:56` 외 1 |
| `_LensDirt_Intensity` | 전역 변수 | Strength of the lens dirt texture. | `universal/Shaders/PostProcessing/UberPost.shader:60` |
| `_LensDirt_Params` | 전역 변수 | Scale and offset for the UV of the lens dirt texture. | `universal/Shaders/PostProcessing/UberPost.shader:59` |
| `_LensDirt_Texture` | 전역 변수 | Lens dirt texture that brightens where bloom is strong. | `universal/Shaders/PostProcessing/UberPost.shader:48` |
| `_LightColor0` | 전역 변수 | Color of the current light in the Built-in pipeline, already multiplied by its intensity. | `<BUILTIN>/UnityLightingCommon.cginc:4` |
| `_LightDirection` | 전역 변수 | Direction toward the directional light whose shadow map is being rendered. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:18` 외 6 |
| `_LightPosition` | 전역 변수 | World position of the spot or point light whose shadow map is being rendered. | `universal/Shaders/Nature/SpeedTree7CommonInput.hlsl:53` 외 4 |
| `_LightShadowData` | 전역 변수 | Shadow settings of the current light in the Built-in pipeline; x holds the shadow strength. | `<BUILTIN>/UnityShaderVariables.cginc:158` |
| `_Lut_Params` | 전역 변수 | Size values of the color grading LUT; in UberPost, w holds the post exposure. | `universal/Runtime/RendererFeatures/OnTileUberPost.shader:29` 외 3 |
| `_MainLightColor` | 전역 변수 | Color of URP's main light multiplied by its intensity. Prefer GetMainLight. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:86` |
| `_MainLightLayerMask` | 전역 변수 | Rendering layers that the main light affects. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:126` |
| `_MainLightOcclusionProbes` | 전역 변수 | Selects the shadow mask channel that holds the main light's baked shadow. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:87` |
| `_MainLightPosition` | 전역 변수 | Direction toward URP's main light in world space. Prefer GetMainLight. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:80` |
| `_MainLightShadowData` | 매크로 | Old name of _MainLightShadowParams. | `universal/ShaderLibrary/Shadows.hlsl:799` |
| `_MainLightShadowOffset0` | 전역 변수 | First two sample offsets for low-quality soft shadows of the main light. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:112` |
| `_MainLightShadowOffset1` | 전역 변수 | Last two sample offsets for low-quality soft shadows of the main light. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:113` |
| `_MainLightShadowParams` | 전역 변수 | Shadow settings of the main light: x is the strength, y the soft shadow quality, z and w the fade with distance. | `universal/ShaderLibrary/Shadows.hlsl:241` |
| `_MainLightShadowmapSize` | 전역 변수 | Texel size of the main light's shadow map: 1/width, 1/height, width and height. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:114` |
| `_MainLightShadowmapTexture` | 전역 변수 | Shadow map of the main light, with all its cascades. | `universal/ShaderLibrary/Shadows.hlsl:237` |
| `_MainLightWorldToShadow` | 전역 변수 | World-to-shadow-map matrices of the main light, one per cascade. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:106` |
| `_MainTex` | 전역 변수 | Main texture of a material: the default for material.mainTexture, sprites and older shaders. URP Lit uses _BaseMap. | `<BUILTIN>/SpeedTree8Common.cginc:29` 외 21 |
| `_MetallicGlossMap` | 전역 변수 | Metallic texture: red is metallic and alpha is smoothness. | `<BUILTIN>/UnityStandardInput.cginc:37` 외 4 |
| `_MotionVectorTexture` | 전역 변수 | Per-pixel motion since the last frame, in screen UV. | `core/Runtime/Upscaling/AlphaUpscale.compute:27` 외 3 |
| `_OcclusionMap` | 전역 변수 | Occlusion texture; the green channel says how much indirect light reaches the surface. | `<BUILTIN>/UnityStandardInput.cginc:42` 외 1 |
| `_OcclusionStrength` | 전역 변수·매크로 | Strength of the occlusion map: 0 ignores it, 1 applies it fully. | `<BUILTIN>/UnityStandardInput.cginc:43` 외 2 |
| `_OverlayUITexture` | 전역 변수 | Texture with the screen-space overlay UI, combined with the scene for HDR displays. | `universal/Shaders/Debug/HDRDebugView.shader:20` 외 3 |
| `_Parallax` | 전역 변수·매크로 | Strength of the height map effect. | `<BUILTIN>/UnityStandardInput.cginc:46` 외 2 |
| `_ParallaxMap` | 전역 변수 | Height map for the parallax effect; the green channel holds the height. | `<BUILTIN>/UnityStandardInput.cginc:45` 외 1 |
| `_ProjectionParams` | 전역 변수 | Camera values: x is -1 when the projection is flipped and 1 otherwise, y the near plane, z the far plane and w 1/far. | `<BUILTIN>/UnityShaderVariables.cginc:53` 외 1 |
| `_RECEIVE_SHADOWS_OFF_STATICALLY_ENABLED` | 매크로 | 1 when the compiler already knows that the material receives no shadows, so that shadow code can be left out. | `universal/Shaders/Utils/ReceiveShadows.hlsl:23` |
| `_RenderingLayerMaxInt` | 전역 변수 | Largest rendering layer mask that the rendering layers texture can store. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:122` |
| `_SIMPLELIT` | 매크로 | Defined in the deferred lighting passes that shade Simple Lit materials. | `universal/Shaders/Utils/ClusterDeferred.shader:122` 외 1 |
| `_SPECGLOSSMAP` | 매크로 | Shader keyword that is on when the material has a specular map, which then supplies the specular color and smoothness. | `universal/ShaderLibrary/Lighting.deprecated.hlsl:58` |
| `_SSAOParams` | 전역 변수 | Ambient occlusion settings: x is the intensity, y the radius, z the downsampling and w the distance at which it ends. | `universal/ShaderLibrary/SSAOCommon.hlsl:28` |
| `_SSAO_ONLY` | 매크로 | Defined in the deferred pass that applies only ambient occlusion. | `universal/Shaders/Utils/StencilDeferred.shader:423` |
| `_ScaleBias` | 전역 변수 | Scale and offset for the UV of a source texture in older URP blits. | `universal/ShaderLibrary/UnityInput.hlsl:58` |
| `_ScaleBiasRt` | 전역 변수 | Scale and offset that flip or place the image in the target of older URP blits. | `universal/ShaderLibrary/UnityInput.hlsl:59` |
| `_ScaledScreenParams` | 전역 변수 | Size of the camera target with the render scale applied: width, height, 1 + 1/width and 1 + 1/height. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:47` |
| `_ScreenParams` | 전역 변수 | Size of the camera's render target: x is the width and y the height in pixels, z is 1 + 1/width and w is 1 + 1/height. | `<BUILTIN>/UnityShaderVariables.cginc:59` 외 1 |
| `_ScreenSize` | 전역 변수 | Size of the camera's render target: width, height, 1/width and 1/height. | `core/Runtime/Debug/ProbeVolumeDebugBase.hlsl:17` 외 1 |
| `_ScreenSpaceIrradiance` | 전역 변수 | Texture with screen-space global illumination, which replaces baked indirect light on opaque objects. | `universal/ShaderLibrary/GlobalIllumination.hlsl:22` |
| `_ScreenSpaceOcclusionTexture` | 전역 변수 | Result of URP's ambient occlusion renderer feature, read when objects are lit. | `universal/ShaderLibrary/AmbientOcclusion.hlsl:25` 외 2 |
| `_ScreenSpaceReflectionParam` | 전역 변수 | Settings of screen-space reflections: x tells whether they are on, y the lowest smoothness and z where the fade starts. | `universal/ShaderLibrary/Input.hlsl:115` |
| `_ScreenSpaceShadowmapTexture` | 전역 변수 | Screen-sized texture with the main light's shadows already resolved, written by the Screen Space Shadows renderer feature. | `universal/ShaderLibrary/Shadows.hlsl:235` |
| `_ShadowBias` | 전역 변수 | Bias of the light that is rendering its shadow map: x is the depth bias, y the normal bias and z the light type. | `universal/ShaderLibrary/Shadows.hlsl:264` |
| `_ShadowMapTexture` | 전역 변수 | Built-in shadow map: the screen-space shadow texture for the main directional light, or the light's own shadow map when shadows are read directly from it. | `<BUILTIN>/AutoLight.cginc:40` |
| `_SourceSize` | 전역 변수 | Size of an effect's source texture: width, height, 1/width and 1/height. | `universal/ShaderLibrary/ComputeScreenSpaceReflection.hlsl:34` 외 7 |
| `_SourceTexLowMip` | 전역 변수 | Smaller, blurrier bloom level that is added while going back up the bloom pyramid. | `universal/Shaders/PostProcessing/Bloom.shader:13` |
| `_SourceTexLowMip_TexelSize` | 전역 변수 | Texel size of the smaller bloom level. | `universal/Shaders/PostProcessing/Bloom.shader:14` |
| `_SpecGlossMap` | 전역 변수 | Specular texture: rgb is the specular color and alpha is smoothness. | `<BUILTIN>/UnityStandardInput.cginc:36` 외 4 |
| `_StpConvergence` | 전역 변수 | How far STP's accumulation has converged at each pixel. | `core/Runtime/STP/StpPreTaa.compute:38` 외 1 |
| `_StpDepthMotion` | 전역 변수 | Depth and motion packed into one integer per pixel by STP's setup pass. | `core/Runtime/STP/StpSetup.compute:51` 외 1 |
| `_StpFeedback` | 전역 변수 | Output of STP's anti-aliasing pass that the next frame reads as _StpPriorFeedback. | `core/Runtime/STP/StpTaa.compute:35` |
| `_StpIntermediateColor` | 전역 변수 | Color of the current frame, prepared by STP's setup pass for its anti-aliasing pass. | `core/Runtime/STP/StpSetup.compute:43` 외 1 |
| `_StpIntermediateWeights` | 전역 변수 | Weights from STP's pre-anti-aliasing pass, read by its anti-aliasing pass. | `core/Runtime/STP/StpPreTaa.compute:31` 외 1 |
| `_StpOutput` | 전역 변수 | Final upscaled color that STP writes. | `core/Runtime/STP/StpTaa.compute:36` |
| `_StpPriorFeedback` | 전역 변수 | Feedback color that STP kept from the previous frame. | `core/Runtime/STP/StpSetup.compute:58` 외 1 |
| `_SubtractiveShadowColor` | 전역 변수 | Realtime Shadow Color from the Lighting window; subtractive mixed lighting does not go darker than this. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:74` |
| `_UserLut` | 전역 변수 | LUT texture of the Color Lookup effect. | `universal/Runtime/RendererFeatures/OnTileUberPost.shader:24` 외 1 |
| `_UserLut_Params` | 전역 변수 | Size values and strength of the Color Lookup texture. | `universal/Runtime/RendererFeatures/OnTileUberPost.shader:30` 외 1 |
| `_Vignette_Params1` | 전역 변수 | Vignette settings: xyz is the color and w the roundness. | `universal/Runtime/RendererFeatures/OnTileUberPost.shader:32` 외 1 |
| `_Vignette_Params2` | 전역 변수 | Vignette settings: xy is the center, z the intensity and w the smoothness. | `universal/Runtime/RendererFeatures/OnTileUberPost.shader:33` 외 1 |
| `_WorldSpaceCameraPos` | 전역 변수 | Position of the camera in world space, for the current eye in stereo rendering. | `<BUILTIN>/UnityShaderVariables.cginc:46` 외 2 |
| `_WorldSpaceLightPos0` | 전역 변수 | Current light in the Built-in pipeline: a direction with w = 0 for a directional light, a world-space position with w = 1 for the others. | `<BUILTIN>/UnityShaderVariables.cginc:106` |
| `_ZBufferParams` | 전역 변수 | Values for making depth linear, used by Linear01Depth and LinearEyeDepth. They depend on the near and far planes and on whether depth is reversed. | `<BUILTIN>/UnityShaderVariables.cginc:71` 외 3 |
| `appdata_base` | 구조체 | Built-in vertex input struct with position, normal and one texture coordinate. | `<BUILTIN>/UnityCG.cginc:58` |
| `appdata_full` | 구조체 | Built-in vertex input struct with position, tangent, normal, four texture coordinates and color. | `<BUILTIN>/UnityCG.cginc:73` |
| `appdata_img` | 구조체 | Vertex input struct for image effects: position and one UV. | `<BUILTIN>/UnityCG.cginc:774` |
| `appdata_tan` | 구조체 | Built-in vertex input struct with position, tangent, normal and one texture coordinate. | `<BUILTIN>/UnityCG.cginc:65` |
| `glstate_lightmodel_ambient` | 전역 변수 | Ambient color of the scene. Use UNITY_LIGHTMODEL_AMBIENT in shaders. | `<BUILTIN>/UnityShaderVariables.cginc:209` 외 1 |
| `glstate_matrix_projection` | 전역 변수 | Projection matrix of the camera. Use UNITY_MATRIX_P in shaders. | `<BUILTIN>/UnityShaderVariables.cginc:216` 외 1 |
| `kAgXDefaultParams` | 전역 변수 | Default settings of AgX tonemapping: contrast, mid grey, toe and slope. | `universal/Shaders/PostProcessing/Common.hlsl:101` |
| `kMaterialFlagSpecularHighlightsOff` | 매크로 | G-buffer material flag: the surface shows no specular highlights. | `universal/ShaderLibrary/GBufferCommon.hlsl:12` |
| `kMaterialFlagSubtractiveMixedLighting` | 매크로 | G-buffer material flag: the surface uses subtractive mixed lighting. | `universal/ShaderLibrary/GBufferCommon.hlsl:13` |
| `kSurfaceTypeOpaque` | 전역 변수 | Value of the _Surface material property for opaque materials (0). | `universal/ShaderLibrary/ShaderVariablesFunctions.hlsl:168` |
| `kSurfaceTypeTransparent` | 전역 변수 | Value of the _Surface material property for transparent materials (1). | `universal/ShaderLibrary/ShaderVariablesFunctions.hlsl:169` |
| `k_identity3x3` | 전역 변수 | 3x3 identity matrix. | `core/ShaderLibrary/Common.hlsl:1325` |
| `k_identity4x4` | 전역 변수 | 4x4 identity matrix. | `core/ShaderLibrary/Common.hlsl:1329` |
| `real4x4` | 매크로 | 4x4 matrix of the Core library's real type: half where REAL_IS_HALF is set, float otherwise. | `core/ShaderLibrary/Common.hlsl:190` |
| `s_linear_clamp_sampler` | 전역 변수 | Inline sampler state with bilinear filtering and clamped coordinates. | `core/Runtime/GPUDriven/Culling/OcclusionCullingCommon.hlsl:16` 외 3 |
| `s_point_clamp_sampler` | 전역 변수 | Inline sampler state with point filtering and clamped coordinates. | `core/Runtime/Lighting/ProbeVolume/ProbeVolume.hlsl:50` 외 3 |
| `sampler_BaseMap` | 전역 변수 | Sampler state of the base map; other maps often share it. | `universal/ShaderLibrary/SurfaceInput.deprecated.hlsl:10` 외 7 |
| `sampler_BlitTexture` | 전역 변수 | Sampler state of the blit source texture _BlitTexture. | `universal/ShaderLibrary/ComputeScreenSpaceReflection.hlsl:25` 외 4 |
| `sampler_BumpMap` | 전역 변수 | Sampler state of the normal map. | `universal/ShaderLibrary/SurfaceInput.deprecated.hlsl:13` 외 9 |
| `sampler_CameraDepthTexture` | 매크로 | Deprecated sampler name of the camera depth texture; now the same as sampler_PointClamp. | `universal/ShaderLibrary/DeclareDepthTexture.hlsl:10` |
| `sampler_CameraOpaqueTexture` | 전역 변수 | Sampler state of the camera opaque texture. | `universal/ShaderLibrary/DeclareOpaqueTexture.hlsl:7` |
| `sampler_ClearCoatMap` | 전역 변수 | Sampler state of the clear coat map. | `universal/Shaders/LitInput.hlsl:139` |
| `sampler_DetailAlbedoMap` | 전역 변수 | Sampler state of the detail albedo map. | `universal/Shaders/LitInput.hlsl:135` |
| `sampler_DetailMask` | 전역 변수 | Sampler state of the detail mask. | `universal/Shaders/LitInput.hlsl:134` |
| `sampler_DetailNormalMap` | 전역 변수 | Sampler state of the detail normal map. | `universal/Shaders/LitInput.hlsl:136` |
| `sampler_EmissionMap` | 전역 변수 | Sampler state of the emission map. | `universal/ShaderLibrary/SurfaceInput.deprecated.hlsl:15` 외 5 |
| `sampler_GlossyEnvironmentCubeMap` | 매크로 | Sampler of the sky reflection cubemap; the same as sampler_TrilinearClamp. | `universal/ShaderLibrary/Input.hlsl:99` |
| `sampler_LinearClamp` | 전역 변수 | Shared sampler state with bilinear filtering and clamped coordinates. | `core/ShaderLibrary/GlobalSamplers.hlsl:8` |
| `sampler_LinearClampCompare` | 전역 변수 | Shared comparison sampler with bilinear filtering and clamped coordinates, for shadow maps. | `universal/ShaderLibrary/Shadows.hlsl:239` |
| `sampler_LinearRepeat` | 전역 변수 | Shared sampler state with bilinear filtering and repeating coordinates. | `core/ShaderLibrary/GlobalSamplers.hlsl:11` |
| `sampler_MainTex` | 전역 변수 | Sampler state of _MainTex. | `universal/Shaders/2D/Include/2DCommon.hlsl:5` 외 10 |
| `sampler_MaskTex` | 전역 변수 | Sampler state of the 2D light mask texture. | `universal/Shaders/2D/Include/Lit2DCommon.hlsl:11` |
| `sampler_MetallicGlossMap` | 전역 변수 | Sampler state of the metallic map. | `universal/Shaders/LitInput.hlsl:137` 외 1 |
| `sampler_NormalMap` | 전역 변수 | Sampler state of the normal map texture named _NormalMap. | `universal/Shaders/2D/Include/Lit2DCommon.hlsl:14` 외 3 |
| `sampler_OcclusionMap` | 전역 변수 | Sampler state of the occlusion map. | `universal/Shaders/LitInput.hlsl:133` |
| `sampler_ParallaxMap` | 전역 변수 | Sampler state of the height map. | `universal/Shaders/LitInput.hlsl:132` |
| `sampler_PointClamp` | 전역 변수 | Shared sampler state with point filtering and clamped coordinates. | `core/ShaderLibrary/GlobalSamplers.hlsl:7` |
| `sampler_PointRepeat` | 전역 변수 | Shared sampler state with point filtering and repeating coordinates. | `core/ShaderLibrary/GlobalSamplers.hlsl:10` |
| `sampler_SpecGlossMap` | 전역 변수 | Sampler state of the specular map. | `universal/Shaders/LitInput.hlsl:138` 외 3 |
| `sampler_TrilinearClamp` | 전역 변수 | Shared sampler state with trilinear filtering and clamped coordinates. | `core/ShaderLibrary/GlobalSamplers.hlsl:9` |
| `samplerunity_DynamicLightmap` | 전역 변수·매크로 | Sampler of the realtime lightmap. | `<BUILTIN>/UnityShaderVariables.cginc:250` 외 1 |
| `samplerunity_Lightmap` | 전역 변수·매크로 | Sampler of the baked lightmap. | `<BUILTIN>/UnityShaderVariables.cginc:243` 외 1 |
| `samplerunity_Lightmaps` | 매크로 | Sampler of the lightmap texture array. | `universal/ShaderLibrary/UnityInput.hlsl:235` |
| `samplerunity_ShadowMask` | 전역 변수·매크로 | Sampler of the shadow mask. | `<BUILTIN>/UnityShaderVariables.cginc:247` 외 1 |
| `samplerunity_ShadowMasks` | 매크로 | Sampler of the shadow mask texture array. | `universal/ShaderLibrary/UnityInput.hlsl:252` |
| `samplerunity_SpecCube0` | 전역 변수·매크로 | Sampler of the first reflection probe's cubemap. | `<BUILTIN>/UnityShaderVariables.cginc:263` 외 1 |
| `samplerunity_SpecCube1` | 매크로 | Sampler of the second reflection probe's cubemap. | `universal/ShaderLibrary/UnityInput.hlsl:229` |
| `tetraBasisArray` | 전역 변수 | Local frames of the four bases of the tetrahedral normal encoding. | `core/ShaderLibrary/Packing.hlsl:119` |
| `tetraBasisNormal` | 전역 변수 | Four normals of a tetrahedron, the bases of the tetrahedral normal encoding. | `core/ShaderLibrary/Packing.hlsl:110` |
| `unitySampleShadow` | 함수 | Built-in function that reads the shadow of a pixel from _ShadowMapTexture; its argument and method depend on the shadow keywords. | `<BUILTIN>/AutoLight.cginc:43` |
| `unityShadowCoord4` | 매크로 | Type of a four-component shadow coordinate in the Built-in pipeline (float4). | `<BUILTIN>/UnityShadowLibrary.cginc:12` |
| `unity_CameraToWorld` | 전역 변수 | Camera-to-world matrix that uses Unity's convention of +z forward, unlike UNITY_MATRIX_I_V. | `<BUILTIN>/UnityShaderVariables.cginc:95` 외 1 |
| `unity_CameraWorldClipPlanes` | 전역 변수 | The six planes of the camera's view in world space: left, right, bottom, top, near and far. | `<BUILTIN>/UnityShaderVariables.cginc:86` 외 1 |
| `unity_ColorSpaceDielectricSpec` | 매크로 | Default reflectance of non-metals in the project's color space (0.04 in linear); alpha is one minus it. | `<BUILTIN>/UnityCG.cginc:34` |
| `unity_ColorSpaceDouble` | 매크로 | Factor that acts as "multiply by 2" in the project's color space: about 4.59 in linear, 2 in gamma. Used for detail textures. | `<BUILTIN>/UnityCG.cginc:33` |
| `unity_ColorSpaceGrey` | 매크로 | Mid grey in the project's color space: 0.214 in linear, 0.5 in gamma. | `<BUILTIN>/UnityCG.cginc:32` |
| `unity_ColorSpaceLuminance` | 매크로 | Weights for the luminance of a color in the project's color space. Kept for old shaders. | `<BUILTIN>/UnityCG.cginc:35` |
| `unity_DynamicDirectionality` | 전역 변수 | Main light direction of each realtime lightmap texel. | `<BUILTIN>/UnityShaderVariables.cginc:251` 외 1 |
| `unity_DynamicLightmap` | 전역 변수 | Realtime (Enlighten) lightmap of the object. | `<BUILTIN>/UnityShaderVariables.cginc:250` 외 1 |
| `unity_DynamicLightmap_HDR` | 전역 변수 | Decode instructions of the realtime (Enlighten) lightmap: x is the scale and y the exponent. | `<BUILTIN>/UnityCG.cginc:569` |
| `unity_FogColor` | 전역 변수 | Fog color from the Lighting window. | `<BUILTIN>/UnityShaderVariables.cginc:230` 외 1 |
| `unity_FogParams` | 전역 변수 | Fog settings from the Lighting window: x for exponential squared, y for exponential, z and w for linear fog. | `<BUILTIN>/UnityShaderVariables.cginc:235` 외 1 |
| `unity_LightAtten` | 전역 변수 | Attenuation of up to 8 vertex lights: x and y are spot angle terms, z is the quadratic attenuation and w the squared range. | `<BUILTIN>/UnityShaderVariables.cginc:127` |
| `unity_LightColor` | 전역 변수 | Colors of up to 8 vertex lights in the Built-in pipeline. | `<BUILTIN>/UnityShaderVariables.cginc:119` |
| `unity_LightData` | 전역 변수·매크로 | Per-object light data in URP; y holds the number of additional lights and z whether the main light affects the object. | `universal/ShaderLibrary/UnityInput.hlsl:92` 외 1 |
| `unity_LightPosition` | 전역 변수 | View-space positions of up to 8 vertex lights in the Built-in pipeline; w is 0 for a directional light. | `<BUILTIN>/UnityShaderVariables.cginc:122` |
| `unity_LightProbeUsage` | 매크로·전역 변수 | Not 0 when the renderer uses light probes. | `core/ShaderLibrary/UnityInstancing.hlsl:376` 외 2 |
| `unity_LightShadowBias` | 전역 변수 | Shadow bias of the light being rendered to a shadow map: x is the depth bias and z the normal bias. | `<BUILTIN>/UnityShaderVariables.cginc:154` |
| `unity_Lightmap` | 전역 변수 | Baked lightmap of the object. In URP read it with SampleLightmap or SAMPLE_GI. | `<BUILTIN>/UnityShaderVariables.cginc:243` 외 1 |
| `unity_LightmapInd` | 전역 변수 | Main light direction of each lightmap texel, baked in Directional mode. | `<BUILTIN>/UnityShaderVariables.cginc:245` 외 1 |
| `unity_LightmapIndex` | 매크로 | Slice of the lightmap array that belongs to the object, with DOTS instancing. | `universal/ShaderLibrary/UniversalDOTSInstancing.hlsl:28` |
| `unity_Lightmap_HDR` | 전역 변수 | Decode instructions of the baked lightmap: x is the scale and y the exponent for RGBM. | `<BUILTIN>/UnityCG.cginc:562` |
| `unity_Lightmaps` | 전역 변수 | Texture array with all baked lightmaps, used with DOTS instancing. | `universal/ShaderLibrary/UnityInput.hlsl:234` |
| `unity_LightmapsInd` | 전역 변수 | Texture array with the light directions of all lightmaps, used with DOTS instancing. | `universal/ShaderLibrary/UnityInput.hlsl:244` |
| `unity_MatrixInvP` | 전역 변수 | Inverse projection matrix. Use UNITY_MATRIX_I_P in shaders. | `universal/ShaderLibrary/UnityInput.hlsl:214` |
| `unity_MatrixInvV` | 전역 변수 | View-to-world matrix. Use UNITY_MATRIX_I_V in shaders. | `<BUILTIN>/UnityShaderVariables.cginc:218` 외 2 |
| `unity_MatrixInvVP` | 전역 변수 | Clip-to-world matrix. Use UNITY_MATRIX_I_VP in shaders. | `universal/ShaderLibrary/UnityInput.hlsl:216` |
| `unity_MatrixPreviousM` | 전역 변수 | Object-to-world matrix of the previous frame, used for motion vectors. | `universal/ShaderLibrary/UnityInput.hlsl:128` |
| `unity_MatrixPreviousMI` | 전역 변수 | World-to-object matrix of the previous frame. | `universal/ShaderLibrary/UnityInput.hlsl:129` |
| `unity_MatrixV` | 전역 변수 | World-to-view matrix. Use UNITY_MATRIX_V in shaders. | `<BUILTIN>/UnityShaderVariables.cginc:217` 외 2 |
| `unity_MatrixVP` | 전역 변수 | World-to-clip matrix. Use UNITY_MATRIX_VP in shaders. | `<BUILTIN>/UnityShaderVariables.cginc:219` 외 2 |
| `unity_OrthoParams` | 전역 변수 | Camera projection data: x and y are the width and height of an orthographic camera, w is 1 for orthographic and 0 for perspective. | `<BUILTIN>/UnityShaderVariables.cginc:77` 외 1 |
| `unity_PackedLightIndices` | 전역 변수 | Indices of up to eight additional lights that affect the object, 16 bits each. Read them with GetPerObjectLightIndex. | `universal/ShaderLibrary/UnityInput.hlsl:91` 외 1 |
| `unity_ProbeVolumeMin` | 전역 변수 | Minimum corner of the object's Light Probe Proxy Volume. | `<BUILTIN>/UnityShaderVariables.cginc:306` |
| `unity_ProbeVolumeParams` | 전역 변수 | Light Probe Proxy Volume settings: x tells whether it is on, y whether it works in local space, z is the texel size along U. | `<BUILTIN>/UnityShaderVariables.cginc:302` |
| `unity_ProbeVolumeSH` | 전역 변수 | 3D texture with the spherical harmonics of the object's Light Probe Proxy Volume. | `<BUILTIN>/UnityShaderVariables.cginc:296` |
| `unity_ProbeVolumeSizeInv` | 전역 변수 | Inverse size of the object's Light Probe Proxy Volume. | `<BUILTIN>/UnityShaderVariables.cginc:305` |
| `unity_ProbeVolumeWorldToObject` | 전역 변수 | World-to-local matrix of the object's Light Probe Proxy Volume. | `<BUILTIN>/UnityShaderVariables.cginc:304` |
| `unity_RendererBounds_Max` | 매크로·전역 변수 | Upper corner of the renderer's bounding box. | `core/ShaderLibrary/UnityInstancing.hlsl:400` 외 2 |
| `unity_RendererBounds_Min` | 매크로·전역 변수 | Lower corner of the renderer's bounding box. | `core/ShaderLibrary/UnityInstancing.hlsl:399` 외 2 |
| `unity_RendererUserValue` | 매크로·전역 변수 | Integer that a script can set per renderer, for custom effects without a separate material. | `core/ShaderLibrary/UnityInstancing.hlsl:374` 외 3 |
| `unity_ShadowColor` | 전역 변수 | Realtime shadow color from the Lighting window, used by subtractive mixed lighting in the Built-in pipeline. | `<BUILTIN>/UnityShaderVariables.cginc:223` 외 1 |
| `unity_ShadowMask` | 전역 변수 | Shadow mask of the object: the baked shadows of up to four mixed lights, one per channel. | `<BUILTIN>/UnityShaderVariables.cginc:247` 외 1 |
| `unity_ShadowMasks` | 전역 변수 | Texture array with all shadow masks, used with DOTS instancing. | `universal/ShaderLibrary/UnityInput.hlsl:251` |
| `unity_SpecCube0` | 전역 변수 | Cubemap of the most important reflection probe for the object, or the sky reflection when there is none. | `<BUILTIN>/UnityShaderVariables.cginc:263` 외 1 |
| `unity_SpecCube0_BoxMax` | 전역 변수 | Upper corner of the first reflection probe's box in world space; in URP w is the blend distance. | `<BUILTIN>/UnityShaderVariables.cginc:267` 외 2 |
| `unity_SpecCube0_BoxMin` | 전역 변수 | Lower corner of the first reflection probe's box in world space. | `<BUILTIN>/UnityShaderVariables.cginc:268` 외 2 |
| `unity_SpecCube0_ProbePosition` | 전역 변수 | World position of the first reflection probe; w is above 0 when it uses box projection. | `<BUILTIN>/UnityShaderVariables.cginc:269` 외 2 |
| `unity_SpecCube0_Rotation` | 전역 변수 | Rotation of the first reflection probe, as a quaternion. | `universal/ShaderLibrary/UnityInput.hlsl:104` 외 1 |
| `unity_SpecCube1` | 전역 변수 | Cubemap of the second reflection probe for the object, used for blending. | `<BUILTIN>/UnityShaderVariables.cginc:264` 외 1 |
| `unity_SpecCube1_BoxMax` | 전역 변수 | Upper corner of the second reflection probe's box in world space; in URP w is the blend distance. | `<BUILTIN>/UnityShaderVariables.cginc:272` 외 2 |
| `unity_SpecCube1_BoxMin` | 전역 변수 | Lower corner of the second reflection probe's box in world space. | `<BUILTIN>/UnityShaderVariables.cginc:273` 외 2 |
| `unity_SpecCube1_HDR` | 전역 변수 | Decode values for the second reflection probe's cubemap. | `<BUILTIN>/UnityShaderVariables.cginc:275` 외 2 |
| `unity_SpecCube1_ProbePosition` | 전역 변수 | World position of the second reflection probe; w is above 0 when it uses box projection. | `<BUILTIN>/UnityShaderVariables.cginc:274` 외 2 |
| `unity_SpecCube1_Rotation` | 전역 변수 | Rotation of the second reflection probe, as a quaternion. | `universal/ShaderLibrary/UnityInput.hlsl:108` 외 1 |
| `unity_SpotDirection` | 전역 변수 | View-space spot directions of up to 8 vertex lights in the Built-in pipeline. | `<BUILTIN>/UnityShaderVariables.cginc:128` |
| `unity_SpriteColor` | 전역 변수·매크로 | Color of the Sprite Renderer. | `universal/ShaderLibrary/UnityInput.hlsl:137` 외 1 |
| `unity_SpriteProps` | 전역 변수·매크로 | Sprite Renderer values: x and y flip the sprite, z is the bone offset for skinning and w the offset for compute deformation. | `universal/ShaderLibrary/UnityInput.hlsl:142` 외 1 |
| `unity_StereoEyeIndex` | 전역 변수·매크로 | Eye that is being rendered: 0 for the left and without stereo, 1 for the right. | `<BUILTIN>/UnityShaderVariables.cginc:220` 외 2 |
| `unity_to_ACES` | 함수 | Converts a linear color with sRGB primaries to ACES2065-1 (AP0). | `core/ShaderLibrary/ACES.hlsl:168` |
| `urp_Tiles` | 전역 변수 | Forward+ buffer with a bit mask of the lights and reflection probes in each screen tile. | `universal/ShaderLibrary/Input.hlsl:169` |
| `urp_ZBins` | 전역 변수 | Forward+ buffer with the range of lights and reflection probes in each depth bin. | `universal/ShaderLibrary/Input.hlsl:168` |
| `v2f_img` | 구조체 | Vertex output struct for image effects: clip-space position and one UV. | `<BUILTIN>/UnityCG.cginc:781` |
| `v2f_vertex_lit` | 구조체 | Vertex output struct for old vertex-lit shaders: UV, diffuse color and specular color. | `<BUILTIN>/UnityCG.cginc:449` |
| `vert_img` | 함수 | Ready-made vertex shader for image effects: transforms the position to clip space and passes the UV. | `<BUILTIN>/UnityCG.cginc:795` |
| `xyYtoXYZ` | 함수 | Converts CIE xyY (chromaticity and luminance) to CIE XYZ. | `core/ShaderLibrary/Color.hlsl:380` |
