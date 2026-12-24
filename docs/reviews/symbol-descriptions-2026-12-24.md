# 심볼 설명 — 셰이더에서 직접 부르는 라이브러리 (2026-12-24)

`symbol-descriptions-2026-12-23.md`에 이어, 설명 647개를 더했다(1589 → 2236). 설명은 영어 1~3문장이고 원문 문장을 옮기지 않고 새로 썼다.

## 고른 기준
셰이더 작성자가 `#include`하고 직접 부르거나 읽는 이름 중, 이름만으로 뜻·단위·범위·성분을 알기 어려운 것. 설명이 없는 이름을 쓰이는 파일 수와 횟수로 늘어놓고 `ShaderLibrary/`와 Built-in cginc를 파일별로 훑었다.

- 넣은 것:
  - Core `ShaderLibrary/`: 수학·패킹·샘플링·교차 판정·BRDF·색 변환·HDR 출력·볼륨 렌더링 함수, 텍스처 선언과 샘플링 매크로.
  - URP: 데칼(DBuffer), 라이트 쿠키, 노멀 재구성, 모션 벡터, 화면 공간 반사, 여섯 방향 라이팅, Shader Graph용 매크로, 패스의 정점·프래그먼트 함수, 머티리얼 키워드, 지형과 파티클 변수.
  - Built-in: 텍스처 매크로, 테셀레이션, Custom Render Texture, 간접 드로, Meta 패스, Standard 셰이더의 BRDF와 유틸리티, 그림자·앰비언트 변수.
- 뺀 것:
  - 엔진 내부용: Granite, UI Toolkit, TextCore, STP와 FSR, 서피스 캐시, 통합 레이 트레이싱, 디버그 화면.
  - DOTS 인스턴싱 내부 이름과 캐시 변수, `DEFAULT_UNITY_*`.
  - 파일마다 뜻이 다르거나 너무 흔한 이름(`Vert`, `Input`, `SampleNormal`, `_MaskTex`, `T`).
  - HLSL 내장 함수와 텍스처 메서드. 호버가 따로 설명한다.
  - 해시 함수의 `_half`·`_uint` 판과 `Hash_LegacyMod_*`처럼 같은 설명이 되풀이되는 것.
  - deprecated 함수(`ApplyShadowFade`, `ApplyMotionVectorZBias` 등). 지금도 자주 보이는 `DotClamped`와 옛 버전 매크로는 대신 쓸 것을 알리려고 넣었다.

- `Texture3D_half`, `TextureCube_float`, `TextureCube_half`, `mipmapLevelToPerceptualRoughness`: 대소문자만 다른 Core 이름과 한 심볼 페이지가 되고 페이지 이름이 이쪽 철자라 함께 썼다.

## 검수 방법
- 검수는 Claude가 했다. 사람 검수는 거치지 않았고 매뉴얼과 대조하지 않았다.
- 각 정의의 코드(`Packages/`의 원문)를 읽고 썼다. 긴 함수는 선언, 주석과 본문 앞부분을 읽은 것도 있다. 정의가 여럿이면 대표 정의를 읽었다.
- 모든 이름이 색인에 있는지, 심볼 페이지로 이어지는지, 설명에 나오는 다른 이름이 소스에 있는지는 스크립트로 확인했다.
- 값을 C# 쪽에서 채우는 전역 변수와 머티리얼 키워드가 켜지는 조건은 셰이더 코드만으로 다 확인할 수 없어 Unity 관례에 기댔다.
- 틀린 문장을 찾으면 JSON에서 그 항목을 고치거나 지운다.

## 목록
함수 409, 매크로 155, 구조체 9, 전역 변수 77. 두 종류로 정의된 이름은 양쪽에 셌다.

