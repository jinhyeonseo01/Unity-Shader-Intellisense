# 심볼 설명 — 시간·행렬·라이트 변수와 패스 함수 (2027-01-01)

`symbol-descriptions-2026-12-24.md`에 이어, 설명 748개를 더했다(2236 → 2984). 설명은 영어 1~3문장이고 원문 문장을 옮기지 않고 새로 썼다. 한국어 번역도 함께 썼다.

## 고른 기준
설명이 없는 이름을 쓰이는 파일 수와 횟수로 늘어놓고 파일별로 훑었다. 좌표 변환 함수와 `UNITY_MATRIX_*`, 카메라 변수는 이미 거의 다 설명이 있어, 빠진 것만 더했다.

- 넣은 것:
  - 시간(`_Time`, `_SinTime`, `_CosTime`, `unity_DeltaTime`), Built-in의 합성 행렬(`unity_MatrixMV`, `unity_MatrixMVP` 등), 라이트와 쿠키 변수, 빌보드·바람·지형 변수.
  - URP가 선언만 하고 C#에서 채우지 않는 변수(`_ViewMatrix`, `_InvProjMatrix`, `_FrustumPlanes` 등). 대신 쓸 이름을 알린다.
  - URP와 Standard 셰이더의 패스 함수, 머티리얼 getter, 2D 라이트, 포그, 디퍼드, VFX Graph 도우미.
  - Core의 blit, HDR 출력과 ACES 색 변환, 구면 조화, 면광원, 난수와 샘플링, Threading 라이브러리.
  - Built-in의 텍스처·프레임버퍼 매크로, 테셀레이션 속성, SpeedTree, Custom Render Texture, 그림자 필터.
- 뺀 것:
  - 앞선 기록과 같은 엔진 내부용(Granite, UI Toolkit, TextCore, STP와 FSR, 디버그 화면, DOTS 인스턴싱 내부 이름).
  - 구조체의 멤버(`positionWS`, `InputData`의 멤버 등). 설명은 함수·구조체·매크로·전역 변수에만 붙는다.
  - 색인에 없는 이름(`UNITY_PREV_MATRIX_VP`, `unity_LightIndices` 등).
  - 뜻이 파일마다 다르거나(`GetBumpScale`, `Emission`) 번호만 다른 이름(`_Metallic1`, `_Splat1_ST` 등은 0번만).
  - 코드만으로 뜻을 확실히 말할 수 없는 이름(`getIorK2`, `RemapLaneTo8x16`).

## 검수 방법
- 검수는 Claude가 했다. 사람 검수는 거치지 않았고 매뉴얼과 대조하지 않았다.
- 정의의 코드를 읽고 썼다. 긴 함수는 선언, 주석과 본문 앞부분만 읽은 것도 있다. 정의가 여러 파일에 있으면 목록을 보고 한 설명이 모두에 맞는지 확인했다.
- 모든 이름이 색인에 있는지, 설명에 나오는 다른 이름이 있는지는 스크립트로 확인했다.
- URP가 채우지 않는 변수는 URP와 Core의 C#에 그 이름이 없는 것으로 확인했다. 엔진 안에서 채우는 값(`_Time`, `unity_DeltaTime`의 성분 등)은 셰이더 주석과 Unity 관례에 기댔다.
- 틀린 문장을 찾으면 JSON에서 그 항목을 고치거나 지운다.

## 목록
함수 373, 매크로 196, 구조체 20, 전역 변수 161. 두 종류로 정의된 이름은 양쪽에 셌다.

| 이름 | 종류 | 설명 | 정의 |
|---|---|---|---|
| `ACES_to_ACEScc_fast` | 함수 | Like ACES_to_ACEScc, for values known not to be negative. | `core/ShaderLibrary/ACES.hlsl:234` |
| `ACEScc_MAX` | 매크로 | Largest value in the ACEScc space that half can hold: 1.4679964. | `core/ShaderLibrary/ACES.hlsl:63` |
| `ACEScg_to_Rec2020` | 함수 | Converts an ACEScg color to linear Rec. 2020. | `core/ShaderLibrary/ACES.hlsl:210` |
| `AP0_2_AP1_MAT` | 전역 변수 | Matrix from ACES (AP0) to ACEScg (AP1) primaries. | `core/ShaderLibrary/ACES.hlsl:94` |
| `AP0_2_sRGB` | 전역 변수 | Matrix from ACES (AP0) primaries to linear sRGB. | `core/ShaderLibrary/ACES.hlsl:82` |
| `AP1_2_AP0_MAT` | 전역 변수 | Matrix from ACEScg (AP1) to ACES (AP0) primaries. | `core/ShaderLibrary/ACES.hlsl:100` |
| `AP1_2_sRGB` | 전역 변수 | Matrix from ACEScg (AP1) primaries to linear sRGB. | `core/ShaderLibrary/ACES.hlsl:88` |
| `APPLY_NORMALS_LIGHTING` | 매크로 | Multiplies the color of a 2D light by the angle between the light and the normal of the pixel. | `universal/Shaders/2D/Include/LightingUtility.hlsl:33` 외 1 |
| `APPLY_SHADOWS` | 매크로 | Darkens the color of a 2D light where the shadow texture has a shadow. The intensity is the share of light left there. | `universal/Shaders/2D/Include/LightingUtility.hlsl:60` |
| `AdditiveLight` | 함수 | Returns the light of a ForwardAdd pass as a UnityLight, with its color multiplied by the attenuation. | `<BUILTIN>/UnityStandardCore.cginc:45` |
| `AlphaModulateAndPremultiply` | 함수 | Applies the alpha to a color for the multiply or the premultiplied blend mode. | `universal/ShaderLibrary/Particles.deprecated.hlsl:59` 외 1 |
| `AlphaPremultiply` | 함수 | Deprecated. Multiplies a color by its alpha when the keyword _ALPHAPREMULTIPLY_ON is on. | `universal/ShaderLibrary/ShaderVariablesFunctions.deprecated.hlsl:67` |
| `AnimateVertex` | 함수 | Bends a tree vertex in the wind: the whole tree, its branches and the edges of its leaves. For trees of the Tree Editor. | `<BUILTIN>/TerrainEngine.cginc:301` |
| `ApplyCameraTranslationToInverseMatrix` | 함수 | Returns the inverse model matrix unchanged in URP. Pipelines with camera-relative rendering add the camera position here. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:120` |
| `ApplyCameraTranslationToMatrix` | 함수 | Returns the model matrix unchanged in URP. Pipelines with camera-relative rendering subtract the camera position here. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:116` |
| `ApplyExponentialFadeFactor` | 함수 | Bends the fade at the border of a local fog volume with an exponential curve, when asked, to look even. | `core/ShaderLibrary/VolumeRendering.hlsl:420` |
| `AreaOfSphericalCapWithRadiusOne` | 함수 | Returns the area of a cap of the unit sphere, from the cosine of its angle. It is the solid angle of a cone. | `core/ShaderLibrary/GeometricTools.hlsl:382` |
| `BRDF3_Direct` | 함수 | Direct light of the simplest lighting model of the Standard shader. Reads the highlight from a lookup texture. | `<BUILTIN>/UnityStandardBRDF.cginc:411` |
| `BRDF3_Indirect` | 함수 | Indirect light of the simplest lighting model of the Standard shader. | `<BUILTIN>/UnityStandardBRDF.cginc:423` |
| `BSpline2Left` | 함수 | Weight of the left texel in quadratic B-spline filtering. | `core/ShaderLibrary/Filtering.hlsl:14` |
| `BSpline2Middle` | 함수 | Weight of the middle texel in quadratic B-spline filtering. | `core/ShaderLibrary/Filtering.hlsl:19` |
| `BSpline2Right` | 함수 | Weight of the right texel in quadratic B-spline filtering. | `core/ShaderLibrary/Filtering.hlsl:24` |
| `BSpline3Leftmost` | 함수 | Weight of the first of four texels in cubic B-spline filtering. | `core/ShaderLibrary/Filtering.hlsl:39` |
| `BSpline3MiddleLeft` | 함수 | Weight of the second of four texels in cubic B-spline filtering. | `core/ShaderLibrary/Filtering.hlsl:44` |
| `BSpline3MiddleRight` | 함수 | Weight of the third of four texels in cubic B-spline filtering. | `core/ShaderLibrary/Filtering.hlsl:49` |
| `BSpline3Rightmost` | 함수 | Weight of the last of four texels in cubic B-spline filtering. | `core/ShaderLibrary/Filtering.hlsl:54` |
| `BakedLitForwardPassFragment` | 함수 | Fragment function of the forward pass of URP's Baked Lit shader: lights the surface only with lightmaps or light probes. | `universal/Shaders/BakedLitForwardPass.hlsl:165` |
| `BakedLitForwardPassVertex` | 함수 | Vertex function of the forward pass of URP's Baked Lit shader. | `universal/Shaders/BakedLitForwardPass.hlsl:125` |
| `BranchWind` | 함수 | Moves the branches of a SpeedTree in the wind. Palms move in their own way. | `<BUILTIN>/SpeedTreeWind.cginc:434` |
| `CINEMA_BLACK` | 전역 변수 | Brightness of black in a cinema for the ACES output transforms: 1/2400 of the white. | `core/ShaderLibrary/ACES.hlsl:813` |
| `CINEMA_WHITE` | 전역 변수 | Brightness of white in a cinema for the ACES output transforms: 48 nits. | `core/ShaderLibrary/ACES.hlsl:812` |
| `COMMON_2D_OUTPUTS_SHARED` | 매크로 | Interpolators that every 2D shader of URP has: clip position, UV and the stereo eye. | `universal/Shaders/2D/Include/Core2D.hlsl:28` |
| `CalcAswNdcMotionVectorFromCsPositions` | 함수 | Returns the 3D motion vector in NDC for Application SpaceWarp, from the clip-space positions of this and the previous frame. | `universal/ShaderLibrary/MotionVectorsCommon.hlsl:59` |
| `CalculateSurfaceGradient` | 함수 | Projects the screen-space derivatives of a height onto the surface and returns the gradient. | `<BUILTIN>/UnityStandardUtils.cginc:269` |
| `CalculateSurfaceNormal` | 함수 | Returns the normal bent by a height gradient given in UV space, without a tangent. | `<BUILTIN>/UnityStandardUtils.cginc:285` |
| `ClosestPointLine` | 함수 | Returns the point on the endless line through a and b that is closest to c. | `core/ShaderLibrary/MostRepresentativePoint.hlsl:62` |
| `ClosestPointRectangle` | 함수 | Returns the point on a rectangle that is closest to a position. | `core/ShaderLibrary/MostRepresentativePoint.hlsl:46` |
| `ClosestPointSegment` | 함수 | Returns the point on the segment from a to b that is closest to c. | `core/ShaderLibrary/MostRepresentativePoint.hlsl:69` |
| `Compact1By1` | 함수 | Undoes Part1By1: keeps every second bit and moves them together. | `core/ShaderLibrary/SpaceFillingCurves.hlsl:30` |
| `Compact1By2` | 함수 | Undoes Part1By2: keeps every third bit and moves them together. | `core/ShaderLibrary/SpaceFillingCurves.hlsl:42` |
| `ComputeDensityScales` | 함수 | Turns the absorption color of six-way smoke into a density per channel. | `core/ShaderLibrary/SixWayLighting.hlsl:6` |
| `ComputeEdgeFactor` | 함수 | Returns what one edge of a polygon light adds to PolygonFormFactor. | `core/ShaderLibrary/AreaLighting.hlsl:96` |
| `ComputeMasks` | 함수 | Reads the mask maps of four terrain layers and maps them to their ranges. A layer without a mask map gets 0.5. | `universal/Shaders/Terrain/TerrainLitPasses.hlsl:380` |
| `ConvertAnisotropyToClampRoughness` | 함수 | Deprecated. Like ConvertAnisotropyToRoughness, with both values kept above the minimum for direct lights. | `core/ShaderLibrary/CommonMaterial.hlsl:155` |
| `ConvertF0ForAirInterfaceToF0ForClearCoat15` | 함수 | Converts the F0 of a surface in air to its F0 under a clear coat with a refractive index of 1.5. | `core/ShaderLibrary/BSDF.hlsl:159` |
| `ConvolveZonal` | 함수 | Blurs spherical harmonics with a function that is symmetric around an axis, such as a phase function. | `core/ShaderLibrary/SphericalHarmonics.hlsl:169` |
| `CornetteShanksPhasePartAsymmetrical` | 함수 | Part of the Cornette-Shanks phase function that favors scattering forward or backward. | `core/ShaderLibrary/VolumeRendering.hlsl:285` |
| `CornetteShanksPhasePartConstant` | 함수 | Part of the Cornette-Shanks phase function that does not depend on the angle, so it can be computed once. | `core/ShaderLibrary/VolumeRendering.hlsl:271` |
| `CornetteShanksPhasePartSymmetrical` | 함수 | Part of the Cornette-Shanks phase function that is the same forward and backward: 1 + cos². | `core/ShaderLibrary/VolumeRendering.hlsl:279` |
| `CornetteShanksPhasePartVarying` | 함수 | Part of the Cornette-Shanks phase function that depends on the angle. | `core/ShaderLibrary/VolumeRendering.hlsl:293` |
| `CosineSample` | 함수 | Picks a random direction in the hemisphere around a normal, more often close to the normal. Fits diffuse light. | `core/Runtime/Sampling/Common.hlsl:116` |
| `CubicSmooth` | 함수 | Smooths values from 0 to 1 with the curve x * x * (3 - 2x), as smoothstep does. | `<BUILTIN>/SpeedTreeWind.cginc:51` |
| `CustomRenderTextureCenters` | 전역 변수 | Centers of the update zones of a Custom Render Texture. Used inside CustomRenderTextureVertexShader. | `<BUILTIN>/UnityCustomRenderTexture.cginc:36` |
| `CustomRenderTextureSizesAndRotations` | 전역 변수 | Sizes and rotations of the update zones of a Custom Render Texture. Used inside CustomRenderTextureVertexShader. | `<BUILTIN>/UnityCustomRenderTexture.cginc:37` |
| `DECLARE_STACK` | 매크로 | Declares a virtual texture stack with one layer. Declares nothing when virtual texturing is off. | `<BUILTIN>/UnityLegacyTextureStack.cginc:223` 외 1 |
| `DECLARE_STACK_CB` | 매크로 | Declares the constant buffer values of a virtual texture stack. Declares nothing when virtual texturing is off. | `<BUILTIN>/UnityLegacyTextureStack.cginc:227` 외 1 |
| `DIM_SURROUND_GAMMA` | 전역 변수 | Exponent that adapts an image made for a dark cinema to a dim room: 0.9811. | `core/ShaderLibrary/ACES.hlsl:732` |
| `DIRLIGHTMAP_OFF` | 매크로 | Old name for a variant without directional lightmaps. New code checks that DIRLIGHTMAP_COMBINED is not defined. | `<BUILTIN>/HLSLSupport.cginc:922` |
| `DYNAMICLIGHTMAP_OFF` | 매크로 | Old name for a variant without realtime GI lightmaps. New code checks that DYNAMICLIGHTMAP_ON is not defined. | `<BUILTIN>/HLSLSupport.cginc:930` |
| `DecodeFromDBuffer` | 함수 | Reads the surface of a decal back from the DBuffer textures. | `universal/ShaderLibrary/DBuffer.hlsl:94` |
| `DecodeVariance` | 함수 | Turns the value stored in a normal map mip back into the variance of its normals. | `core/ShaderLibrary/CommonMaterial.hlsl:177` |
| `DeferredShading` | 함수 | Fragment function of URP's deferred lighting: reads the G-buffer and lights the pixel with the light being drawn. | `universal/Shaders/Utils/StencilDeferred.hlsl:255` |
| `DeferredShadingClustered` | 함수 | Fragment function of URP's deferred lighting with clustered lights: lights the pixel with all lights of its cluster. | `universal/Shaders/Utils/ClusterDeferred.hlsl:84` |
| `DeinterleaveQuad` | 함수 | Returns the position in a 2x2 quad of an index from 0 to 3. | `core/ShaderLibrary/SpaceFillingCurves.hlsl:77` |
| `DesaturateReducedICtCp` | 함수 | Lowers the saturation of an ICtCp color by how much range reduction has darkened it. | `core/ShaderLibrary/HDROutput.hlsl:631` |
| `DetailMask` | 함수 | Returns the alpha of the Standard shader's detail mask, which controls where detail maps show. | `<BUILTIN>/UnityStandardInput.cginc:78` |
| `DiffuseSphereLightIrradiance` | 함수 | Returns the diffuse light of a sphere light at a point, clipped at the horizon. | `core/ShaderLibrary/AreaLighting.hlsl:11` |
| `DoLeafFacing` | 함수 | Turns a SpeedTree leaf card toward the camera around its anchor. | `<BUILTIN>/SpeedTreeShaderLibrary.cginc:41` |
| `DummyLight` | 함수 | Returns a black light, for passes that have no direct light, such as the deferred pass. | `<BUILTIN>/UnityStandardCore.cginc:60` |
| `EDITORVIZ_PBR_VALIDATION_ALBEDO` | 매크로 | Meta pass mode that marks albedo colors outside of the plausible range. | `<BUILTIN>/UnityMetaPass.cginc:35` 외 1 |
| `EDITORVIZ_PBR_VALIDATION_METALSPECULAR` | 매크로 | Meta pass mode that marks specular colors of metals outside of the plausible range. | `<BUILTIN>/UnityMetaPass.cginc:36` 외 1 |
| `EDITORVIZ_SHOWLIGHTMASK` | 매크로 | Meta pass mode that shows which pixels a light reaches. | `<BUILTIN>/UnityMetaPass.cginc:38` 외 1 |
| `EDITORVIZ_TEXTURE` | 매크로 | Meta pass mode that shows a texture, such as a lightmap, on the objects. | `<BUILTIN>/UnityMetaPass.cginc:37` 외 1 |
| `EncodeIntoDBuffer` | 함수 | Packs the surface of a decal into the DBuffer textures. | `universal/ShaderLibrary/DBuffer.hlsl:75` |
| `EvaluateAmbientProbeL0` | 함수 | Returns the constant part of the ambient probe, the same for every direction. | `core/ShaderLibrary/AmbientProbe.hlsl:87` |
| `EvaluateAmbientProbeL1` | 함수 | Returns the ambient probe's light for a normal, from its constant and linear parts only. | `core/ShaderLibrary/AmbientProbe.hlsl:74` |
| `ExpandBillboard` | 함수 | Turns a leaf quad of a Tree Editor tree to the camera and fits its normal and tangent. Leaves other vertices as they are. | `<BUILTIN>/TerrainEngine.cginc:274` |
| `ExtractTangentToWorldPerPixel` | 함수 | Reads the tangent-to-world matrix that the Standard shader packs into three interpolators. | `<BUILTIN>/UnityStandardCore.cginc:87` 외 1 |
| `FLOAT_ONE_MINUS_EPSILON` | 매크로 | Largest float below 1. | `core/Runtime/Sampling/Common.hlsl:8` |
| `FRAGMENT_SETUP` | 매크로 | Declares a FragmentCommonData with the given name and fills it from the interpolators of the Standard forward pass. | `<BUILTIN>/UnityStandardCore.cginc:161` |
| `FlatAngleSegment` | 함수 | Returns the angle between two points as seen from a position. | `core/ShaderLibrary/MostRepresentativePoint.hlsl:36` |
| `FoveatedGetPositionInput` | 함수 | GetPositionInput for foveated rendering: the screen UV in the result is a regular one. | `core/ShaderLibrary/FoveatedRendering.hlsl:114` 외 6 |
| `FoveatedPrevFrameGetPositionInput` | 함수 | Like FoveatedGetPositionInput, with the foveation of the previous frame. | `core/ShaderLibrary/FoveatedRendering.hlsl:121` 외 6 |
| `FoveatedRemapDensity` | 함수 | Returns the pixel density of foveated rendering at a UV, along x and y. It is 1 without foveated rendering. | `core/ShaderLibrary/FoveatedRendering.hlsl:104` |
| `FoveatedRemapLinearToNonUniform` | 함수 | Converts a regular screen UV to the UV of the distorted image that foveated rendering draws. Returns it unchanged without foveated rendering. | `core/ShaderLibrary/FoveatedRendering.hlsl:102` |
| `FoveatedRemapLinearToNonUniformCS` | 함수 | Like FoveatedRemapLinearToNonUniform, for a position in pixels. | `core/ShaderLibrary/FoveatedRendering.hlsl:108` |
| `FoveatedRemapNonUniformToLinear` | 함수 | Converts a UV of the distorted image that foveated rendering draws to a regular screen UV. Returns it unchanged without foveated rendering. | `core/ShaderLibrary/FoveatedRendering.hlsl:106` |
| `FoveatedRemapNonUniformToLinearCS` | 함수 | Like FoveatedRemapNonUniformToLinear, for a position in pixels. | `core/ShaderLibrary/FoveatedRendering.hlsl:109` |
| `FoveatedRemapPrevFrameDensity` | 함수 | Like FoveatedRemapDensity, with the foveation of the previous frame. | `core/ShaderLibrary/FoveatedRendering.hlsl:105` |
| `FoveatedRemapPrevFrameLinearToNonUniform` | 함수 | Like FoveatedRemapLinearToNonUniform, with the foveation of the previous frame. | `core/ShaderLibrary/FoveatedRendering.hlsl:103` |
| `FoveatedRemapPrevFrameNonUniformToLinear` | 함수 | Like FoveatedRemapNonUniformToLinear, with the foveation of the previous frame. | `core/ShaderLibrary/FoveatedRendering.hlsl:107` |
| `FragBilinear` | 함수 | Fragment function of the Core blit shaders: copies the source texture with bilinear filtering. | `core/Runtime/Utilities/Blit.hlsl:105` 외 1 |
| `FragBilinearAlphaToRGBA` | 함수 | Blit fragment function that copies the alpha channel to all channels. | `core/Runtime/Utilities/Blit.hlsl:212` |
| `FragBilinearLuminance` | 함수 | Blit fragment function that writes the luminance of the texture to all channels. | `core/Runtime/Utilities/Blit.hlsl:197` |
| `FragBilinearRedToRGBA` | 함수 | Blit fragment function that copies the red channel to all channels. | `core/Runtime/Utilities/Blit.hlsl:205` |
| `FragBilinearRepeat` | 함수 | Like FragBilinear, repeating the texture outside of 0 to 1. | `core/Runtime/Utilities/Blit.hlsl:110` |
| `FragColorAndDepth` | 함수 | Blit fragment function that copies color and depth in one draw. | `core/Runtime/Utilities/BlitColorAndDepth.hlsl:80` |
| `FragColorOnly` | 함수 | Blit fragment function that copies only color. | `core/Runtime/Utilities/BlitColorAndDepth.hlsl:67` |
| `FragNearest` | 함수 | Fragment function of the Core blit shaders: copies _BlitTexture with point filtering. | `core/Runtime/Utilities/Blit.hlsl:100` |
| `FragNearestRepeat` | 함수 | Like FragNearest, repeating the texture outside of 0 to 1. | `core/Runtime/Utilities/Blit.hlsl:117` |
| `FragOctahedralBilinearRepeat` | 함수 | Blit fragment function that wraps UVs around an octahedral map, with bilinear filtering. | `core/Runtime/Utilities/Blit.hlsl:124` |
| `FragOctahedralNearestRepeat` | 함수 | Blit fragment function that wraps UVs around an octahedral map, with point filtering. | `core/Runtime/Utilities/Blit.hlsl:131` |
| `FragOctahedralProject` | 함수 | Blit fragment function that writes the cubemap _BlitCubeTexture to a 2D octahedral map. | `core/Runtime/Utilities/Blit.hlsl:138` |
| `FragOctahedralProjectNearestRepeat` | 함수 | Like FragOctahedralProject, with point filtering and with UVs that wrap around for the padding. | `core/Runtime/Utilities/Blit.hlsl:146` |
| `FragmentCommonData` | 구조체 | Surface values of a pixel in the Standard shader: diffuse and specular color, smoothness, normal, eye vector, alpha and position. | `<BUILTIN>/UnityStandardCore.cginc:167` |
| `FragmentGI` | 함수 | Computes the global illumination of a Standard shader pixel: lightmaps or probes, and reflections when asked. | `<BUILTIN>/UnityStandardCore.cginc:264` 외 3 |
| `FragmentSetup` | 함수 | Fills the surface values of a Standard shader pixel: applies parallax, clips by alpha and reads the maps. | `<BUILTIN>/UnityStandardCore.cginc:245` |
| `FragmentURPBlit` | 함수 | Fragment function of URP's own blit: copies the color, converting between linear and sRGB when the keywords ask for it. | `universal/Shaders/Utils/CoreBlit.shader:17` |
| `FryHuePreserving` | 함수 | Fits a color to the range of the HDR display with the Frostbite method: desaturates bright colors, then mixes in some hue shift. | `core/ShaderLibrary/HDROutput.hlsl:688` |
| `GET_TEXTURE2D_X_SIZE` | 매크로 | Gets the width and height of a texture declared with TEXTURE2D_X. | `core/ShaderLibrary/TextureXR.hlsl:57` |
| `GLOBAL_RESOURCE` | 매크로 | Declares a resource of any type that ray tracing shaders share, bound to a fixed register there. A normal declaration in other shaders. | `core/ShaderLibrary/Common.hlsl:407` |
| `GLOBAL_TEXTURE2D` | 매크로 | Declares a 2D texture that ray tracing shaders share, bound to a fixed register there. A normal declaration in other shaders. | `core/ShaderLibrary/Common.hlsl:409` |
| `GLOBAL_TEXTURE2D_ARRAY` | 매크로 | Declares a 2D texture array that ray tracing shaders share, bound to a fixed register there. A normal declaration in other shaders. | `core/ShaderLibrary/Common.hlsl:410` |
| `GLOBAL_TEXTURECUBE_ARRAY` | 매크로 | Declares a cubemap array that ray tracing shaders share, bound to a fixed register there. A normal declaration in other shaders. | `core/ShaderLibrary/Common.hlsl:411` |
| `GTSApproxLinToPQ` | 함수 | Approximation of the PQ curve from Gran Turismo Sport, accurate up to 10,000 nits. The input is nits / 100. | `core/ShaderLibrary/HDROutput.hlsl:470` |
| `GetBaseColor` | 함수 | Returns the base color property of the current material. | `universal/Shaders/LitInput.hlsl:144` |
| `GetBaseMapST` | 함수 | Returns the tiling (xy) and offset (zw) of the material's base map. | `universal/Shaders/LitInput.hlsl:157` |
| `GetBaseMapTexelSize` | 함수 | Returns the texel size of the material's base map: 1/width, 1/height, width and height. | `universal/Shaders/LitInput.hlsl:158` |
| `GetClearCoatMask` | 함수 | Returns the clear coat strength property of the current material. | `universal/Shaders/LitInput.hlsl:153` 외 1 |
| `GetClearCoatSmoothness` | 함수 | Returns the clear coat smoothness property of the current material. | `universal/Shaders/LitInput.hlsl:154` 외 1 |
| `GetCornetteShanksPhaseFunction` | 함수 | Returns the zonal harmonics of the Cornette-Shanks phase function, for ConvolveZonal. | `core/ShaderLibrary/SphericalHarmonics.hlsl:160` |
| `GetCutoff` | 함수 | Returns the alpha cutoff property of the current material. | `universal/Shaders/LitInput.hlsl:147` |
| `GetDetailAlbedoMapST` | 함수 | Returns the tiling (xy) and offset (zw) of the material's detail albedo map. | `universal/Shaders/LitInput.hlsl:159` |
| `GetDetailAlbedoMapScale` | 함수 | Returns the strength of the material's detail albedo map. | `universal/Shaders/LitInput.hlsl:155` 외 1 |
| `GetDetailNormalMapScale` | 함수 | Returns the strength of the material's detail normal map. | `universal/Shaders/LitInput.hlsl:156` 외 1 |
| `GetEmissionColor` | 함수 | Returns the emission color property of the current material. | `universal/Shaders/LitInput.hlsl:146` 외 2 |
| `GetIndirectDrawArgs` | 함수 | Reads the arguments of one command from the buffer of a non-indexed indirect draw. | `<BUILTIN>/UnityIndirect.cginc:18` 외 1 |
| `GetIorN` | 함수 | Returns the refractive index n of a metal from its reflectance and an edge tint. | `core/ShaderLibrary/BSDF.hlsl:166` |
| `GetLaneCount` | 함수 | Returns the number of lanes in a wave. Part of Core's Threading library for compute shaders. | `core/ShaderLibrary/Threading.hlsl:82` 외 2 |
| `GetLaneIndex` | 함수 | Returns the index of the current lane in its wave. Part of Core's Threading library for compute shaders. | `core/ShaderLibrary/Threading.hlsl:83` 외 2 |
| `GetOcclusionStrength` | 함수 | Returns how strongly the material's occlusion map darkens the surface. | `universal/Shaders/LitInput.hlsl:152` 외 1 |
| `GetParallax` | 함수 | Returns the height scale of the material's parallax map. | `universal/Shaders/LitInput.hlsl:151` 외 1 |
| `GetResolveOutput` | 매크로 | Returns which tile a pixel needs, to be written to the virtual texturing feedback target. White when it is off. | `<BUILTIN>/UnityLegacyTextureStack.cginc:264` 외 1 |
| `GetScreenSpacePosition` | 함수 | Converts a screen UV to a pixel position at the resolution that ambient occlusion runs at. | `universal/ShaderLibrary/SSAOCommon.hlsl:162` |
| `GetShapeLightUV` | 함수 | Returns the UV at which to read the 2D light textures, from a screen position from 0 to 1. | `universal/Shaders/2D/Include/ShapeLightTextures.hlsl:28` |
| `GetSixWayDiffuseContributions` | 함수 | Lights smoke with six-way lightmaps: combines light from six directions with the light probe values. | `core/ShaderLibrary/SixWayLighting.hlsl:39` |
| `GetSpecColor` | 함수 | Returns the specular color property of the current material. | `universal/Shaders/LitInput.hlsl:145` 외 1 |
| `GetThreadCount` | 함수 | Returns the number of threads in the thread group. Part of Core's Threading library for compute shaders. | `core/ShaderLibrary/Threading.hlsl:180` 외 2 |
| `GetThreadIndex` | 함수 | Returns the index of the current thread in its thread group. Part of Core's Threading library for compute shaders. | `core/ShaderLibrary/Threading.hlsl:181` 외 2 |
| `GetTransmissionWithAbsorption` | 함수 | Returns the light of a six-way lightmap colored by how much the smoke absorbs in each channel. | `core/ShaderLibrary/SixWayLighting.hlsl:15` 외 1 |
| `GetWaveCount` | 함수 | Returns the number of waves in the thread group. Part of Core's Threading library for compute shaders. | `core/ShaderLibrary/Threading.hlsl:158` 외 2 |
| `GlobalWind` | 함수 | Bends a whole SpeedTree along the wind, more the higher the vertex is. | `<BUILTIN>/SpeedTreeWind.cginc:251` |
| `GroupBallot` | 구조체 | One bit for each thread of a thread group, as Core's Threading library returns from a group ballot. | `core/ShaderLibrary/Threading.hlsl:95` |
| `HenyeyGreensteinPhasePartConstant` | 함수 | Part of the Henyey-Greenstein phase function that does not depend on the angle, so it can be computed once. | `core/ShaderLibrary/VolumeRendering.hlsl:211` |
| `HenyeyGreensteinPhasePartVarying` | 함수 | Part of the Henyey-Greenstein phase function that depends on the angle. | `core/ShaderLibrary/VolumeRendering.hlsl:218` |
| `HuePreservingRangeReduction` | 함수 | Fits a color to the brightness range of the HDR display and keeps its hue. | `core/ShaderLibrary/HDROutput.hlsl:656` |
| `HueShiftingRangeReduction` | 함수 | Fits a color to the brightness range of the HDR display channel by channel, so bright colors shift in hue. | `core/ShaderLibrary/HDROutput.hlsl:669` |
| `INDEX_TEXTURE2D_ARRAY_X` | 매크로 | Returns the slice of an XR texture array that belongs to a slot and the current eye. | `core/ShaderLibrary/TextureXR.hlsl:56` |
| `IN_VIEWDIR4PARALLAX` | 매크로 | Reads the tangent-space view direction for parallax from the interpolators. It is 0 without a parallax map. | `<BUILTIN>/UnityStandardCore.cginc:143` |
| `IN_WORLDPOS` | 매크로 | Reads the world position from the interpolators of the Standard shader's forward base and deferred passes. | `<BUILTIN>/UnityStandardCore.cginc:149` |
| `I_diffuse_line` | 함수 | Returns the diffuse light of a tube light at a point. | `core/ShaderLibrary/AreaLighting.hlsl:326` |
| `I_ltc_line` | 함수 | Returns the light of a tube light for a BRDF given as a linearly transformed cosine (LTC) matrix. | `core/ShaderLibrary/AreaLighting.hlsl:399` |
| `ImportanceSampleExponentialMedium` | 함수 | Picks a random distance in a medium whose density falls off exponentially, and returns 1 / its probability density. | `core/ShaderLibrary/VolumeRendering.hlsl:333` |
| `ImportanceSampleRayleighPhase` | 함수 | Picks the cosine of a random scattering angle by the Rayleigh phase function. | `core/ShaderLibrary/VolumeRendering.hlsl:399` |
| `IndirectDrawArgs` | 구조체 | Arguments of a non-indexed indirect draw: vertices per instance, instance count, first vertex and first instance. | `<BUILTIN>/UnityIndirect.cginc:11` |
| `IndirectDrawIndexedArgs` | 구조체 | Arguments of an indexed indirect draw: indices per instance, instance count, first index, base vertex and first instance. | `<BUILTIN>/UnityIndirect.cginc:45` |
| `IntegrateLDCharlie` | 함수 | Blurs a cubemap for reflections of the Charlie sheen lobe at a roughness, by sampling it many times. | `core/ShaderLibrary/ImageBasedLighting.hlsl:535` |
| `InterleaveQuad` | 함수 | Returns the index from 0 to 3 of a pixel in its 2x2 quad. | `core/ShaderLibrary/SpaceFillingCurves.hlsl:72` |
| `IntersectFrustumPlanesAABB` | 함수 | Tests whether an axis-aligned box is at least partly inside six frustum planes. | `core/ShaderLibrary/GeometricTools.hlsl:210` |
| `IntersectSphericalConeWithSphere` | 함수 | Tests whether a cone with a round end, such as a spot light, touches a sphere. | `core/ShaderLibrary/GeometricTools.hlsl:232` |
| `InverseSimpleHDRDisplayToneMapAndOETF` | 함수 | Turns a color encoded by SimpleHDRDisplayToneMapAndOETF back into a scene color. | `<BUILTIN>/UnityColorGamut.cginc:125` |
| `IsFirstLane` | 함수 | Returns true in the first active lane of the wave. Part of Core's Threading library for compute shaders. | `core/ShaderLibrary/Threading.hlsl:84` 외 2 |
| `IsFirstThread` | 함수 | Returns true in the first thread of the thread group. Part of Core's Threading library for compute shaders. | `core/ShaderLibrary/Threading.hlsl:182` 외 2 |
| `IsMainLightCookieTextureAlphaFormat` | 함수 | Returns whether the main light's cookie is stored in the alpha channel. | `universal/ShaderLibrary/LightCookie/LightCookieInput.hlsl:70` |
| `IsMainLightCookieTextureRGBFormat` | 함수 | Returns whether the main light's cookie is a color texture. | `universal/ShaderLibrary/LightCookie/LightCookieInput.hlsl:65` |
| `LIGHTMAP_HDR_EXPONENT` | 매크로 | Exponent for decoding HDR lightmaps on the platform. | `core/ShaderLibrary/EntityLighting.hlsl:22` |
| `LIGHTMAP_HDR_MULTIPLIER` | 매크로 | Factor for decoding HDR lightmaps on the platform. | `core/ShaderLibrary/EntityLighting.hlsl:21` |
| `LIGHTMAP_INDIRECTION_NAME` | 매크로 | Texture with the main light directions of the lightmap that LIGHTMAP_NAME names. | `universal/ShaderLibrary/Lightmaps.hlsl:117` 외 1 |
| `LIGHTMAP_NAME` | 매크로 | Lightmap texture that SAMPLE_GI reads: unity_Lightmap, or the array unity_Lightmaps under DOTS instancing. | `universal/ShaderLibrary/Lightmaps.hlsl:116` 외 1 |
| `LIGHTMAP_OFF` | 매크로 | Old name for a variant without baked lightmaps. New code checks that LIGHTMAP_ON is not defined. | `<BUILTIN>/HLSLSupport.cginc:926` |
| `LIGHTMAP_SAMPLER_NAME` | 매크로 | Sampler of the lightmap that LIGHTMAP_NAME names. | `universal/ShaderLibrary/Lightmaps.hlsl:118` 외 1 |
| `LPPV_SampleProbeOcclusion` | 함수 | Samples the baked occlusion of a light probe proxy volume at a world position. | `<BUILTIN>/UnityShadowLibrary.cginc:163` |
| `LeafRipple` | 함수 | Moves a SpeedTree leaf vertex back and forth for a small ripple. | `<BUILTIN>/SpeedTreeWind.cginc:452` |
| `LeafTumble` | 함수 | Rotates a SpeedTree leaf around its anchor, tumbling and twisting in the wind. | `<BUILTIN>/SpeedTreeWind.cginc:482` |
| `LeafWind` | 함수 | Moves the leaves of a SpeedTree in the wind: ripples them and, at the best quality, tumbles and twitches them. | `<BUILTIN>/SpeedTreeWind.cginc:550` |
| `LightingTreeLeaf` | 함수 | Lighting function of surface shaders for the leaves of Tree Editor trees, with light that shines through. | `<BUILTIN>/UnityBuiltin3xTreeLibrary.cginc:25` |
| `LinearToLogC_Precise` | 함수 | Converts a linear value to LogC with the exact curve, including its linear part near black. | `core/ShaderLibrary/Color.hlsl:433` |
| `LinearToPQForLUT` | 함수 | Encodes nits with PQ for reading a color grading LUT, exactly or with an approximation as LIN_TO_PQ_FOR_LUT says. | `core/ShaderLibrary/HDROutput.hlsl:511` |
| `LinearToST2084` | 함수 | Encodes linear light, where 1 is 10,000 nits, with the PQ (ST 2084) curve. For the Built-in Render Pipeline. | `<BUILTIN>/UnityColorGamut.cginc:53` |
| `LitGBufferPassFragment` | 함수 | Fragment function of the GBuffer pass of URP's Lit shader: writes the surface data to the G-buffer for deferred lighting. | `universal/Shaders/LitGBufferPass.hlsl:224` |
| `LitGBufferPassVertex` | 함수 | Vertex function of the GBuffer pass of URP's Lit shader. | `universal/Shaders/LitGBufferPass.hlsl:156` |
| `LitPassFragment` | 함수 | Fragment function of the ForwardLit pass of URP's Lit shader: reads the material, lights it with UniversalFragmentPBR and applies fog. | `universal/Shaders/LitForwardPass.hlsl:262` |
| `LitPassFragmentGrass` | 함수 | Fragment function of URP's waving grass shaders for terrain. | `universal/Shaders/Terrain/WavingGrassPasses.hlsl:219` |
| `LitPassFragmentSimple` | 함수 | Fragment function of URP's Simple Lit shader. The forward pass lights the surface with Blinn-Phong, the GBuffer pass writes it to the G-buffer. | `universal/Shaders/SimpleLitForwardPass.hlsl:223` 외 1 |
| `LitPassVertex` | 함수 | Vertex function of the ForwardLit pass of URP's Lit shader: transforms the vertex and prepares normals, lightmap UVs, fog and vertex lights. | `universal/Shaders/LitForwardPass.hlsl:179` |
| `LitPassVertexSimple` | 함수 | Vertex function of URP's Simple Lit shader, for its forward pass and its GBuffer pass. | `universal/Shaders/SimpleLitForwardPass.hlsl:168` 외 1 |
| `Log2Int` | 함수 | Returns the base 2 logarithm of an integer, rounded down. | `core/Runtime/Sampling/Common.hlsl:146` |
| `Log2IntUp` | 함수 | Returns the base 2 logarithm of an integer, rounded up. | `core/Runtime/Sampling/Common.hlsl:151` |
| `LogCToLinear_Precise` | 함수 | Converts a LogC value to linear with the exact curve, including its linear part near black. | `core/ShaderLibrary/Color.hlsl:457` |
| `LumaRangeReduction` | 함수 | Fits a luminance in nits to the range of the HDR display, with Reinhard or BT.2390. | `core/ShaderLibrary/HDROutput.hlsl:641` |
| `MAX_VISIBLE_LIGHT_COUNT_LOW_END_MOBILE` | 매크로 | Number of additional lights that URP can keep per camera on low-end mobile platforms: 16. | `universal-config/Runtime/ShaderConfig.cs.hlsl:10` |
| `MAX_VISIBLE_LIGHT_COUNT_MOBILE` | 매크로 | Number of additional lights that URP can keep per camera on mobile platforms: 32. | `universal-config/Runtime/ShaderConfig.cs.hlsl:11` |
| `MainLight` | 함수 | Returns the main directional light of the Built-in Render Pipeline as a UnityLight. | `<BUILTIN>/UnityStandardCore.cginc:36` |
| `MapSquareToDisk` | 함수 | Maps a point of the unit square to the unit disk with little distortion. | `core/Runtime/Sampling/Common.hlsl:75` |
| `MapSquareToSphere` | 함수 | Maps a point of the unit square to a direction on the unit sphere, evenly. | `core/Runtime/Sampling/Common.hlsl:62` |
| `MapUnitSquareToUnitTriangle` | 함수 | Maps a point of the unit square to barycentric coordinates of a triangle with little distortion. | `core/Runtime/Sampling/Common.hlsl:101` |
| `MetallicGloss` | 함수 | Returns the metallic (x) and smoothness (y) of a Standard material. | `<BUILTIN>/UnityStandardInput.cginc:151` |
| `MetallicRough` | 함수 | Returns the metallic (x) and smoothness (y) of a Standard (Roughness setup) material, reading the smoothness from a roughness map. | `<BUILTIN>/UnityStandardInput.cginc:174` |
| `MetallicSetup` | 함수 | Reads the surface of the Standard shader, from metallic and smoothness. | `<BUILTIN>/UnityStandardCore.cginc:226` |
| `MurmurHash` | 함수 | Returns the MurmurHash3 hash of one or more integers, with a seed. | `core/Runtime/Sampling/Hashes.hlsl:39` 외 3 |
| `NORMALS_LIGHTING_COORDS` | 매크로 | Declares the interpolators that 2D lights need for normal maps: a world position and a screen UV. | `universal/Shaders/2D/Include/LightingUtility.hlsl:25` 외 1 |
| `NORMALS_LIGHTING_VARIABLES` | 매크로 | Declares the texture with the screen's normals that 2D lights read. | `universal/Shaders/2D/Include/LightingUtility.hlsl:42` 외 1 |
| `NormalInTangentSpace` | 함수 | Returns the tangent-space normal of a Standard shader pixel: the normal map blended with the detail normal map. | `<BUILTIN>/UnityStandardInput.cginc:201` |
| `NormalizePerPixelNormal` | 함수 | Normalizes a normal in the fragment shader. On old shader targets it returns it unchanged, as the vertex shader has done it. | `<BUILTIN>/UnityStandardCore.cginc:26` |
| `NormalizePerVertexNormal` | 함수 | Normalizes a normal in the vertex shader on old shader targets. On others it returns it unchanged, to be normalized per pixel. | `<BUILTIN>/UnityStandardCore.cginc:17` |
| `NormalsRenderingFragment` | 함수 | Fragment function of the pass that draws sprite normals for 2D lights. | `universal/Shaders/2D/Mesh2D-Lit-Default.shader:100` 외 2 |
| `NormalsRenderingVertex` | 함수 | Vertex function of the pass that draws sprite normals for 2D lights. | `universal/Shaders/2D/Mesh2D-Lit-Default.shader:95` 외 2 |
| `ODT_1000nits_ToAP1` | 함수 | Tone maps an ACES output color for a display of 1,000 nits. Returns linear AP1 color, still to be converted. | `core/ShaderLibrary/ACES.hlsl:1470` |
| `ODT_2000nits_ToAP1` | 함수 | Tone maps an ACES output color for a display of 2,000 nits. Returns linear AP1 color, still to be converted. | `core/ShaderLibrary/ACES.hlsl:1486` |
| `ODT_4000nits_ToAP1` | 함수 | Tone maps an ACES output color for a display of 4,000 nits. Returns linear AP1 color, still to be converted. | `core/ShaderLibrary/ACES.hlsl:1502` |
| `ODT_P3DCI_48nits` | 함수 | ACES output transform for a DCI-P3 cinema projector of 48 nits. | `core/ShaderLibrary/ACES.hlsl:1362` |
| `ODT_RGBmonitor_100nits_dim` | 함수 | ACES output transform for an sRGB monitor of 100 nits in dim surroundings. | `core/ShaderLibrary/ACES.hlsl:860` |
| `ODT_RGBmonitor_D60sim_100nits_dim` | 함수 | Like ODT_RGBmonitor_100nits_dim, with the slightly warmer D60 white of cinema. | `core/ShaderLibrary/ACES.hlsl:960` |
| `ODT_Rec2020_1000nits_ToLinear` | 함수 | ACES output transform for a Rec. 2020 HDR display of 1,000 nits. Returns linear light, still to be encoded. | `core/ShaderLibrary/ACES.hlsl:1434` |
| `ODT_Rec2020_100nits_dim` | 함수 | ACES output transform for a Rec. 2020 display of 100 nits in dim surroundings. | `core/ShaderLibrary/ACES.hlsl:1278` |
| `ODT_Rec709_100nits_dim` | 함수 | ACES output transform for a Rec. 709 television of 100 nits in dim surroundings. | `core/ShaderLibrary/ACES.hlsl:1072` |
| `ODT_Rec709_D60sim_100nits_dim` | 함수 | Like ODT_Rec709_100nits_dim, with the slightly warmer D60 white of cinema. | `core/ShaderLibrary/ACES.hlsl:1166` |
| `ODT_SAT_MAT` | 전역 변수 | Matrix that lowers saturation a little in the ACES output transforms, for dim displays. | `core/ShaderLibrary/ACES.hlsl:150` |
| `OETF_CHOICE` | 매크로 | Which version of the PQ curve the HDR output uses: exact or one of two approximations. | `core/ShaderLibrary/HDROutput.hlsl:449` |
| `OffsetSpeedTreeVertex` | 함수 | Moves a SpeedTree vertex: blends it to the next LOD and applies the wind. | `<BUILTIN>/SpeedTree8Common.cginc:67` 외 1 |
| `OutputForward` | 함수 | Sets the alpha of a Standard shader pixel: the surface alpha when it is transparent, 1 when it is opaque. | `<BUILTIN>/UnityStandardCore.cginc:315` |
| `P3D65MatToRec709` | 전역 변수 | Matrix from linear P3-D65 to Rec. 709 primaries. | `<BUILTIN>/UnityColorGamut.cginc:73` |
| `PLATFORM_NEEDS_UNORM_UAV_SPECIFIER` | 매크로 | Defined on platforms where a writable texture of a unorm format must be declared with unorm. | `core/ShaderLibrary/API/D3D11.hlsl:26` 외 5 |
| `PLATFORM_SAMPLE_TEXTURE2D_ARRAY` | 매크로 | How SAMPLE_TEXTURE2D_ARRAY samples on the platform. Use that macro in shaders. | `core/ShaderLibrary/API/D3D11.hlsl:109` 외 7 |
| `PLATFORM_SAMPLE_TEXTURE3D` | 매크로 | How SAMPLE_TEXTURE3D samples on the platform. Use that macro in shaders. | `core/ShaderLibrary/API/D3D11.hlsl:119` 외 7 |
| `PLATFORM_SAMPLE_TEXTURECUBE` | 매크로 | How SAMPLE_TEXTURECUBE samples on the platform. Use that macro in shaders. | `core/ShaderLibrary/API/D3D11.hlsl:113` 외 7 |
| `PLATFORM_SUPPORTS_BUFFER_ATOMICS_IN_PIXEL_SHADER` | 매크로 | Defined on platforms where a fragment shader can run atomic operations on a buffer. | `core/ShaderLibrary/API/D3D11.hlsl:27` 외 3 |
| `PLATFORM_SUPPORTS_EXPLICIT_BINDING` | 매크로 | Defined on platforms where a shader can bind a resource to a register of its choice. | `core/ShaderLibrary/API/D3D11.hlsl:25` 외 6 |
| `PLATFORM_SUPPORTS_PRIMITIVE_ID_IN_PIXEL_SHADER` | 매크로 | Defined on platforms where a fragment shader can read SV_PrimitiveID. | `core/ShaderLibrary/API/D3D11.hlsl:28` 외 2 |
| `PackMaterialFlags` | 함수 | Deprecated. Packs material flags for the G-buffer; use PackGBufferMaterialFlags instead. | `universal/ShaderLibrary/UnityGBuffer.deprecated.hlsl:135` |
| `PackSH` | 함수 | Packs 27 spherical harmonics coefficients into the seven vectors that SampleSH9 reads. | `core/ShaderLibrary/SphericalHarmonics.hlsl:193` |
| `Parallax` | 함수 | Shifts the UVs of the Standard shader by its height map, for a view direction in tangent space. Returns them unchanged without one. | `<BUILTIN>/UnityStandardInput.cginc:225` |
| `ParallaxOffset1Step` | 함수 | Returns the UV offset of simple parallax mapping, from a height, its scale and the tangent-space view direction. | `<BUILTIN>/UnityStandardUtils.cginc:78` 외 1 |
| `Part1By1` | 함수 | Spreads the 16 low bits of a number, leaving a 0 after each. A step of 2D Morton codes. | `core/Runtime/Sampling/SobolSampling.hlsl:69` 외 1 |
| `Part1By2` | 함수 | Spreads the 10 low bits of a number, leaving two 0s after each. A step of 3D Morton codes. | `core/ShaderLibrary/SpaceFillingCurves.hlsl:18` |
| `ParticlesLitGBufferVertex` | 함수 | Vertex function of the GBuffer pass of URP's lit particle shaders. | `universal/Shaders/Particles/ParticlesSimpleLitGBufferPass.hlsl:116` |
| `PatryApproxLinToPQ` | 함수 | Fastest and least accurate approximation of the PQ curve, good up to 1,400 nits. The input is nits / 100. | `core/ShaderLibrary/HDROutput.hlsl:461` |
| `Pcg` | 함수 | Turns an integer into a random one with the PCG hash. | `core/Runtime/Sampling/Hashes.hlsl:83` |
| `Pcg2d` | 함수 | Turns two integers into two random ones with a PCG hash. | `core/Runtime/Sampling/Hashes.hlsl:90` |
| `Pcg3d` | 함수 | Turns three integers into three random ones with a PCG hash. | `core/Runtime/Sampling/Hashes.hlsl:107` |
| `Pcg4d` | 함수 | Turns four integers into four random ones with a PCG hash. | `core/Runtime/Sampling/Hashes.hlsl:124` |
| `PerLight2D` | 구조체 | Data of one 2D light in URP: matrix, color, position, falloff, angles, volume opacity, shadow intensity and type. | `universal/Shaders/2D/Include/LightingUtility.hlsl:146` |
| `PerPixelWorldNormal` | 함수 | Returns the world-space normal of a Standard shader pixel, with the normal map applied if there is one. | `<BUILTIN>/UnityStandardCore.cginc:113` |
| `PerformRangeReduction` | 함수 | Fits a color to the brightness range of the HDR display, changing only its luminance. | `core/ShaderLibrary/HDROutput.hlsl:615` 외 1 |
| `PerturbNormal` | 함수 | Tilts a normal by the screen-space derivatives of the position and of a height. The base of bump mapping without tangents. | `<BUILTIN>/UnityStandardUtils.cginc:277` |
| `PixelHash` | 함수 | Returns a random number for a pixel, from its position and a seed. | `core/Runtime/Sampling/Hashes.hlsl:143` |
| `PolygonFormFactor` | 함수 | Returns the light that a polygon of 3 to 5 corners sends to a point, as a vector. Does not clip at the horizon. | `core/ShaderLibrary/AreaLighting.hlsl:130` |
| `PolygonIrradiance` | 함수 | Returns the diffuse light that a rectangular area light sends to a point, and its direction vector. | `core/ShaderLibrary/AreaLighting.hlsl:196` |
| `PolygonIrradianceFromVectorFormFactor` | 함수 | Estimates the light above the horizon from the vector that PolygonFormFactor returns. | `core/ShaderLibrary/AreaLighting.hlsl:180` |
| `PopMarker` | 매크로 | Closes the region that PushMarker opened. | `core/ShaderLibrary/Common.hlsl:250` |
| `PowerHeuristic` | 함수 | Weight of a sample when two sampling methods are combined (multiple importance sampling), from their probability densities. | `core/Runtime/Sampling/Common.hlsl:135` |
| `PrepareStack` | 매크로 | Looks up a UV in a virtual texture stack, before its layers are sampled with SampleStack. | `<BUILTIN>/UnityLegacyTextureStack.cginc:253` 외 1 |
| `ProcessUIForHDR` | 함수 | Converts a UI color to the color space of the HDR display and scales it by the paper white brightness. | `core/ShaderLibrary/HDROutput.hlsl:847` |
| `ProjectShadow` | 함수 | Vertex function that stretches the edges of a 2D shadow caster away from the light. | `universal/Shaders/2D/Include/ShadowProjectVertex.hlsl:143` |
| `ProjectedSpaceGeometricNormalFiltering` | 함수 | Lowers the smoothness where the geometric normal changes quickly on the screen, to reduce shimmering highlights. | `core/ShaderLibrary/CommonMaterial.hlsl:224` |
| `PushMarker` | 매크로 | Opens a named region for a GPU debugger on platforms that support it. Empty elsewhere. | `core/ShaderLibrary/Common.hlsl:249` |
| `QrngGlobalSobolBlueNoise2D` | 구조체 | Generator of sample points for path tracing that spreads one Sobol sequence over the screen in Morton order, for blue noise. | `core/Runtime/Sampling/QuasiRandom.hlsl:93` |
| `QrngPcg4D` | 구조체 | Random number generator for path tracing, based on the PCG hash. | `core/Runtime/Sampling/PseudoRandom.hlsl:39` |
| `QrngSobol2D` | 구조체 | Generator of evenly spread sample points for path tracing: a Sobol sequence with Owen scrambling. | `core/Runtime/Sampling/QuasiRandom.hlsl:14` |
| `QrngSobolBlueNoise2D` | 구조체 | Generator of sample points for path tracing whose noise looks like blue noise on the screen. For up to 256 samples per pixel. | `core/Runtime/Sampling/QuasiRandom.hlsl:55` |
| `QrngXorShift` | 구조체 | Random number generator for path tracing, based on xorshift. Small and fast. | `core/Runtime/Sampling/PseudoRandom.hlsl:8` |
| `QuadReadFloat3AcrossDiagonal` | 함수 | Returns the float3 value of the diagonal neighbor in the 2x2 pixel quad. | `core/ShaderLibrary/Common.hlsl:565` |
| `QuadReadFloat3AcrossX` | 함수 | Returns the float3 value of the horizontal neighbor in the 2x2 pixel quad. | `core/ShaderLibrary/Common.hlsl:545` |
| `QuadReadFloat3AcrossY` | 함수 | Returns the float3 value of the vertical neighbor in the 2x2 pixel quad. | `core/ShaderLibrary/Common.hlsl:555` |
| `QuadReadFloat4AcrossDiagonal` | 함수 | Returns the float4 value of the diagonal neighbor in the 2x2 pixel quad. | `core/ShaderLibrary/Common.hlsl:570` |
| `QuadReadFloat4AcrossX` | 함수 | Returns the float4 value of the horizontal neighbor in the 2x2 pixel quad. | `core/ShaderLibrary/Common.hlsl:550` |
| `QuadReadFloat4AcrossY` | 함수 | Returns the float4 value of the vertical neighbor in the 2x2 pixel quad. | `core/ShaderLibrary/Common.hlsl:560` |
| `RANGE_REDUCTION` | 매크로 | Method that PerformRangeReduction uses: one of the HDRRANGEREDUCTION_ constants. | `core/ShaderLibrary/HDROutput.hlsl:568` |
| `REAL_MAX` | 매크로 | Largest value of the real type: that of float or of half. | `core/ShaderLibrary/Common.hlsl:193` |
| `REQUIRES_DYNAMICLIGHTMAP_UV_INTERPOLATOR` | 매크로 | Defined in variants where the vertex shader must pass on the UV of the realtime GI lightmap. | `universal/ShaderLibrary/Lightmaps.hlsl:89` |
| `REQUIRES_LIGHTMAP_UV_INTERPOLATOR` | 매크로 | Defined in variants where the vertex shader must pass on the lightmap UV. | `universal/ShaderLibrary/Lightmaps.hlsl:83` |
| `REQUIRES_VERTEX_SH_INTERPOLATOR` | 매크로 | Defined in variants where the vertex shader must pass on light probe light. | `universal/ShaderLibrary/Lightmaps.hlsl:86` |
| `RRT_SAT_MAT` | 전역 변수 | Matrix that lowers saturation in the ACES reference rendering transform (RRT). | `core/ShaderLibrary/ACES.hlsl:144` |
| `ReadLaneAt` | 함수 | Returns a value from the given lane of the wave. Part of Core's Threading library for compute shaders. | `core/ShaderLibrary/Threading.hlsl:77` 외 8 |
| `ReadLaneFirst` | 함수 | Returns a value from the first active lane of the wave. Part of Core's Threading library for compute shaders. | `core/ShaderLibrary/Threading.hlsl:77` 외 8 |
| `ReadThreadAt` | 함수 | Returns a value from the given thread of the thread group. Part of Core's Threading library for compute shaders. | `core/ShaderLibrary/Threading.hlsl:175` 외 8 |
| `ReadThreadFirst` | 함수 | Returns a value from the first thread of the thread group. Part of Core's Threading library for compute shaders. | `core/ShaderLibrary/Threading.hlsl:175` 외 8 |
| `Rec2020ToRec709` | 전역 변수 | Matrix from linear Rec. 2020 to Rec. 709 primaries. | `<BUILTIN>/UnityColorGamut.cginc:40` |
| `Rec709ToP3D65Mat` | 전역 변수 | Matrix from linear Rec. 709 to P3-D65 primaries. | `<BUILTIN>/UnityColorGamut.cginc:66` |
| `Rec709ToRec2020` | 전역 변수 | Matrix from linear Rec. 709 to Rec. 2020 primaries. | `<BUILTIN>/UnityColorGamut.cginc:33` |
| `RippleFrond` | 함수 | Ripples the fronds of a SpeedTree in the wind. | `<BUILTIN>/SpeedTreeWind.cginc:661` |
| `RotateICtCpToOutputSpace` | 함수 | Converts a color from ICtCp to the color space of the HDR display. | `core/ShaderLibrary/HDROutput.hlsl:420` |
| `RotateICtCpToP3D65` | 함수 | Converts a color from ICtCp to linear P3-D65 in nits. | `core/ShaderLibrary/HDROutput.hlsl:415` |
| `RotateICtCpToPQLMS` | 함수 | Converts ICtCp to PQ-encoded LMS. | `core/ShaderLibrary/HDROutput.hlsl:387` |
| `RotateICtCpToRec2020` | 함수 | Converts a color from ICtCp to linear Rec. 2020 in nits. | `core/ShaderLibrary/HDROutput.hlsl:405` |
| `RotateICtCpToRec709` | 함수 | Converts a color from ICtCp to linear Rec. 709 in nits. | `core/ShaderLibrary/HDROutput.hlsl:410` |
| `RotateICtCpToXYZ` | 함수 | Converts a color from ICtCp to CIE XYZ. | `core/ShaderLibrary/HDROutput.hlsl:398` |
| `RotateLMSToICtCp` | 함수 | Converts linear LMS to ICtCp, encoding it with PQ on the way. | `core/ShaderLibrary/HDROutput.hlsl:261` |
| `RotateLMSToXYZ` | 함수 | Converts LMS cone responses to CIE XYZ. | `core/ShaderLibrary/HDROutput.hlsl:291` |
| `RotateOutputSpaceToICtCp` | 함수 | Converts a color from the color space of the HDR display to ICtCp. | `core/ShaderLibrary/HDROutput.hlsl:276` |
| `RotateOutputSpaceToXYZ` | 함수 | Converts a color from the color space of the HDR display to CIE XYZ. | `core/ShaderLibrary/HDROutput.hlsl:370` |
| `RotateP3D65ToRec2020` | 함수 | Converts a linear color from P3-D65 to Rec. 2020 primaries. | `core/ShaderLibrary/HDROutput.hlsl:165` |
| `RotateP3D65ToRec709` | 함수 | Converts a linear color from P3-D65 to Rec. 709 primaries. | `core/ShaderLibrary/HDROutput.hlsl:154` |
| `RotateP3D65ToXYZ` | 함수 | Converts a linear color from P3-D65 to CIE XYZ. | `core/ShaderLibrary/HDROutput.hlsl:359` |
| `RotatePQLMSToICtCp` | 함수 | Converts PQ-encoded LMS to ICtCp. | `core/ShaderLibrary/HDROutput.hlsl:250` |
| `RotateRec2020ToICtCp` | 함수 | Converts a linear Rec. 2020 color in nits to ICtCp, which keeps brightness apart from color. | `core/ShaderLibrary/HDROutput.hlsl:267` |
| `RotateRec2020ToLMS` | 함수 | Converts a linear Rec. 2020 color to LMS cone responses, the first step to ICtCp. | `core/ShaderLibrary/HDROutput.hlsl:226` |
| `RotateRec2020ToP3D65` | 함수 | Converts a linear color from Rec. 2020 to P3-D65 primaries. | `core/ShaderLibrary/HDROutput.hlsl:144` |
| `RotateRec2020ToXYZ` | 함수 | Converts a linear color from Rec. 2020 to CIE XYZ. | `core/ShaderLibrary/HDROutput.hlsl:348` |
| `RotateRec709ToXYZ` | 함수 | Converts a linear color from Rec. 709 to CIE XYZ. | `core/ShaderLibrary/HDROutput.hlsl:338` |
| `RotateXYZToOutputSpace` | 함수 | Converts a color from CIE XYZ to the color space of the HDR display. | `core/ShaderLibrary/HDROutput.hlsl:322` |
| `RotateXYZToP3D65` | 함수 | Converts a color from CIE XYZ to linear P3-D65. | `core/ShaderLibrary/HDROutput.hlsl:317` |
| `RotateXYZToRec2020` | 함수 | Converts a color from CIE XYZ to linear Rec. 2020. | `core/ShaderLibrary/HDROutput.hlsl:301` |
| `RotateXYZToRec709` | 함수 | Converts a color from CIE XYZ to linear Rec. 709. | `core/ShaderLibrary/HDROutput.hlsl:312` |
| `RoughnessSetup` | 함수 | Reads the surface of the Standard (Roughness setup) shader, from metallic and roughness. | `<BUILTIN>/UnityStandardCore.cginc:208` |
| `SAMPLE_DEPTH_CUBE_TEXTURE` | 매크로 | Samples a depth cubemap in a direction and returns the raw depth. | `<BUILTIN>/HLSLSupport.cginc:403` |
| `SAMPLE_RAW_DEPTH_TEXTURE` | 매크로 | Samples a depth texture and returns all four channels. SAMPLE_DEPTH_TEXTURE returns only the depth. | `<BUILTIN>/HLSLSupport.cginc:400` |
| `SAMPLE_RAW_DEPTH_TEXTURE_LOD` | 매크로 | Like SAMPLE_RAW_DEPTH_TEXTURE, at the mip level in the w of the coordinate. | `<BUILTIN>/HLSLSupport.cginc:402` |
| `SAMPLE_RAW_DEPTH_TEXTURE_PROJ` | 매크로 | Like SAMPLE_RAW_DEPTH_TEXTURE, dividing the coordinate by its w. | `<BUILTIN>/HLSLSupport.cginc:401` |
| `SAMPLE_SHAPE_LIGHT_TEXTURE` | 매크로 | Samples the light texture of a 2D light blend style by its index. | `universal/Shaders/2D/Include/ShapeLightTextures.hlsl:25` |
| `SAMPLE_TEXTURE2D_LIGHT2D` | 매크로 | Samples a texture declared with TEXTURE2D_LIGHT2D. | `universal/Shaders/2D/Include/ShapeLightTextures.hlsl:13` |
| `SAMPLE_UVMAPPING_NORMALMAP_AG` | 매크로 | Like SAMPLE_UVMAPPING_NORMALMAP, for a normal map stored in the A and G channels. | `core/ShaderLibrary/Sampling/SampleUVMapping.hlsl:67` |
| `SAMPLE_UVMAPPING_NORMALMAP_BIAS` | 매크로 | Like SAMPLE_UVMAPPING_NORMALMAP, with a mip bias. | `core/ShaderLibrary/Sampling/SampleUVMapping.hlsl:65` |
| `SAMPLE_UVMAPPING_NORMALMAP_LOD` | 매크로 | Like SAMPLE_UVMAPPING_NORMALMAP, at a mip level. | `core/ShaderLibrary/Sampling/SampleUVMapping.hlsl:64` |
| `SAMPLE_UVMAPPING_NORMALMAP_RGB` | 매크로 | Like SAMPLE_UVMAPPING_NORMALMAP, for a normal map stored in RGB. | `core/ShaderLibrary/Sampling/SampleUVMapping.hlsl:71` |
| `SAMPLE_UVMAPPING_TEXTURE2D_BIAS` | 매크로 | Like SAMPLE_UVMAPPING_TEXTURE2D, with a mip bias. | `core/ShaderLibrary/Sampling/SampleUVMapping.hlsl:61` |
| `SAMPLE_UVMAPPING_TEXTURE2D_LOD` | 매크로 | Like SAMPLE_UVMAPPING_TEXTURE2D, at a mip level. | `core/ShaderLibrary/Sampling/SampleUVMapping.hlsl:60` |
| `SHADOW_VARIABLES` | 매크로 | Declares the 2D shadow texture and its sampler. | `universal/Shaders/2D/Include/LightingUtility.hlsl:55` |
| `SHAPE_LIGHT` | 매크로 | Declares the blend factors and mask filters of a 2D light blend style by its index. | `universal/Shaders/2D/Include/LightingUtility.hlsl:71` |
| `SHAPE_LIGHT_TEXTURE` | 매크로 | Declares the light texture of a 2D light blend style by its index. | `universal/Shaders/2D/Include/ShapeLightTextures.hlsl:16` |
| `SSAO` | 함수 | Fragment function of URP's ambient occlusion pass. | `universal/ShaderLibrary/SSAO.hlsl:441` |
| `ST2084ToLinear` | 함수 | Decodes a PQ (ST 2084) color to linear light, where 1 is 10,000 nits. For the Built-in Render Pipeline. | `<BUILTIN>/UnityColorGamut.cginc:59` |
| `SV_POSITION_QUALIFIERS` | 매크로 | Interpolation modifiers for the SV_Position input of a fragment shader that writes conservative depth. Empty on most platforms. | `core/ShaderLibrary/Common.hlsl:214` |
| `SampleDiffuseBrdf` | 함수 | Picks a random direction for diffuse light around a normal. | `core/Runtime/Sampling/Common.hlsl:29` 외 1 |
| `SampleHenyeyGreenstein` | 함수 | Picks a random scattering direction by the Henyey-Greenstein phase function and returns its probability density. | `core/ShaderLibrary/VolumeRendering.hlsl:234` |
| `SampleLayerAlbedo` | 매크로 | Samples the color texture of terrain layer i and applies the tint of the layer. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:110` |
| `SampleLayerMasks` | 매크로 | Returns the mask values of terrain layer i, from its mask map or from the middle of its range without one. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:121` |
| `SampleLayerNormal` | 매크로 | Samples the normal map of terrain layer i with its strength. Returns a flat normal without normal maps. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:113` 외 1 |
| `SampleProbeVolumeSH9` | 함수 | Samples the spherical harmonics of a light probe proxy volume at a position and adds the light for the normal and its back. | `core/ShaderLibrary/EntityLighting.hlsl:82` 외 1 |
| `SampleSH9` | 함수 | Evaluates light probe coefficients packed in seven vectors for a normal and returns the light color. | `core/ShaderLibrary/SphericalHarmonics.hlsl:107` 외 1 |
| `SampleShadow_ComputeSamples_Tent_3x3` | 함수 | Returns the weights and UVs of the 4 samples that make a 3x3 tent filter for soft shadows. | `core/ShaderLibrary/Shadow/ShadowSamplingTent.hlsl:109` |
| `SampleShadow_ComputeSamples_Tent_5x5` | 함수 | Returns the weights and UVs of the 9 samples that make a 5x5 tent filter for soft shadows. | `core/ShaderLibrary/Shadow/ShadowSamplingTent.hlsl:189` |
| `SampleShadow_ComputeSamples_Tent_7x7` | 함수 | Returns the weights and UVs of the 16 samples that make a 7x7 tent filter for soft shadows. | `core/ShaderLibrary/Shadow/ShadowSamplingTent.hlsl:257` |
| `SampleStack` | 매크로 | Samples one layer of a virtual texture stack. A normal texture sample when virtual texturing is off. | `<BUILTIN>/UnityLegacyTextureStack.cginc:257` 외 1 |
| `SampleTerrainHolesTexture` | 함수 | Samples the terrain's holes texture. The value is 0 in a hole. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:96` |
| `SampleTerrainMetallic` | 함수 | Samples the metallic of the terrain base map and puts the given albedo alpha, the smoothness, in the alpha channel. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:124` |
| `SampleVBufferTrilinear` | 함수 | Reads the volumetric fog texture at a screen UV and a depth slice, with trilinear filtering. | `universal/ShaderLibrary/VolumetricFog.hlsl:68` |
| `ScaleDetailAlbedo` | 함수 | Scales how much a detail albedo brightens or darkens the surface. A value of 0.5 changes nothing. | `universal/Shaders/Utils/DetailMap.hlsl:84` |
| `ShadeTranslucentLights` | 함수 | Returns vertex lighting for the leaves of Tree Editor trees, with light that shines through from behind. | `<BUILTIN>/UnityBuiltin3xTreeLibrary.cginc:85` |
| `SimpleBranchWind` | 함수 | Moves the branches of a SpeedTree back and forth in the wind. | `<BUILTIN>/SpeedTreeWind.cginc:297` |
| `SimpleHDRDisplayToneMapAndOETF` | 함수 | Scales a scene color by paper white and encodes it for the color gamut of the display. For the Built-in Render Pipeline. | `<BUILTIN>/UnityColorGamut.cginc:91` |
| `SmithVisibilityTerm` | 함수 | Generic Smith-Schlick visibility term of a specular BRDF, for a given k. | `<BUILTIN>/UnityStandardBRDF.cginc:111` |
| `SmoothCurve` | 함수 | Smooths values from 0 to 1 with the curve x * x * (3 - 2x). The Built-in tree wind uses it. | `<BUILTIN>/TerrainEngine.cginc:290` |
| `SmoothnessToPerceptualRoughness` | 함수 | Returns 1 - smoothness. | `<BUILTIN>/UnityStandardBRDF.cginc:29` |
| `SmoothnessToRoughness` | 함수 | Returns the roughness (1 - smoothness) squared. | `<BUILTIN>/UnityStandardBRDF.cginc:24` |
| `SoftParticleMulAlbedo` | 함수 | Fades a soft particle: multiplies its color, its alpha or both, as its blend mode needs. | `universal/Shaders/Particles/Particles.hlsl:47` |
| `SolidAngleRectangle` | 함수 | Returns the solid angle that a rectangle covers as seen from a position. | `core/ShaderLibrary/MostRepresentativePoint.hlsl:6` |
| `SpecularGloss` | 함수 | Returns the specular color (rgb) and smoothness (a) of a Standard (Specular setup) material. | `<BUILTIN>/UnityStandardInput.cginc:129` |
| `SpecularSetup` | 함수 | Reads the surface of the Standard (Specular setup) shader, from a specular color and smoothness. | `<BUILTIN>/UnityStandardCore.cginc:191` |
| `SpeedTree7Frag` | 함수 | Fragment function of the forward pass of URP's SpeedTree 7 shaders. | `universal/Shaders/Nature/SpeedTree7CommonPasses.hlsl:153` |
| `SpeedTree7Vert` | 함수 | Vertex function of the forward pass of URP's SpeedTree 7 shaders. | `universal/Shaders/Nature/SpeedTree7BillboardPasses.hlsl:69` 외 1 |
| `SpeedTree8Frag` | 함수 | Fragment function of the forward pass of URP's SpeedTree 8 shader. | `universal/Shaders/Nature/SpeedTree8Passes.hlsl:389` |
| `SpeedTree8Vert` | 함수 | Vertex function of the forward pass of URP's SpeedTree 8 shader. | `universal/Shaders/Nature/SpeedTree8Passes.hlsl:242` |
| `SpeedTreeVert` | 함수 | Vertex function of the Built-in SpeedTree surface shaders: LOD blending, wind and hue variation. | `<BUILTIN>/SpeedTree8Common.cginc:150` 외 1 |
| `SplatmapFinalGBuffer` | 함수 | Final G-buffer modifier of the Built-in terrain shaders: scales the output by the weight of the pass so that passes of four layers add up. | `<BUILTIN>/TerrainSplatmapCommon.cginc:226` |
| `Squash` | 함수 | Flattens a terrain tree toward a plane while it changes to a billboard. | `<BUILTIN>/TerrainEngine.cginc:162` |
| `StackInfo` | 구조체 | Result of a lookup in a virtual texture stack. Only the UV data when virtual texturing is off. | `<BUILTIN>/UnityLegacyTextureStack.cginc:232` 외 1 |
| `TERRAIN_SURFACE_OUTPUT` | 매크로 | Surface output struct that the Built-in terrain shaders use, SurfaceOutput unless the shader sets another. | `<BUILTIN>/TerrainSplatmapCommon.cginc:213` |
| `TEXTURE2D_LIGHT2D` | 매크로 | Declares a texture that the 2D lighting reads, as an array with one slice per eye in the variants that need it. | `universal/Shaders/2D/Include/ShapeLightTextures.hlsl:12` |
| `TRANSFER_NORMALS_LIGHTING` | 매크로 | Fills the interpolators of NORMALS_LIGHTING_COORDS in the vertex function of a 2D light. | `universal/Shaders/2D/Include/LightingUtility.hlsl:29` 외 1 |
| `TRANSFER_SHADOWS` | 매크로 | Writes the UV of the 2D shadow texture in the vertex function of a 2D light. | `universal/Shaders/2D/Include/LightingUtility.hlsl:68` |
| `TerrainAnimateTree` | 함수 | Scales a vertex of a terrain tree, bends it in the wind by the given amount and flattens it when the tree turns into a billboard. | `<BUILTIN>/TerrainEngine.cginc:186` |
| `TerrainBillboardTree` | 함수 | Spreads the vertices of a billboard terrain tree toward the camera. Collapses the tree beyond the draw distance. | `<BUILTIN>/TerrainEngine.cginc:199` |
| `TerrainLitForwardFragment` | 함수 | Forward fragment function of URP's shader for terrain detail meshes. | `universal/Shaders/Terrain/TerrainDetailLitPasses.hlsl:206` |
| `TerrainLitVertex` | 함수 | Vertex function of URP's shader for terrain detail meshes. | `universal/Shaders/Terrain/TerrainDetailLitPasses.hlsl:138` |
| `TexCoords` | 함수 | Returns the UVs of the Standard shader: main maps (xy) and detail maps (zw), with their tiling and offset. | `<BUILTIN>/UnityStandardInput.cginc:70` |
| `ToFragmentOutput` | 함수 | Writes the color of a 2D light to the render target of its blend style. | `universal/Shaders/2D/Include/LightingUtility.hlsl:112` |
| `TransformWindVectorFromWorldToLocalSpace` | 함수 | Transforms the wind vector of SpeedTree from world to object space without the scale of the object. | `<BUILTIN>/SpeedTreeShaderLibrary.cginc:74` |
| `TreeVertBark` | 함수 | Vertex modifier for the bark of Tree Editor trees: applies scale, wind and squash. | `<BUILTIN>/UnityBuiltin3xTreeLibrary.cginc:112` |
| `TreeVertLeaf` | 함수 | Vertex modifier for the leaves of Tree Editor trees: turns leaf quads to the camera, applies wind and squash. | `<BUILTIN>/UnityBuiltin3xTreeLibrary.cginc:124` |
| `TriangleWave` | 함수 | Returns a triangle wave from 0 to 1 that repeats every 1 unit. | `<BUILTIN>/SpeedTreeWind.cginc:60` 외 1 |
| `TrigApproximate` | 함수 | Cheap stand-in for sine: a smoothed triangle wave from -1 to 1 that repeats every 1 unit. | `<BUILTIN>/SpeedTreeWind.cginc:69` |
| `UNITY_ALLOWED_MRT_COUNT` | 매크로 | How many render targets a shader may write at once on the platform. | `<BUILTIN>/HLSLSupport.cginc:113` |
| `UNITY_ARGS_TEX2DARRAY` | 매크로 | Declares a function parameter that takes a 2D texture array with its sampler. Pass the argument with UNITY_PASS_TEX2DARRAY. | `<BUILTIN>/HLSLSupport.cginc:523` |
| `UNITY_ATTEN_CHANNEL` | 매크로 | Channel of the Built-in attenuation textures that holds the attenuation. | `<BUILTIN>/HLSLSupport.cginc:670` |
| `UNITY_CONSERVE_ENERGY_MONOCHROME` | 매크로 | 1 to darken the diffuse color of the specular setup by one value, not per channel. | `<BUILTIN>/UnityStandardConfig.cginc:17` |
| `UNITY_DECLARE_FRAMEBUFFER_INPUT_FLOAT` | 매크로 | Declares a framebuffer input with float values: a render target of the same render pass, read at the current pixel. | `<BUILTIN>/HLSLSupport.cginc:888` |
| `UNITY_DECLARE_FRAMEBUFFER_INPUT_HALF` | 매크로 | Declares a framebuffer input with half values: a render target of the same render pass, read at the current pixel. | `<BUILTIN>/HLSLSupport.cginc:889` |
| `UNITY_DECLARE_FRAMEBUFFER_INPUT_INT` | 매크로 | Declares a framebuffer input with int values: a render target of the same render pass, read at the current pixel. | `<BUILTIN>/HLSLSupport.cginc:890` |
| `UNITY_DECLARE_FRAMEBUFFER_INPUT_UINT` | 매크로 | Declares a framebuffer input with uint values: a render target of the same render pass, read at the current pixel. | `<BUILTIN>/HLSLSupport.cginc:891` |
| `UNITY_DECLARE_TEX2DARRAY_NOSAMPLER` | 매크로 | Declares a 2D texture array without a sampler, to be sampled with that of another texture. | `<BUILTIN>/HLSLSupport.cginc:521` |
| `UNITY_DECLARE_TEX2D_FLOAT` | 매크로 | Declares a 2D texture with float precision and its sampler. | `<BUILTIN>/HLSLSupport.cginc:479` |
| `UNITY_DECLARE_TEX2D_HALF` | 매크로 | Declares a 2D texture with half precision and its sampler. | `<BUILTIN>/HLSLSupport.cginc:478` |
| `UNITY_DECLARE_TEX2D_NOSAMPLER_FLOAT` | 매크로 | Declares a 2D texture with float precision and no sampler. | `<BUILTIN>/HLSLSupport.cginc:481` |
| `UNITY_DECLARE_TEX2D_NOSAMPLER_HALF` | 매크로 | Declares a 2D texture with half precision and no sampler. | `<BUILTIN>/HLSLSupport.cginc:480` |
| `UNITY_DECLARE_TEX3D` | 매크로 | Declares a 3D texture and its sampler. | `<BUILTIN>/HLSLSupport.cginc:501` |
| `UNITY_DECLARE_TEX3D_FLOAT` | 매크로 | Declares a 3D texture with float precision and its sampler. | `<BUILTIN>/HLSLSupport.cginc:513` |
| `UNITY_DECLARE_TEX3D_HALF` | 매크로 | Declares a 3D texture with half precision and its sampler. | `<BUILTIN>/HLSLSupport.cginc:514` |
| `UNITY_DECLARE_TEX3D_NOSAMPLER` | 매크로 | Declares a 3D texture without a sampler, to be sampled with that of another texture. | `<BUILTIN>/HLSLSupport.cginc:502` |
| `UNITY_DECLARE_TEXCUBEARRAY` | 매크로 | Declares a cubemap array and its sampler. | `<BUILTIN>/HLSLSupport.cginc:535` |
| `UNITY_DECLARE_TEXCUBE_SHADOWMAP` | 매크로 | Declares a cubemap shadow map and its comparison sampler. | `<BUILTIN>/HLSLSupport.cginc:424` |
| `UNITY_DISPLAY_ORIENTATION_PRETRANSFORM` | 매크로 | Rotation of the display that the shader applies itself on Vulkan: one of the four constants ending in _0, _90, _180 and _270. | `<BUILTIN>/HLSLSupport.cginc:988` |
| `UNITY_DISPLAY_ORIENTATION_PRETRANSFORM_0` | 매크로 | Value of UNITY_DISPLAY_ORIENTATION_PRETRANSFORM for a display that is not rotated. | `<BUILTIN>/HLSLSupport.cginc:975` |
| `UNITY_DISPLAY_ORIENTATION_PRETRANSFORM_180` | 매크로 | Value of UNITY_DISPLAY_ORIENTATION_PRETRANSFORM for a display rotated by 180 degrees. | `<BUILTIN>/HLSLSupport.cginc:977` |
| `UNITY_DISPLAY_ORIENTATION_PRETRANSFORM_270` | 매크로 | Value of UNITY_DISPLAY_ORIENTATION_PRETRANSFORM for a display rotated by 270 degrees. | `<BUILTIN>/HLSLSupport.cginc:978` |
| `UNITY_DISPLAY_ORIENTATION_PRETRANSFORM_90` | 매크로 | Value of UNITY_DISPLAY_ORIENTATION_PRETRANSFORM for a display rotated by 90 degrees. | `<BUILTIN>/HLSLSupport.cginc:976` |
| `UNITY_FASTOPT` | 매크로 | HLSL loop attribute fastopt on platforms that have it, which makes the compiler optimize less but faster. Empty elsewhere. | `<BUILTIN>/HLSLSupport.cginc:733` |
| `UNITY_FORCE_MAX_INSTANCE_COUNT` | 매크로 | Number of instances per batch that the shader asks for with the instancing option forcemaxcount. | `<BUILTIN>/UnityInstancing.cginc:32` |
| `UNITY_GI` | 매크로 | Computes the global illumination of a surface shader pixel with a reflection fit to its smoothness. | `<BUILTIN>/UnityPBSLighting.cginc:49` |
| `UNITY_HANDLE_CORRECTLY_NEGATIVE_NDOTV` | 매크로 | Set to 1 to fix normals that face away from the camera exactly in BRDF1. With 0 it takes the absolute value, which is cheaper. | `<BUILTIN>/UnityStandardBRDF.cginc:246` |
| `UNITY_INSTANCED_ARRAY_SIZE` | 매크로 | Length of the arrays that hold per-instance values. | `<BUILTIN>/UnityInstancing.cginc:222` 외 1 |
| `UNITY_LIGHT2D_DATA` | 매크로 | Declares the variables of the 2D light being drawn. | `universal/Shaders/2D/Include/LightingUtility.hlsl:189` |
| `UNITY_MATRIX_TEXTURE0` | 매크로 | Texture matrix of the old fixed-function pipeline. It is always the identity now. | `<BUILTIN>/UnityShaderVariables.cginc:324` |
| `UNITY_PACK_WORLDPOS_WITH_TANGENT` | 매크로 | 1 when the Standard shader packs the world position into the w of its tangent basis. | `<BUILTIN>/UnityStandardConfig.cginc:89` |
| `UNITY_PASS_TEX2DARRAY` | 매크로 | Passes a 2D texture array with its sampler to a parameter declared with UNITY_ARGS_TEX2DARRAY. | `<BUILTIN>/HLSLSupport.cginc:524` |
| `UNITY_READ_FRAMEBUFFER_INPUT` | 매크로 | Reads a framebuffer input at the current pixel, by its index and the pixel position. | `<BUILTIN>/HLSLSupport.cginc:893` |
| `UNITY_READ_FRAMEBUFFER_INPUT_MS` | 매크로 | Reads one sample of a multisampled framebuffer input at the current pixel. | `<BUILTIN>/HLSLSupport.cginc:902` |
| `UNITY_REQUIRE_ADVANCED_BLEND` | 매크로 | Tells OpenGL ES 3 that the shader uses an advanced blend mode. Empty on other platforms. | `<BUILTIN>/HLSLSupport.cginc:383` |
| `UNITY_REQUIRE_FRAG_WORLDPOS` | 매크로 | 1 when the Standard shader needs the world position per pixel. | `<BUILTIN>/UnityStandardConfig.cginc:83` |
| `UNITY_SAMPLE_DEPTH` | 매크로 | Deprecated. Takes the depth out of a texture sample; use SAMPLE_DEPTH_TEXTURE instead. | `<BUILTIN>/HLSLSupport.cginc:406` |
| `UNITY_SAMPLE_TEX2DARRAY_SAMPLER` | 매크로 | Samples a 2D texture array with the sampler of another texture. The z of the coordinate is the slice. | `<BUILTIN>/HLSLSupport.cginc:532` |
| `UNITY_SAMPLE_TEX2DARRAY_SAMPLER_LOD` | 매크로 | Samples a 2D texture array at a mip level with the sampler of another texture. The z of the coordinate is the slice. | `<BUILTIN>/HLSLSupport.cginc:531` |
| `UNITY_SAMPLE_TEX2D_LOD` | 매크로 | Samples a texture declared with UNITY_DECLARE_TEX2D at a mip level. | `<BUILTIN>/HLSLSupport.cginc:468` |
| `UNITY_SAMPLE_TEX2D_SAMPLER_LOD` | 매크로 | Samples a 2D texture at a mip level with the sampler of another texture. | `<BUILTIN>/HLSLSupport.cginc:469` |
| `UNITY_SAMPLE_TEX3D` | 매크로 | Samples a 3D texture declared with UNITY_DECLARE_TEX3D. | `<BUILTIN>/HLSLSupport.cginc:503` |
| `UNITY_SAMPLE_TEX3D_LOD` | 매크로 | Samples a 3D texture declared with UNITY_DECLARE_TEX3D at a mip level. | `<BUILTIN>/HLSLSupport.cginc:505` |
| `UNITY_SAMPLE_TEX3D_SAMPLER_LOD` | 매크로 | Samples a 3D texture at a mip level with the sampler of another texture. | `<BUILTIN>/HLSLSupport.cginc:506` |
| `UNITY_SAMPLE_TEXCUBEARRAY` | 매크로 | Samples a cubemap array. The w of the coordinate is the cubemap's index. | `<BUILTIN>/HLSLSupport.cginc:550` |
| `UNITY_SAMPLE_TEXCUBEARRAY_LOD` | 매크로 | Samples a cubemap array at a mip level. The w of the coordinate is the cubemap's index. | `<BUILTIN>/HLSLSupport.cginc:551` |
| `UNITY_SAMPLE_TEXCUBE_SAMPLER` | 매크로 | Samples a cubemap with the sampler of another texture. | `<BUILTIN>/HLSLSupport.cginc:499` |
| `UNITY_SAMPLE_TEXCUBE_SAMPLER_LOD` | 매크로 | Samples a cubemap at a mip level with the sampler of another texture. Used for the second reflection probe. | `<BUILTIN>/HLSLSupport.cginc:498` |
| `UNITY_SAMPLE_TEXCUBE_SHADOW` | 매크로 | Compares a depth with a cubemap shadow map. The coordinate holds the direction (xyz) and the depth (w). | `<BUILTIN>/HLSLSupport.cginc:431` |
| `UNITY_SEPARATE_TEXTURE_SAMPLER` | 매크로 | Defined on platforms where textures and samplers are separate objects, so that one sampler can serve several textures. | `<BUILTIN>/HLSLSupport.cginc:459` |
| `UNITY_SETUP_BRDF_INPUT` | 매크로 | Which function reads the surface of a Standard shader: MetallicSetup, SpecularSetup or RoughnessSetup. | `<BUILTIN>/UnityStandardCore.cginc:188` |
| `UNITY_SPECCUBE_LOD_EXPONENT` | 매크로 | Exponent once used to turn roughness into a reflection mip level: 1.5. | `<BUILTIN>/UnityStandardConfig.cginc:6` |
| `UNITY_SUPPORT_STEREO_INSTANCING` | 매크로 | Defined on platforms that can draw both eyes in one instanced draw. | `<BUILTIN>/UnityInstancing.cginc:36` 외 1 |
| `UNITY_USE_LIGHTMAPST_ARRAY` | 매크로 | Defined when the lightmap tiling and offset are kept per instance. | `<BUILTIN>/UnityInstancing.cginc:257` 외 1 |
| `UNITY_USE_LODFADE_ARRAY` | 매크로 | Defined when the LOD fade value is kept per instance. | `<BUILTIN>/UnityInstancing.cginc:247` 외 1 |
| `UNITY_USE_RENDERINGLAYER_ARRAY` | 매크로 | Defined when the rendering layers are kept per instance. | `<BUILTIN>/UnityInstancing.cginc:251` 외 1 |
| `UNITY_USE_SHCOEFFS_ARRAYS` | 매크로 | Defined when the light probe coefficients are kept per instance. | `<BUILTIN>/UnityInstancing.cginc:266` 외 1 |
| `UNITY_domain` | 매크로 | Tessellation attribute for the patch shape, such as tri. Written before the hull and the domain shader. | `<BUILTIN>/HLSLSupport.cginc:714` |
| `UNITY_outputcontrolpoints` | 매크로 | Tessellation attribute for the number of control points the hull shader outputs. Written before the hull shader. | `<BUILTIN>/HLSLSupport.cginc:718` |
| `UNITY_outputtopology` | 매크로 | Tessellation attribute for the primitives that are made, such as triangle_cw. Written before the hull shader. | `<BUILTIN>/HLSLSupport.cginc:716` |
| `UNITY_partitioning` | 매크로 | Tessellation attribute for how edges are divided, such as fractional_odd. Written before the hull shader. | `<BUILTIN>/HLSLSupport.cginc:715` |
| `UNITY_patchconstantfunc` | 매크로 | Tessellation attribute that names the function with the tessellation factors. Written before the hull shader. | `<BUILTIN>/HLSLSupport.cginc:717` |
| `URP_LIGHT_COOKIE_FORMAT_ALPHA` | 매크로 | Cookie format constant of URP for a cookie in the alpha channel. | `universal/ShaderLibrary/LightCookie/LightCookieTypes.hlsl:10` |
| `URP_LIGHT_COOKIE_FORMAT_NONE` | 매크로 | Cookie format constant of URP for a light without a cookie. | `universal/ShaderLibrary/LightCookie/LightCookieTypes.hlsl:8` |
| `URP_LIGHT_COOKIE_FORMAT_RED` | 매크로 | Cookie format constant of URP for a cookie in the red channel. | `universal/ShaderLibrary/LightCookie/LightCookieTypes.hlsl:11` |
| `URP_LIGHT_COOKIE_FORMAT_RGB` | 매크로 | Cookie format constant of URP for a color cookie. | `universal/ShaderLibrary/LightCookie/LightCookieTypes.hlsl:9` |
| `URP_LIGHT_TYPE_AREA` | 매크로 | Light type constant of URP for a rectangular area light. | `universal/ShaderLibrary/UnityTypes.hlsl:17` |
| `URP_LIGHT_TYPE_DISC` | 매크로 | Light type constant of URP for a disc area light. | `universal/ShaderLibrary/UnityTypes.hlsl:19` |
| `UnifiedSpriteDeform` | 함수 | Reads the position of a sprite vertex that a compute shader has already deformed. | `universal/Shaders/2D/Include/Core2D.hlsl:97` |
| `UniformHemisphereSample` | 함수 | Picks a random direction in the hemisphere around a normal, every direction equally likely. | `core/Runtime/Sampling/Common.hlsl:125` |
| `UnityBuildTexture2DStructNoTexelSize` | 매크로 | Builds a UnityTexture2D for a texture that has no _TexelSize variable. | `core/ShaderLibrary/Texture.hlsl:78` |
| `UnityDeferredSampleRealtimeShadow` | 함수 | Returns the realtime shadow of the light being drawn in the Built-in deferred path. | `<BUILTIN>/UnityDeferredLibrary.cginc:91` |
| `UnityDeferredSampleShadowMask` | 함수 | Returns the baked shadow of the light being drawn, from the shadow mask in the G-buffer. | `<BUILTIN>/UnityDeferredLibrary.cginc:78` |
| `UnityLightmappingAlbedo` | 함수 | Returns the albedo that the lightmapper uses: the diffuse color plus some of the specular color of rough metals. | `<BUILTIN>/UnityStandardMeta.cginc:44` |
| `UnityMeta_pbrAlbedo` | 함수 | Marks the pixels whose albedo is too dark, too bright or does not match the chosen material. Used by the Scene view. | `<BUILTIN>/UnityMetaPass.cginc:135` |
| `UnityMeta_pbrMetalspec` | 함수 | Marks the metal pixels whose specular color is outside of the plausible range. Used by the Scene view. | `<BUILTIN>/UnityMetaPass.cginc:211` |
| `UnityObjectToClipPosInstanced` | 함수 | Transforms an object-space position to clip space under instancing. UnityObjectToClipPos calls it, so shaders do not need to. | `<BUILTIN>/UnityInstancing.cginc:361` 외 1 |
| `UnityObjectToClipPosODS` | 함수·매크로 | Transforms an object-space position to clip space for a stereo 360-degree capture, which shifts each eye by the direction to the point. | `<BUILTIN>/UnityInstancing.cginc:374` 외 1 |
| `UnityObjectToClipPosODSInstanced` | 함수 | The instanced form of UnityObjectToClipPosODS, for stereo 360-degree captures. | `<BUILTIN>/UnityInstancing.cginc:348` |
| `UnityRayTracingFetchTriangleIndices` | 함수 | Returns the three vertex indices of the triangle a ray has hit, from its primitive index. | `<BUILTIN>/UnityRayTracingMeshUtils.cginc:159` |
| `UnityRayTracingFetchVertexAttribute2` | 함수 | Reads a vertex attribute with two values, such as a UV, in a hit shader. The type is a kVertexAttribute constant. | `<BUILTIN>/UnityRayTracingMeshUtils.cginc:209` |
| `UnityRayTracingFetchVertexAttribute3` | 함수 | Reads a vertex attribute with three values, such as a normal, in a hit shader. The type is a kVertexAttribute constant. | `<BUILTIN>/UnityRayTracingMeshUtils.cginc:256` |
| `UnityRayTracingFetchVertexAttribute4` | 함수 | Reads a vertex attribute with four values, such as a tangent, in a hit shader. The type is a kVertexAttribute constant. | `<BUILTIN>/UnityRayTracingMeshUtils.cginc:310` |
| `UnityRayTracingHasVertexAttribute` | 함수 | Returns whether the mesh a ray has hit has the given vertex attribute. | `<BUILTIN>/UnityRayTracingMeshUtils.cginc:201` |
| `UnitySampleShadowmap_PCF3x3Gaussian` | 함수 | Samples a shadow map with a 3x3 filter that is close to a Gaussian blur. | `<BUILTIN>/UnityShadowLibrary.cginc:683` |
| `UnitySampleShadowmap_PCF3x3Tent` | 함수 | Samples a shadow map with a 3x3 tent filter, in 4 samples. | `<BUILTIN>/UnityShadowLibrary.cginc:526` |
| `UnitySampleShadowmap_PCF5x5Gaussian` | 함수 | Samples a shadow map with a 5x5 filter that is close to a Gaussian blur. | `<BUILTIN>/UnityShadowLibrary.cginc:726` |
| `UnitySampleShadowmap_PCF5x5Tent` | 함수 | Samples a shadow map with a 5x5 tent filter, in 9 samples. | `<BUILTIN>/UnityShadowLibrary.cginc:571` |
| `UnitySampleShadowmap_PCF7x7Tent` | 함수 | Samples a shadow map with a 7x7 tent filter, in 16 samples. | `<BUILTIN>/UnityShadowLibrary.cginc:622` |
| `UnitySetupCompoundMatrices` | 함수 | Computes the MV and MVP matrices of the current instance. UNITY_SETUP_INSTANCE_ID calls it. | `<BUILTIN>/UnityInstancing.cginc:194` 외 1 |
| `UnitySetupInstanceID` | 함수 | Sets unity_InstanceID from the vertex or fragment input. UNITY_SETUP_INSTANCE_ID calls it. | `<BUILTIN>/UnityInstancing.cginc:172` 외 1 |
| `UnitySkinSprite` | 함수 | Moves a sprite vertex by its bones on the GPU: up to four bones with their weights. | `universal/Shaders/2D/Include/Core2D.hlsl:110` |
| `UniversalTerrainLit` | 함수 | Lights terrain detail meshes in URP: vertex lighting darkened by the main light's shadow, plus baked light. | `universal/Shaders/Terrain/TerrainDetailLitPasses.hlsl:106` 외 1 |
| `UnlitFragment` | 함수 | Fragment function of the unlit pass of URP's 2D shaders. | `universal/Shaders/2D/Mesh2D-Lit-Default.shader:139` 외 5 |
| `UnlitVertex` | 함수 | Vertex function of the unlit pass of URP's 2D shaders. | `universal/Shaders/2D/Mesh2D-Lit-Default.shader:134` 외 5 |
| `UnpackFloatInt10bit` | 함수 | Splits a 10-bit value into the float and the integer packed in it. | `core/ShaderLibrary/Packing.hlsl:461` |
| `UnpackFloatInt16bit` | 함수 | Splits a 16-bit value into the float and the integer packed in it. | `core/ShaderLibrary/Packing.hlsl:471` |
| `UnpackFromR7G7B6` | 함수 | Unpacks three values from 0 to 1 that were packed into 20 bits: 7, 7 and 6. | `core/ShaderLibrary/Packing.hlsl:616` |
| `UnpackMaterialFlags` | 함수 | Deprecated. Unpacks material flags from the G-buffer; use UnpackGBufferMaterialFlags instead. | `universal/ShaderLibrary/UnityGBuffer.deprecated.hlsl:141` |
| `UnpackScaleNormalDXT5nm` | 함수 | Decodes a normal map sample stored in AG (DXT5nm) and scales its strength. | `<BUILTIN>/UnityStandardUtils.cginc:98` |
| `UnpackScaleNormalRGorAG` | 함수 | Decodes a normal map sample stored in RG or AG and scales its strength. | `<BUILTIN>/UnityStandardUtils.cginc:111` |
| `UseDetailMapMul2X` | 함수 | Returns whether the material uses detail maps at their normal strength (_DETAIL_MULX2). | `universal/Shaders/Utils/DetailMap.hlsl:42` |
| `UseDetailMapScaled` | 함수 | Returns whether the material uses detail maps with a strength of their own (_DETAIL_SCALED). | `universal/Shaders/Utils/DetailMap.hlsl:56` |
| `UseOcclusionMap` | 함수 | Returns whether the material uses an occlusion map (_OCCLUSIONMAP). | `universal/Shaders/Utils/OcclusionMap.hlsl:27` |
| `VFXApplyFog` | 함수 | Applies the scene fog to a particle's color, by the blend mode of the particle. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:220` |
| `VFXApplyShadowBias` | 함수 | Moves a position by the shadow bias of the light whose shadow map is being rendered, for Visual Effect Graph. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:164` 외 1 |
| `VFXApplyVolumetricFog` | 함수 | Applies the volumetric fog to a transparent particle's color, by the blend mode of the particle. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:205` |
| `VFXEncodeMotionVector` | 함수 | Writes a motion vector to the output color of the motion vector pass, for Visual Effect Graph. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:39` |
| `VFXGetCameraWorldDirection` | 함수 | Returns the direction the camera looks in, in world space, for Visual Effect Graph. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:239` |
| `VFXGetInputData` | 함수 | Fills the InputData of URP's lighting for a lit particle of Visual Effect Graph. | `universal/Runtime/VFXGraph/Shaders/VFXLit.hlsl:23` |
| `VFXGetNormalizedScreenSpaceUV` | 함수 | Returns the screen UV from 0 to 1 of a pixel position, for Visual Effect Graph. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:34` |
| `VFXGetObjectToWorldMatrix` | 함수 | Returns the object-to-world matrix of the visual effect, not that of a single particle. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:44` |
| `VFXGetPositionRWS` | 함수 | Returns the world position of a particle's pixel, or 0 when the output does not carry it. | `universal/Runtime/VFXGraph/Shaders/VFXLit.hlsl:14` |
| `VFXGetSurfaceData` | 함수 | Fills the SurfaceData of URP's lighting for a lit particle of Visual Effect Graph. | `universal/Runtime/VFXGraph/Shaders/VFXLit.hlsl:208` |
| `VFXGetViewToWorldMatrix` | 함수 | Returns the view-to-world matrix, for Visual Effect Graph. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:136` |
| `VFXGetViewWorldPosition` | 함수 | Returns the world position of the camera, for Visual Effect Graph. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:131` |
| `VFXGetWorldToObjectMatrix` | 함수 | Returns the world-to-object matrix of the visual effect, not that of a single particle. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:54` |
| `VFXGetWorldToViewRotMatrix` | 함수 | Returns the rotation part of the world-to-view matrix, for Visual Effect Graph. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:126` |
| `VFXSampleDepth` | 함수 | Returns the scene depth at a pixel position, for soft particles and collisions in Visual Effect Graph. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:153` |
| `VFXTransformFinalColor` | 함수 | Applies the last changes to a particle's color in Visual Effect Graph, such as decals and the debug views. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:188` |
| `VFXTransformPositionObjectToClip` | 함수 | Transforms an object-space position to clip space, for Visual Effect Graph. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:79` |
| `VFXTransformPositionObjectToNonJitteredClip` | 함수 | Transforms an object-space position to clip space without the TAA jitter, for motion vectors in Visual Effect Graph. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:85` |
| `VFXTransformPositionObjectToPreviousClip` | 함수 | Transforms an object-space position to the clip space of the previous frame, with the object matrix of that frame. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:96` |
| `VFXTransformPositionWorldToCameraRelative` | 함수 | Returns the world-space position unchanged in URP, which has no camera-relative rendering. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:107` |
| `VFXTransformPositionWorldToClip` | 함수 | Transforms a world-space position to clip space, for Visual Effect Graph. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:64` |
| `VFXTransformPositionWorldToNonJitteredClip` | 함수 | Transforms a world-space position to clip space without the TAA jitter, for motion vectors in Visual Effect Graph. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:69` |
| `VFXTransformPositionWorldToPreviousClip` | 함수 | Transforms a world-space position to the clip space of the previous frame, for motion vectors in Visual Effect Graph. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:74` |
| `VFXTransformPositionWorldToView` | 함수 | Transforms a world-space position to view space, for Visual Effect Graph. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:102` |
| `VFXTransformPreviousObjectToWorld` | 함수 | Transforms an object-space position to world space with the object matrix of the previous frame, for Visual Effect Graph. | `universal/Runtime/VFXGraph/Shaders/VFXCommon.hlsl:91` |
| `VTProperty` | 구조체 | Virtual texture property of Shader Graph, with up to four layers. | `core/ShaderLibrary/TextureStack.hlsl:349` |
| `VertQuad` | 함수 | Vertex function of the Core blit shaders that draws a quad: copies a rectangle of the source to a rectangle of the target. | `core/Runtime/Utilities/Blit.hlsl:55` 외 1 |
| `VertQuadPadding` | 함수 | Like VertQuad, with extra texels around the image. Used to fill the borders of an atlas entry. | `core/Runtime/Utilities/Blit.hlsl:70` |
| `VertexGIForward` | 함수 | Returns lightmap UVs, or ambient light for objects without lightmaps, in the vertex function of the Standard shader. | `<BUILTIN>/UnityStandardCore.cginc:325` |
| `VertexOutputDeferred` | 구조체 | Interpolators of the Deferred pass of the Standard shader. | `<BUILTIN>/UnityStandardCore.cginc:546` |
| `VertexOutputForwardAdd` | 구조체 | Interpolators of the ForwardAdd pass of the Standard shader. | `<BUILTIN>/UnityStandardCore.cginc:456` |
| `VertexOutputForwardBase` | 구조체 | Interpolators of the ForwardBase pass of the Standard shader. | `<BUILTIN>/UnityStandardCore.cginc:355` |
| `ViewSpacePosAtScreenUV` | 함수 | Rebuilds a position in view space from a screen UV and a device depth. | `universal/ShaderLibrary/NormalReconstruction.hlsl:23` 외 1 |
| `VolumetricFogSliceCoord` | 함수 | Converts a linear eye depth to the depth coordinate of the volumetric fog texture. | `universal/ShaderLibrary/VolumetricFog.hlsl:61` |
| `WPOS` | 매크로 | Old name of the VPOS semantic, the pixel position on the screen. | `<BUILTIN>/HLSLSupport.cginc:747` |
| `WavingGrassBillboardVert` | 함수 | Vertex modifier for terrain grass drawn as billboards: turns them to the camera and moves them in the wind. | `<BUILTIN>/TerrainEngine.cginc:150` 외 1 |
| `WavingGrassVert` | 함수 | Vertex modifier for terrain grass drawn as meshes. The vertex color's alpha is how much the wind moves the vertex. | `<BUILTIN>/TerrainEngine.cginc:141` 외 1 |
| `XYZ_2_AP1_MAT` | 전역 변수 | Matrix from CIE XYZ to ACEScg (AP1) primaries. | `core/ShaderLibrary/ACES.hlsl:112` |
| `XYZ_2_DCIP3_MAT` | 전역 변수 | Matrix from CIE XYZ to linear DCI-P3. | `core/ShaderLibrary/ACES.hlsl:130` |
| `XYZ_2_P3D65_MAT` | 전역 변수 | Matrix from CIE XYZ to linear P3-D65. | `core/ShaderLibrary/ACES.hlsl:136` |
| `XYZ_2_REC2020_MAT` | 전역 변수 | Matrix from CIE XYZ to linear Rec. 2020. | `core/ShaderLibrary/ACES.hlsl:124` |
| `XYZ_2_xyY` | 함수 | Converts a CIE XYZ color to xyY: chromaticity (xy) and luminance (Y). | `core/ShaderLibrary/ACES.hlsl:718` |
| `XorShift32` | 함수 | Returns the next state of a small xorshift random generator. A state of 0 stays 0. | `core/Runtime/Sampling/Hashes.hlsl:73` |
| `YCOCG_CHROMA_BIAS` | 매크로 | Offset that keeps YCoCg chroma positive in an 8-bit texture: 128/255. | `core/ShaderLibrary/Color.hlsl:213` |
| `YCoCgCheckBoardEdgeFilter` | 함수 | Rebuilds the missing chroma of a pixel in a checkerboard YCoCg image from neighbors of similar brightness. | `core/ShaderLibrary/Color.hlsl:240` |
| `Y_2_linCV` | 함수 | Maps luminance in nits to 0 to 1 between the black and the white of a display. | `core/ShaderLibrary/ACES.hlsl:713` |
| `ZeroIndirect` | 함수 | Returns indirect light of zero, for additive light passes. | `<BUILTIN>/UnityStandardCore.cginc:68` |
| `_AdditionalLightsCookieAtlasTextureFormat` | 전역 변수 | Channels to read from the cookie atlas of the additional lights: one of the URP_LIGHT_COOKIE_FORMAT_ constants. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:121` |
| `_AdditionalLightsCookieAtlasUVRects` | 전역 변수 | Rectangle of each additional light's cookie in the cookie atlas, as UV scale (xy) and offset (zw). | `universal/ShaderLibrary/LightCookie/LightCookieInput.hlsl:24` |
| `_AdditionalLightsCookieEnableBits` | 전역 변수 | One bit per additional light that tells whether it has a cookie, 32 lights to an element. | `universal/ShaderLibrary/LightCookie/LightCookieInput.hlsl:26` |
| `_AdditionalLightsLightTypes` | 전역 변수 | Type of each additional light, in x. The values are the URP_LIGHT_TYPE_ constants. | `universal/ShaderLibrary/LightCookie/LightCookieInput.hlsl:25` |
| `_AdditionalLightsWorldToLights` | 전역 변수 | Matrix from world space to the space of each additional light, for reading its cookie. | `universal/ShaderLibrary/LightCookie/LightCookieInput.hlsl:23` |
| `_AnalyticFogBaseHeight` | 전역 변수 | Height up to which the fog that is computed by formula has its full density. | `universal/ShaderLibrary/VolumetricFog.hlsl:55` |
| `_AnalyticFogColor` | 전역 변수 | Color of the fog that is computed by formula. | `universal/ShaderLibrary/VolumetricFog.hlsl:49` |
| `_AnalyticFogEnabled` | 전역 변수 | 1 when fog is computed by formula beyond the volumetric fog, 0 otherwise. | `universal/ShaderLibrary/VolumetricFog.hlsl:52` |
| `_AnalyticFogExponents` | 전역 변수 | How the fog that is computed by formula thins out with height: 1/H (x) and H (y). | `universal/ShaderLibrary/VolumetricFog.hlsl:56` |
| `_AnalyticFogExtinction` | 전역 변수 | Density of the fog that is computed by formula, per meter. | `universal/ShaderLibrary/VolumetricFog.hlsl:53` |
| `_BillboardShadowFade` | 전역 변수 | How much of the shadows on SpeedTree 8 billboards is removed, from 0 to 1. | `universal/Shaders/Nature/SpeedTree8Input.hlsl:56` |
| `_BlitDecodeInstructions` | 전역 변수 | HDR decode values of the cubemap that a blit reads, for DecodeHDREnvironment. | `core/Runtime/Utilities/Blit.hlsl:25` |
| `_BlitTexArraySlice` | 전역 변수 | Slice of the texture array that a blit reads. | `core/Runtime/Utilities/Blit.hlsl:24` |
| `_CameraDepthAttachment` | 전역 변수 | Depth texture of the camera that a copy depth pass reads. | `universal/Shaders/Utils/CopyDepthPass.hlsl:29` 외 1 |
| `_CameraPosition` | 전역 변수 | Camera position for terrain grass (xyz) and 1 / the squared draw distance (w). | `<BUILTIN>/TerrainEngine.cginc:10` 외 1 |
| `_CameraRight` | 전역 변수 | Right direction of the camera, along which terrain grass billboards are spread. | `<BUILTIN>/TerrainEngine.cginc:11` 외 1 |
| `_CameraUp` | 전역 변수 | Up direction of the camera, along which terrain grass billboards are spread. | `<BUILTIN>/TerrainEngine.cginc:11` 외 1 |
| `_Control_ST` | 전역 변수 | Tiling (xy) and offset (zw) of the terrain's control map. | `<BUILTIN>/TerrainSplatmapCommon.cginc:28` 외 1 |
| `_Control_TexelSize` | 전역 변수 | Texel size of the terrain's control map: 1/width, 1/height, width and height. | `<BUILTIN>/TerrainSplatmapCommon.cginc:29` 외 1 |
| `_CosTime` | 전역 변수 | Cosine of the time at four speeds: t/8, t/4, t/2 and t. Use _CosTime.w for cos(t). | `<BUILTIN>/UnityShaderVariables.cginc:42` 외 1 |
| `_CustomRenderTexture3DSlice` | 매크로 | Slice of the 3D Custom Render Texture being updated. | `<BUILTIN>/UnityCustomRenderTexture.cginc:55` |
| `_CustomRenderTextureCubeFace` | 매크로 | Face of the cubemap Custom Render Texture being updated, from 0 to 5. | `<BUILTIN>/UnityCustomRenderTexture.cginc:54` |
| `_CustomRenderTextureDepth` | 매크로 | Number of slices of the 3D Custom Render Texture being updated. | `<BUILTIN>/UnityCustomRenderTexture.cginc:51` |
| `_CustomRenderTextureHeight` | 매크로 | Height of the Custom Render Texture being updated, in pixels. | `<BUILTIN>/UnityCustomRenderTexture.cginc:50` |
| `_CustomRenderTextureWidth` | 매크로 | Width of the Custom Render Texture being updated, in pixels. | `<BUILTIN>/UnityCustomRenderTexture.cginc:49` |
| `_DiffuseRemapScale0` | 전역 변수 | Tint of the first terrain layer (rgb). The alpha turns blending by the density in the color's alpha off (1) or on (0). | `universal/Shaders/Terrain/TerrainLitInput.hlsl:29` |
| `_DitheringTextureInvSize` | 전역 변수 | 1 / size of the dither texture used for LOD cross-fades. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:65` |
| `_ExtraTex` | 전역 변수 | Material map of the SpeedTree 8 shader: smoothness (r), metallic (g) and ambient occlusion (b). | `universal/Shaders/Nature/SpeedTree8Input.hlsl:45` |
| `_FalloffLookup` | 전역 변수 | Lookup texture that turns the distance to a 2D light (x) and its falloff intensity (y) into brightness. | `universal/Shaders/2D/Include/Shadow2DProjectedPass.hlsl:35` 외 1 |
| `_FrustumPlanes` | 전역 변수 | URP declares these planes but does not set them. The Built-in counterpart with values is unity_CameraWorldClipPlanes. | `universal/ShaderLibrary/UnityInput.hlsl:278` |
| `_GBuffer0` | 전역 변수 | G-buffer texture with the base color (rgb) and the material flags (a). | `universal/ShaderLibrary/GBufferInput.hlsl:39` |
| `_GBuffer1` | 전역 변수 | G-buffer texture with the specular color or metallic, and the occlusion (a). | `universal/ShaderLibrary/GBufferInput.hlsl:40` |
| `_GBuffer2` | 전역 변수 | G-buffer texture with the encoded normal (rgb) and the smoothness (a). | `universal/ShaderLibrary/GBufferInput.hlsl:41` |
| `_GlossMapScale` | 전역 변수 | Factor that the smoothness from a texture is multiplied by in the Standard shader. | `<BUILTIN>/UnityStandardInput.cginc:40` |
| `_HDRColorspace` | 전역 변수 | Color space of the HDR display: one of the HDRCOLORSPACE_ constants. | `core/ShaderLibrary/HDROutput.hlsl:12` |
| `_HDREncoding` | 전역 변수 | Encoding that the HDR display expects, such as linear or PQ: one of the HDRENCODING_ constants. | `core/ShaderLibrary/HDROutput.hlsl:13` |
| `_HeightTransition` | 전역 변수 | Width of the blend between terrain layers in height-based blending. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:39` |
| `_HueVariationColor` | 전역 변수 | Color that SpeedTree 8 trees are tinted toward (rgb) and the strength (a), different for each tree. | `universal/Shaders/Nature/SpeedTree8Input.hlsl:52` |
| `_InputDepthTexture` | 전역 변수 | Depth texture that a blit copies. | `core/Runtime/Utilities/BlitColorAndDepth.hlsl:31` |
| `_InvProjMatrix` | 전역 변수 | URP declares this matrix but does not set it. Use UNITY_MATRIX_I_P for the inverse projection matrix. | `universal/ShaderLibrary/UnityInput.hlsl:276` |
| `_InvProjParam` | 전역 변수 | URP declares this variable but does not set it. Use UNITY_MATRIX_I_P for the inverse projection. | `universal/ShaderLibrary/UnityInput.hlsl:277` |
| `_InvViewMatrix` | 전역 변수 | URP declares this matrix but does not set it. Use UNITY_MATRIX_I_V for the view-to-world matrix. | `universal/ShaderLibrary/UnityInput.hlsl:275` |
| `_InverseHDREmulationScale` | 전역 변수 | 1 / the HDR emulation scale of the 2D Renderer. Light colors are multiplied by it to fit into the light textures. | `universal/Shaders/2D/Light2D.shader:79` |
| `_L2D_COLOR` | 매크로 | Color of the 2D light being drawn. | `universal/Shaders/2D/Include/LightingUtility.hlsl:205` |
| `_L2D_FALLOFF_DISTANCE` | 매크로 | Distance over which the 2D light being drawn fades out past its shape. | `universal/Shaders/2D/Include/LightingUtility.hlsl:208` |
| `_L2D_FALLOFF_INTENSITY` | 매크로 | Shape of the falloff of the 2D light being drawn. Used to look up _FalloffLookup. | `universal/Shaders/2D/Include/LightingUtility.hlsl:207` |
| `_L2D_INNER_ANGLE` | 매크로 | Angle inside which the 2D point light being drawn has full strength. 1 means a full circle. | `universal/Shaders/2D/Include/LightingUtility.hlsl:210` |
| `_L2D_INNER_RADIUS_MULT` | 매크로 | 1 / (1 - inner radius) of the 2D point light being drawn. Keeps full strength inside the inner radius. | `universal/Shaders/2D/Include/LightingUtility.hlsl:211` |
| `_L2D_LIGHT_RENDERING_LAYER` | 매크로 | Rendering layers that the 2D light being drawn affects. | `universal/Shaders/2D/Include/LightingUtility.hlsl:215` |
| `_L2D_LIGHT_TYPE` | 매크로 | Type of the 2D light being drawn: parametric (0), freeform (1), sprite (2) or point (3). | `universal/Shaders/2D/Include/LightingUtility.hlsl:214` |
| `_L2D_OUTER_ANGLE` | 매크로 | Angle at which the 2D point light being drawn has faded out. | `universal/Shaders/2D/Include/LightingUtility.hlsl:209` |
| `_L2D_POSITION` | 매크로 | World position of the 2D light being drawn. | `universal/Shaders/2D/Include/LightingUtility.hlsl:206` |
| `_L2D_SHADOW_INTENSITY` | 매크로 | Share of the 2D light that is left inside a shadow: 0 is a fully dark shadow, 1 is no shadow. | `universal/Shaders/2D/Include/LightingUtility.hlsl:213` |
| `_L2D_VOLUME_OPACITY` | 매크로 | Opacity of the light volume of the 2D light being drawn. | `universal/Shaders/2D/Include/LightingUtility.hlsl:212` |
| `_LayerHasMask0` | 전역 변수 | 1 when the first terrain layer has a mask map, 0 otherwise. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:36` |
| `_LightAsQuad` | 전역 변수 | 1 when a deferred light is drawn as a full-screen quad, 0 when it is drawn as a 3D shape. | `<BUILTIN>/UnityDeferredLibrary.cginc:16` |
| `_LightAttenuation` | 전역 변수 | Attenuation values of the light being drawn in URP's deferred lighting: distance (xy) and spot angle (zw). | `universal/Shaders/Utils/StencilDeferred.hlsl:89` |
| `_LightColor` | 전역 변수 | Color of the light being drawn in deferred lighting. | `<BUILTIN>/UnityDeferredLibrary.cginc:42` 외 1 |
| `_LightDir` | 전역 변수 | Direction in which a directional or spot light shines, in the deferred lighting of the Built-in Render Pipeline. | `<BUILTIN>/UnityDeferredLibrary.cginc:40` |
| `_LightLayerMask` | 전역 변수 | Rendering layers that the light being drawn in URP's deferred lighting affects. | `universal/Shaders/Utils/StencilDeferred.hlsl:94` |
| `_LightLookup` | 전역 변수 | Lookup texture of 2D point lights: distance (r), angle (g) and direction to the light (ba). | `universal/Shaders/2D/Light2D.shader:64` |
| `_LightPosWS` | 전역 변수 | World position of the light being drawn in URP's deferred lighting. The direction for a directional light. | `universal/Shaders/Utils/StencilDeferred.hlsl:87` |
| `_LightProjectionParams` | 전역 변수 | Values that turn a distance to a point light into the depth of its shadow map: projection (x, y), shadow bias (z) and bias scale (w). | `<BUILTIN>/UnityShaderVariables.cginc:112` |
| `_LightTexture0` | 전역 변수 | Cookie texture of the light being drawn in the Built-in Render Pipeline: a cubemap for point lights, a 2D texture for other lights. | `<BUILTIN>/UnityDeferredLibrary.cginc:48` 외 1 |
| `_LightTextureB0` | 전역 변수 | Attenuation texture of a point or spot light in the Built-in Render Pipeline, read by the squared distance to the light. | `<BUILTIN>/UnityDeferredLibrary.cginc:45` |
| `_MainLightCookieTextureFormat` | 전역 변수 | Channels to read from the main light's cookie: one of the URP_LIGHT_COOKIE_FORMAT_ constants. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:120` |
| `_MainLightFogBaseHeight` | 전역 변수 | Height below which the fog that dims the main light has its full density. | `universal/ShaderLibrary/VolumetricFog.hlsl:14` |
| `_MainLightFogDensity` | 전역 변수 | Density of the height fog that dims the main light. It is 0 when no fog volume override is active. | `universal/ShaderLibrary/VolumetricFog.hlsl:13` |
| `_MainLightFogExponents` | 전역 변수 | How the fog that dims the main light thins out with height: 1/H (x) and H (y). | `universal/ShaderLibrary/VolumetricFog.hlsl:15` |
| `_MaskMapRemapOffset0` | 전역 변수 | Lowest values of the range that the mask map of the first terrain layer is mapped to. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:30` |
| `_MaskMapRemapScale0` | 전역 변수 | Scale that maps the mask map of the first terrain layer to its value range, before _MaskMapRemapOffset0 is added. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:31` |
| `_MaxFogDistance` | 전역 변수 | Distance along the ray at which the sky is fogged. | `universal/ShaderLibrary/VolumetricFog.hlsl:50` |
| `_Metallic0` | 전역 변수 | Metallic value of the first of the four terrain layers. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:27` |
| `_MetallicTex` | 전역 변수 | Metallic texture of the terrain base map, used where the terrain is drawn far away. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:72` |
| `_NormalReconstructionMatrix` | 전역 변수 | Matrix per eye that turns a screen position into a view ray, used to rebuild positions and normals from depth. | `universal/ShaderLibrary/NormalReconstruction.hlsl:12` |
| `_NormalScale0` | 전역 변수 | Strength of the normal map of the first terrain layer. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:26` |
| `_NumLayersCount` | 전역 변수 | Number of layers of the terrain. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:40` |
| `_PointLightCookieTex` | 전역 변수 | Cookie texture of a 2D point light. | `universal/Shaders/2D/Light2D.shader:71` |
| `_ProjMatrix` | 전역 변수 | URP declares this matrix but does not set it. Use UNITY_MATRIX_P for the projection matrix. | `universal/ShaderLibrary/UnityInput.hlsl:273` |
| `_ST_WindBranch` | 전역 변수 | Values of the wind on SpeedTree branches: time (x) and distance (y) of the movement. | `<BUILTIN>/SpeedTreeWind.cginc:17` |
| `_ST_WindGlobal` | 전역 변수 | Values of the wind that bends a whole SpeedTree. x is its time and z is 1 / the tree height. | `<BUILTIN>/SpeedTreeWind.cginc:16` |
| `_ST_WindVector` | 전역 변수 | Direction of the wind for SpeedTree, in world space (xyz). It is zero without wind. | `<BUILTIN>/SpeedTreeWind.cginc:15` |
| `_ScreenCoordScaleBias` | 전역 변수 | Scale (xy) and bias (zw) applied to screen coordinates when a camera overrides them. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:51` |
| `_ScreenSizeOverride` | 전역 변수 | Screen size used in place of _ScreenSize when a camera overrides screen coordinates: width, height, 1/width and 1/height. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:50` |
| `_ScreenToWorld` | 전역 변수 | Matrix per eye from a pixel position with depth to world space, for URP's deferred lighting. | `universal/Shaders/Utils/ClusterDeferred.hlsl:49` 외 1 |
| `_SelfTexture3D` | 전역 변수 | Last result of a 3D Custom Render Texture, when it is double buffered. | `<BUILTIN>/UnityCustomRenderTexture.cginc:59` |
| `_SelfTextureCube` | 전역 변수 | Last result of a cubemap Custom Render Texture, when it is double buffered. | `<BUILTIN>/UnityCustomRenderTexture.cginc:58` |
| `_ShadowAlphaCutoff` | 전역 변수 | Sprite alpha up to which a 2D shadow caster counts as empty. | `universal/Shaders/2D/Include/Shadow2DCasterVertex.hlsl:45` |
| `_ShadowModelInvMatrix` | 전역 변수 | World-to-object matrix of a 2D shadow caster without its scale. | `universal/Shaders/2D/Include/ShadowProjectVertex.hlsl:36` 외 1 |
| `_ShadowModelMatrix` | 전역 변수 | Object-to-world matrix of a 2D shadow caster without its scale. | `universal/Shaders/2D/Include/ShadowProjectVertex.hlsl:35` 외 1 |
| `_ShadowModelScale` | 전역 변수 | Scale of a 2D shadow caster, kept apart from _ShadowModelMatrix. | `universal/Shaders/2D/Include/ShadowProjectVertex.hlsl:37` 외 1 |
| `_ShadowRadius` | 전역 변수 | Radius around a 2D light to which its shadows reach. | `universal/Shaders/2D/Include/Shadow2DProjectedPass.hlsl:26` 외 1 |
| `_ShadowSoftnessFalloffIntensity` | 전역 변수 | Shape of the falloff along the soft edge of 2D shadows. | `universal/Shaders/2D/Include/Shadow2DProjectedPass.hlsl:37` |
| `_ShapeLightBlendFactors0` | 전역 변수 | How the first light blend style combines with the sprite color: strength of multiplying (x) and of adding (y). | `universal/Shaders/2D/Include/LightingUtility.hlsl:77` |
| `_ShapeLightInvertedFilter0` | 전역 변수 | Channels in which the mask of the first light blend style is inverted. | `universal/Shaders/2D/Include/LightingUtility.hlsl:77` |
| `_ShapeLightMaskFilter0` | 전역 변수 | Which channel of the sprite's mask limits the first light blend style. All zero means no mask. | `universal/Shaders/2D/Include/LightingUtility.hlsl:77` |
| `_ShapeLightTexture0` | 전역 변수 | 2D light texture of the first light blend style. It holds the lights of that style over the screen. | `universal/Shaders/2D/Include/ShapeLightTextures.hlsl:20` |
| `_SinTime` | 전역 변수 | Sine of the time at four speeds: t/8, t/4, t/2 and t. Use _SinTime.w for sin(t). | `<BUILTIN>/UnityShaderVariables.cginc:41` 외 1 |
| `_Smoothness0` | 전역 변수 | Smoothness value of the first of the four terrain layers. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:28` |
| `_SmoothnessSource0` | 전역 변수 | Where the first terrain layer takes its smoothness from: the value times the color's alpha (0), the color's alpha (1) or the value alone (2). | `universal/Shaders/Terrain/TerrainLitInput.hlsl:37` |
| `_SoftShadowAngle` | 전역 변수 | Angle of the soft edge of 2D shadows, in radians. | `universal/Shaders/2D/Include/ShadowProjectVertex.hlsl:40` 외 1 |
| `_SpaceWarpNDCModifier` | 전역 변수 | -1 when the headset's Application SpaceWarp expects right-handed NDC motion vectors, 1 otherwise. | `universal/ShaderLibrary/MotionVectorsCommon.hlsl:6` 외 1 |
| `_Splat0_ST` | 전역 변수 | Tiling (xy) and offset (zw) of the first of the four terrain layers. | `<BUILTIN>/TerrainSplatmapCommon.cginc:31` 외 1 |
| `_SpriteBoneTransforms` | 전역 변수 | Bone matrices of all skinned sprites. Each sprite starts at its own offset. | `universal/Shaders/2D/Include/Core2D.hlsl:60` |
| `_SquashAmount` | 전역 변수 | How much of its depth a terrain tree keeps while it changes to a billboard: 1 is the full tree, 0 is flat. | `<BUILTIN>/TerrainEngine.cginc:18` |
| `_SquashPlaneNormal` | 전역 변수 | Plane that a terrain tree is flattened to: the normal (xyz) and the offset along it (w). | `<BUILTIN>/TerrainEngine.cginc:17` |
| `_SubsurfaceColor` | 전역 변수 | Color multiplied with the subsurface map of SpeedTree 8. | `universal/Shaders/Nature/SpeedTree8Input.hlsl:61` |
| `_SubsurfaceIndirect` | 전역 변수 | Strength of indirect light in the subsurface light of SpeedTree 8, from 0 to 1. | `universal/Shaders/Nature/SpeedTree8Input.hlsl:62` |
| `_SubsurfaceTex` | 전역 변수 | Color of the light that shines through the leaves of a SpeedTree 8. | `universal/Shaders/Nature/SpeedTree8Input.hlsl:60` |
| `_TANGENT_TO_WORLD` | 매크로 | 1 when the Standard shader needs a tangent basis, for a normal map, a parallax map or directional lightmaps. | `<BUILTIN>/UnityStandardInput.cginc:12` |
| `_TerrainEngineBendTree` | 전역 변수 | Matrix that a terrain tree is bent with in the wind. | `<BUILTIN>/TerrainEngine.cginc:16` |
| `_Time` | 전역 변수 | Time in seconds since the level loaded, at four speeds: t/20, t, t*2 and t*3. Use _Time.y for plain seconds. | `<BUILTIN>/UnityShaderVariables.cginc:40` 외 1 |
| `_TranslucencyColor` | 전역 변수 | Color of the light that shines through the leaves of Tree Editor trees. | `<BUILTIN>/UnityBuiltin3xTreeLibrary.cginc:11` |
| `_TranslucencyViewDependency` | 전역 변수 | How much the light through Tree Editor leaves depends on the view direction, from 0 to 1. | `<BUILTIN>/UnityBuiltin3xTreeLibrary.cginc:12` |
| `_TreeBillboardCameraFront` | 전역 변수 | Forward direction of the camera for billboard terrain trees. | `<BUILTIN>/TerrainEngine.cginc:23` |
| `_TreeBillboardCameraPos` | 전역 변수 | Position of the camera for billboard terrain trees. | `<BUILTIN>/TerrainEngine.cginc:24` |
| `_TreeBillboardCameraRight` | 전역 변수 | Right direction of the camera for billboard terrain trees. | `<BUILTIN>/TerrainEngine.cginc:21` |
| `_TreeBillboardCameraUp` | 전역 변수 | Up direction of the camera for billboard terrain trees. | `<BUILTIN>/TerrainEngine.cginc:22` |
| `_TreeBillboardDistances` | 전역 변수 | Squared draw distance of billboard terrain trees, in x. | `<BUILTIN>/TerrainEngine.cginc:25` |
| `_TreeInstanceColor` | 전역 변수 | Color of the current terrain tree. | `<BUILTIN>/TerrainEngine.cginc:14` |
| `_TreeInstanceScale` | 전역 변수 | Scale of the current terrain tree along each axis. | `<BUILTIN>/TerrainEngine.cginc:15` |
| `_TwoSided` | 전역 변수 | Cull mode of the SpeedTree 8 material. 0 draws both sides. | `<BUILTIN>/SpeedTree8Common.cginc:31` 외 1 |
| `_UVSec` | 전역 변수 | Which UV set the detail maps of the Standard shader use: 0 is the first, 1 is the second. | `<BUILTIN>/UnityStandardInput.cginc:47` |
| `_ViewMatrix` | 전역 변수 | URP declares this matrix but does not set it. Use UNITY_MATRIX_V for the world-to-view matrix. | `universal/ShaderLibrary/UnityInput.hlsl:272` |
| `_ViewProjMatrix` | 전역 변수 | URP declares this matrix for shaders but does not set it: use UNITY_MATRIX_VP. In GPU occlusion culling it holds the view-projection matrix of each subview. | `core/Runtime/GPUDriven/Culling/OcclusionCullingCommonShaderVariables.cs.hlsl:11` 외 1 |
| `_WaveAndDistance` | 전역 변수 | Wind and draw distance of terrain grass: wind speed (x), wave size (y), wind amount (z) and squared draw distance (w). | `<BUILTIN>/TerrainEngine.cginc:9` 외 1 |
| `_WavingTint` | 전역 변수 | Tint that the wind waves give to terrain grass. | `<BUILTIN>/TerrainEngine.cginc:8` 외 1 |
| `appdata_init_customrendertexture` | 구조체 | Vertex input of a shader that initializes a Custom Render Texture. | `<BUILTIN>/UnityCustomRenderTexture.cginc:202` |
| `appdata_tree` | 구조체 | Vertex input of terrain trees. The color's alpha is how much the tree bends, the tangent holds directional occlusion. | `<BUILTIN>/TerrainEngine.cginc:31` |
| `appdata_tree_billboard` | 구조체 | Vertex input of billboard terrain trees. The second UV is how far the vertex is moved out. | `<BUILTIN>/TerrainEngine.cginc:40` |
| `default_sampler_Linear_Repeat` | 전역 변수 | Sampler that Shader Graph uses when a node has no texture sampler of its own: linear filter, repeat. | `core/ShaderLibrary/Texture.hlsl:4` |
| `fixed2x2` | 매크로 | 2x2 matrix of the old fixed type. It is half2x2 or float2x2, as the platform needs. | `<BUILTIN>/HLSLSupport.cginc:294` |
| `fixed3x3` | 매크로 | 3x3 matrix of the old fixed type. It is half3x3 or float3x3, as the platform needs. | `<BUILTIN>/HLSLSupport.cginc:293` |
| `fixed4x4` | 매크로 | 4x4 matrix of the old fixed type. It is half4x4 or float4x4, as the platform needs. | `<BUILTIN>/HLSLSupport.cginc:292` |
| `fragAdd` | 함수 | Fragment function that the Standard shader's ForwardAdd pass names. Calls the full or the simple version. | `<BUILTIN>/UnityStandardCoreForward.cginc:21` |
| `fragBase` | 함수 | Fragment function that the Standard shader's ForwardBase pass names. Calls the full or the simple version. | `<BUILTIN>/UnityStandardCoreForward.cginc:20` |
| `fragDeferred` | 함수 | Fragment function of the Deferred pass of the Standard shader: writes the surface to the G-buffer. | `<BUILTIN>/UnityStandardCore.cginc:620` |
| `fragForwardAdd` | 함수 | Fragment function of the ForwardAdd pass of the Standard shader: adds one more pixel light. | `<BUILTIN>/UnityStandardCore.cginc:538` |
| `fragForwardBase` | 함수 | Fragment function of the ForwardBase pass of the Standard shader: main light, ambient, reflections and emission. | `<BUILTIN>/UnityStandardCore.cginc:448` |
| `fragShadowCaster` | 함수 | Fragment function of the ShadowCaster pass of the Standard shader. Clips by alpha and dithers the shadows of transparent materials. | `<BUILTIN>/UnityStandardShadow.cginc:157` |
| `frag_meta` | 함수 | Fragment function of the Meta pass of the Standard shader: gives the lightmapper albedo and emission. | `<BUILTIN>/UnityStandardMeta.cginc:52` |
| `glstate_matrix_transpose_modelview0` | 전역 변수 | Transpose of the model-view matrix under its old name. Use UNITY_MATRIX_T_MV in shaders. | `<BUILTIN>/UnityShaderVariables.cginc:201` 외 1 |
| `kClampedCosine0` | 매크로 | Factor by which diffuse lighting scales band 0 of spherical harmonics, already divided by PI: 1. | `core/ShaderLibrary/SphericalHarmonics.hlsl:19` |
| `kClampedCosine1` | 매크로 | Factor by which diffuse lighting scales band 1 of spherical harmonics, already divided by PI: 2/3. | `core/ShaderLibrary/SphericalHarmonics.hlsl:20` |
| `kClampedCosine2` | 매크로 | Factor by which diffuse lighting scales band 2 of spherical harmonics, already divided by PI: 1/4. | `core/ShaderLibrary/SphericalHarmonics.hlsl:21` |
| `kClampedCosineCoefs` | 전역 변수 | Factors by which diffuse lighting scales each of the nine spherical harmonics coefficients. | `core/ShaderLibrary/SphericalHarmonics.hlsl:24` |
| `kColorGamutDisplayP3` | 매크로 | Color gamut constant for Display P3. | `<BUILTIN>/UnityColorGamut.cginc:10` |
| `kColorGamutDolbyHDR` | 매크로 | Color gamut constant for Dolby HDR. | `<BUILTIN>/UnityColorGamut.cginc:12` |
| `kColorGamutHDR10` | 매크로 | Color gamut constant for HDR10: Rec. 2020 primaries with the PQ curve. | `<BUILTIN>/UnityColorGamut.cginc:11` |
| `kColorGamutP3D65G22` | 매크로 | Color gamut constant for P3-D65 primaries with gamma 2.2. | `<BUILTIN>/UnityColorGamut.cginc:13` |
| `kColorGamutRec2020` | 매크로 | Color gamut constant for Rec. 2020. | `<BUILTIN>/UnityColorGamut.cginc:9` |
| `kColorGamutRec709` | 매크로 | Color gamut constant for Rec. 709 in linear values, which may go above 1 for HDR. | `<BUILTIN>/UnityColorGamut.cginc:8` |
| `kColorGamutSRGB` | 매크로 | Color gamut constant for an sRGB display. | `<BUILTIN>/UnityColorGamut.cginc:7` |
| `kRGBMRange` | 전역 변수 | Largest value that the RGBM encoding of Core stores: 8. | `core/ShaderLibrary/Color.hlsl:867` |
| `kReferenceLuminanceWhiteForRec709` | 매크로 | Brightness of the value 1 in linear Rec. 709 output: 80 nits. | `<BUILTIN>/UnityColorGamut.cginc:18` |
| `kSHBasis0` | 매크로 | Constant factor of the spherical harmonics basis function of band 0. | `core/ShaderLibrary/SphericalHarmonics.hlsl:9` |
| `kSHBasis1` | 매크로 | Constant factor of the spherical harmonics basis functions of band 1. | `core/ShaderLibrary/SphericalHarmonics.hlsl:10` |
| `kSHBasisCoef` | 전역 변수 | Constant factors of the nine basis functions of second-order spherical harmonics. | `core/ShaderLibrary/SphericalHarmonics.hlsl:15` |
| `kVertexAttributeColor` | 매크로 | Vertex attribute constant for the vertex color, for UnityRayTracingFetchVertexAttribute4. | `<BUILTIN>/UnityRayTracingMeshUtils.cginc:51` |
| `kVertexAttributeNormal` | 매크로 | Vertex attribute constant for the normal, for UnityRayTracingFetchVertexAttribute3. | `<BUILTIN>/UnityRayTracingMeshUtils.cginc:49` |
| `kVertexAttributePosition` | 매크로 | Vertex attribute constant for the object-space position, for UnityRayTracingFetchVertexAttribute3. | `<BUILTIN>/UnityRayTracingMeshUtils.cginc:48` |
| `kVertexAttributeTangent` | 매크로 | Vertex attribute constant for the tangent, for UnityRayTracingFetchVertexAttribute4. | `<BUILTIN>/UnityRayTracingMeshUtils.cginc:50` |
| `kVertexAttributeTexCoord0` | 매크로 | Vertex attribute constant for the first UV set, for UnityRayTracingFetchVertexAttribute2. | `<BUILTIN>/UnityRayTracingMeshUtils.cginc:52` |
| `kVertexAttributeTexCoord1` | 매크로 | Vertex attribute constant for the second UV set, for UnityRayTracingFetchVertexAttribute2. | `<BUILTIN>/UnityRayTracingMeshUtils.cginc:53` |
| `moncurve_r` | 함수 | Encodes linear light with a gamma curve that has a linear part near black, as sRGB has. | `core/ShaderLibrary/ACES.hlsl:747` |
| `sRGB_2_AP0` | 전역 변수 | Matrix from linear sRGB to ACES (AP0) primaries. | `core/ShaderLibrary/ACES.hlsl:70` |
| `sRGB_2_AP1` | 전역 변수 | Matrix from linear sRGB to ACEScg (AP1) primaries. | `core/ShaderLibrary/ACES.hlsl:76` |
| `samplerRECT` | 매크로 | Old name for the sampler of a rectangle texture. It is the same as sampler2D. | `<BUILTIN>/HLSLSupport.cginc:621` |
| `segmented_spline_c5_fwd` | 함수 | Tone curve of the ACES reference rendering transform (RRT), for one channel. | `core/ShaderLibrary/ACES.hlsl:473` |
| `segmented_spline_c9_fwd` | 함수 | Tone curve of the ACES output transforms (ODT), for one channel. The parameters say for which peak brightness. | `core/ShaderLibrary/ACES.hlsl:537` 외 1 |
| `shadergraph_LWBakedGI` | 함수 | Returns the baked lighting from lightmaps or probes, for the Baked GI node of Shader Graph. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:78` |
| `shadergraph_LWFog` | 함수 | Returns the fog color and its density at an object-space position, for the Fog node of Shader Graph. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:113` |
| `shadergraph_LWReflectionProbe` | 함수 | Samples the reflection probe for the Reflection Probe node of Shader Graph, at a mip level. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:102` |
| `shadergraph_LWSampleSceneColor` | 함수 | Samples the scene color for Shader Graph. Returns 0 unless the graph requires the opaque texture. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:60` |
| `shadergraph_LWSampleSceneDepth` | 함수 | Samples the scene depth for Shader Graph. Returns 0 unless the graph requires the depth texture. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:31` |
| `shadergraph_LWSampleSceneNormals` | 함수 | Samples the scene normals for Shader Graph. Returns 0 unless the graph requires the normals texture. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:69` |
| `shadergraph_RendererBoundsWS_Max` | 함수 | Returns the highest corner of the renderer's world-space bounds, for the Object node of Shader Graph. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:158` |
| `shadergraph_RendererBoundsWS_Min` | 함수 | Returns the lowest corner of the renderer's world-space bounds, for the Object node of Shader Graph. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:153` |
| `shadergraph_URPMainLightDirection` | 함수 | Returns the direction in which the main light shines, the opposite of GetMainLight().direction. For Shader Graph. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:148` |
| `texRECT` | 매크로 | Old name for sampling a rectangle texture. It is the same as tex2D. | `<BUILTIN>/HLSLSupport.cginc:622` |
| `unityShadowCoord` | 매크로 | Number type for shadow coordinates in the Built-in shadow functions: float. | `<BUILTIN>/UnityShadowLibrary.cginc:9` |
| `unityShadowCoord2` | 매크로 | Two-component type for shadow coordinates in the Built-in shadow functions: float2. | `<BUILTIN>/UnityShadowLibrary.cginc:10` |
| `unityShadowCoord3` | 매크로 | Three-component type for shadow coordinates in the Built-in shadow functions: float3. | `<BUILTIN>/UnityShadowLibrary.cginc:11` |
| `unityShadowCoord4x4` | 매크로 | Matrix type for shadow coordinates in the Built-in shadow functions: float4x4. | `<BUILTIN>/UnityShadowLibrary.cginc:13` |
| `unity_BaseCommandID` | 매크로·전역 변수 | Index of the first command of an indirect draw. Use GetCommandID instead of reading it. | `<BUILTIN>/UnityIndirect.cginc:5` 외 1 |
| `unity_BaseInstanceID` | 전역 변수 | Index of the first instance of the current instanced draw in the instancing arrays. | `<BUILTIN>/UnityInstancing.cginc:85` 외 1 |
| `unity_BillboardCameraParams` | 전역 변수 | World position of the camera (xyz) and its angle around the vertical axis in radians (w), for billboard trees. | `<BUILTIN>/SpeedTreeBillboardCommon.cginc:12` 외 1 |
| `unity_BillboardCameraPosition` | 매크로 | World position of the camera, for billboard trees. | `<BUILTIN>/SpeedTreeBillboardCommon.cginc:13` 외 1 |
| `unity_BillboardImageTexCoords` | 전역 변수 | Texture rectangles of the images of a billboard tree, one per viewing angle. | `<BUILTIN>/SpeedTreeBillboardCommon.cginc:20` 외 1 |
| `unity_BillboardInfo` | 전역 변수 | Number of images around a billboard tree (x) and 1 / the angle between two of them (y). | `<BUILTIN>/SpeedTreeBillboardCommon.cginc:18` 외 1 |
| `unity_BillboardNormal` | 전역 변수 | World-space normal of a billboard that faces the camera. | `<BUILTIN>/SpeedTreeBillboardCommon.cginc:10` 외 1 |
| `unity_BillboardSize` | 전역 변수 | Width (x), height (y) and bottom (z) of a billboard tree. | `<BUILTIN>/SpeedTreeBillboardCommon.cginc:19` 외 1 |
| `unity_BillboardTangent` | 전역 변수 | World-space tangent of a billboard that faces the camera. | `<BUILTIN>/SpeedTreeBillboardCommon.cginc:11` 외 1 |
| `unity_DeltaTime` | 전역 변수 | Duration of the last frame in seconds: dt (x), 1/dt (y), smoothed dt (z) and 1/smoothed dt (w). | `<BUILTIN>/UnityShaderVariables.cginc:43` 외 1 |
| `unity_InstanceCount` | 전역 변수 | Number of instances in the current instanced draw. Under stereo instancing, each object is drawn once per eye. | `<BUILTIN>/UnityInstancing.cginc:86` 외 1 |
| `unity_LightColor0` | 전역 변수 | Color of a vertex light under an old name, kept for old shaders. New code reads unity_LightColor. | `<BUILTIN>/UnityShaderVariables.cginc:145` |
| `unity_MatrixITMV` | 전역 변수 | Inverse transpose of the model-view matrix, used to transform normals to view space. Use UNITY_MATRIX_IT_MV in shaders. | `<BUILTIN>/UnityShaderVariables.cginc:313` |
| `unity_MatrixITMV_Instanced` | 전역 변수 | Inverse transpose of the model-view matrix of the current instance. Valid only after UNITY_SETUP_INSTANCE_ID. | `<BUILTIN>/UnityInstancing.cginc:404` |
| `unity_MatrixMV` | 전역 변수 | Object-to-view matrix of the Built-in Render Pipeline. Use UNITY_MATRIX_MV in shaders. | `<BUILTIN>/UnityShaderVariables.cginc:311` |
| `unity_MatrixMVP` | 전역 변수 | Object-to-clip matrix of the Built-in Render Pipeline. For positions prefer UnityObjectToClipPos. | `<BUILTIN>/UnityShaderVariables.cginc:310` |
| `unity_MatrixMVP_Instanced` | 전역 변수 | Object-to-clip matrix of the current instance. Valid only after UNITY_SETUP_INSTANCE_ID. | `<BUILTIN>/UnityInstancing.cginc:401` |
| `unity_MatrixMV_Instanced` | 전역 변수 | Object-to-view matrix of the current instance. Valid only after UNITY_SETUP_INSTANCE_ID. | `<BUILTIN>/UnityInstancing.cginc:402` |
| `unity_MatrixTMV` | 전역 변수 | Transpose of the model-view matrix. Use UNITY_MATRIX_T_MV in shaders. | `<BUILTIN>/UnityShaderVariables.cginc:312` |
| `unity_MatrixTMV_Instanced` | 전역 변수 | Transpose of the model-view matrix of the current instance. Valid only after UNITY_SETUP_INSTANCE_ID. | `<BUILTIN>/UnityInstancing.cginc:403` |
| `unity_NHxRoughness` | 전역 변수 | Lookup texture with the specular highlight of the simplest lighting model of the Standard shader. | `<BUILTIN>/UnityStandardBRDF.cginc:410` |
| `unity_SpecCube0_Exposure` | 매크로 | Exposure multiplier that the first reflection probe was captured with, in x. | `universal/ShaderLibrary/UnityInput.hlsl:166` |
| `unity_SpecCube1_Exposure` | 매크로 | Exposure multiplier that the second reflection probe was captured with, in x. | `universal/ShaderLibrary/UnityInput.hlsl:167` |
| `unity_SpriteFlip` | 매크로 | Flip of the current sprite on the x and y axes: 1, or -1 when flipped. | `universal/Shaders/2D/Include/Core2D.hlsl:141` |
| `unity_StereoScaleOffset` | 전역 변수 | Scale (xy) and offset (zw) that move a screen UV to the part of the render target that belongs to one eye. | `universal/ShaderLibrary/UnityInput.hlsl:217` |
| `unity_VisualizationMode` | 전역 변수 | What the Meta pass draws for the Scene view's debug modes: one of the EDITORVIZ_ constants. | `<BUILTIN>/UnityMetaPass.cginc:16` 외 1 |
| `unity_WorldToLight` | 전역 변수 | Matrix from world space to the space of the light being drawn, for its cookie and attenuation textures. For the Built-in Render Pipeline. | `<BUILTIN>/UnityDeferredLibrary.cginc:44` |
| `unity_v2f_deferred` | 구조체 | Interpolators of the Built-in deferred light shaders: clip position, screen position and view ray. | `<BUILTIN>/UnityDeferredLibrary.cginc:10` |
| `urp_ReflProbes_ExposureMultipliers` | 전역 변수 | Exposure multiplier that each reflection probe was captured with, in x. Used in clustered rendering. | `universal/ShaderLibrary/Input.hlsl:188` |
| `urp_ReflProbes_Rotation` | 전역 변수 | Rotation of each reflection probe as a quaternion, used in clustered rendering. | `universal/ShaderLibrary/Input.hlsl:187` |
| `v2f_meta` | 구조체 | Interpolators of the Meta pass of the Standard shader. | `<BUILTIN>/UnityStandardMeta.cginc:12` |
| `vertAdd` | 함수 | Vertex function that the Standard shader's ForwardAdd pass names. Calls the full or the simple version. | `<BUILTIN>/UnityStandardCoreForward.cginc:19` |
| `vertBase` | 함수 | Vertex function that the Standard shader's ForwardBase pass names. Calls the full or the simple version. | `<BUILTIN>/UnityStandardCoreForward.cginc:18` |
| `vertDeferred` | 함수 | Vertex function of the Deferred pass of the Standard shader. | `<BUILTIN>/UnityStandardCore.cginc:563` |
| `vertForwardAdd` | 함수 | Vertex function of the ForwardAdd pass of the Standard shader. | `<BUILTIN>/UnityStandardCore.cginc:473` |
| `vertForwardBase` | 함수 | Vertex function of the ForwardBase pass of the Standard shader. | `<BUILTIN>/UnityStandardCore.cginc:373` |
| `vertShadowCaster` | 함수 | Vertex function of the ShadowCaster pass of the Standard shader. | `<BUILTIN>/UnityStandardShadow.cginc:130` |
| `vert_deferred` | 함수 | Vertex function of the Built-in deferred light shaders. Draws the light's shape or a full-screen quad. | `<BUILTIN>/UnityDeferredLibrary.cginc:18` |
| `vert_meta` | 함수 | Vertex function of the Meta pass of the Standard shader: lays the mesh out in lightmap UVs. | `<BUILTIN>/UnityStandardMeta.cginc:22` |
| `xyY_2_XYZ` | 함수 | Converts an xyY color, chromaticity and luminance, back to CIE XYZ. | `core/ShaderLibrary/ACES.hlsl:724` |