| 이름 | 종류 | 설명 | 정의 |
|---|---|---|---|
| `ACES_to_ACEScc` | 함수 | Converts an ACES color to ACEScc, the logarithmic space used for color grading. | `core/ShaderLibrary/ACES.hlsl:224` 외 1 |
| `ACES_to_unity` | 함수 | Converts an ACES color to Unity's linear working space. | `core/ShaderLibrary/ACES.hlsl:180` |
| `ACEScc_MIDGRAY` | 매크로 | Middle grey in the ACEScc space: 0.4135884. | `core/ShaderLibrary/ACES.hlsl:64` |
| `ACEScc_to_ACES` | 함수 | Converts an ACEScc color back to linear ACES. | `core/ShaderLibrary/ACES.hlsl:268` 외 1 |
| `ACEScg_to_ACES` | 함수 | Converts a linear color from ACEScg (AP1 primaries) to ACES2065-1 (AP0 primaries). | `core/ShaderLibrary/ACES.hlsl:309` |
| `ACEScg_to_unity` | 함수 | Converts an ACEScg color to Unity's linear working space. | `core/ShaderLibrary/ACES.hlsl:204` |
| `ASSIGN_SAMPLER` | 매크로 | Assigns one sampler to another, on platforms that have separate samplers. | `core/ShaderLibrary/API/D3D11.hlsl:81` 외 7 |
| `ApplyAnalyticFog` | 함수 | Adds computed fog beyond the distance that the volumetric fog volume covers to a fog color and opacity. | `universal/ShaderLibrary/VolumetricFog.hlsl:78` |
| `ApplyDecalToBaseColor` | 함수 | Blends the decals of the DBuffer into a base color. | `universal/ShaderLibrary/DBuffer.hlsl:188` |
| `ApplyDecalToBaseColorAndNormal` | 함수 | Blends the decals of the DBuffer into a base color and a normal. | `universal/ShaderLibrary/DBuffer.hlsl:124` 외 1 |
| `ApplyDepthOffsetPositionInput` | 함수 | Pushes the position in a PositionInputs away from the camera by a depth offset. It updates the world position, the device depth and the linear depth together. | `core/ShaderLibrary/Common.hlsl:1503` |
| `ApplyLut3D` | 함수 | Looks a color up in a 3D color grading table. The scale and offset are 1 / size and size - 1. | `core/ShaderLibrary/Color.hlsl:549` |
| `BRDF1_Unity_PBS` | 함수 | The most exact lighting function of the Standard shader: Disney diffuse and GGX specular. | `<BUILTIN>/UnityStandardBRDF.cginc:233` |
| `BRDF2_Unity_PBS` | 함수 | The medium lighting function of the Standard shader, with simplified diffuse and specular terms. | `<BUILTIN>/UnityStandardBRDF.cginc:324` |
| `BRDF3_Unity_PBS` | 함수 | The cheapest lighting function of the Standard shader, with specular from a lookup texture. | `<BUILTIN>/UnityStandardBRDF.cginc:438` |
| `BT2390EETF` | 함수 | Fits a brightness in nits to a display's darkest and brightest value with the BT.2390 curve. | `core/ShaderLibrary/HDROutput.hlsl:595` |
| `BeckmannRoughnessToGGXRoughness` | 함수 | Converts a Beckmann roughness to a GGX roughness that looks similar. | `core/ShaderLibrary/CommonMaterial.hlsl:82` |
| `BicubicFilter` | 함수 | Returns the weights and offsets with which four bilinear samples give a bicubic B-spline filter. | `core/ShaderLibrary/Filtering.hlsl:62` |
| `BiquadraticFilter` | 함수 | Returns the weights and offsets with which four bilinear samples give a biquadratic B-spline filter. | `core/ShaderLibrary/Filtering.hlsl:78` |
| `BitFieldExtractSignExtend` | 함수 | Reads a range of bits from an integer and returns it as a signed number. The highest bit of the range becomes the sign. | `core/ShaderLibrary/Common.hlsl:458` |
| `BlendNormal` | 함수 | Blends two tangent-space normals so that the detail of both is kept, and normalizes the result. | `core/ShaderLibrary/CommonMaterial.hlsl:314` |
| `BlendNormalWorldspaceRNM` | 함수 | Blends two world-space normals by rotating the first by the angle between the vertex normal and the second. | `core/ShaderLibrary/CommonMaterial.hlsl:291` |
| `BlendNormals` | 함수 | Blends a base and a detail tangent-space normal and normalizes the result. | `<BUILTIN>/UnityStandardUtils.cginc:148` |
| `BoxDistanceAttenuation` | 함수 | Fades a light to 0 at the faces of a box. Returns 0 outside it. | `core/ShaderLibrary/CommonLighting.hlsl:228` |
| `BuildTangentToWorld` | 함수 | Builds a tangent-to-world matrix from a world tangent and normal. The sign of the bitangent is in the tangent's w. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:127` |
| `CBSDF` | 구조체 | Result of a material's lighting function, already multiplied by the cosine term: diffuse and specular reflection (diffR, specR), diffuse and specular transmission (diffT, specT). | `core/ShaderLibrary/BSDF.hlsl:20` |
| `CLEAR_COAT_F0` | 매크로 | Reflectance of a clear coat at normal incidence: 0.04. | `core/ShaderLibrary/CommonMaterial.hlsl:17` |
| `CLEAR_COAT_PERCEPTUAL_ROUGHNESS` | 매크로 | Fixed perceptual roughness of a clear coat. | `core/ShaderLibrary/CommonMaterial.hlsl:20` |
| `CLEAR_COAT_PERCEPTUAL_SMOOTHNESS` | 매크로 | Fixed perceptual smoothness of a clear coat. | `core/ShaderLibrary/CommonMaterial.hlsl:19` |
| `CalcNdcMotionVectorFromCsPositions` | 함수 | Returns a pixel's motion vector from its clip-space positions of this and the previous frame. Returns 0 when the object has motion turned off. | `universal/ShaderLibrary/MotionVectorsCommon.hlsl:13` |
| `CalcTriTessFactorsFromEdgeTessFactors` | 함수 | Returns the tessellation factors of a triangle from those of its edges. The inner factor (w) is their average. | `core/ShaderLibrary/Tessellation.hlsl:57` |
| `CameraFade` | 함수 | Returns the fade of a particle by its distance to the camera: 0 at the near distance, 1 from the far distance on. | `universal/Shaders/Particles/Particles.hlsl:127` |
| `CapsuleWindowing` | 함수 | Fades a tube light to 0 at the surface of a capsule around it. | `core/ShaderLibrary/CommonLighting.hlsl:145` |
| `ClampAndScaleUV` | 함수 | Keeps a 0-1 UV the given number of texels away from the edge, then scales it to the used part of the render target. | `core/ShaderLibrary/DynamicScalingClamping.hlsl:17` 외 1 |
| `ClampAndScaleUVForPoint` | 함수 | Limits a UV to 1 and scales it to the used part of the render target with _RTHandleScale. For point sampling, which needs no margin. | `core/ShaderLibrary/DynamicScalingClamping.hlsl:50` |
| `ClampNdotV` | 함수 | Keeps NdotV at or above a small positive value, to avoid artifacts and division by zero at grazing angles. | `core/ShaderLibrary/CommonLighting.hlsl:442` |
| `ClampPerceptualRoughnessForRaytracing` | 함수 | Keeps a perceptual roughness at 0.035 or above, for ray tracing. | `core/ShaderLibrary/CommonMaterial.hlsl:118` |
| `ClampRoughnessForRaytracing` | 함수 | Keeps a roughness at 0.001225 or above, for ray tracing. | `core/ShaderLibrary/CommonMaterial.hlsl:114` |
| `ClampToFloat16Max` | 함수 | Limits a value to the largest number a 16-bit float can hold, so that it does not become infinite in a half-precision target. | `core/ShaderLibrary/Common.hlsl:1709` 외 3 |
| `ClampUV` | 함수 | Keeps a UV inside the used part of a render target by the given number of texels, so that filtering does not read past its edge. | `core/ShaderLibrary/DynamicScalingClamping.hlsl:6` 외 1 |
| `ClearBit` | 함수 | Sets one bit of an unsigned integer to 0. | `core/ShaderLibrary/Common.hlsl:486` |
| `ClipHoles` | 함수 | Discards the pixel where the terrain has a hole. | `<BUILTIN>/TerrainSplatmapCommon.cginc:64` 외 1 |
| `CoatRefract` | 함수 | Refracts a view vector into a clear coat. Unlike refract, the vector points away from the surface and total internal reflection is not checked. | `core/ShaderLibrary/BSDF.hlsl:179` |
| `CompositeOver` | 함수 | Puts one premultiplied color over another: front + (1 - front alpha) * back. | `core/ShaderLibrary/Common.hlsl:1308` 외 1 |
| `ComputeCubemapTexelSolidAngle` | 함수 | Returns the solid angle that one cubemap texel covers. | `core/ShaderLibrary/CommonLighting.hlsl:39` 외 1 |
| `ComputeDiffuseColor` | 함수 | Returns the diffuse color of the metallic workflow: base color * (1 - metallic). | `core/ShaderLibrary/CommonMaterial.hlsl:273` |
| `ComputeEV100` | 함수 | Returns the exposure value at ISO 100 for an aperture, a shutter speed and an ISO. | `core/ShaderLibrary/PhysicalCamera.hlsl:12` |
| `ComputeEV100FromAvgLuminance` | 함수 | Returns the exposure value at ISO 100 that suits an average scene luminance. | `core/ShaderLibrary/PhysicalCamera.hlsl:24` 외 1 |
| `ComputeHeightFogMultiplier` | 함수 | Returns how dense height fog is at a height, relative to its base: 1 up to the base height, falling exponentially above it. | `core/ShaderLibrary/VolumeRendering.hlsl:128` |
| `ComputeISO` | 함수 | Returns the ISO needed to reach a target exposure value with an aperture and a shutter speed. | `core/ShaderLibrary/PhysicalCamera.hlsl:60` |
| `ComputeLightCookieUVDirectional` | 함수 | Returns the cookie atlas UV of a directional light for a world position. | `universal/ShaderLibrary/LightCookie/LightCookie.hlsl:24` |
| `ComputeLightCookieUVPoint` | 함수 | Returns the cookie atlas UV of a point light for a world position. The cookie is stored in octahedral form. | `universal/ShaderLibrary/LightCookie/LightCookie.hlsl:61` |
| `ComputeLightCookieUVSpot` | 함수 | Returns the cookie atlas UV of a spot light for a world position. | `universal/ShaderLibrary/LightCookie/LightCookie.hlsl:46` |
| `ComputeLuminanceAdaptation` | 함수 | Moves a luminance toward a new one over time, as eyes adapt, with separate speeds for getting brighter and darker. | `core/ShaderLibrary/PhysicalCamera.hlsl:66` |
| `ComputeMicroShadowing` | 함수 | Derives small-scale shadowing of direct light from ambient occlusion and NdotL. The opacity blends the effect in. | `core/ShaderLibrary/CommonLighting.hlsl:399` |
| `ComputeShadowColor` | 함수 | Tints a shadow: returns white where lit and the tint where fully shadowed. With the penumbra flag, only the soft edge is tinted. | `core/ShaderLibrary/CommonLighting.hlsl:406` 외 1 |
| `ComputeTriplanarWeights` | 함수 | Returns the blend weights of the X, Y and Z projections for triplanar mapping, from the normal. They add up to 1. | `core/ShaderLibrary/CommonMaterial.hlsl:324` |
| `ComputeViewSpacePosition` | 함수 | Rebuilds a view-space position from a screen position in 0-1, a device depth and the inverse projection matrix. Z is flipped, so it is positive in front of the camera. | `core/ShaderLibrary/Common.hlsl:1390` |
| `ComputeVolumeFadeFactor` | 함수 | Returns how strong a local fog volume is at a point, from the fade at each face and the fade with distance. | `core/ShaderLibrary/VolumeRendering.hlsl:432` |
| `ComputeWrappedDiffuseLighting` | 함수 | Diffuse lighting that wraps past the shadow edge by an amount w, without adding energy. | `core/ShaderLibrary/CommonLighting.hlsl:377` |
| `ComputeWrappedNormal` | 함수 | Bends a normal toward the light by a wrap amount, for soft subsurface-like shading. | `core/ShaderLibrary/CommonLighting.hlsl:383` |
| `ComputeWrappedPowerDiffuseLighting` | 함수 | Wrapped diffuse lighting raised to a power and normalized. Used for eyes. | `core/ShaderLibrary/CommonLighting.hlsl:393` |
| `ConvertEV100ToExposure` | 함수 | Converts an exposure value at ISO 100 to the factor that scene colors are multiplied by. | `core/ShaderLibrary/PhysicalCamera.hlsl:42` 외 1 |
| `ConvertEvToLuminance` | 함수 | Converts an exposure value (EV100) to luminance: 2^(EV - 3). | `core/ShaderLibrary/CommonLighting.hlsl:62` |
| `ConvertLuminanceToEv` | 함수 | Converts a luminance to an exposure value (EV100). The inverse of ConvertEvToLuminance. | `core/ShaderLibrary/CommonLighting.hlsl:67` |
| `ConvertRoughnessTAndAnisotropyToRoughness` | 함수 | Returns the average roughness from the roughness along the tangent and the anisotropy. | `core/ShaderLibrary/CommonMaterial.hlsl:137` |
| `ConvertRoughnessTAndBToRoughness` | 함수 | Returns the average of the roughness along the tangent and the bitangent. | `core/ShaderLibrary/CommonMaterial.hlsl:142` |
| `ConvertRoughnessToAnisotropy` | 함수 | Returns the anisotropy from the roughness along the tangent and the bitangent. | `core/ShaderLibrary/CommonMaterial.hlsl:147` |
| `ConvertTangentSpaceNormalToHeightMapGradient` | 함수 | Converts the xy and 1/z of a tangent-space normal to the slopes of the height map it stands for, multiplied by a scale. | `core/ShaderLibrary/NormalSurfaceGradient.hlsl:66` |
| `CornetteShanksPhaseFunction` | 함수 | Phase function for fog and haze, closer to real particles than Henyey-Greenstein. The anisotropy is -1 to 1. | `core/ShaderLibrary/VolumeRendering.hlsl:301` |
| `CosCriticalAngle` | 함수 | Returns the cosine of the critical angle, beyond which light is totally reflected, for a ratio of refractive indices. | `core/ShaderLibrary/BSDF.hlsl:91` |
| `CreateTangentToWorldPerVertex` | 함수 | Builds a tangent-to-world matrix with the tangent, bitangent and normal as rows. | `<BUILTIN>/UnityStandardUtils.cginc:153` |
| `CubemapTexelToDirection` | 함수 | Returns the direction to a point on a cubemap face, given in -1 to 1. | `core/ShaderLibrary/Sampling/Sampling.hlsl:100` |
| `CubemapTexelToNVC` | 함수 | Converts the integer position of a cubemap texel to a position on its face from -1 to 1. | `core/ShaderLibrary/Sampling/Sampling.hlsl:53` |
| `CullFullTriangleAndEdgesFrustum` | 함수 | Tests a triangle against the frustum planes: xyz tells whether each edge is outside, w whether the whole triangle is. | `core/ShaderLibrary/GeometricTools.hlsl:322` |
| `CullTriangleBackFace` | 함수 | Returns whether a triangle faces away from a view position. The winding is 1, or -1 for the reversed vertex order. | `core/ShaderLibrary/GeometricTools.hlsl:376` |
| `CullTriangleBackFaceView` | 함수 | Returns whether a triangle faces away from the viewer, from a view vector. The winding is 1, or -1 for the reversed vertex order. | `core/ShaderLibrary/GeometricTools.hlsl:357` |
| `CullTriangleEdgesFrustum` | 함수 | Returns for each edge of a triangle whether it lies outside the frustum. | `core/ShaderLibrary/GeometricTools.hlsl:352` |
| `CullTriangleFrustum` | 함수 | Returns whether a triangle lies fully outside one of the frustum planes, so that it can be culled. | `core/ShaderLibrary/GeometricTools.hlsl:301` |
| `CustomRenderTextureComputeCubeDirection` | 함수 | Returns the direction of a UV on the cubemap face being drawn. | `<BUILTIN>/UnityCustomRenderTexture.cginc:61` |
| `CustomRenderTextureVertexShader` | 함수 | Vertex function for shaders that update a Custom Render Texture. Use it with v2f_customrendertexture. | `<BUILTIN>/UnityCustomRenderTexture.cginc:94` |
| `CustomTonemap` | 함수 | Applies the custom tonemapping curve, made of a toe, a middle and a shoulder segment, to each channel. | `core/ShaderLibrary/Color.hlsl:678` |
| `DECLARE_DBUFFER_TEXTURE` | 매크로 | Declares the DBuffer textures that hold decals. Their number depends on the decal settings. | `universal/ShaderLibrary/DBuffer.hlsl:28` 외 2 |
| `DECODE_FROM_DBUFFER` | 매크로 | Fills a DecalSurfaceData from the values read by FETCH_DBUFFER. | `universal/ShaderLibrary/DBuffer.hlsl:39` 외 2 |
| `DEPTH_OFFSET_SEMANTIC` | 매크로 | Semantic for a fragment shader that writes its own depth. SV_Depth by default; some platforms use a conservative form that keeps early depth tests. | `core/ShaderLibrary/Common.hlsl:215` |
| `D_GGXAniso` | 함수 | Anisotropic GGX normal distribution: the density of microfacets that face the half vector, with separate roughness along the tangent and the bitangent. | `core/ShaderLibrary/BSDF.hlsl:319` |
| `D_KajiyaKay` | 함수 | Kajiya-Kay specular distribution for hair, from the hair direction and the half vector. | `core/ShaderLibrary/BSDF.hlsl:644` |
| `DecalSurfaceData` | 구조체 | Surface values of a decal: base color, normal, emission, metallic, occlusion and smoothness, with the weights to blend them. | `universal/ShaderLibrary/DecalInput.hlsl:4` |
| `DecodeInfiniteDepth` | 함수 | Converts a depth from EncodeInfiniteDepth back to view-space depth. | `core/ShaderLibrary/Common.hlsl:1303` |
| `DecodeLogarithmicDepth` | 함수 | Converts a depth from EncodeLogarithmicDepth back to view-space depth. | `core/ShaderLibrary/Common.hlsl:1288` |
| `DecodeMorton2D` | 함수 | Splits a Morton code back into its two integers. | `core/ShaderLibrary/SpaceFillingCurves.hlsl:62` |
| `DecodeMorton3D` | 함수 | Splits a Morton code back into its three integers. | `core/ShaderLibrary/SpaceFillingCurves.hlsl:67` |
| `DecodeRGBM` | 함수 | Unpacks an HDR color from EncodeRGBM. | `core/ShaderLibrary/Color.hlsl:877` |
| `DegToRad` | 함수 | Converts degrees to radians. | `core/ShaderLibrary/Common.hlsl:671` |
| `DelinearizeRGBA` | 함수 | Converts a value made by LinearizeRGBA back to color and opacity. | `core/ShaderLibrary/VolumeRendering.hlsl:77` |
| `DelinearizeRGBD` | 함수 | Converts a value made by LinearizeRGBD back to color and optical depth. | `core/ShaderLibrary/VolumeRendering.hlsl:90` |
| `DepthNormalOnlyFragment` | 함수 | Fragment function of the terrain's DepthNormals pass. It writes depth and the world normal. | `universal/Shaders/Terrain/TerrainLitDepthNormalsPass.hlsl:72` 외 1 |
| `DepthNormalOnlyVertex` | 함수 | Vertex function of the terrain's DepthNormals pass. | `universal/Shaders/Terrain/TerrainLitDepthNormalsPass.hlsl:35` 외 1 |
| `DepthNormalsFragment` | 함수 | Fragment function of URP's DepthNormals pass. It writes depth and the world normal, and the rendering layers when they are needed. | `universal/Shaders/BakedLitDepthNormalsPass.hlsl:61` 외 10 |
| `DepthNormalsVertex` | 함수 | Vertex function of URP's DepthNormals pass. | `universal/Shaders/BakedLitDepthNormalsPass.hlsl:37` 외 5 |
| `DepthOnlyFragment` | 함수 | Fragment function of URP's DepthOnly pass. It discards pixels cut out by alpha and writes only depth. | `universal/Shaders/DepthOnlyPass.hlsl:62` 외 3 |
| `DepthOnlyVertex` | 함수 | Vertex function of URP's DepthOnly pass. | `universal/Shaders/DepthOnlyPass.hlsl:37` 외 3 |
| `Desaturate` | 함수 | Scales how far a color is from its grey average. A saturation of 1 keeps the color, 0 gives grey. | `core/ShaderLibrary/Color.hlsl:485` |
| `DiffuseAndSpecularFromMetallic` | 함수 | Splits an albedo into diffuse and specular color by the metallic value, and returns one minus the reflectivity. | `<BUILTIN>/UnityStandardUtils.cginc:44` |
| `DiffuseGGX` | 함수 | Diffuse term fitted to a rough GGX surface, with 1/π included. | `core/ShaderLibrary/BSDF.hlsl:449` |
| `DirectBDRF` | 함수 | Returns the diffuse and specular reflectance of a surface for one light, before the light color and NdotL. The specular part can be turned off. | `universal/ShaderLibrary/BRDF.hlsl:250` |
| `DirectionToLatLongCoordinate` | 함수 | Converts a direction to the 0-1 UV of a latitude-longitude panorama. The direction does not have to be normalized. | `core/ShaderLibrary/Common.hlsl:1146` |
| `DirectionalLightmapAvailable` | 함수 | Returns whether directional lightmaps are on (DIRLIGHTMAP_COMBINED). | `universal/ShaderLibrary/Lightmaps.hlsl:104` |
| `DistanceFromPlane` | 함수 | Returns the signed distance from a plane to a point: positive in front of it, negative behind. | `core/ShaderLibrary/GeometricTools.hlsl:294` |
| `DistancePointBox` | 함수 | Returns the distance from a point to an axis-aligned box, or 0 inside it. | `core/ShaderLibrary/GeometricTools.hlsl:281` |
| `Distortion` | 함수 | Returns the scene color behind a particle, shifted by the particle's normal, blended with its own color. | `universal/Shaders/Particles/Particles.hlsl:145` |
| `DotClamped` | 함수 | Deprecated. Returns the dot product of two vectors, with negative results set to 0. | `<BUILTIN>/UnityDeprecated.cginc:90` |
| `DynamicScalingApplyScaleBias` | 함수 | Applies a scale (xy) and an offset (zw) to a coordinate. | `core/ShaderLibrary/DynamicScaling.hlsl:4` |
| `DynamicScalingRemoveScaleBias` | 함수 | Undoes a scale (xy) and an offset (zw) on a coordinate. The inverse of DynamicScalingApplyScaleBias. | `core/ShaderLibrary/DynamicScaling.hlsl:9` |
| `ENCODE_INTO_DBUFFER` | 매크로 | Writes a DecalSurfaceData to the outputs declared by OUTPUT_DBUFFER. | `universal/ShaderLibrary/DBuffer.hlsl:38` 외 2 |
| `ERROR_ON_UNSUPPORTED_FUNCTION` | 매크로 | Stops the compilation with an error where a platform lacks a texture function. | `core/ShaderLibrary/API/GLCore.hlsl:15` 외 1 |
| `EllipseSDF` | 함수 | Returns the approximate signed distance from a point to an ellipse at the origin: negative inside, positive outside. | `core/ShaderLibrary/SDF2D.hlsl:17` |
| `EllipsoidalDistanceAttenuation` | 함수 | Fades a light to 0 at the surface of an ellipsoid that is stretched along one axis. | `core/ShaderLibrary/CommonLighting.hlsl:195` 외 1 |
| `EncodeInfiniteDepth` | 함수 | Converts a view-space depth to a depth with no far plane: 1 at the near plane, approaching 0 at infinity. | `core/ShaderLibrary/Common.hlsl:1297` |
| `EncodeLogarithmicDepth` | 함수 | Converts a view-space depth to a logarithmic 0-1 depth between the near and far planes. Clamp the result with saturate. | `core/ShaderLibrary/Common.hlsl:1276` |
| `EncodeMorton2D` | 함수 | Interleaves the bits of two integers into a Morton code, so that nearby positions get nearby numbers. | `core/Runtime/Sampling/SobolSampling.hlsl:79` 외 1 |
| `EncodeMorton3D` | 함수 | Interleaves the bits of three integers into a Morton code, so that nearby positions get nearby numbers. | `core/ShaderLibrary/SpaceFillingCurves.hlsl:57` |
| `EncodeRGBM` | 함수 | Packs an HDR color into four 0-1 values: a color and a shared multiplier in alpha. | `core/ShaderLibrary/Color.hlsl:869` |
| `EnergyConservationBetweenDiffuseAndSpecular` | 함수 | Darkens the diffuse color by what the specular color reflects, and returns one minus the reflectivity. | `<BUILTIN>/UnityStandardUtils.cginc:21` |
| `EvalIridescence` | 함수 | Returns the reflectance of a thin film over a base material, which gives soap-bubble colors. The film thickness is in micrometers. | `core/ShaderLibrary/BSDF.hlsl:479` |
| `ExtinctionFromMeanFreePath` | 함수 | Converts a mean free path, the average distance light travels in fog, to an extinction coefficient. | `core/ShaderLibrary/VolumeRendering.hlsl:450` |
| `FETCH_DBUFFER` | 매크로 | Reads the DBuffer textures at a pixel into local variables, for DECODE_FROM_DBUFFER. | `universal/ShaderLibrary/DBuffer.hlsl:33` 외 2 |
| `FLT_NAN` | 매크로 | A float that is not a number (NaN). | `core/ShaderLibrary/Macros.hlsl:50` |
| `FRONT_FACE_SEMANTIC` | 매크로 | Semantic of the fragment input that tells which side of the triangle is seen: SV_IsFrontFace, or VFACE on OpenGL. Declare the input with FRONT_FACE_TYPE and read it with IS_FRONT_VFACE. | `core/ShaderLibrary/API/D3D11.hlsl:10` 외 7 |
| `FRONT_FACE_TYPE` | 매크로 | Type of the front face input: bool, or float on OpenGL. Goes with FRONT_FACE_SEMANTIC. | `core/ShaderLibrary/API/D3D11.hlsl:11` 외 7 |
| `F_FresnelConductor` | 함수 | Fresnel reflectance of a metal from its complex index of refraction. The second argument is the extinction coefficient squared. | `core/ShaderLibrary/BSDF.hlsl:115` |
| `F_FresnelDielectric` | 함수 | Exact Fresnel reflectance of a non-metal from the ratio of refractive indices. | `core/ShaderLibrary/BSDF.hlsl:104` |
| `FabricLambert` | 함수 | Lambert diffuse for cloth, which gets darker as roughness grows, with 1/π included. | `core/ShaderLibrary/BSDF.hlsl:623` |
| `FastASin` | 함수 | Returns an approximate arcsine that is cheaper than asin. The input is -1 to 1 and the result -π/2 to π/2. | `core/ShaderLibrary/Common.hlsl:714` |
| `FastLog2` | 함수 | Returns the whole-number base-2 logarithm of an unsigned integer: the index of its highest set bit. | `core/ShaderLibrary/Common.hlsl:748` |
| `FastSinCos` | 함수 | Returns approximate sines and cosines of four values at once. An input of 0-1 is one full turn. | `<BUILTIN>/TerrainEngine.cginc:54` 외 1 |
| `FastTonemapPerChannel` | 함수 | Compresses each channel of an HDR color to 0-1 with c / (c + 1). FastTonemapPerChannelInvert undoes it. | `core/ShaderLibrary/Color.hlsl:497` 외 1 |
| `FastTonemapPerChannelInvert` | 함수 | Restores an HDR color compressed by FastTonemapPerChannel. | `core/ShaderLibrary/Color.hlsl:527` 외 1 |
| `Fibonacci2dSeq` | 함수 | Returns point i of a Fibonacci point set, from the last two Fibonacci numbers of its length. The points cover the unit square evenly. | `core/ShaderLibrary/Sampling/Fibonacci.hlsl:13` |
| `FresnelLerp` | 함수 | Interpolates between the reflectance at normal incidence and at grazing angles with Schlick's curve. | `<BUILTIN>/UnityStandardBRDF.cginc:84` |
| `FresnelLerpFast` | 함수 | Like FresnelLerp, with a fourth power instead of a fifth. | `<BUILTIN>/UnityStandardBRDF.cginc:90` |
| `FresnelTerm` | 함수 | Schlick's Fresnel approximation: the reflectance at an angle from the one at normal incidence. | `<BUILTIN>/UnityStandardBRDF.cginc:79` |
| `GATHER_TEXTURE2D_ARRAY` | 매크로 | Reads the red channel of the four texels around a UV in one slice of a 2D texture array. | `core/ShaderLibrary/API/D3D11.hlsl:158` 외 7 |
| `GATHER_TEXTURECUBE_ARRAY` | 매크로 | Reads the red channel of the four texels around a direction in one cubemap of a cubemap array. | `core/ShaderLibrary/API/D3D11.hlsl:160` 외 7 |
| `GBufferDataToSurfaceData` | 함수 | Converts decoded GBuffer data to a SurfaceData, for Simple Lit materials. | `universal/ShaderLibrary/GBufferInput.hlsl:133` |
| `GET_TEXELSIZE_NAME` | 매크로 | Builds the name of a texture's texel size variable: the texture name followed by _TexelSize. | `core/ShaderLibrary/Macros.hlsl:190` |
| `GGXRoughnessToBeckmannRoughness` | 함수 | Converts a GGX roughness to a Beckmann roughness that looks similar. | `core/ShaderLibrary/CommonMaterial.hlsl:93` |
| `GGXTerm` | 함수 | GGX normal distribution: the density of microfacets that face the half vector. | `<BUILTIN>/UnityStandardBRDF.cginc:161` |
| `GOLDEN_ANGLE` | 매크로 | The golden angle in radians, about 2.4. Steps of this angle spread points evenly around a circle. | `core/ShaderLibrary/Sampling/Fibonacci.hlsl:22` |
| `GOLDEN_RATIO` | 매크로·전역 변수 | The golden ratio, about 1.618. | `core/ShaderLibrary/Sampling/Fibonacci.hlsl:21` 외 1 |
| `GTAOMultiBounce` | 함수 | Brightens and tints ambient occlusion by the albedo, to account for light that bounces several times inside a crevice. | `core/ShaderLibrary/CommonLighting.hlsl:287` |
| `G_CookTorrance` | 함수 | Cook-Torrance geometry term: the share of microfacets that are neither shadowed nor hidden. | `core/ShaderLibrary/BSDF.hlsl:628` |
| `G_MaskingSmithGGX` | 함수 | Smith masking term for GGX: the share of microfacets visible from the view direction. | `core/ShaderLibrary/BSDF.hlsl:211` |
| `GeometricNormalFiltering` | 함수 | Lowers the smoothness where the surface normal changes quickly between pixels, to reduce flickering highlights. Returns the new perceptual smoothness. | `core/ShaderLibrary/CommonMaterial.hlsl:218` |
| `GetCommandID` | 함수 | Returns the index of the current command of an indirect draw, from SV_DrawID. | `<BUILTIN>/UnityIndirect.cginc:6` |
| `GetDistanceBasedTessFactor` | 함수 | Returns a 0-1 tessellation factor for each edge of a triangle: 1 up to a minimum camera distance, 0 from a maximum distance on. | `core/ShaderLibrary/Tessellation.hlsl:35` |
| `GetGGXAnisotropicModifiedNormalAndRoughness` | 함수 | Returns a bent normal and an adjusted roughness with which one cubemap sample approximates an anisotropic reflection. | `core/ShaderLibrary/ImageBasedLighting.hlsl:92` |
| `GetHorizonOcclusion` | 함수 | Fades reflections whose direction, bent by a normal map, points below the real surface. | `core/ShaderLibrary/CommonLighting.hlsl:270` |
| `GetIBLRuntimeFilterSampleCount` | 함수 | Returns how many samples to take when filtering a mip of a reflection cubemap at run time. | `core/ShaderLibrary/ImageBasedLighting.hlsl:394` |
| `GetIESTextureCoordinate` | 함수 | Returns the UV at which to sample a light's 2D IES profile for a light direction. | `core/ShaderLibrary/CommonLighting.hlsl:250` |
| `GetIndirectInstanceCount` | 함수 | Returns how many instances an indirect draw command draws. | `<BUILTIN>/UnityIndirect.cginc:26` 외 1 |
| `GetIndirectInstanceID` | 함수 | Returns the instance index of an indirect draw, counted from 0 for each command. | `<BUILTIN>/UnityIndirect.cginc:32` 외 1 |
| `GetIndirectInstanceID_Base` | 함수 | Returns the instance index of an indirect draw with the start instance of the command added. | `<BUILTIN>/UnityIndirect.cginc:33` 외 1 |
| `GetIndirectVertexCount` | 함수 | Returns how many vertices, or indices for an indexed draw, an indirect draw command uses per instance. | `<BUILTIN>/UnityIndirect.cginc:27` 외 1 |
| `GetIndirectVertexID` | 함수 | Returns the vertex index of an indirect draw without the start vertex. | `<BUILTIN>/UnityIndirect.cginc:39` 외 1 |
| `GetIndirectVertexID_Base` | 함수 | Returns the vertex index of an indirect draw with the start vertex of the command included, or the start index for an indexed draw. | `<BUILTIN>/UnityIndirect.cginc:40` 외 1 |
| `GetLeftHandedViewSpaceMatrices` | 함수 | Returns the view and projection matrices with Z flipped, so that view-space Z is positive in front of the camera. | `universal/ShaderLibrary/ShaderVariablesFunctions.hlsl:156` |
| `GetLightCookieLightType` | 함수 | Returns the type of an additional light, as one of the URP_LIGHT_TYPE_ values. | `universal/ShaderLibrary/LightCookie/LightCookieInput.hlsl:56` |
| `GetObjectSpaceNormalizeViewDir` | 함수 | Returns the normalized object-space direction from a position to the camera. Works for perspective and orthographic cameras. | `universal/ShaderLibrary/ShaderVariablesFunctions.hlsl:123` |
| `GetOrthoBasisViewNormal` | 함수 | Builds an orthonormal basis around the normal whose first axis points toward the viewer. | `core/ShaderLibrary/CommonLighting.hlsl:531` |
| `GetParticleAnimFrame` | 함수 | Reads the flipbook frame of a GPU-instanced particle. Leaves the value unchanged without particle instancing. | `core/ShaderLibrary/Particles.hlsl:149` |
| `GetProjectedRoughness` | 함수 | Returns the single roughness that an anisotropic surface has along a view direction. | `core/ShaderLibrary/BSDF.hlsl:380` |
| `GetScreenSpaceTessFactor` | 함수 | Returns a 0-1 tessellation factor for each edge of a triangle that falls when the edge is shorter on screen than the target size in pixels. | `core/ShaderLibrary/Tessellation.hlsl:19` |
| `GetSpecularDominantDir` | 함수 | Bends the reflection vector toward the normal as roughness grows, to match where a rough surface reflects most light from. | `core/ShaderLibrary/ImageBasedLighting.hlsl:105` |
| `GetSpecularOcclusionFromAmbientOcclusion` | 함수 | Derives an occlusion for specular light from ambient occlusion, NdotV and roughness. | `core/ShaderLibrary/CommonLighting.hlsl:280` |
| `GetSpecularOcclusionFromBentAO` | 함수 | Derives an occlusion for specular light from ambient occlusion and a bent normal, with spherical Gaussians. | `core/ShaderLibrary/CommonLighting.hlsl:342` |
| `GetSpecularOcclusionFromBentAO_ConeCone` | 함수 | Derives an occlusion for specular light by intersecting the visibility cone around the bent normal with the cone of the reflection. | `core/ShaderLibrary/CommonLighting.hlsl:331` |
| `GetStencilValue` | 함수 | Returns the stencil value of a texel read from a stencil texture. It is in the y component on D3D11 and Xbox and in x on other platforms. | `core/ShaderLibrary/Common.hlsl:1691` |
| `GetTriplanarCoordinate` | 함수 | Returns the UVs of the three planes for triplanar mapping, from a position: XZ, XY and ZY. | `core/ShaderLibrary/CommonMaterial.hlsl:339` |
| `GetViewReflectedNormal` | 함수 | Flips a normal that points away from the viewer so that it faces the viewer, and returns the new, non-negative NdotV. | `core/ShaderLibrary/CommonLighting.hlsl:462` |
| `Golden2dSeq` | 함수 | Returns point i of n evenly spread points in the unit square, based on the golden ratio. n can be any number. | `core/ShaderLibrary/Sampling/Fibonacci.hlsl:25` |
| `HDRMappingACES` | 함수 | Converts an ACES color for an HDR display with the ACES output transform for 1000, 2000 or 4000 nits, and encodes it. | `core/ShaderLibrary/HDROutput.hlsl:798` |
| `HDRMappingFromRec2020` | 함수 | Converts a Rec. 2020 color for an HDR display: scales it by the paper white, fits it to the display's brightness range and encodes it. | `core/ShaderLibrary/HDROutput.hlsl:777` |
| `HDRMappingFromRec709` | 함수 | Converts a Rec. 709 color for an HDR display: scales it by the paper white, fits it to the display's brightness range and encodes it. | `core/ShaderLibrary/HDROutput.hlsl:787` |
| `Hammersley2dSeq` | 함수 | Returns point i of a Hammersley point set of the given length. The points cover the unit square evenly. | `core/ShaderLibrary/Sampling/Hammersley.hlsl:28` |
| `HasFlag` | 함수 | Returns whether a bit field has any of the bits of a flag set. | `core/ShaderLibrary/Common.hlsl:1556` |
| `Hash_BetterSine_2_1_float` | 함수 | Like Hash_LegacySine_2_1_float, but scales the input down first to lose less precision. | `core/ShaderLibrary/Hashes.hlsl:165` |
| `Hash_LegacySine_2_1_float` | 함수 | Returns a random-looking number from 0 to 1 for a 2D position with the well-known sine hash. Results can differ between GPUs. | `core/ShaderLibrary/Hashes.hlsl:145` |
| `Hash_Tchou_2_1_float` | 함수 | Returns a random-looking number from 0 to 1 for a 2D position. The position is rounded to whole numbers. | `core/ShaderLibrary/Hashes.hlsl:12` |
| `Hash_Tchou_2_2_float` | 함수 | Returns two random-looking numbers from 0 to 1 for a 2D position. The position is rounded to whole numbers. | `core/ShaderLibrary/Hashes.hlsl:71` |
| `Hash_Tchou_2_3_float` | 함수 | Returns three random-looking numbers from 0 to 1 for a 2D position. The position is rounded to whole numbers. | `core/ShaderLibrary/Hashes.hlsl:43` |
| `Hash_Tchou_3_1_float` | 함수 | Returns a random-looking number from 0 to 1 for a 3D position. The position is rounded to whole numbers. | `core/ShaderLibrary/Hashes.hlsl:100` |
| `Hash_Tchou_3_3_float` | 함수 | Returns three random-looking numbers from 0 to 1 for a 3D position. The position is rounded to whole numbers. | `core/ShaderLibrary/Hashes.hlsl:131` |
| `HenyeyGreensteinPhaseFunction` | 함수 | Phase function for fog and haze. The anisotropy is -1 to 1: positive values scatter light forward, negative ones backward. | `core/ShaderLibrary/VolumeRendering.hlsl:227` |
| `INSTANCEID_SEMANTIC` | 매크로 | Semantic of the instance index: SV_InstanceID. | `core/ShaderLibrary/API/D3D11.hlsl:9` 외 7 |
| `INV_HALF_PI` | 매크로 | 2/π, the inverse of half π. | `core/ShaderLibrary/Macros.hlsl:39` |
| `IS_FRONT_VFACE` | 매크로 | Picks the first value on front faces and the second on back faces, from an input declared with FRONT_FACE_TYPE. | `core/ShaderLibrary/API/D3D11.hlsl:12` 외 7 |
| `ImportanceSampleAnisoGGX` | 함수 | Picks a random light direction for an anisotropic GGX surface and returns its weight. The Fresnel term is left to the caller. | `core/ShaderLibrary/ImageBasedLighting.hlsl:292` |
| `ImportanceSampleHomogeneousMedium` | 함수 | Picks a random distance along a ray in a uniform medium, in proportion to the light that gets there, and returns its weight. | `core/ShaderLibrary/VolumeRendering.hlsl:315` |
| `ImportanceSamplePunctualLight` | 함수 | Picks a random distance along a ray that favors points near a point or spot light, for volumetric lighting. | `core/ShaderLibrary/VolumeRendering.hlsl:350` |
| `InfluenceFadeNormalWeight` | 함수 | Fades a reflection probe on surfaces that face away from its center. | `core/ShaderLibrary/ImageBasedLighting.hlsl:693` |
| `InitCustomRenderTextureVertexShader` | 함수 | Vertex function for shaders that initialize a Custom Render Texture. Use it with v2f_init_customrendertexture. | `<BUILTIN>/UnityCustomRenderTexture.cginc:217` |
| `InitRandom` | 함수 | Returns two random numbers seeded from two 0-1 values. | `core/ShaderLibrary/Random.hlsl:82` |
| `IntegrateGGXAndDisneyDiffuseFGD` | 함수 | Computes one entry of the lookup table that holds the view-dependent part of GGX specular and Disney diffuse environment lighting. | `core/ShaderLibrary/ImageBasedLighting.hlsl:339` |
| `IntegrateLD` | 함수 | Prefilters a cubemap for one roughness by averaging GGX samples. Used to make reflection probe mips. | `core/ShaderLibrary/ImageBasedLighting.hlsl:419` |
| `IntersectRayAABB` | 함수 | Intersects a ray with an axis-aligned box and returns the distances at which it enters and leaves. Returns false if it misses. | `core/ShaderLibrary/GeometricTools.hlsl:51` |
| `IntersectRayAABBSimple` | 함수 | Returns the distance at which a ray that starts inside an axis-aligned box leaves it. | `core/ShaderLibrary/GeometricTools.hlsl:81` |
| `IntersectRayCone` | 함수 | Intersects a ray with a cone and returns the distances at which it enters and leaves. Returns false if it misses. | `core/ShaderLibrary/GeometricTools.hlsl:155` |
| `IntersectRayPlane` | 함수 | Returns the point where a ray meets a plane. | `core/ShaderLibrary/GeometricTools.hlsl:116` 외 1 |
| `IntersectRaySphere` | 함수 | Intersects a ray with a sphere at the origin and returns both distances. Returns false if it misses. | `core/ShaderLibrary/GeometricTools.hlsl:95` |
| `IntersectRaySphereSimple` | 함수 | Returns the distance at which a ray that starts inside a sphere at the origin leaves it. The direction must be normalized. | `core/ShaderLibrary/GeometricTools.hlsl:107` |
| `IntersectSphereAABB` | 함수 | Returns whether a sphere and an axis-aligned box overlap. | `core/ShaderLibrary/GeometricTools.hlsl:201` |
| `InverseOETF` | 함수 | Decodes a color that was encoded for the HDR display back to linear light, for the given HDR encoding. | `core/ShaderLibrary/HDROutput.hlsl:532` |
| `InvertibleTonemap` | 함수 | Compresses an HDR color to 0-1 by its largest channel, so that it can be filtered. InvertibleTonemapInverse undoes it. | `core/ShaderLibrary/Color.hlsl:690` |
| `InvertibleTonemapInverse` | 함수 | Restores an HDR color compressed by InvertibleTonemap. | `core/ShaderLibrary/Color.hlsl:696` |
| `IsBitSet` | 함수 | Returns whether one bit of an unsigned integer is 1. | `core/ShaderLibrary/Common.hlsl:476` |
| `IsDirectionalLight` | 함수 | Returns 1 if the shadow map being drawn belongs to a directional light, 0 otherwise. | `universal/ShaderLibrary/Shadows.hlsl:271` |
| `IsLightCookieEnabled` | 함수 | Returns whether an additional light has a cookie. | `universal/ShaderLibrary/LightCookie/LightCookieInput.hlsl:105` |
| `IsMainLightCookieEnabled` | 함수 | Returns whether the main light has a cookie. | `universal/ShaderLibrary/LightCookie/LightCookieInput.hlsl:100` |
| `IsNormalized` | 함수 | Returns whether the length of a vector is 1 within a small tolerance. | `core/ShaderLibrary/Common.hlsl:1574` 외 1 |
| `IsPointLight` | 함수 | Returns 1 if the shadow map being drawn belongs to a point light, 0 otherwise. | `universal/ShaderLibrary/Shadows.hlsl:276` |
| `IsPower2` | 함수 | Returns whether an unsigned integer is a power of two. It also returns true for 0. | `core/ShaderLibrary/Common.hlsl:685` |
| `IsSurfaceTypeOpaque` | 함수 | Returns whether a material's _Surface value means opaque. | `universal/ShaderLibrary/ShaderVariablesFunctions.hlsl:172` 외 1 |
| `IsotropicPhaseFunction` | 함수 | Phase function of a medium that scatters light equally in all directions: 1/(4π). | `core/ShaderLibrary/VolumeRendering.hlsl:200` |
| `LOAD_TEXTURE2D_ARRAY_LOD` | 매크로 | Reads one texel of a 2D texture array by integer coordinates, slice and mip level, without filtering. | `core/ShaderLibrary/API/D3D11.hlsl:152` 외 7 |
| `LOAD_TEXTURE2D_ARRAY_MSAA` | 매크로 | Reads one sample of one texel from a multisampled 2D texture array, by integer coordinates, slice and sample index. | `core/ShaderLibrary/API/D3D11.hlsl:151` 외 7 |
| `LOAD_TEXTURE3D` | 매크로 | Reads one texel of a 3D texture by integer coordinates from mip 0, without filtering. | `core/ShaderLibrary/API/D3D11.hlsl:153` 외 7 |
| `LODDitheringTransition` | 함수 | Discards pixels in a random pattern to cross-fade between two LOD levels. The factor comes from unity_LODFade: positive for the level that fades out, negative for the one that fades in, so the two patterns fill each other. | `core/ShaderLibrary/Common.hlsl:1676` 외 1 |
| `LOG2_E` | 매크로 | The base-2 logarithm of e. | `core/ShaderLibrary/Macros.hlsl:40` |
| `Lambda_GGX` | 함수 | The Lambda function of the Smith GGX masking term, for a direction in tangent space. | `core/ShaderLibrary/BSDF.hlsl:189` |
| `Lambert` | 함수 | Lambert diffuse term: the constant 1/π. | `core/ShaderLibrary/BSDF.hlsl:405` |
| `LambertNoPI` | 함수 | Lambert diffuse term without the division by π: the constant 1. | `core/ShaderLibrary/BSDF.hlsl:400` |
| `LatlongToDirectionCoordinate` | 함수 | Converts the 0-1 UV of a latitude-longitude panorama to a direction. | `core/ShaderLibrary/Common.hlsl:1153` |
| `LerpOneTo` | 함수 | Interpolates from 1 to b. | `<BUILTIN>/UnityStandardUtils.cginc:86` |
| `LightCookiesAvailable` | 함수 | Returns whether light cookies are on (_LIGHT_COOKIES). | `universal/ShaderLibrary/LightCookie/LightCookie.hlsl:19` |
| `LightingStandardSpecular` | 함수 | Lighting function of surface shaders that use the StandardSpecular lighting model. | `<BUILTIN>/UnityPBSLighting.cginc:139` |
| `LightingStandardSpecular_Deferred` | 함수 | Fills the GBuffer for surface shaders that use the StandardSpecular lighting model and returns their emission plus indirect light. | `<BUILTIN>/UnityPBSLighting.cginc:157` |
| `LightingStandardSpecular_GI` | 함수 | Global illumination function of surface shaders that use the StandardSpecular lighting model. | `<BUILTIN>/UnityPBSLighting.cginc:178` |
| `LightingStandard_Deferred` | 함수 | Fills the GBuffer for surface shaders that use the Standard lighting model and returns their emission plus indirect light. | `<BUILTIN>/UnityPBSLighting.cginc:91` |
| `Linear01DepthFromNear` | 함수 | Converts a device depth to a linear depth that is 0 at the near plane and 1 at the far plane. Only for perspective projection. | `core/ShaderLibrary/Common.hlsl:1182` |
| `LinearToPQ` | 함수 | Encodes linear light with the PQ curve that HDR10 displays use. The default maximum is 10,000 nits. | `core/ShaderLibrary/HDROutput.hlsl:43` 외 3 |
| `LinearizeRGBA` | 함수 | Converts a color and opacity to a logarithmic form in which they can be blended linearly. DelinearizeRGBA undoes it. The opacity must be below 1. | `core/ShaderLibrary/VolumeRendering.hlsl:51` |
| `LinearizeRGBD` | 함수 | Converts a color and optical depth to a logarithmic form in which they can be blended linearly. DelinearizeRGBD undoes it. | `core/ShaderLibrary/VolumeRendering.hlsl:64` |
| `LoadSceneColor` | 함수 | Reads the camera's opaque color texture at a pixel position, without filtering. | `universal/ShaderLibrary/DeclareOpaqueTexture.hlsl:16` |
| `LoadSceneRenderingLayer` | 함수 | Reads the rendering layers of the surface at a pixel position. | `universal/ShaderLibrary/DeclareRenderingLayerTexture.hlsl:7` |
| `MAX_PQ_VALUE` | 매크로 | Largest brightness the PQ curve can encode: 10,000 nits. | `core/ShaderLibrary/HDROutput.hlsl:35` |
| `MAX_SHADOW_CASCADES` | 매크로 | Largest number of main light shadow cascades: 4. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:4` |
| `METERS_PER_CENTIMETER` | 매크로 | 0.01, the factor that converts centimeters to meters. | `core/ShaderLibrary/Macros.hlsl:47` |
| `METERS_PER_MILLIMETER` | 매크로 | 0.001, the factor that converts millimeters to meters. | `core/ShaderLibrary/Macros.hlsl:45` |
| `MapCubeToSphere` | 함수 | Maps a point in the cube from -1 to 1 to a point in the unit sphere. | `core/ShaderLibrary/CommonLighting.hlsl:19` |
| `MetaVertexPosition` | 함수 | Returns the clip-space position of a vertex in the Meta pass, which draws the mesh unwrapped by its lightmap UV. | `universal/ShaderLibrary/MetaInput.hlsl:10` |
| `MipmapLevelToPerceptualRoughness` | 함수 | Returns the perceptual roughness that a mip level of a reflection cubemap stands for. | `core/ShaderLibrary/ImageBasedLighting.hlsl:61` |
| `Mul24` | 함수 | Multiplies two integers of up to 24 bits, with the faster hardware instruction where there is one. | `core/ShaderLibrary/Common.hlsl:503` 외 7 |
| `NDFBlinnPhongNormalizedTerm` | 함수 | Normalized Blinn-Phong as a normal distribution, from NdotH and a specular power. | `<BUILTIN>/UnityStandardBRDF.cginc:181` |
| `NLerp` | 함수 | Interpolates between two directions and normalizes the result. Cheaper than a spherical interpolation, but the turning speed is not constant. | `core/ShaderLibrary/Common.hlsl:895` |
| `NearlyEqual` | 함수 | Returns whether two numbers are equal within a tolerance that grows with their size. | `core/ShaderLibrary/Common.hlsl:807` |
| `OUTPUT_DBUFFER` | 매크로 | Declares the render target outputs of a fragment shader that writes decals to the DBuffer. Their number depends on the decal settings. | `universal/ShaderLibrary/DBuffer.hlsl:23` 외 2 |
| `OpacityFromOpticalDepth` | 함수 | Returns the opacity of a medium of the given optical depth. | `core/ShaderLibrary/VolumeRendering.hlsl:22` 외 1 |
| `OpticalDepthFromOpacity` | 함수 | Returns the optical depth that gives an opacity. The opacity must be below 1. | `core/ShaderLibrary/VolumeRendering.hlsl:32` 외 1 |
| `OpticalDepthHeightFog` | 함수 | Returns the optical depth of height fog along a ray. The fog is uniform below a base height and thins out exponentially above it. | `core/ShaderLibrary/VolumeRendering.hlsl:137` 외 1 |
| `OpticalDepthHomogeneousMedium` | 함수 | Returns the optical depth of a uniform medium over a distance: extinction * length. | `core/ShaderLibrary/VolumeRendering.hlsl:105` |
| `OrientationToDirection` | 함수 | Converts an angle in radians to a 2D direction: x is the cosine, y the sine. | `core/ShaderLibrary/Common.hlsl:1168` |
| `PI_DIV_FOUR` | 매크로 | π/4. | `core/ShaderLibrary/Macros.hlsl:42` |
| `PLATFORM_SAMPLE_TEXTURE2D` | 매크로 | Samples a 2D texture with the platform's own code, without the global mip bias. SAMPLE_TEXTURE2D is built on it. | `core/ShaderLibrary/API/D3D11.hlsl:105` 외 7 |
| `PLATFORM_SAMPLE_TEXTURE2D_LOD` | 매크로 | Samples a 2D texture at a mip level with the platform's own code. SAMPLE_TEXTURE2D_LOD is built on it. | `core/ShaderLibrary/API/D3D11.hlsl:106` 외 7 |
| `PQToLinear` | 함수 | Decodes a PQ value to linear light. The inverse of LinearToPQ. | `core/ShaderLibrary/HDROutput.hlsl:71` 외 3 |
| `Pack2Byte` | 함수 | Packs two 0-1 values with 8 bits each into one 0-1 value of 16 bits. | `core/ShaderLibrary/Packing.hlsl:395` |
| `PackEmissiveRGBM` | 함수 | Packs an HDR emission color into RGBM for the lightmapper. | `core/ShaderLibrary/EntityLighting.hlsl:151` |
| `PackFloat2To8` | 함수 | Packs two 0-1 values with 4 bits each into one 0-1 value of 8 bits. | `core/ShaderLibrary/Packing.hlsl:562` |
| `PackFloatInt10bit` | 함수 | Packs a 0-1 value and a small integer into one value for a 10-bit channel. maxi is the number of integer values. | `core/ShaderLibrary/Packing.hlsl:456` |
| `PackFloatInt16bit` | 함수 | Packs a 0-1 value and a small integer into one value for a 16-bit channel. maxi is the number of integer values. | `core/ShaderLibrary/Packing.hlsl:466` |
| `PackFloatInt8bit` | 함수 | Packs a 0-1 value and a small integer into one value for an 8-bit channel. maxi is the number of integer values. | `core/ShaderLibrary/Packing.hlsl:446` |
| `PackFloatToR8G8` | 함수 | Splits a 0-1 value of 16 bits into two 8-bit channels. The low byte comes first. | `core/ShaderLibrary/Packing.hlsl:511` |
| `PackNormalHemiOctEncode` | 함수 | Packs a normal whose z is not negative into two values from -1 to 1. It is more precise than a full octahedral packing. | `core/ShaderLibrary/Packing.hlsl:86` |
| `PackNormalMaxComponent` | 함수 | Packs a normal into three 0-1 values, scaled so that its largest component uses the full range. | `core/ShaderLibrary/Packing.hlsl:12` |
| `PackNormalOctRectEncode` | 함수 | Packs a normal into two values from -1 to 1 by unfolding an octahedron to a rectangle. | `core/ShaderLibrary/Packing.hlsl:25` |
| `PackNormalTetraEncode` | 함수 | Packs a normal into two values and the index of the closest of four tetrahedron faces. | `core/ShaderLibrary/Packing.hlsl:128` |
| `PackToLogLuv` | 함수 | Packs an HDR color into four 8-bit channels: two for the color, two for the logarithm of the brightness. | `core/ShaderLibrary/Packing.hlsl:236` |
| `PackToR10G10B10A2` | 함수 | Packs a 0-1 color into 32 bits: 10 for each of red, green and blue, 2 for alpha. | `core/ShaderLibrary/Packing.hlsl:492` |
| `PackToR11G11B10f` | 함수 | Packs an HDR color into 32 bits as small floats: 11 bits for red and green, 10 for blue. Negative values are not supported. | `core/ShaderLibrary/Packing.hlsl:272` |
| `PackToR5G6B5` | 함수 | Packs a 0-1 color into two 8-bit channels: 5 bits for red, 6 for green, 5 for blue. | `core/ShaderLibrary/Packing.hlsl:592` |
| `PackToR7G7B6` | 함수 | Packs a 0-1 color into 20 bits of an integer: 7 for red, 7 for green, 6 for blue. | `core/ShaderLibrary/Packing.hlsl:608` |
| `ParallaxMapping` | 함수 | Returns the UV offset for simple parallax mapping. The height is read from the green channel of the height map. | `core/ShaderLibrary/ParallaxMapping.hlsl:39` |
| `ParallaxMappingChannel` | 함수 | Like ParallaxMapping, but reads the height from the given channel. | `core/ShaderLibrary/ParallaxMapping.hlsl:46` |
| `ParallaxOcclusionMapping` | 함수 | Marches along the view ray through a height map and returns the UV offset where it hits, with the height there. The caller defines how a height is read, with ComputePerPixelHeightDisplacement. | `core/ShaderLibrary/PerPixelDisplacement.hlsl:22` |
| `ParticleInstancingSetup` | 함수 | Empty setup function for GPU-instanced particles, kept for the instancing_options procedural pragma. | `core/ShaderLibrary/ParticlesInstancing.hlsl:48` |
| `PerceptualRoughnessBeckmannToGGX` | 함수 | Converts a perceptual roughness made for Beckmann to one for GGX. | `core/ShaderLibrary/CommonMaterial.hlsl:87` |
| `PerceptualRoughnessToSpecPower` | 함수 | Converts a perceptual roughness to a Blinn-Phong specular power. | `<BUILTIN>/UnityStandardBRDF.cginc:169` |
| `PhongTessellation` | 함수 | Moves a tessellated vertex toward the curved surface that the normals of the triangle suggest. The shape is how far, from 0 to 1. | `core/ShaderLibrary/Tessellation.hlsl:5` |
| `PillowWindowing` | 함수 | Fades a rectangle light to 0 at a rounded box around it. | `core/ShaderLibrary/CommonLighting.hlsl:169` |
| `PreMultiplyAlpha` | 함수 | Multiplies the diffuse color by alpha when _ALPHAPREMULTIPLY_ON is on, and returns the alpha that keeps reflections visible. | `<BUILTIN>/UnityStandardUtils.cginc:51` |
| `ProjectPointOnPlane` | 함수 | Returns the closest point on a plane to a position. | `core/ShaderLibrary/GeometricTools.hlsl:286` |
| `PunctualLightAttenuation` | 함수 | Returns the distance and angle attenuation of a point or spot light. The distances are d, d², 1/d and the distance along the light's forward axis. | `core/ShaderLibrary/CommonLighting.hlsl:125` |
| `RGBToYCoCg` | 함수 | Converts RGB to YCoCg: a brightness (Y) and two color differences (Co, Cg). | `core/ShaderLibrary/Color.hlsl:214` |
| `RRT` | 함수 | ACES Reference Rendering Transform: gives scene colors the filmic ACES look before an output transform fits them to a display. | `core/ShaderLibrary/ACES.hlsl:668` |
| `RW_TEXTURE2D_ARRAY` | 매크로 | Declares a 2D texture array that a shader can write to, with the given element type. | `core/ShaderLibrary/API/D3D11.hlsl:76` 외 7 |
| `RW_TEXTURE3D` | 매크로 | Declares a 3D texture that a shader can write to, with the given element type. | `core/ShaderLibrary/API/D3D11.hlsl:77` 외 7 |
| `RadToDeg` | 함수 | Converts radians to degrees. | `core/ShaderLibrary/Common.hlsl:676` |
| `RangeRemap` | 함수 | Maps a value from the range min-max to 0-1 and clamps it. | `core/ShaderLibrary/Common.hlsl:912` 외 3 |
| `RangeRemapFrom01` | 함수 | Maps a value from 0-1 to the range min-max. The result is not clamped. | `core/ShaderLibrary/Common.hlsl:913` 외 3 |
| `RayPlaneSegmentIntersect` | 함수 | Finds the point where a segment, a start and a vector to its end, crosses a plane. Returns false if it does not. | `core/ShaderLibrary/GeometricTools.hlsl:139` |
| `RayleighPhaseFunction` | 함수 | Phase function for particles much smaller than the wavelength, such as air. | `core/ShaderLibrary/VolumeRendering.hlsl:205` |
| `ReconstructNormalDerivative` | 함수 | Rebuilds a view-space normal from depth with screen-space derivatives. The cheapest and least exact version. | `universal/ShaderLibrary/NormalReconstruction.hlsl:35` 외 1 |
| `ReconstructNormalTap3` | 함수 | Rebuilds a view-space normal from three depth samples. | `universal/ShaderLibrary/NormalReconstruction.hlsl:66` |
| `ReconstructNormalTap4` | 함수 | Rebuilds a view-space normal from four depth samples around the pixel. | `universal/ShaderLibrary/NormalReconstruction.hlsl:87` |
| `ReconstructNormalTap5` | 함수 | Rebuilds a view-space normal from five depth samples. It uses the neighbor closer in depth on each axis, for cleaner edges. | `universal/ShaderLibrary/NormalReconstruction.hlsl:107` |
| `ReconstructNormalTap9` | 함수 | Rebuilds a view-space normal from nine depth samples. The most exact version at edges. | `universal/ShaderLibrary/NormalReconstruction.hlsl:136` |
| `RectangleSDF` | 함수 | Returns the signed distance from a point to a rectangle at the origin, given its half size: negative inside, positive outside. | `core/ShaderLibrary/SDF2D.hlsl:11` |
| `RefractionModelBox` | 함수 | Refracts a view ray through a flat slab of the given thickness. | `core/ShaderLibrary/Refraction.hlsl:51` |
| `RefractionModelResult` | 구조체 | Result of a refraction model: the distance traveled inside the shape (dist) and the position and direction of the ray that leaves it (positionWS, rayWS). | `core/ShaderLibrary/Refraction.hlsl:8` |
| `RefractionModelSphere` | 함수 | Refracts a view ray through a sphere that touches the surface. The thickness is its diameter. | `core/ShaderLibrary/Refraction.hlsl:15` |
| `ReinhardTonemap` | 함수 | Compresses a brightness in nits so that it does not go over a peak value. | `core/ShaderLibrary/HDROutput.hlsl:571` |
| `Remap01ToHalfTexelCoord` | 함수 | Maps a 0-1 coordinate to the range between the centers of the first and the last texel. Use it to read a lookup table without blending past its edges. | `core/ShaderLibrary/Common.hlsl:869` |
| `RemapHalfTexelCoordTo01` | 함수 | Maps a coordinate between the centers of the first and the last texel to 0-1. The inverse of Remap01ToHalfTexelCoord. | `core/ShaderLibrary/Common.hlsl:860` |
| `ReverseBits32` | 함수 | Reverses the order of the 32 bits of an integer. | `core/ShaderLibrary/Sampling/Hammersley.hlsl:9` |
| `RotateHue` | 함수 | Wraps a hue that is just outside the range low-high back into it. | `core/ShaderLibrary/Color.hlsl:350` |
| `RotateOutputSpaceToRec709` | 함수 | Converts a linear color from the primaries of the HDR display to Rec. 709. | `core/ShaderLibrary/HDROutput.hlsl:209` |
| `RotateRec2020ToOutputSpace` | 함수 | Converts a linear color from Rec. 2020 to the primaries of the HDR display. | `core/ShaderLibrary/HDROutput.hlsl:193` |
| `RotateRec2020ToRec709` | 함수 | Converts a linear color from Rec. 2020 to Rec. 709 primaries. | `core/ShaderLibrary/HDROutput.hlsl:134` |
| `RotateRec709ToP3D65` | 함수 | Converts a linear color from Rec. 709 to P3-D65 primaries. | `core/ShaderLibrary/HDROutput.hlsl:123` |
| `RotateRec709ToRec2020` | 함수 | Converts a linear color from Rec. 709 to Rec. 2020 primaries. | `core/ShaderLibrary/HDROutput.hlsl:111` |
| `RotationFromAxisAngle` | 함수 | Returns the matrix that rotates around a normalized axis, from the sine and cosine of the angle. | `core/ShaderLibrary/GeometricTools.hlsl:19` |
| `SAMPLE_DEPTH_TEXTURE` | 매크로 | Samples a depth texture and returns its red channel, the raw depth. | `<BUILTIN>/HLSLSupport.cginc:396` 외 8 |
| `SAMPLE_DEPTH_TEXTURE_LOD` | 매크로 | Samples a depth texture at a mip level and returns its red channel, the raw depth. | `<BUILTIN>/HLSLSupport.cginc:398` 외 8 |
| `SAMPLE_DEPTH_TEXTURE_PROJ` | 매크로 | Samples a depth texture with a projected coordinate, divided by w, and returns the raw depth. | `<BUILTIN>/HLSLSupport.cginc:397` |
| `SAMPLE_TEXTURECUBE_ARRAY_SHADOW` | 매크로 | Compares a depth with one cubemap of a cube shadow map array and returns the filtered result. xyz is the direction, w the depth to compare. | `core/ShaderLibrary/API/D3D11.hlsl:142` 외 7 |
| `SAMPLE_TEXTURECUBE_SHADOW` | 매크로 | Compares a depth with a cube shadow map and returns the filtered result. xyz is the direction, w the depth to compare. | `core/ShaderLibrary/API/D3D11.hlsl:141` 외 7 |
| `SAMPLE_UVMAPPING_NORMALMAP` | 매크로 | Samples a normal map with a UVMapping and scales its strength. | `core/ShaderLibrary/Sampling/SampleUVMapping.hlsl:63` |
| `SAMPLE_UVMAPPING_TEXTURE2D` | 매크로 | Samples a 2D texture with a UVMapping: by UV, planar or triplanar. | `core/ShaderLibrary/Sampling/SampleUVMapping.hlsl:59` |
| `SCREEN_SIZE_OVERRIDE` | 매크로 | Screen size for post-processing: _ScreenSizeOverride when the screen coordinates are overridden, _ScreenSize otherwise. | `core/ShaderLibrary/ScreenCoordOverride.hlsl:18` 외 1 |
| `SDR_REF_WHITE` | 매크로 | Brightness of white on a standard display: 80 nits. | `core/ShaderLibrary/HDROutput.hlsl:455` |
| `SHADERGRAPH_AMBIENT_EQUATOR` | 매크로 | Equator color of the ambient lighting, for the Ambient node of Shader Graph. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:11` |
| `SHADERGRAPH_AMBIENT_GROUND` | 매크로 | Ground color of the ambient lighting, for the Ambient node of Shader Graph. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:12` |
| `SHADERGRAPH_AMBIENT_SKY` | 매크로 | Sky color of the ambient lighting, for the Ambient node of Shader Graph. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:10` |
| `SHADERGRAPH_BAKED_GI` | 매크로 | Built-in macro that the Baked GI node of Shader Graph calls. Returns light from lightmaps or probes. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:7` |
| `SHADERGRAPH_FOG` | 매크로 | Built-in macro that the Fog node of Shader Graph calls. Returns the fog color and the fog density at a position. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:9` |
| `SHADERGRAPH_MAIN_LIGHT_DIRECTION` | 매크로 | Function with which Shader Graph reads the direction in which the main light shines. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:13` |
| `SHADERGRAPH_REFLECTION_PROBE` | 매크로 | Built-in macro that the Reflection Probe node of Shader Graph calls. Samples the reflection at a mip level. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:8` |
| `SHADERGRAPH_RENDERER_BOUNDS_MAX` | 매크로 | Largest corner of the renderer's world-space bounds, for Shader Graph. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:15` |
| `SHADERGRAPH_RENDERER_BOUNDS_MIN` | 매크로 | Smallest corner of the renderer's world-space bounds, for Shader Graph. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:14` |
| `SHADERGRAPH_SAMPLE_SCENE_COLOR` | 매크로 | Built-in macro that the Scene Color node of Shader Graph calls. Returns the opaque scene color at a screen UV. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:5` |
| `SHADERGRAPH_SAMPLE_SCENE_DEPTH` | 매크로 | Built-in macro that the Scene Depth node of Shader Graph calls. Returns the raw scene depth at a screen UV. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:4` |
| `SHADERGRAPH_SAMPLE_SCENE_NORMAL` | 매크로 | Built-in macro with which Shader Graph samples the scene normal at a screen UV. | `universal/ShaderLibrary/ShaderGraphFunctions.hlsl:6` |
| `SHADER_LIBRARY_VERSION_MAJOR` | 매크로 | Deprecated. An old major version number of the shader library that no longer changes. Use UNITY_VERSION. | `core/ShaderLibrary/Version.hlsl:4` |
| `SHADER_LIBRARY_VERSION_MINOR` | 매크로 | Deprecated. An old minor version number of the shader library that no longer changes. Use UNITY_VERSION. | `core/ShaderLibrary/Version.hlsl:5` |
| `SHADOWS_NATIVE` | 매크로 | Defined where shadow maps are compared by the hardware sampler. | `<BUILTIN>/HLSLSupport.cginc:418` |
| `SampleCone` | 함수 | Maps two random numbers to a direction inside a cone around +Z and returns the inverse of its probability density. | `core/ShaderLibrary/Sampling/Sampling.hlsl:301` |
| `SampleConeUniform` | 함수 | Maps two random numbers to a direction inside a cone around +Z with even density. | `core/ShaderLibrary/Sampling/Sampling.hlsl:139` |
| `SampleCylinder` | 함수 | Picks a random point on the side of a cylinder light and returns its position, normal and probability density. | `core/ShaderLibrary/Sampling/Sampling.hlsl:231` |
| `SampleDirectionalLightmap` | 함수 | Samples a lightmap with its direction map and returns diffuse light that follows the normal. | `core/ShaderLibrary/EntityLighting.hlsl:289` 외 7 |
| `SampleDisk` | 함수 | Picks a random point on a disk light and returns its position, normal and probability density. | `core/ShaderLibrary/Sampling/Sampling.hlsl:280` |
| `SampleDiskCubic` | 함수 | Maps two random numbers to a point on the unit disk, denser toward the center. | `core/ShaderLibrary/Sampling/Sampling.hlsl:128` |
| `SampleDiskFibonacci` | 함수 | Returns point i of a Fibonacci point set on the unit disk: x is the radius, y the angle. | `core/ShaderLibrary/Sampling/Fibonacci.hlsl:284` |
| `SampleDiskGolden` | 함수 | Returns point i of evenly spread points on the unit disk, based on the golden ratio: x is the radius, y the angle. | `core/ShaderLibrary/Sampling/Fibonacci.hlsl:277` |
| `SampleDiskUniform` | 함수 | Maps two random numbers to a point on the unit disk with even density. | `core/ShaderLibrary/Sampling/Sampling.hlsl:116` |
| `SampleGGXVisibleNormal` | 함수 | Picks a random half vector from the GGX normals visible to the viewer, for importance sampling. | `core/ShaderLibrary/ImageBasedLighting.hlsl:222` |
| `SampleHemisphere` | 함수 | Picks a random point on a hemisphere light and returns its position, normal and probability density. | `core/ShaderLibrary/Sampling/Sampling.hlsl:208` |
| `SampleHemisphereFibonacci` | 함수 | Returns point i of a Fibonacci point set on the hemisphere: x is the cosine of the polar angle, y the azimuth. | `core/ShaderLibrary/Sampling/Fibonacci.hlsl:291` |
| `SampleHemisphereUniform` | 함수 | Maps two random numbers to a direction on the hemisphere around +Z with even density. | `core/ShaderLibrary/Sampling/Sampling.hlsl:181` |
| `SampleMainLightCookieTexture` | 함수 | Samples the main light's cookie texture at mip 0. | `universal/ShaderLibrary/LightCookie/LightCookieInput.hlsl:87` |
| `SampleParticleNormalTS` | 함수 | Samples a particle's normal map, blended between flipbook frames, and unpacks it. | `universal/Shaders/Particles/Particles.hlsl:165` |
| `SampleProbeOcclusion` | 함수 | Reads the baked shadow occlusion of four lights from a Light Probe Proxy Volume. | `core/ShaderLibrary/EntityLighting.hlsl:123` |
| `SampleProbeVolumeSH4` | 함수 | Reads spherical harmonics of bands 0 and 1 from a Light Probe Proxy Volume and adds the diffuse light for a normal. | `core/ShaderLibrary/EntityLighting.hlsl:42` 외 1 |
| `SampleRectangle` | 함수 | Picks a random point on a rectangle light and returns its position, normal and probability density. | `core/ShaderLibrary/Sampling/Sampling.hlsl:260` |
| `SampleSH4_L1` | 함수 | Evaluates only the linear (L1) band of ambient spherical harmonics for a normal. | `core/ShaderLibrary/SphericalHarmonics.hlsl:144` |
| `SampleScreenSpaceReflection` | 함수 | Samples the screen-space reflections at a screen UV, blurred by the roughness. Alpha is how much of them to use, and falls to 0 on rough surfaces. | `universal/ShaderLibrary/SampleScreenSpaceReflection.hlsl:9` |
| `SampleSingleLightmap` | 함수 | Samples a non-directional lightmap and decodes it. The transform is the lightmap's scale and offset. | `core/ShaderLibrary/EntityLighting.hlsl:266` 외 3 |
| `SampleSphere` | 함수 | Picks a random point on a sphere light and returns its position, normal and probability density. | `core/ShaderLibrary/Sampling/Sampling.hlsl:189` |
| `SampleSphereFibonacci` | 함수 | Returns point i of a Fibonacci point set on the sphere: x is the cosine of the polar angle, y the azimuth. | `core/ShaderLibrary/Sampling/Fibonacci.hlsl:298` |
| `SampleSphereUniform` | 함수 | Maps two random numbers to a direction on the sphere with even density. | `core/ShaderLibrary/Sampling/Sampling.hlsl:147` |
| `SampleSpriteTexture` | 함수 | Samples the sprite texture. Alpha comes from a second texture for sprites with split alpha. | `<BUILTIN>/UnitySprites.cginc:74` |
| `SampleTexture2DArrayBicubic` | 함수 | Samples one slice of a 2D texture array with bicubic filtering, from four bilinear samples. The size is width, height, 1/width, 1/height. | `core/ShaderLibrary/Filtering.hlsl:126` |
| `SampleTexture2DArrayBicubicLOD` | 함수 | Samples one slice of a 2D texture array at a mip level with bicubic filtering, from four bilinear samples. The size is width, height, 1/width, 1/height. | `core/ShaderLibrary/Filtering.hlsl:141` |
| `SampleTexture2DBiquadratic` | 함수 | Samples a 2D texture with biquadratic filtering, from four bilinear samples. The size is width, height, 1/width, 1/height. | `core/ShaderLibrary/Filtering.hlsl:94` |
| `SanitizeFinite` | 함수 | Replaces an infinite or NaN value with 0. | `core/ShaderLibrary/Common.hlsl:652` |
| `SanitizePositiveFinite` | 함수 | Replaces an infinite, NaN or negative value with 0. | `core/ShaderLibrary/Common.hlsl:662` |
| `ScreenCoordApplyScaleBias` | 함수 | Applies the scale (xy) and offset (zw) of a screen coordinate override to a coordinate. | `core/ShaderLibrary/ScreenCoordOverride.hlsl:4` |
| `ScreenCoordRemoveScaleBias` | 함수 | Undoes the scale (xy) and offset (zw) of a screen coordinate override on a coordinate. | `core/ShaderLibrary/ScreenCoordOverride.hlsl:9` |
| `Select4` | 함수 | Returns the component of a uint4 with the given index, without a dynamic index that some GPUs handle slowly. | `universal/ShaderLibrary/ShaderVariablesFunctions.hlsl:389` |
| `SetBit` | 함수 | Sets one bit of an unsigned integer to 1. | `core/ShaderLibrary/Common.hlsl:481` |
| `ShadeSHPerVertex` | 함수 | Computes the part of ambient probe light that is done per vertex. ShadeSHPerPixel adds the rest. | `<BUILTIN>/UnityStandardUtils.cginc:162` |
| `ShadowPassFragment` | 함수 | Fragment function of URP's ShadowCaster pass. It discards pixels cut out by alpha. | `universal/Shaders/ShadowCasterPass.hlsl:63` 외 1 |
| `ShadowPassVertex` | 함수 | Vertex function of URP's ShadowCaster pass. It draws the mesh from the light with the shadow bias applied. | `universal/Shaders/ShadowCasterPass.hlsl:49` 외 1 |
| `SharpenAlpha` | 함수 | Narrows the alpha edge around a cutoff to about one pixel, for alpha-to-coverage. The result is 0.5 at the cutoff. | `core/ShaderLibrary/Common.hlsl:1703` |
| `ShiftTangent` | 함수 | Moves a hair tangent along the normal by an amount. Used to shift hair highlights toward the root or the tip. | `core/ShaderLibrary/BSDF.hlsl:638` |
| `SixWayLightBlend` | 함수 | Returns the light that a smoke particle passes on from one light, by blending its six-way lightmaps by the light direction. | `universal/ShaderLibrary/SixWayLighting.hlsl:103` |
| `SixWaySurfaceData` | 구조체 | Surface values for six-way lighting of smoke: light from the right, top and back (rightTopBack) and from the left, bottom and front (leftBottomFront), with base color, emission, alpha and occlusion. | `universal/ShaderLibrary/SixWayLighting.hlsl:12` |
| `SmithBeckmannVisibilityTerm` | 함수 | Smith visibility term approximated for the Beckmann distribution. | `<BUILTIN>/UnityStandardBRDF.cginc:120` |
| `SmithJointGGXVisibilityTerm` | 함수 | Smith joint visibility term for GGX: masking and shadowing together, divided by 4 * NdotL * NdotV. | `<BUILTIN>/UnityStandardBRDF.cginc:128` |
| `SmoothAngleAttenuation` | 함수 | Returns the cone attenuation of a spot light, squared for a softer edge. | `core/ShaderLibrary/CommonLighting.hlsl:117` |
| `SmoothTriangleWave` | 함수 | Returns a smoothed triangle wave from 0 to 1, a cheap stand-in for a sine in wind animation. | `<BUILTIN>/TerrainEngine.cginc:296` |
| `Smootherstep` | 함수 | Like smoothstep between a and b, but with a fifth-degree curve whose second derivative is also 0 at both ends. | `core/ShaderLibrary/Common.hlsl:888` |
| `Smoothstep01` | 함수 | The smoothstep curve for an input that is already in 0-1. It does not clamp. | `core/ShaderLibrary/Common.hlsl:878` |
| `SoftParticles` | 함수 | Returns the fade of a particle near the geometry behind it: 0 where they touch, 1 from the fade distance on. | `universal/Shaders/Particles/Particles.hlsl:88` 외 1 |
| `SoftShadowsAvailable` | 함수 | Returns whether any of the soft shadow keywords is on. | `universal/ShaderLibrary/Shadows.hlsl:154` |
| `SolveQuadraticEquation` | 함수 | Solves a*t² + b*t + c = 0 and returns the two roots in ascending order. Returns false if there is no real root. | `core/ShaderLibrary/GeometricTools.hlsl:36` |
| `SpecularStrength` | 함수 | Returns the largest channel of a specular color, or only red on shader models below 3.0. | `<BUILTIN>/UnityStandardUtils.cginc:9` |
| `SphericalDot` | 함수 | Returns the dot product of two directions given in spherical coordinates: the cosine of the polar angle and the azimuth of each. | `core/ShaderLibrary/Common.hlsl:1606` |
| `SplatmapFinalColor` | 함수 | Multiplies the lit terrain color by the weight of this pass's layers and applies fog. | `<BUILTIN>/TerrainSplatmapCommon.cginc:216` 외 2 |
| `SplatmapFragment` | 함수 | Fragment function of URP's terrain shader. It blends four layers by the control map and lights the result. | `universal/Shaders/Terrain/TerrainLitPasses.hlsl:408` |
| `SplatmapMix` | 함수 | Blends the colors and normals of four terrain layers by the control map. For the Built-in Render Pipeline. | `<BUILTIN>/TerrainSplatmapCommon.cginc:137` |
| `SplatmapVert` | 함수 | Vertex function of the terrain shaders. With instancing it also reads the height from the height map. | `<BUILTIN>/TerrainSplatmapCommon.cginc:78` 외 1 |
| `SpriteFrag` | 함수 | Fragment function of the Built-in sprite shaders. It returns the tinted sprite color multiplied by its alpha. | `<BUILTIN>/UnitySprites.cginc:86` |
| `SpriteVert` | 함수 | Vertex function of the Built-in sprite shaders. It applies the flip, the tint and pixel snapping. | `<BUILTIN>/UnitySprites.cginc:52` |
| `SurfaceGradientFromPerturbedNormal` | 함수 | Returns the surface gradient that turns the vertex normal into a given normal, such as one from an object-space normal map. Both must be in the same space. | `core/ShaderLibrary/NormalSurfaceGradient.hlsl:31` |
| `SurfaceGradientFromTBN` | 함수 | Returns the surface gradient of the slopes of a normal map along a tangent and a bitangent. | `core/ShaderLibrary/NormalSurfaceGradient.hlsl:22` |
| `SurfaceGradientFromTangentSpaceNormalAndFromTBN` | 함수 | Returns the surface gradient of an unpacked tangent-space normal along a tangent and a bitangent. | `core/ShaderLibrary/NormalSurfaceGradient.hlsl:72` |
| `SurfaceGradientFromTriplanarProjection` | 함수 | Combines the slopes of three triplanar normal map samples into one surface gradient. | `core/ShaderLibrary/NormalSurfaceGradient.hlsl:49` |
| `SurfaceGradientFromVolumeGradient` | 함수 | Converts the gradient of a 3D height function, such as noise, to a surface gradient by removing its part along the normal. | `core/ShaderLibrary/NormalSurfaceGradient.hlsl:41` |
| `SurfaceGradientGenBasisTB` | 함수 | Builds a tangent and a bitangent from screen-space derivatives of a position and a UV, for UVs that have no vertex tangent. | `core/ShaderLibrary/NormalSurfaceGradient.hlsl:6` |
| `SurfaceGradientResolveNormal` | 함수 | Returns the final normal from the vertex normal and the sum of surface gradients. | `core/ShaderLibrary/NormalSurfaceGradient.hlsl:61` |
| `Swap` | 함수 | Exchanges the values of its two arguments. | `core/ShaderLibrary/Common.hlsl:575` 외 19 |
| `TESSELLATION_INTERPOLATE_BARY` | 매크로 | Interpolates one field of the three control points into the domain shader output. The variables must be named input0, input1, input2 and output. | `core/ShaderLibrary/Tessellation.hlsl:1` |
| `TEXTURE2D_ARRAY_FLOAT` | 매크로 | Declares a 2D texture array that is read in float precision. | `core/ShaderLibrary/API/D3D11.hlsl:56` 외 7 |
| `TEXTURE2D_ARRAY_HALF` | 매크로 | Declares a 2D texture array that is read in half precision. | `core/ShaderLibrary/API/D3D11.hlsl:62` 외 7 |
| `TEXTURE2D_ARRAY_SHADOW` | 매크로 | Declares a 2D texture array used as a shadow map. | `core/ShaderLibrary/API/D3D11.hlsl:68` 외 7 |
| `TEXTURE2D_ARRAY_SHADOW_ARGS` | 매크로 | Passes a 2D shadow map array and its comparison sampler to a function declared with TEXTURE2D_ARRAY_SHADOW_PARAM. | `core/ShaderLibrary/API/D3D11.hlsl:101` 외 7 |
| `TEXTURE2D_ARRAY_SHADOW_PARAM` | 매크로 | Declares a function's parameters for a 2D shadow map array and its comparison sampler. Pass them with TEXTURE2D_ARRAY_SHADOW_ARGS. | `core/ShaderLibrary/API/D3D11.hlsl:90` 외 7 |
| `TEXTURE2D_LIGHTMAP_ARGS` | 매크로 | Passes a lightmap and its sampler to a function declared with TEXTURE2D_LIGHTMAP_PARAM. | `core/ShaderLibrary/EntityLighting.hlsl:208` 외 1 |
| `TEXTURE2D_LIGHTMAP_PARAM` | 매크로 | Declares a function's parameters for a lightmap and its sampler. The lightmap is a texture array with GPU-driven rendering and a single texture otherwise. | `core/ShaderLibrary/EntityLighting.hlsl:207` 외 1 |
| `TEXTURE2D_X_MSAA` | 매크로 | Declares a multisampled screen texture with the given element type. It is an array with one slice per eye in single-pass stereo. | `core/ShaderLibrary/TextureXR.hlsl:65` |
| `TEXTURE3D_FLOAT` | 매크로 | Declares a 3D texture that is read in float precision. | `core/ShaderLibrary/API/D3D11.hlsl:59` 외 7 |
| `TEXTURE3D_HALF` | 매크로 | Declares a 3D texture that is read in half precision. | `core/ShaderLibrary/API/D3D11.hlsl:65` 외 7 |
| `TEXTURECUBE_ARRAY_FLOAT` | 매크로 | Declares a cubemap array that is read in float precision. | `core/ShaderLibrary/API/D3D11.hlsl:58` 외 7 |
| `TEXTURECUBE_ARRAY_HALF` | 매크로 | Declares a cubemap array that is read in half precision. | `core/ShaderLibrary/API/D3D11.hlsl:64` 외 7 |
| `TEXTURECUBE_ARRAY_SHADOW` | 매크로 | Declares a cubemap array used as a shadow map. | `core/ShaderLibrary/API/D3D11.hlsl:70` 외 7 |
| `TEXTURECUBE_ARRAY_SHADOW_ARGS` | 매크로 | Passes a cube shadow map array and its comparison sampler to a function declared with TEXTURECUBE_ARRAY_SHADOW_PARAM. | `core/ShaderLibrary/API/D3D11.hlsl:103` 외 7 |
| `TEXTURECUBE_ARRAY_SHADOW_PARAM` | 매크로 | Declares a function's parameters for a cube shadow map array and its comparison sampler. Pass them with TEXTURECUBE_ARRAY_SHADOW_ARGS. | `core/ShaderLibrary/API/D3D11.hlsl:92` 외 7 |
| `TEXTURECUBE_FLOAT` | 매크로 | Declares a cubemap that is read in float precision. | `core/ShaderLibrary/API/D3D11.hlsl:57` 외 7 |
| `TEXTURECUBE_HALF` | 매크로 | Declares a cubemap that is read in half precision. | `core/ShaderLibrary/API/D3D11.hlsl:63` 외 7 |
| `TEXTURECUBE_SHADOW` | 매크로 | Declares a cubemap used as a shadow map. | `core/ShaderLibrary/API/D3D11.hlsl:69` 외 7 |
| `TEXTURECUBE_SHADOW_ARGS` | 매크로 | Passes a cube shadow map and its comparison sampler to a function declared with TEXTURECUBE_SHADOW_PARAM. | `core/ShaderLibrary/API/D3D11.hlsl:102` 외 7 |
| `TEXTURECUBE_SHADOW_PARAM` | 매크로 | Declares a function's parameters for a cube shadow map and its comparison sampler. Pass them with TEXTURECUBE_SHADOW_ARGS. | `core/ShaderLibrary/API/D3D11.hlsl:91` 외 7 |
| `TYPED_TEXTURE2D_ARRAY` | 매크로 | Declares a 2D texture array with an explicit element type, such as uint. | `core/ShaderLibrary/API/D3D11.hlsl:73` 외 7 |
| `TYPED_TEXTURE3D` | 매크로 | Declares a 3D texture with an explicit element type, such as uint. | `core/ShaderLibrary/API/D3D11.hlsl:74` 외 7 |
| `Texture3D_half` | 매크로 | A 3D texture whose texels are read in half precision, for the Built-in Render Pipeline. | `<BUILTIN>/HLSLSupport.cginc:254` |
| `TextureCube_float` | 매크로 | A cubemap whose texels are read in float precision, for the Built-in Render Pipeline. | `<BUILTIN>/HLSLSupport.cginc:250` |
| `TextureCube_half` | 매크로 | A cubemap whose texels are read in half precision, for the Built-in Render Pipeline. | `<BUILTIN>/HLSLSupport.cginc:249` |
| `TextureNormalFiltering` | 함수 | Lowers the smoothness where a filtered normal map lost detail, judged by the average length of its normals. Returns the new perceptual smoothness. | `core/ShaderLibrary/CommonMaterial.hlsl:263` |
| `ToggleBit` | 함수 | Flips one bit of an unsigned integer. | `core/ShaderLibrary/Common.hlsl:491` |
| `TransformGLtoDX` | 함수 | Swaps Y and Z, to go from a right-handed Z-up to a left-handed Y-up coordinate system. | `core/ShaderLibrary/Sampling/Sampling.hlsl:38` |
| `TransformParticleMesh` | 함수 | Applies the transform of a GPU-instanced particle to a position, a normal and a tangent. Does nothing without particle instancing. | `core/ShaderLibrary/ParticlesInstancing.hlsl:75` |
| `TransmittanceColorAtDistanceToAbsorption` | 함수 | Returns the absorption coefficient that gives a transmitted color after a distance. | `core/ShaderLibrary/VolumeRendering.hlsl:415` |
| `TransmittanceFromOpticalDepth` | 함수 | Returns the share of light that passes through a medium of the given optical depth. | `core/ShaderLibrary/VolumeRendering.hlsl:12` 외 1 |
| `TransmittanceHeightFog` | 함수 | Returns the share of light that passes through height fog along a ray. | `core/ShaderLibrary/VolumeRendering.hlsl:180` 외 1 |
| `TransmittanceHomogeneousMedium` | 함수 | Returns the share of light that passes through a uniform medium over a distance. | `core/ShaderLibrary/VolumeRendering.hlsl:110` |
| `TransmittanceIntegralHomogeneousMedium` | 함수 | Integrates the transmittance of a uniform medium over a distance. Multiply it by the scattered light to add up fog along a ray. | `core/ShaderLibrary/VolumeRendering.hlsl:116` |
| `UNITY_ARGS_TEXCUBE` | 매크로 | Declares a function's parameters for a cubemap and its sampler. Pass them with UNITY_PASS_TEXCUBE. | `<BUILTIN>/HLSLSupport.cginc:488` |
| `UNITY_BRDF_GGX` | 매크로 | Setting of the Standard shader: 1 uses GGX for the specular term, 0 Blinn-Phong. | `<BUILTIN>/UnityStandardConfig.cginc:58` |
| `UNITY_BRDF_PBS` | 매크로 | The lighting function of the Standard shader for the current quality tier: one of BRDF1_Unity_PBS, BRDF2_Unity_PBS and BRDF3_Unity_PBS. | `<BUILTIN>/UnityPBSLighting.cginc:15` 외 1 |
| `UNITY_CONSERVE_ENERGY` | 매크로 | Setting of the Standard shader: 1 darkens the diffuse color by the specular reflectivity. | `<BUILTIN>/UnityStandardConfig.cginc:14` |
| `UNITY_DECLARE_DEPTH_TEXTURE` | 매크로 | Declares a camera depth texture. It is a texture array in single-pass stereo. | `<BUILTIN>/HLSLSupport.cginc:967` |
| `UNITY_DECLARE_DEPTH_TEXTURE_MS` | 매크로 | Declares a multisampled camera depth texture. It is a texture array in single-pass stereo. | `<BUILTIN>/HLSLSupport.cginc:966` |
| `UNITY_DECLARE_SCREENSPACE_TEXTURE` | 매크로 | Declares a texture that covers the screen. It is a texture array in single-pass stereo. | `<BUILTIN>/HLSLSupport.cginc:970` |
| `UNITY_DECLARE_SHADOWMAP` | 매크로 | Declares a shadow map and its comparison sampler. Sample it with UNITY_SAMPLE_SHADOW. | `<BUILTIN>/HLSLSupport.cginc:423` |
| `UNITY_DECLARE_TEX2DARRAY` | 매크로 | Declares a 2D texture array and its sampler. | `<BUILTIN>/HLSLSupport.cginc:520` |
| `UNITY_DECLARE_TEXCUBE` | 매크로 | Declares a cubemap and its sampler. | `<BUILTIN>/HLSLSupport.cginc:485` |
| `UNITY_DECLARE_TEXCUBE_NOSAMPLER` | 매크로 | Declares a cubemap without a sampler, to share the sampler of another one. | `<BUILTIN>/HLSLSupport.cginc:486` |
| `UNITY_GET_INSTANCE_ID` | 매크로 | Reads the instance index from a shader input struct. | `<BUILTIN>/UnityInstancing.cginc:96` 외 1 |
| `UNITY_GLOSSY_ENV_FROM_SURFACE` | 매크로 | Fills the roughness and reflection vector for sampling reflection probes from a surface output. | `<BUILTIN>/UnityPBSLighting.cginc:40` |
| `UNITY_MATRIX_I_P` | 매크로 | Inverse projection matrix. | `universal/ShaderLibrary/Input.hlsl:200` |
| `UNITY_OUT_OF_BOUNDS_BRANCH` | 매크로 | Attribute for an if that guards an array or buffer access. It forces a real branch on graphics APIs where an out-of-bounds read is undefined, and is empty elsewhere. | `core/ShaderLibrary/API/GLCore.hlsl:35` 외 7 |
| `UNITY_SAMPLE_FULL_SH_PER_PIXEL` | 매크로 | Setting of the Standard shader: 1 evaluates ambient probe light fully per pixel. | `<BUILTIN>/UnityStandardConfig.cginc:48` |
| `UNITY_SAMPLE_SCREENSPACE_TEXTURE` | 매크로 | Samples a texture declared with UNITY_DECLARE_SCREENSPACE_TEXTURE, from the slice of the current eye in single-pass stereo. | `<BUILTIN>/HLSLSupport.cginc:971` |
| `UNITY_SAMPLE_SHADOW` | 매크로 | Compares a depth with a shadow map and returns the filtered result. xy is the UV, z the depth to compare. | `<BUILTIN>/HLSLSupport.cginc:425` |
| `UNITY_SAMPLE_SHADOW_PROJ` | 매크로 | Like UNITY_SAMPLE_SHADOW, but divides the coordinate by w first. | `<BUILTIN>/HLSLSupport.cginc:426` |
| `UNITY_SAMPLE_TEX2DARRAY` | 매크로 | Samples a 2D texture array declared with UNITY_DECLARE_TEX2DARRAY. xy is the UV, z the slice. | `<BUILTIN>/HLSLSupport.cginc:528` |
| `UNITY_SAMPLE_TEX2DARRAY_LOD` | 매크로 | Samples a 2D texture array declared with UNITY_DECLARE_TEX2DARRAY at a mip level. xy is the UV, z the slice. | `<BUILTIN>/HLSLSupport.cginc:530` |
| `UNITY_SAMPLE_TEXCUBE` | 매크로 | Samples a cubemap declared with UNITY_DECLARE_TEXCUBE in a direction. | `<BUILTIN>/HLSLSupport.cginc:495` |
| `UNITY_SAMPLE_TEXCUBE_LOD` | 매크로 | Samples a cubemap declared with UNITY_DECLARE_TEXCUBE in a direction, at a mip level. | `<BUILTIN>/HLSLSupport.cginc:497` |
| `UNITY_SUPPORT_INSTANCING` | 매크로 | Defined on platforms that support GPU instancing. | `<BUILTIN>/UnityInstancing.cginc:15` 외 1 |
| `UNITY_TANGENT_ORTHONORMALIZE` | 매크로 | Setting of the Standard shader: 1 makes the interpolated tangent, bitangent and normal perpendicular again per pixel. | `<BUILTIN>/UnityStandardConfig.cginc:68` |
| `UNITY_TEXTURE2D_X_ARRAY_SUPPORTED` | 매크로 | Defined on platforms where screen textures can be texture arrays with one slice per eye. | `core/ShaderLibrary/TextureXR.hlsl:11` |
| `UNITY_TRANSFER_VERTEX_OUTPUT_STEREO` | 매크로 | Copies the eye index for stereo rendering from one shader struct to another, such as from the vertex to the geometry shader. | `<BUILTIN>/UnityInstancing.cginc:159` 외 1 |
| `UNITY_UNROLLX` | 매크로 | Loop attribute that asks the compiler to unroll a loop with at most the given number of iterations. | `core/ShaderLibrary/API/D3D11.hlsl:35` 외 7 |
| `UNITY_VPOS_TYPE` | 매크로 | Type of a fragment input with the VPOS semantic, the pixel position: float4. | `<BUILTIN>/HLSLSupport.cginc:641` |
| `URP_LIGHT_TYPE_DIRECTIONAL` | 매크로 | Light type value of a directional light: 1. | `universal/ShaderLibrary/UnityTypes.hlsl:14` |
| `URP_LIGHT_TYPE_POINT` | 매크로 | Light type value of a point light: 2. | `universal/ShaderLibrary/UnityTypes.hlsl:15` |
| `URP_LIGHT_TYPE_SPOT` | 매크로 | Light type value of a spot light: 0. | `universal/ShaderLibrary/UnityTypes.hlsl:13` |
| `UVMapping` | 구조체 | How a layer is mapped: the mapping type, the UV, and the UVs of the three planes, the normal and the weights for triplanar mapping. | `core/ShaderLibrary/Sampling/SampleUVMapping.hlsl:13` |
| `UV_MAPPING_PLANAR` | 매크로 | Mapping type of UVMapping that projects the texture along one axis. | `core/ShaderLibrary/Sampling/SampleUVMapping.hlsl:10` |
| `UV_MAPPING_TRIPLANAR` | 매크로 | Mapping type of UVMapping that blends projections along three axes. | `core/ShaderLibrary/Sampling/SampleUVMapping.hlsl:11` |
| `UV_MAPPING_UVSET` | 매크로 | Mapping type of UVMapping that uses a mesh UV. | `core/ShaderLibrary/Sampling/SampleUVMapping.hlsl:9` |
| `UnityBuildSamplerStateStruct` | 매크로 | Wraps a sampler in a UnitySamplerState struct, to pass it to a Shader Graph custom function. | `core/ShaderLibrary/Texture.hlsl:11` |
| `UnityBuildTexture2DArrayStruct` | 매크로 | Wraps a 2D texture array and its sampler in a UnityTexture2DArray struct, to pass it to a Shader Graph custom function. | `core/ShaderLibrary/Texture.hlsl:107` |
| `UnityBuildTexture2DStruct` | 매크로 | Wraps a 2D texture with its sampler, texel size and tiling and offset in a UnityTexture2D struct, to pass it to a Shader Graph custom function. | `core/ShaderLibrary/Texture.hlsl:65` |
| `UnityBuildTexture2DStructNoScale` | 매크로 | Wraps a 2D texture with its sampler and texel size in a UnityTexture2D struct, without tiling and offset. | `core/ShaderLibrary/Texture.hlsl:66` |
| `UnityBuildTexture3DStruct` | 매크로 | Wraps a 3D texture and its sampler in a UnityTexture3D struct, to pass it to a Shader Graph custom function. | `core/ShaderLibrary/Texture.hlsl:172` |
| `UnityBuildTextureCubeStruct` | 매크로 | Wraps a cubemap and its sampler in a UnityTextureCube struct, to pass it to a Shader Graph custom function. | `core/ShaderLibrary/Texture.hlsl:143` |
| `UnityCalcDistanceTessFactor` | 함수 | Returns the tessellation factor of a vertex by its distance to the camera. | `<BUILTIN>/Tessellation.cginc:8` |
| `UnityCalcEdgeTessFactor` | 함수 | Returns the tessellation factor that splits a world-space edge into parts of about the given length in pixels. | `<BUILTIN>/Tessellation.cginc:26` |
| `UnityCalcTriEdgeTessFactors` | 함수 | Turns factors of three vertices into the factors of a triangle: the average of two vertices for each edge, of all three for the inside. | `<BUILTIN>/Tessellation.cginc:16` |
| `UnityCombineShadowcoordComponents` | 함수 | Adds a filter offset to a shadow coordinate and moves the depth along the receiving surface. | `<BUILTIN>/UnityShadowLibrary.cginc:370` |
| `UnityDeferredCalculateLightParams` | 함수 | Returns what a deferred light needs at a pixel: world position, UV, light direction, attenuation and fade distance. | `<BUILTIN>/UnityDeferredLibrary.cginc:141` |
| `UnityDeferredComputeShadow` | 함수 | Returns the shadow of a deferred light at a pixel, realtime and baked shadows mixed. | `<BUILTIN>/UnityDeferredLibrary.cginc:129` |
| `UnityDistanceBasedTess` | 함수 | Returns the tessellation factors of a triangle by camera distance: the full level up to minDist, falling to almost none at maxDist. | `<BUILTIN>/Tessellation.cginc:79` |
| `UnityDistanceFromPlane` | 함수 | Returns the signed distance from a plane to a world position. | `<BUILTIN>/Tessellation.cginc:37` |
| `UnityEdgeLengthBasedTess` | 함수 | Returns the tessellation factors that split a triangle's edges into parts of about the given length in pixels. | `<BUILTIN>/Tessellation.cginc:92` |
| `UnityEdgeLengthBasedTessCull` | 함수 | Like UnityEdgeLengthBasedTess, but returns 0 for triangles outside the camera's view. maxDisplacement is how far displacement can move a vertex. | `<BUILTIN>/Tessellation.cginc:108` |
| `UnityEditorVizData` | 함수 | Computes the UV and light coordinate that the editor's Scene view modes need in the Meta pass. | `core/ShaderLibrary/MetaPass.hlsl:66` 외 1 |
| `UnityGet2DClipping` | 함수 | Returns 1 if a position is inside a clip rectangle, 0 otherwise. Used to mask UI. | `<BUILTIN>/UnityUI.cginc:4` |
| `UnityGetRawBakedOcclusions` | 함수 | Returns the baked shadows of up to four lights from the shadow mask or light probes, to store in the GBuffer. | `<BUILTIN>/UnityShadowLibrary.cginc:230` |
| `UnityGetReceiverPlaneDepthBias` | 함수 | Returns a shadow bias that follows the slope of the receiving surface, for wide shadow filters. | `<BUILTIN>/UnityShadowLibrary.cginc:18` 외 1 |
| `UnityIndirect` | 구조체 | Indirect light at a point: diffuse light (diffuse) and reflections (specular). | `<BUILTIN>/UnityLightingCommon.cginc:14` |
| `UnityMetaFragment` | 함수 | Returns the output of the Meta pass, albedo or emission, that the lightmapper asks for. | `<BUILTIN>/UnityMetaPass.cginc:286` 외 1 |
| `UnityMetaVizUV` | 함수 | Picks one of three mesh UVs by index and applies tiling and offset, for the editor's texture view. | `<BUILTIN>/UnityMetaPass.cginc:249` 외 1 |
| `UnitySampleShadowmap_PCF3x3` | 함수 | Samples the shadow map with a 3x3 filter. | `<BUILTIN>/UnityShadowLibrary.cginc:17` 외 1 |
| `UnitySampleShadowmap_PCF5x5` | 함수 | Samples the shadow map with a 5x5 filter. | `<BUILTIN>/UnityShadowLibrary.cginc:16` 외 1 |
| `UnitySampleShadowmap_PCF7x7` | 함수 | Samples the shadow map with a 7x7 filter. | `<BUILTIN>/UnityShadowLibrary.cginc:15` 외 1 |
| `UnityStandardDataFromGbuffer` | 함수 | Reads a UnityStandardData back from the three GBuffer values. | `<BUILTIN>/UnityGBuffer.cginc:32` |
| `UnityWorldViewFrustumCull` | 함수 | Returns whether a world-space triangle is outside the camera's view. The epsilon is how far outside still counts as visible. | `<BUILTIN>/Tessellation.cginc:46` |
| `Unity_SafeNormalize` | 함수 | Normalizes a vector without dividing by zero when it is very short. | `<BUILTIN>/UnityStandardBRDF.cginc:209` |
| `UniversalFragmentSixWay` | 함수 | Lights a smoke particle with six-way lightmaps from all lights and ambient light. | `universal/ShaderLibrary/SixWayLighting.hlsl:123` |
| `UniversalVertexMeta` | 함수 | Vertex function of URP's Meta pass, with which the lightmapper reads a material's albedo and emission. | `universal/ShaderLibrary/UniversalMetaPass.hlsl:26` |
| `Unpack2Byte` | 함수 | Unpacks the two values packed by Pack2Byte. | `core/ShaderLibrary/Packing.hlsl:404` |
| `Unpack8ToFloat2` | 함수 | Unpacks the two values packed by PackFloat2To8. | `core/ShaderLibrary/Packing.hlsl:573` |
| `UnpackDerivativeNormalAG` | 함수 | Unpacks a normal map stored in alpha and green to slopes, for the surface gradient functions. | `core/ShaderLibrary/NormalSurfaceGradient.hlsl:88` |
| `UnpackDerivativeNormalRGB` | 함수 | Unpacks a normal map stored in RGB to slopes, for the surface gradient functions. | `core/ShaderLibrary/NormalSurfaceGradient.hlsl:79` |
| `UnpackDerivativeNormalRGorAG` | 함수 | Unpacks a normal map stored in either red and green (BC5) or alpha and green (DXT5nm) to slopes, for the surface gradient functions. | `core/ShaderLibrary/NormalSurfaceGradient.hlsl:97` |
| `UnpackFloatFromR8G8` | 함수 | Rebuilds a 0-1 value from the two channels written by PackFloatToR8G8. | `core/ShaderLibrary/Packing.hlsl:518` |
| `UnpackFloatInt8bit` | 함수 | Unpacks the 0-1 value and the integer packed by PackFloatInt8bit. | `core/ShaderLibrary/Packing.hlsl:451` |
| `UnpackFromLogLuv` | 함수 | Unpacks an HDR color packed by PackToLogLuv. | `core/ShaderLibrary/Packing.hlsl:254` |
| `UnpackFromR10G10B10A2` | 함수 | Unpacks a color packed by PackToR10G10B10A2. | `core/ShaderLibrary/Packing.hlsl:500` |
| `UnpackFromR11G11B10f` | 함수 | Unpacks an HDR color packed by PackToR11G11B10f. | `core/ShaderLibrary/Packing.hlsl:280` |
| `UnpackFromR5G6B5` | 함수 | Unpacks a color packed by PackToR5G6B5. | `core/ShaderLibrary/Packing.hlsl:600` |
| `UnpackFromR8G8B8A8` | 함수 | Unpacks a 0-1 color from a 32-bit integer with 8 bits per channel. Red is in the lowest bits. | `core/ShaderLibrary/Packing.hlsl:587` |
| `UnpackLightmapDoubleLDR` | 함수 | Decodes a lightmap stored as double LDR to an HDR color. | `core/ShaderLibrary/EntityLighting.hlsl:176` |
| `UnpackLightmapRGBM` | 함수 | Decodes a lightmap stored as RGBM to an HDR color. | `core/ShaderLibrary/EntityLighting.hlsl:167` |
| `UnpackNormalHemiOctEncode` | 함수 | Unpacks a normal packed by PackNormalHemiOctEncode. | `core/ShaderLibrary/Packing.hlsl:94` |
| `UnpackNormalMaxComponent` | 함수 | Unpacks a normal packed by PackNormalMaxComponent. | `core/ShaderLibrary/Packing.hlsl:17` |
| `UnpackNormalOctRectEncode` | 함수 | Unpacks a normal packed by PackNormalOctRectEncode. | `core/ShaderLibrary/Packing.hlsl:40` |
| `UnpackNormalTetraEncode` | 함수 | Unpacks a normal packed by PackNormalTetraEncode. | `core/ShaderLibrary/Packing.hlsl:159` |
| `UnpackQuat` | 함수 | Unpacks a rotation quaternion stored in 10:10:10:2 bits. The two alpha bits tell which component was left out. | `core/ShaderLibrary/Packing.hlsl:324` |
| `UnpackScaleNormal` | 함수 | Unpacks a normal map and scales its strength. | `<BUILTIN>/UnityStandardUtils.cginc:143` |
| `VERSION_EQUAL` | 매크로 | Deprecated. Compares the old shader library version with the given one. Use UNITY_VERSION. | `core/ShaderLibrary/Version.hlsl:9` |
| `VERSION_GREATER_EQUAL` | 매크로 | Deprecated. Checks whether the old shader library version is at least the given one. Use UNITY_VERSION. | `core/ShaderLibrary/Version.hlsl:7` |
| `VERSION_LOWER` | 매크로 | Deprecated. Checks whether the old shader library version is below the given one. Use UNITY_VERSION. | `core/ShaderLibrary/Version.hlsl:8` |
| `VERTEXID_SEMANTIC` | 매크로 | Semantic of the vertex index: SV_VertexID. | `core/ShaderLibrary/API/D3D11.hlsl:8` 외 7 |
| `V_Ashikhmin` | 함수 | Cheap visibility term for cloth, used in place of V_Charlie. | `core/ShaderLibrary/BSDF.hlsl:611` |
| `V_Charlie` | 함수 | Visibility term that matches the Charlie distribution for cloth. | `core/ShaderLibrary/BSDF.hlsl:602` |
| `VanDerCorputBase2` | 함수 | Returns element i of the base-2 van der Corput sequence, whose values spread evenly over 0-1. | `core/ShaderLibrary/Sampling/Hammersley.hlsl:23` |
| `WaveReadLaneFirst` | 함수 | Returns the value of the first active lane of the wave to all lanes. Without wave support, Unity's fallback returns the argument unchanged, so pass a value that is the same in all lanes. | `core/ShaderLibrary/Common.hlsl:498` 외 15 |
| `XorShift` | 함수 | Advances a 32-bit random state and returns the new value. | `core/ShaderLibrary/Random.hlsl:102` |
| `YCoCgToRGB` | 함수 | Converts YCoCg back to RGB. | `core/ShaderLibrary/Color.hlsl:224` |
| `ZERO_INITIALIZE_ARRAY` | 매크로 | Sets every element of an array to zero. | `core/ShaderLibrary/API/D3D11.hlsl:41` 외 7 |
| `_ALPHAMODULATE_ON` | 매크로 | Shader keyword that is on when a transparent material uses Multiply blending. | `universal/ShaderLibrary/Particles.deprecated.hlsl:40` |
| `_ALPHAPREMULTIPLY_ON` | 매크로 | Shader keyword that is on when a transparent material multiplies only its diffuse color by alpha, so that highlights stay bright. | `universal/ShaderLibrary/BRDF.deprecated.hlsl:20` 외 1 |
| `_AdditionalLightsCookieAtlasTexture` | 전역 변수 | Atlas with the cookies of the additional lights. | `universal/ShaderLibrary/LightCookie/LightCookieInput.hlsl:9` |
| `_AlphaTex` | 전역 변수 | Texture with the alpha of a sprite whose color and alpha are stored separately. | `<BUILTIN>/UnitySprites.cginc:72` |
| `_CameraFadeParams` | 전역 변수 | Camera fade settings of a particle material: x is the near fade distance, y is 1 / (far - near). | `<BUILTIN>/UnityStandardParticles.cginc:126` 외 3 |
| `_CameraRenderingLayersTexture` | 전역 변수 | Texture with the rendering layers of the surface at each pixel. | `universal/ShaderLibrary/DeclareRenderingLayerTexture.hlsl:5` 외 1 |
| `_ClipRect` | 전역 변수 | Clip rectangle of UI and text: xy is the bottom left corner, zw the top right. | `<BUILTIN>/TextCoreProperties.cginc:68` 외 1 |
| `_Control` | 전역 변수 | Control map of a terrain: each channel is the weight of one of four layers. | `<BUILTIN>/TerrainSplatmapCommon.cginc:27` 외 1 |
| `_CustomRenderTextureInfo` | 전역 변수 | Size of the Custom Render Texture: width, height, depth and the current cubemap face or 3D slice. | `<BUILTIN>/UnityCustomRenderTexture.cginc:46` |
| `_DistortionBlend` | 전역 변수 | How much a particle's own color shows over the distorted background. | `universal/Shaders/Particles/ParticlesLitInput.hlsl:36` 외 2 |
| `_DistortionStrengthScaled` | 전역 변수 | Strength with which a particle material shifts the scene color behind it. | `universal/Shaders/Particles/ParticlesLitInput.hlsl:35` 외 2 |
| `_DitheringTexture` | 전역 변수 | Dither pattern that LOD cross-fade uses to discard pixels. | `universal/ShaderLibrary/LODCrossFade.hlsl:17` |
| `_EnableExternalAlpha` | 전역 변수 | 1 when a sprite takes its alpha from _AlphaTex, 0 otherwise. | `<BUILTIN>/UnitySprites.cginc:25` |
| `_FLIPBOOK_BLENDING` | 매크로 | Shader keyword that is on when a particle material blends between flipbook frames. | `<BUILTIN>/UnityStandardParticleEditor.cginc:5` 외 2 |
| `_GLOSSINESS_FROM_BASE_ALPHA` | 매크로 | Shader keyword that is on when a Simple Lit material reads smoothness from the alpha of the base map. | `universal/ShaderLibrary/SurfaceInputFunctions.deprecated.hlsl:26` |
| `_Glossiness` | 전역 변수 | Smoothness of the material, from 0 to 1. | `<BUILTIN>/SpeedTree8Common.cginc:40` 외 4 |
| `_HueVariation` | 전역 변수 | Hue variation color of a SpeedTree. Alpha is the strength. | `universal/Shaders/Nature/SpeedTree7CommonInput.hlsl:44` |
| `_InvCameraViewProj` | 매크로 | Inverse view-projection matrix of the camera. | `universal/ShaderLibrary/Input.hlsl:101` |
| `_LastTimeParameters` | 전역 변수 | The time parameters of the previous frame: time in seconds (x), its sine (y) and its cosine (z). | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:23` |
| `_LightPositionRange` | 전역 변수 | World position (xyz) and 1 / range (w) of the point light whose shadow is drawn or read. | `<BUILTIN>/UnityShaderVariables.cginc:111` |
| `_LightSplitsFar` | 전역 변수 | Far distances of the four shadow cascades. | `<BUILTIN>/UnityShaderVariables.cginc:156` |
| `_LightSplitsNear` | 전역 변수 | Near distances of the four shadow cascades. | `<BUILTIN>/UnityShaderVariables.cginc:155` |
| `_MainLightCookieTexture` | 전역 변수 | Cookie texture of the main light. | `universal/ShaderLibrary/LightCookie/LightCookieInput.hlsl:8` |
| `_MainLightWorldToLight` | 전역 변수 | Matrix from world space to the main light's space, used to project its cookie. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:79` |
| `_MainTex_ST` | 전역 변수 | Tiling (xy) and offset (zw) of _MainTex. TRANSFORM_TEX uses it. | `<BUILTIN>/UnityStandardInput.cginc:24` 외 9 |
| `_Mask0` | 전역 변수 | Mask map of the first of the four terrain layers. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:64` |
| `_Mask1` | 전역 변수 | Mask map of the second of the four terrain layers. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:65` |
| `_Mask2` | 전역 변수 | Mask map of the third of the four terrain layers. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:66` |
| `_Mask3` | 전역 변수 | Mask map of the fourth of the four terrain layers. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:67` |
| `_NonJitteredViewProjMatrix` | 전역 변수 | View-projection matrix of this frame without the TAA jitter. Used for motion vectors. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:95` |
| `_Normal0` | 전역 변수 | Normal map of the first of the four terrain layers. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:59` |
| `_Normal1` | 전역 변수 | Normal map of the second of the four terrain layers. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:60` |
| `_Normal2` | 전역 변수 | Normal map of the third of the four terrain layers. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:61` |
| `_Normal3` | 전역 변수 | Normal map of the fourth of the four terrain layers. | `universal/Shaders/Terrain/TerrainLitInput.hlsl:62` |
| `_PrevViewProjMatrix` | 전역 변수 | View-projection matrix of the previous frame without the TAA jitter. Used for motion vectors. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:96` |
| `_RECEIVE_SHADOWS_OFF` | 매크로 | Shader keyword that is on when a material does not receive shadows. | `universal/ShaderLibrary/GBufferOutput.deprecated.hlsl:18` |
| `_RTHandleScale` | 전역 변수 | Used part of the render targets, which can be larger than the screen: xy is the scale for this frame, zw for the previous one. | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:46` |
| `_RendererColor` | 매크로·전역 변수 | Color of the Sprite Renderer. | `<BUILTIN>/UnitySprites.cginc:15` 외 1 |
| `_SPECULARHIGHLIGHTS_OFF` | 매크로 | Shader keyword that is on when a material turns off specular highlights of direct lights. | `universal/ShaderLibrary/BRDF.deprecated.hlsl:30` 외 1 |
| `_SPECULAR_COLOR` | 매크로 | Shader keyword that is on when a Simple Lit material has specular highlights with a color of its own. | `universal/ShaderLibrary/Lighting.deprecated.hlsl:68` |
| `_SPECULAR_SETUP` | 매크로 | Shader keyword that is on when a material uses the specular workflow instead of the metallic one. | `universal/ShaderLibrary/GBufferOutput.deprecated.hlsl:38` |
| `_ScreenSpaceReflectionTexture` | 전역 변수 | Color texture of the screen-space reflections. | `universal/ShaderLibrary/SampleScreenSpaceReflection.hlsl:7` |
| `_SelfTexture2D` | 전역 변수 | The Custom Render Texture itself with the result of the last update, for double-buffered 2D textures. | `<BUILTIN>/UnityCustomRenderTexture.cginc:57` |
| `_SoftParticleFadeParams` | 전역 변수 | Soft particle settings of a material: x is the near fade distance, y is 1 / (far - near). | `<BUILTIN>/UnityStandardParticles.cginc:125` 외 3 |
| `_Splat0` | 전역 변수 | Color texture of the first of the four terrain layers. | `<BUILTIN>/TerrainSplatmapCommon.cginc:30` 외 1 |
| `_Splat1` | 전역 변수 | Color texture of the second of the four terrain layers. | `<BUILTIN>/TerrainSplatmapCommon.cginc:30` 외 1 |
| `_Splat2` | 전역 변수 | Color texture of the third of the four terrain layers. | `<BUILTIN>/TerrainSplatmapCommon.cginc:30` 외 1 |
| `_Splat3` | 전역 변수 | Color texture of the fourth of the four terrain layers. | `<BUILTIN>/TerrainSplatmapCommon.cginc:30` 외 1 |
| `_Surface` | 매크로·전역 변수 | Surface type of a URP material: 0 is opaque, 1 is transparent. | `universal/Shaders/Nature/SpeedTree7BillboardInput.hlsl:25` 외 5 |
| `_TerrainHeightmapRecipSize` | 전역 변수 | Inverse size of the terrain height map: 1/width, 1/height, 1/(width - 1), 1/(height - 1). | `<BUILTIN>/TerrainSplatmapCommon.cginc:48` 외 1 |
| `_TerrainHeightmapScale` | 전역 변수 | Scale from height map samples to the size of the terrain: xz horizontally, y in height. | `<BUILTIN>/TerrainSplatmapCommon.cginc:49` 외 1 |
| `_TerrainHeightmapTexture` | 전역 변수 | Height map of a terrain, read when the terrain is drawn with instancing. | `<BUILTIN>/TerrainSplatmapCommon.cginc:39` 외 1 |
| `_TerrainHolesTexture` | 전역 변수 | Texture that marks the holes of a terrain: 0 is a hole. | `<BUILTIN>/TerrainSplatmapCommon.cginc:62` 외 1 |
| `_TerrainNormalmapTexture` | 전역 변수 | Normal map made from the terrain's height map, read when the terrain is drawn with instancing. | `<BUILTIN>/TerrainSplatmapCommon.cginc:40` 외 1 |
| `_TerrainPatchInstanceData` | 전역 변수 | Per-instance data of a terrain patch: xy is its start in the height map, z the step between samples. | `<BUILTIN>/TerrainSplatmapCommon.cginc:53` 외 1 |
| `_TimeParameters` | 전역 변수 | Time in seconds (x), its sine (y) and its cosine (z). | `universal/ShaderLibrary/GlobalShaderVariables.hlsl:21` |
| `_VOLUMETRIC_FOG` | 매크로 | Shader keyword that is on when URP's volumetric fog is active. | `universal/Runtime/RendererFeatures/Fog/Shaders/VolumetricLighting.compute:2` |
| `_WindQuality` | 전역 변수 | Wind quality of a SpeedTree: 0 none, 1 fastest, 2 fast, 3 better, 4 best, 5 palm. | `universal/Shaders/Nature/SpeedTree7CommonInput.hlsl:26` |
| `appdata_customrendertexture` | 구조체 | Vertex input of CustomRenderTextureVertexShader: only the vertex index. | `<BUILTIN>/UnityCustomRenderTexture.cginc:12` |
| `fixed2` | 매크로 | Low-precision vector of two components from old shaders. Unity maps it to half2. | `<BUILTIN>/HLSLSupport.cginc:289` |
| `mipmapLevelToPerceptualRoughness` | 함수 | Returns the perceptual roughness that a mip level of a reflection cubemap stands for: the level divided by UNITY_SPECCUBE_LOD_STEPS. | `<BUILTIN>/UnityImageBasedLighting.cginc:515` |
| `real2x2` | 매크로 | A 2x2 matrix of real: half on platforms where real is half, float elsewhere. | `core/ShaderLibrary/Common.hlsl:183` |
| `real2x3` | 매크로 | A 2x3 matrix of real: half on platforms where real is half, float elsewhere. | `core/ShaderLibrary/Common.hlsl:184` |
| `real2x4` | 매크로 | A 2x4 matrix of real: half on platforms where real is half, float elsewhere. | `core/ShaderLibrary/Common.hlsl:185` |
| `real3x2` | 매크로 | A 3x2 matrix of real: half on platforms where real is half, float elsewhere. | `core/ShaderLibrary/Common.hlsl:186` |
| `real3x4` | 매크로 | A 3x4 matrix of real: half on platforms where real is half, float elsewhere. | `core/ShaderLibrary/Common.hlsl:188` |
| `real4x3` | 매크로 | A 4x3 matrix of real: half on platforms where real is half, float elsewhere. | `core/ShaderLibrary/Common.hlsl:189` |
| `sampler2D_float` | 매크로 | A 2D sampler that is read in full precision, such as for depth textures. | `<BUILTIN>/HLSLSupport.cginc:238` |
| `sampler2D_half` | 매크로 | A 2D sampler that is read in half precision, such as for HDR textures. | `<BUILTIN>/HLSLSupport.cginc:237` |
| `sampler3D_float` | 매크로 | A 3D sampler that is read in full precision. | `<BUILTIN>/HLSLSupport.cginc:241` |
| `samplerCUBE_float` | 매크로 | A cube sampler that is read in full precision. | `<BUILTIN>/HLSLSupport.cginc:240` |
| `sampler_TrilinearRepeat` | 전역 변수 | Sampler state with trilinear filtering and repeat wrapping. | `core/ShaderLibrary/GlobalSamplers.hlsl:12` |
| `unity_4LightAtten0` | 전역 변수 | Attenuation factors of the four point lights that are lit per vertex. Used by Shade4PointLights. | `<BUILTIN>/UnityShaderVariables.cginc:117` |
| `unity_4LightPosX0` | 전역 변수 | World X of the four point lights that are lit per vertex. Used by Shade4PointLights. | `<BUILTIN>/UnityShaderVariables.cginc:114` |
| `unity_4LightPosY0` | 전역 변수 | World Y of the four point lights that are lit per vertex. Used by Shade4PointLights. | `<BUILTIN>/UnityShaderVariables.cginc:115` |
| `unity_4LightPosZ0` | 전역 변수 | World Z of the four point lights that are lit per vertex. Used by Shade4PointLights. | `<BUILTIN>/UnityShaderVariables.cginc:116` |
| `unity_AmbientEquator` | 전역 변수 | Equator color of the ambient lighting. | `<BUILTIN>/UnityShaderVariables.cginc:211` 외 1 |
| `unity_AmbientGround` | 전역 변수 | Ground color of the ambient lighting. | `<BUILTIN>/UnityShaderVariables.cginc:212` 외 1 |
| `unity_AmbientSky` | 전역 변수 | Sky color of the ambient lighting. | `<BUILTIN>/UnityShaderVariables.cginc:210` 외 1 |
| `unity_CameraInvProjection` | 전역 변수 | Inverse of the camera's projection matrix. It stays that of the camera while a shadow map is drawn. | `<BUILTIN>/UnityShaderVariables.cginc:93` 외 1 |
| `unity_CameraProjection` | 전역 변수 | Projection matrix of the camera. It stays that of the camera while a shadow map is drawn. | `<BUILTIN>/UnityShaderVariables.cginc:92` 외 1 |
| `unity_IndirectSpecColor` | 전역 변수 | Constant reflection color, used where reflection probes are off. | `<BUILTIN>/UnityShaderVariables.cginc:213` 외 1 |
| `unity_InstanceID` | 전역 변수 | Index of the current instance in the instancing arrays. UNITY_SETUP_INSTANCE_ID sets it. | `<BUILTIN>/UnityInstancing.cginc:79` 외 1 |
| `unity_MaxOutputValue` | 전역 변수 | Largest albedo value that the Meta pass outputs. | `<BUILTIN>/UnityMetaPass.cginc:283` 외 1 |
| `unity_MetaFragmentControl` | 전역 변수 | Tells the Meta pass what to output: x is albedo, y is emission. | `<BUILTIN>/UnityMetaPass.cginc:12` 외 1 |
| `unity_MetaVertexControl` | 전역 변수 | Tells the Meta pass which UV to unwrap the mesh by: x is the static lightmap UV (uv1), y the dynamic one (uv2). | `<BUILTIN>/UnityMetaPass.cginc:8` 외 1 |
| `unity_OcclusionMaskSelector` | 전역 변수 | Selects the shadow mask channel of the current light: 1 in that channel, 0 in the others. | `<BUILTIN>/UnityShaderVariables.cginc:140` |
| `unity_OneOverOutputBoost` | 전역 변수 | Exponent that brightens the albedo in the Meta pass, the inverse of the lightmap setting Albedo Boost. | `<BUILTIN>/UnityMetaPass.cginc:282` 외 1 |
| `unity_ShadowFadeCenterAndType` | 전역 변수 | Center from which shadows fade out (xyz). w is 1 to fade by distance to that center, 0 by view depth. | `<BUILTIN>/UnityShaderVariables.cginc:159` |
| `unity_ShadowSplitSpheres` | 전역 변수 | World-space centers (xyz) of the spheres around the four shadow cascades. unity_ShadowSplitSqRadii holds their squared radii. | `<BUILTIN>/UnityShaderVariables.cginc:152` |
| `unity_ShadowSplitSqRadii` | 전역 변수 | Squared radii of the spheres around the four shadow cascades. | `<BUILTIN>/UnityShaderVariables.cginc:153` |
| `unity_WorldToCamera` | 전역 변수 | World-to-camera matrix of the camera, with Z pointing forward. | `<BUILTIN>/UnityShaderVariables.cginc:94` 외 1 |
| `unity_WorldToShadow` | 전역 변수 | Matrices from world space to the shadow map, one for each cascade. | `<BUILTIN>/UnityShaderVariables.cginc:157` |
| `unity_to_ACEScg` | 함수 | Converts a linear color from Unity's working space to ACEScg. | `core/ShaderLibrary/ACES.hlsl:192` |
| `urp_ReflProbes_Atlas` | 전역 변수 | Atlas with the reflection probes that Forward+ and Deferred+ blend per pixel, in octahedral form. | `universal/ShaderLibrary/Input.hlsl:174` |
| `urp_ReflProbes_BoxMax` | 전역 변수 | Largest corner of each reflection probe's box. w is the blend distance. | `universal/ShaderLibrary/Input.hlsl:183` |
| `urp_ReflProbes_BoxMin` | 전역 변수 | Smallest corner of each reflection probe's box. w is the importance. | `universal/ShaderLibrary/Input.hlsl:184` |
| `urp_ReflProbes_Count` | 전역 변수 | Number of reflection probes in the atlas. | `universal/ShaderLibrary/Input.hlsl:175` |
| `urp_ReflProbes_MipScaleOffset` | 전역 변수 | Scale and offset of each mip of each reflection probe in the atlas, seven per probe. | `universal/ShaderLibrary/Input.hlsl:186` |
| `urp_ReflProbes_ProbePosition` | 전역 변수 | Position of each reflection probe. w is positive for probes with box projection, and its absolute value is the largest mip level. | `universal/ShaderLibrary/Input.hlsl:185` |
| `v2f_customrendertexture` | 구조체 | Fragment input of a Custom Render Texture update: the UV in the update zone and in the whole texture, the zone index and, for cubemaps, the direction. | `<BUILTIN>/UnityCustomRenderTexture.cginc:18` |
| `v2f_init_customrendertexture` | 구조체 | Fragment input of a Custom Render Texture initialization: the UV and, for cubemaps, the direction. | `<BUILTIN>/UnityCustomRenderTexture.cginc:209` |
