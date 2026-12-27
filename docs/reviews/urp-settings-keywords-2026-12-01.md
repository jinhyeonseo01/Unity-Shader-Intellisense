# URP 설정 → 키워드 (2026-12-01)

렌더링 환경 작업(R11) 1단계의 결과다. 규칙은 `libs/engine/src/profile/environment-rules.ts`에 있다. URP Asset·Renderer·Renderer Feature·엔진 설정을 하나 바꾸면 어느 셰이더 키워드가 켜지는지, URP C# 소스에서 근거(파일:줄)를 찾아 적었다. 2단계 화면과 5단계 데이터가 이 표를 따른다.

- 근거 소스: URP·Core 17.6.0 C#. Unity 6000.6.11f1 프로젝트의 PackageCache(`tools/oracle/unity-project/Library/PackageCache/com.unity.render-pipelines.universal@dd3d9560a6c5`)에서 읽었다
  - 분석하는 셰이더는 6000.6.8f1의 17.6.0이다. 패키지 버전이 같으므로 C#도 같다고 본다
  - `PackageLoader/Packages/...universal`은 17.5.0이라 쓰지 않았다
- 줄 번호의 `URP/`는 `com.unity.render-pipelines.universal`, `Core/`는 `com.unity.render-pipelines.core` 패키지 루트다
- 템플릿 값: `PackageLoader/Assets/Settings/PC_RPAsset.asset`·`PC_Renderer.asset`·`Mobile_RPAsset.asset`·`Mobile_Renderer.asset`(URP 3D 템플릿)

## 17.7.0에서 다시 본 것 (2026-12-27)

아래 표들은 17.6.0에서 읽은 것이다. 17.7.0의 C#에서 `pnpm check:urp-keywords`로 전역 키워드 78개를 모두 규칙이나 뺀 이유로 나눴고, 다음이 달라졌거나 새로 들어갔다. 줄 번호는 17.7.0 기준이다.

| 설정 | 켜지는 키워드 | 조건 | 근거 |
|---|---|---|---|
| Screen Space Reflection Feature | 불투명 Forward·GBuffer: `_SCREEN_SPACE_REFLECTION` · DepthNormals: `_WRITE_SMOOTHNESS` | 이제 실험 기능이 아니다(스크립팅 define이 없다). Volume의 `mode`가 Disabled면 둘 다 꺼진다. After Opaque면 `_WRITE_SMOOTHNESS`만 켜진다 | `URP/Runtime/Passes/DrawObjectsPass.cs:364-365`, `GBufferPass.cs:75-76`, `DepthNormalOnlyPass.cs:94` |
| Quality · Billboards Face Camera Position | `BILLBOARD_FACE_CAMERA_POS` | 켬 | `URP/Runtime/ScriptableRenderer.cs:672`, `UniversalRendererRenderGraph.cs:847` |
| Forward+·Deferred+ | 옛 이름 `_FORWARD_PLUS`도 켠다 | 셰이더는 더 선언하지 않지만 C#은 아직 켠다 | `URP/Runtime/ForwardLights.cs:625` |
| Mixed 광원이 Subtractive | 옛 이름 `_MIXED_LIGHTING_SUBTRACTIVE`도 켠다 | 〃 | `URP/Runtime/ForwardLights.cs:632`, `DeferredLights.cs:364` |

화면 공간 반사의 네 경우(없음, 켬, After Opaque, Volume 끔)를 Forward와 Forward+에서, `_FORWARD_PLUS`와 빌보드 키워드를 켬과 끔에서 Unity 6000.7.1f1로 그려 확인했고 규칙과 모두 같았다.

### Unity로 재서 고친 규칙

설정을 하나씩 바꾼 환경과 아무렇게나 섞은 환경 200개, 모두 448개를 Unity 6000.7.1f1(Direct3D 11)에서 그려 켜진 키워드를 규칙과 비교했다(`pnpm oracle:rendering-keywords`). 틀린 규칙을 아래처럼 고쳤고, 이제 모두 같다(아래의 혼합 조명 예외 하나를 빼고). **아래 표들과 다르면 이 표가 맞다.** 줄 번호는 17.7.0 기준이다.

| 키워드 | 틀렸던 것 | 실제 |
|---|---|---|
| `_SCREEN_SPACE_OCCLUSION` | Feature의 After Opaque로 정하고 Forward에서만 켰다 | Feature가 있고, Volume의 SSAO가 켜져 있고(세기, 반지름, 감쇠 거리가 0보다 큼) After Opaque가 아닐 때 켜진다. GBuffer에서도 켜진다 |
| `_ADDITIONAL_LIGHTS*` | 보이는 추가광이 있어야 켰다 | 설정이 끔이 아니면 켜진 채다. XR 모바일만 보이는 추가광을 본다(`UniversalRenderer.cs:330-335`) |
| `_MAIN_LIGHT_SHADOWS*`, `_ADDITIONAL_LIGHT_SHADOWS` | 그림자를 드리우는 광원이 없으면 껐다 | 빈 그림자 맵으로 켜진 채다(`ShadowUtils.ShouldEnableKeywordForEmptyShadowmap`). 주광은 캐스케이드 없는 쪽이 된다. 추가광 그림자는 Per Pixel이거나 Forward+일 때만이다(`UniversalRenderPipeline.cs:2318`) |
| `_MAIN_LIGHT_SHADOWS_SCREEN` | Forward에서만 켰다 | GBuffer에서도 켜진다 |
| `_LIGHT_COOKIES` | 쿠키 달린 광원만 보았다 | 그 광원이 실제로 비춰야 한다. 주광이 Per Pixel이거나 추가광이 켜져 있을 때다 |
| 혼합 조명 | 설정과 조명 모드만 보았다 | 그림자를 드리우는 Mixed 광원이 있어야 한다. Deferred의 에디터는 Mixed Lighting 설정을 보지 않고, 빌드는 본다(`DeferredLights.ResolveMixedLightingMode`). 규칙은 빌드를 따른다 |
| `_DBUFFER_MRT*` | Automatic도 Surface Data를 따랐다 | Automatic은 늘 `_DBUFFER_MRT3`다 |
| `_WRITE_RENDERING_LAYERS` | Deferred에서는 GBuffer만 | DBuffer 데칼 레이어면 DepthNormals에서도 켜진다 |

`_FOG_ANALYTIC`은 볼륨 포그가 없어도 늘 켜져 있다(`UniversalRenderPipeline.cs:424-428`). 꺼짐이 없는 그룹의 첫 키워드라 분석기가 스스로 고르므로 규칙은 말하지 않는다.

재지 않은 것: Direct3D 11이 아닌 플랫폼, XR, GPU Resident Drawer. 이 조건들은 C#만 읽었다.

Volume 컴포넌트 24개를 하나씩 모두 켜고 그려, 오브젝트 셰이더의 전역 키워드 57개 가운데 바뀌는 것을 보았다(Direct3D 12, Forward+). SSAO, 화면 공간 반사, 볼륨 포그(`FogVolumeComponent`)만 바꾸었다. Surface Cache GI는 Renderer Feature 없이 그려 바뀌지 않았고, 그 키워드 `_SCREEN_SPACE_IRRADIANCE`는 규칙이 뺀 것이다(`check-urp-keywords.mjs`).

## 읽는 법: 세 층

키워드가 켜지려면 세 가지가 다 맞아야 한다. 이 표는 셋을 나눠 적는다.

1. **빌드에 남는가**(빌드 단계)
   - `Editor/ShaderBuildPreprocessor.cs`가 에셋·렌더러 설정을 `ShaderFeatures` 플래그로 바꾼다(`GetSupportedShaderFeaturesFromAsset` 609, `GetRendererRequirements` 796-818, `GetSupportedShaderFeaturesFromRenderer` 823-926, Renderer Feature 929-1085)
   - `Editor/ShaderScriptableStripper.cs`와 `Runtime/Data/UniversalRenderPipelineAssetPrefiltering.cs`가 그 플래그로 변형을 지운다
   - 분석기에는 "그 플랫폼·설정에서 이 키워드가 아예 없다"를 알리는 데만 쓴다
2. **설정이 허락하는가**(런타임, 설정)
   - 프레임마다 `cmd.SetKeyword(ShaderGlobalKeywords.X, 조건)`으로 켜고 끈다. 조건의 앞부분은 설정이다
3. **장면이 그 상황인가**(런타임, 장면)
   - 같은 조건의 뒷부분은 장면이다. 예: 그림자를 드리우는 추가광이 있어야 `_ADDITIONAL_LIGHT_SHADOWS`, 쿠키가 달린 광원이 있어야 `_LIGHT_COOKIES`
   - 분석기는 "한 프레임의 한 패스"를 보여 주므로, 이 조건은 **장면 가정**(기본: 그런 광원이 있다)으로 둔다

설정 모델은 2·3층을 따른다. 1층은 플랫폼에 따라 키워드를 지우는 규칙(아래 "플랫폼에 따라 달라지는 것")으로만 들어간다.

## 1. Rendering (Renderer)

| 설정(직렬화 이름) | 값 | 켜지는 키워드 | 조건 | 근거 |
|---|---|---|---|---|
| Rendering Path (`UniversalRendererData.m_RenderingMode`) | Forward 0 · Deferred 1 · Forward+ 2 · Deferred+ 3 | Forward+·Deferred+: `_CLUSTER_LIGHT_LOOP`(+ 호환용 `_FORWARD_PLUS`). 이때 `_ADDITIONAL_LIGHTS`·`_ADDITIONAL_LIGHTS_VERTEX`는 꺼진다 | 항상 | `URP/Runtime/ForwardLights.cs:579-582`, `URP/Runtime/UniversalRenderer.cs:315` |
| 〃 | Deferred·Deferred+ | `_RENDER_PASS_ENABLED` | 항상(디퍼드 조명 설정 때 켠다. G-buffer 그리기 전에 실행된다) | `URP/Runtime/DeferredLights.cs:376`, `URP/Runtime/UniversalRendererRenderGraph.cs:535-541`, 빌드 `Editor/ShaderBuildPreprocessor.cs:812` |
| Accurate G-buffer normals (`m_AccurateGbufferNormals`) | 켬 | `_GBUFFER_NORMALS_OCT` | Deferred·Deferred+일 때만 | `URP/Runtime/DeferredLights.cs:368`, 빌드 `Editor/ShaderBuildPreprocessor.cs:811` |
| Native RenderPass (`m_UseNativeRenderPass`) | — | 없음 | 6.x C#에는 이 필드가 없다(템플릿 YAML에 남은 값). Render Graph가 패스를 합친다. `_RENDER_PASS_ENABLED`는 디퍼드면 켜진다 | `URP/Runtime` 전체에 `m_UseNativeRenderPass` 없음 |
| Depth Priming (`m_DepthPrimingMode`) | — | 없음 | 키워드를 바꾸지 않는다 | `ShaderGlobalKeywords` 설정 호출 중 깊이 프라이밍 관련 없음 |
| Transparent Receive Shadows (`m_ShadowTransparentReceive`) | 끔 | 키워드는 그대로 | 투명 패스 전에 그림자 맵 상수를 빈 값으로 바꾼다 | `URP/Runtime/Passes/TransparentSettingsPass.cs:28-37`, `URP/Runtime/Passes/DrawObjectsPass.cs:193` |
| off 변형 지우기(`stripAdditionalLightOffVariants`, 렌더러 내부 값, 기본 켬. XR 모바일에서는 끔) | 켬 | 추가광이 0개여도 `_ADDITIONAL_LIGHTS*`가 켜진 채 남는다 | 추가광 모드가 끔이 아닐 때 | `URP/Runtime/ForwardLights.cs:578`, `URP/Runtime/UniversalRendererData.cs:388-397`, `URP/Runtime/UniversalRenderer.cs:303-310` |

## 2. Lighting (URP Asset)

| 설정 | 값 | 켜지는 키워드 | 조건 | 근거 |
|---|---|---|---|---|
| Main Light (`m_MainLightRenderingMode`) | Disabled 0 · Per Pixel 1 | 없음(주광 자체는 키워드가 없다) | Per Pixel이어야 주광 그림자가 켜진다 | `URP/Runtime/UniversalRenderPipeline.cs:2190` |
| Additional Lights (`m_AdditionalLightsRenderingMode`) | Disabled 0 · Per Pixel 1 · Per Vertex 2 | Per Pixel: `_ADDITIONAL_LIGHTS` · Per Vertex: `_ADDITIONAL_LIGHTS_VERTEX` | 보이는 추가광이 있거나 off 변형을 지웠을 때. Forward+·Deferred+에서는 둘 다 끈다 | `URP/Runtime/ForwardLights.cs:578-580`, `URP/Runtime/UniversalRenderPipeline.cs:2363-2364` |
| Use Rendering Layers (`m_SupportsLightLayers`) | 켬 | `_LIGHT_LAYERS` | 씬 뷰에서 조명을 끈 경우만 제외 | `URP/Runtime/ForwardLights.cs:622`, `URP/Runtime/DeferredLights.cs:377`, `URP/Runtime/UniversalRenderPipeline.cs:2367`, `URP/Runtime/RenderingUtils.cs:118-121`(모든 API 지원) |
| Light Cookies (`m_SupportsLightCookies`) | 켬 | `_LIGHT_COOKIES` | **장면**: 주광이나 보이는 추가광 중 쿠키가 달린 것이 있을 때 | `URP/Runtime/LightCookieManager.cs:424-425`, `URP/Runtime/ForwardLights.cs:624-631` |
| Mixed Lighting (`m_MixedLightingSupported`) | 켬 | 아래 "혼합 조명" | **장면**: 그림자를 드리우는 Mixed 광원의 베이크 결과 | `URP/Runtime/ForwardLights.cs:584-589`, `683-697` |
| Reflection Probe Blending (`m_ReflectionProbeBlending`) | 켬 | `_REFLECTION_PROBE_BLENDING` | GPU Resident Drawer가 켜져 있으면 설정과 무관하게 켠다 | `URP/Runtime/ForwardLights.cs:590`, `URP/Runtime/Data/UniversalRenderPipelineAsset.cs:1428-1435` |
| Reflection Probe Box Projection (`m_ReflectionProbeBoxProjection`) | 켬 | `_REFLECTION_PROBE_BOX_PROJECTION` | 항상 | `URP/Runtime/ForwardLights.cs:591`, `URP/Runtime/UniversalRenderPipeline.cs:2366` |
| Reflection Probe Atlas (`m_ReflectionProbeAtlas`) | 켬 | `_REFLECTION_PROBE_ATLAS` | **Forward+·Deferred+**이고 Blending도 켜져 있을 때만. Deferred+와 GPU Resident Drawer는 설정과 무관하게 아틀라스를 쓴다 | `URP/Runtime/ForwardLights.cs:592`, `URP/Runtime/Data/UniversalRenderPipelineAsset.cs:1455-1466`, 빌드 `Editor/ShaderBuildPreprocessor.cs:815` |
| Light Probe System (`m_LightProbeSystem`) + SH Bands (`m_ProbeVolumeSHBands`) | Light Probe Groups 0 · Adaptive Probe Volumes 1 / L1 1 · L2 2 | APV일 때 `PROBE_VOLUMES_L1` 또는 `PROBE_VOLUMES_L2` | WebGL(GLES3)에서는 끈다. WebGPU는 켠다 | `URP/Runtime/ForwardLights.cs:598-607` |
| SH Evaluation Mode (`m_ShEvalMode`) | Auto 0 · Per Vertex 1 · Mixed 2 · Per Pixel 3 | Per Vertex: `EVALUATE_SH_VERTEX` · Mixed: `EVALUATE_SH_MIXED` · Per Pixel: 없음 | Auto는 **플랫폼**에 따라: `SHADER_API_MOBILE`이 정의된 플랫폼·Switch·Switch 2·XR 모바일이면 Per Vertex, 아니면 Per Pixel | `URP/Runtime/ForwardLights.cs:610-612`, `URP/Runtime/UniversalRenderPipelineCore.cs:1958`, `2037-2048` |

### 혼합 조명

`ForwardLights`(디퍼드는 `DeferredLights`)가 보이는 광원 중 처음 만난 "그림자를 드리우는 Mixed 광원"의 베이크 모드를 쓴다.

| 장면(Lighting 창의 Mixed Lighting Mode) | Quality의 Shadowmask Mode | 켜지는 키워드 |
|---|---|---|
| Baked Indirect | — | 없음 |
| Subtractive | — | `LIGHTMAP_SHADOW_MIXING`, `_MIXED_LIGHTING_SUBTRACTIVE`(호환용) |
| Shadowmask | Shadowmask | `LIGHTMAP_SHADOW_MIXING`, `SHADOWS_SHADOWMASK` |
| Shadowmask | Distance Shadowmask | `SHADOWS_SHADOWMASK` |

근거: `URP/Runtime/ForwardLights.cs:584-589`, `URP/Runtime/DeferredLights.cs:369-374`. `LIGHTMAP_ON`·`DIRLIGHTMAP_COMBINED`·`DYNAMICLIGHTMAP_ON`은 URP가 아니라 엔진이 오브젝트마다(라이트맵을 받는가) 켠다.

## 3. Shadows (URP Asset)

| 설정 | 값 | 켜지는 키워드 | 조건 | 근거 |
|---|---|---|---|---|
| Main Light Cast Shadows (`m_MainLightShadowsSupported`) + Cascade Count (`m_ShadowCascadeCount`) | 켬 / 1 | `_MAIN_LIGHT_SHADOWS` | 주광 Per Pixel, 카메라 Render Shadows 켬, **장면**: 주광이 그림자를 드리움 | `URP/Runtime/Passes/MainLightShadowCasterPass.cs:322`, `URP/Runtime/UniversalRenderPipeline.cs:2190-2204` |
| 〃 | 켬 / 2~4 | `_MAIN_LIGHT_SHADOWS_CASCADE`(둘 중 하나만 켜진다) | 〃 | `URP/Runtime/Passes/MainLightShadowCasterPass.cs:323` |
| Additional Lights Cast Shadows (`m_AdditionalLightShadowsSupported`) | 켬 | `_ADDITIONAL_LIGHT_SHADOWS` | 추가광이 Per Pixel이거나 Forward+, Per Vertex가 아님, **장면**: 그림자를 드리우는 스폿·포인트 광원이 있음 | `URP/Runtime/UniversalRenderPipeline.cs:2195-2228`, `URP/Runtime/Passes/AdditionalLightsShadowCasterPass.cs:876-877` |
| Soft Shadows (`m_SoftShadowsSupported`) | 켬 | `_SHADOWS_SOFT` | 그림자가 하나라도 켜져 있고, **장면**: 주광의 그림자 종류가 Soft | `URP/Runtime/Passes/MainLightShadowCasterPass.cs:321`, `URP/Runtime/ShadowUtils.cs:680-682`, `URP/Runtime/UniversalRenderPipeline.cs:2281` |
| Soft Shadow Quality (`m_SoftShadowQuality`) | Low 1 · Medium 2 · High 3 | **XR 모바일(Quest·HoloLens)에서만** `_SHADOWS_SOFT_LOW`/`_MEDIUM`/`_HIGH`(이때 `_SHADOWS_SOFT`는 끈다) | 그 밖의 플랫폼은 품질을 광원별 셰이더 상수로 넘기고 키워드는 `_SHADOWS_SOFT` 하나다 | `URP/Runtime/ShadowUtils.cs:662-672`, `683-708`, `URP/Runtime/Passes/AdditionalLightsShadowCasterPass.cs:528` |

## 4. Renderer Features (Renderer)

| Feature · 설정 | 켜지는 키워드 | 조건 | 근거 |
|---|---|---|---|
| Screen Space Ambient Occlusion | `_SCREEN_SPACE_OCCLUSION` | After Opaque가 꺼져 있을 때만(켜져 있으면 불투명 뒤에 합성하고 키워드는 끈다) | `URP/Runtime/Passes/ScreenSpaceAmbientOcclusion/SSAOUtils.cs:538-541`, `GTAOPass.cs:754`, `789-790`, `AAOPass.cs:124-134` |
| Screen Space Shadows | 불투명 패스: `_MAIN_LIGHT_SHADOWS_SCREEN`(주광 그림자 키워드 둘은 끈다). 투명 패스 전에 되돌린다 | 주광 그림자가 켜져 있을 때 | `URP/Runtime/RendererFeatures/ScreenSpaceShadows.cs:233-235`, `256-264` |
| Decal: Technique | 아래 "데칼" | 렌더링 경로와 플랫폼에 따라 기법이 정해진다 | `URP/Runtime/RendererFeatures/DecalRendererFeature.cs:302-326` |
| Decal: Surface Data (DBuffer) | Albedo: `_DBUFFER_MRT1` · Albedo+Normal: `_DBUFFER_MRT2` · Albedo+Normal+MAOS: `_DBUFFER_MRT3` | 기법이 DBuffer일 때. 카메라가 끝나면 끈다 | `URP/Runtime/Decal/DBuffer/DBufferRenderPass.cs:58-64`, `180-187` |
| Decal: Normal Blend (Screen Space·GBuffer) | `_DECAL_NORMAL_BLEND_LOW`/`_MEDIUM`/`_HIGH` | 데칼 셰이더에만 쓰인다(Lit은 선언하지 않는다) | `URP/Runtime/Decal/ScreenSpace/DecalScreenSpaceRenderPass.cs:76-81`, `DecalGBufferRenderPass.cs:68-72` |
| Decal: Use Rendering Layers | `_DECAL_LAYERS`(데칼 셰이더), `_WRITE_RENDERING_LAYERS`(오브젝트 셰이더, 아래 "렌더링 레이어 쓰기") | 켬 | `URP/Runtime/RendererFeatures/DecalRendererFeature.cs:227`, `237-246` |
| Screen Space Reflection(실험 기능, C# `URP_SCREEN_SPACE_REFLECTION`) | 불투명: `_SCREEN_SPACE_REFLECTION`, DepthNormals: `_WRITE_SMOOTHNESS` | 프로젝트에 그 스크립팅 define이 있을 때만 존재한다 | `URP/Runtime/Passes/DrawObjectsPass.cs:353-355`, `GBufferPass.cs:77`, `DepthNormalOnlyPass.cs:88` |
| Surface Cache GI(실험 기능, C# `SURFACE_CACHE`) | `_SCREEN_SPACE_IRRADIANCE` | 〃 | `URP/Runtime/Passes/DrawObjectsPass.cs:121-122`, `GBufferPass.cs:69` |
| Render Objects: Depth Input Attachment | `_DEPTH_AS_INPUT_ATTACHMENT`(MSAA면 `_MSAA` 쪽) | 그 Render Objects 패스 안에서만 | `URP/Runtime/Passes/RenderObjectsPass.cs:342-356` |

### 데칼 기법

`DecalRendererFeature.GetTechnique`(302-326), 자동 DBuffer 판정 `IsAutomaticDBuffer`(362-373)

| Technique 설정 | 조건 | 기법 |
|---|---|---|
| Automatic | GL 기기(GLES3·GLCore) | Deferred면 GBuffer, 아니면 Screen Space |
| Automatic | 그 밖: `SHADER_API_MOBILE`이 아니고 WebGL이 아니거나, Deferred + Accurate G-buffer normals | DBuffer |
| Automatic | 그 밖 | Deferred면 GBuffer, 아니면 Screen Space |
| Screen Space | — | Deferred면 GBuffer, 아니면 Screen Space |
| DBuffer | — | DBuffer(GL 기기에서는 쓸 수 없다) |

### 렌더링 레이어 쓰기(`_WRITE_RENDERING_LAYERS`)

렌더링 레이어가 필요한 Renderer Feature(지금은 Decal Layers 켠 Decal)가 있을 때, 어느 패스에서 쓰는지가 정해진다(`URP/Runtime/RenderingLayerUtils.cs:53-87`).
- DBuffer 데칼이거나 MSAA가 켜져 있으면 DepthNormals 프리패스(`URP/Runtime/Passes/DepthNormalOnlyPass.cs:86`)
- 그 밖의 Forward: 불투명 ForwardLit 패스(`URP/Runtime/Passes/DrawObjectsPass.cs:468`, `483`)
- Deferred: GBuffer 패스(`URP/Runtime/Passes/GBufferPass.cs:64-66`). Deferred에서는 Use Rendering Layers만 켜도 쓴다(빌드 `Editor/ShaderBuildPreprocessor.cs:810`)

## 5. 후처리·최종 블릿 (Volume·카메라·URP Asset)

후처리 셰이더(`UberPost`, `FinalPost`, `Bloom` …)의 머티리얼 키워드다. Lit 같은 오브젝트 셰이더와는 관계없다.

| 원천 | 켜지는 키워드 | 근거 |
|---|---|---|
| Tonemapping(Volume) Neutral·ACES | `_TONEMAP_NEUTRAL`·`_TONEMAP_ACES` | `URP/Runtime/Passes/PostProcess/UberPostProcessPass.cs:266-267` |
| Color Grading Mode HDR(Asset) 또는 HDR 출력 | `_HDR_GRADING` | 〃 `260`, 빌드 `Editor/ShaderBuildPreprocessor.cs:662-664` |
| Bloom(Volume) High Quality Filtering · Dirt | `_BLOOM_HQ`/`_BLOOM_LQ`(Dirt 있으면 `_DIRT` 쪽) | 〃 `404-406` |
| Lens Distortion · Chromatic Aberration · Film Grain(Volume) | `_DISTORTION` · `_CHROMATIC_ABERRATION` · `_FILM_GRAIN` | 〃 `473`, `524`, `646` |
| 카메라 Dithering | `_DITHERING` | 〃 `693` |
| Fast sRGB/Linear conversion(Asset) | `_USE_FAST_SRGB_LINEAR_CONVERSION` | 〃 `253` |
| Alpha Processing(Asset `m_AllowPostProcessAlphaOutput`) | `_ENABLE_ALPHA_OUTPUT`(후처리 머티리얼마다) | 〃 `256`, `URP/Runtime/Passes/FinalBlitPass.cs:115` |
| Upscaling Filter(Asset) Point · FSR | `_POINT_SAMPLING` · `_RCAS`/`_EASU_RCAS_AND_HDR_INPUT` | `URP/Runtime/Passes/PostProcess/FinalPostProcessPass.cs:156-173`, `UberPostProcessPass.cs:223` |
| 카메라 Anti-aliasing FXAA · SMAA 품질 | `_FXAA` · `_SMAA_PRESET_LOW`/`_MEDIUM`/`_HIGH` | `FinalPostProcessPass.cs:193`, `SmaaPostProcessPass.cs:194-200` |
| sRGB 변환이 필요한 최종 블릿 · HDR 출력 위 UI | `_LINEAR_TO_SRGB_CONVERSION` · `_HDR_OVERLAY` | `URP/Runtime/Passes/FinalBlitPass.cs:200`, `95` |

## 6. 그 밖의 URP 설정

| 설정 | 켜지는 키워드 | 조건 | 근거 |
|---|---|---|---|
| LOD Cross Fade(Asset `m_EnableLODCrossFade`) | `LOD_FADE_CROSSFADE` | 엔진이 크로스페이드 중인 LOD 오브젝트마다 켠다(URP는 빌드에서 남길지만 정한다). Dithering Type Stencil이면 스텐실 방식 패스가 쓰인다 | `URP/Runtime/Data/UniversalRenderPipelineAsset.cs:471-472`, 빌드 `Editor/ShaderBuildPreprocessor.cs:666-672` |
| GPU Resident Drawer(Asset `m_GPUResidentDrawerMode`) | `USE_LEGACY_LIGHTMAPS`(전역). 반사 프로브 Blending·Atlas도 강제로 켠다 | 켜져 있을 때. GL 기기에서는 빌드에서 지운다 | `Core/Runtime/GPUDriven/GPUResidentDrawer.cs:525-526`, `563-564`, `URP/Runtime/Data/UniversalRenderPipelineAsset.cs:1431`, `1460` |
| Lightmap Sampling(Graphics 설정 `LightmapSamplingSettings`) Bicubic | `LIGHTMAP_BICUBIC_SAMPLING` | 켬 | `URP/Runtime/ForwardLights.cs:633-636` |
| Reflection Probe Rotation(Graphics 설정 `URPReflectionProbeSettings`) | `REFLECTION_PROBE_ROTATION` | 켬 | `URP/Runtime/ForwardLights.cs:638-641` |
| Screen Coordinates Override(Global Settings) | `SCREEN_COORD_OVERRIDE` | 카메라가 화면 좌표를 덮어쓸 때 | `URP/Runtime/ScriptableRenderer.cs:309` |
| Rendering Debugger | `DEBUG_DISPLAY` | 디버그 모드가 켜져 있을 때 | `URP/Runtime/Debug/DebugHandler.cs:293-298`, `385-395` |

## 7. 엔진 설정 (Player · Graphics · Quality · XR)

URP가 아니라 엔진이 정한다. 대부분 키워드가 아니라 define이고, R11 0단계에서 실측했다(`docs/reviews/unity-injected-defines-2026-12-01.md`).

| 설정 | 결과 | 비고 |
|---|---|---|
| Player · Color Space Gamma | `UNITY_COLORSPACE_GAMMA` define | 0단계 실측 |
| Player · Graphics API(플랫폼) | 플랫폼 define 묶음(`SHADER_API_*` …) | 0단계 28개 플랫폼 |
| Player · Lightmap Encoding Low · Normal · High | `UNITY_LIGHTMAP_DLDR_ENCODING`(모바일)/`RGBM`(그 밖) · `UNITY_LIGHTMAP_RGBM_ENCODING` · `UNITY_LIGHTMAP_FULL_HDR` | 0단계 실측. 웹은 셋 다 `FULL_HDR` |
| Player · Normal Map Encoding DXT5nm | 모바일: `UNITY_ASTC_NORMALMAP_ENCODING`(XYZ면 `UNITY_NO_DXT5nm`) | 0단계 실측 |
| Player · Shader Precision Model Unified | `UNITY_UNIFIED_SHADER_PRECISION_MODEL` | 0단계 실측 |
| Quality · Shadowmask Mode | 위 "혼합 조명" | `QualitySettings.shadowmaskMode` |
| XR · Single Pass Instanced · Multiview | `STEREO_INSTANCING_ON` · `STEREO_MULTIVIEW_ON`(엔진 키워드) | 0단계에서 묵시적 키워드로 다룸 |
| Fog(Lighting 창) Linear · Exponential · Exp² | `FOG_LINEAR` · `FOG_EXP` · `FOG_EXP2` | `multi_compile_fog`가 펼친다 |

## 플랫폼에 따라 달라지는 것

플랫폼을 고르면 설정이 같아도 키워드가 달라진다. 2단계 화면은 이 규칙을 플랫폼 define과 함께 적용한다.

- GLES3·GLCore
  - 빌드에서 `_WRITE_RENDERING_LAYERS`, `_DBUFFER_MRT1/2/3`, `USE_LEGACY_LIGHTMAPS`를 지운다(`URP/Runtime/Data/UniversalRenderPipelineAssetPrefiltering.cs:47-53`. 다른 API에서는 에셋 설정에 따라 지운다: `129-133`, `165-176`, `203-206`)
  - 데칼 Automatic은 DBuffer를 고르지 않는다(위 "데칼 기법")
- `SHADER_API_MOBILE` 플랫폼(Android·iOS·tvOS …)과 WebGL: 데칼 Automatic이 DBuffer를 고르지 않는다
- SH Evaluation Auto: `SHADER_API_MOBILE` 플랫폼·Switch·Switch 2·XR 모바일은 `EVALUATE_SH_VERTEX`
- Soft Shadow Quality 키워드: XR 모바일(Quest)에서만
- APV(`PROBE_VOLUMES_L1/L2`): WebGL(GLES3)에서는 끈다. WebGPU는 켠다
- Meta Quest: `META_QUEST_LIGHTUNROLL`·`META_QUEST_ORTHO_PROJ` 등(C# `UNITY_META_QUEST`). `URP/Runtime/ForwardLights.cs:595-598`, `URP/Runtime/ScriptableRenderer.cs:267`

## 템플릿 에셋이 켜는 키워드 (Lit ForwardLit)

장면 가정: 그림자를 드리우는 주광(Soft)과 추가광, 쿠키 없음, 라이트맵 없음, 데스크톱 플랫폼(D3D11).

| 설정 | PC (`PC_RPAsset` + `PC_Renderer`) | Mobile (`Mobile_RPAsset` + `Mobile_Renderer`) |
|---|---|---|
| Rendering Path | Forward+ | Forward |
| 추가광 | Per Pixel → `_CLUSTER_LIGHT_LOOP` | Per Pixel → `_ADDITIONAL_LIGHTS` |
| 주광 그림자 | 캐스케이드 4 → `_MAIN_LIGHT_SHADOWS_CASCADE` | 캐스케이드 1 → `_MAIN_LIGHT_SHADOWS` |
| 추가광 그림자 | 켬 → `_ADDITIONAL_LIGHT_SHADOWS` | 끔 |
| Soft Shadows | 켬(High) → `_SHADOWS_SOFT` | 끔 |
| Rendering Layers | 켬 → `_LIGHT_LAYERS` | 켬 → `_LIGHT_LAYERS` |
| Light Cookies | 켬(장면에 쿠키가 있을 때만 `_LIGHT_COOKIES`) | 〃 |
| 반사 프로브 | Blending·Box·Atlas → `_REFLECTION_PROBE_BLENDING`·`_BOX_PROJECTION`·`_ATLAS` | Blending·Box → `_REFLECTION_PROBE_BLENDING`·`_BOX_PROJECTION`(Forward라 Atlas 없음) |
| Light Probe System | Light Probe Groups → 없음 | 〃 |
| SH Evaluation | Auto → 데스크톱이면 없음 | Auto → 모바일 플랫폼이면 `EVALUATE_SH_VERTEX` |
| Renderer Features | SSAO(After Opaque 끔) → `_SCREEN_SPACE_OCCLUSION` | 없음 |
| LOD Cross Fade | 켬(오브젝트가 크로스페이드 중일 때 `LOD_FADE_CROSSFADE`) | 〃 |
| 후처리 | — | Fast sRGB → `_USE_FAST_SRGB_LINEAR_CONVERSION`(후처리 셰이더) |

## 기존 프리셋 판정 (3단계 미리 보기)

`apps/site/src/scripts/shader-ide/highlight-macro-controls.ts` `HIGHLIGHT_MACRO_PRESETS`를 위 규칙에 대 보았다. 고치는 것은 3단계(새 모델로 옮길 때)다.

| 프리셋 | 판정 | 이유 |
|---|---|---|
| `lit-default` | 맞음(템플릿과 다름) | Forward + Per Pixel + 캐스케이드 + Soft + 추가광 그림자는 가능한 조합이다. 다만 PC 템플릿(Forward+)도 Mobile 템플릿도 아니다. `INSTANCING_ON`은 머티리얼 체크박스 |
| `lit-forwardplus` | 거의 맞음 | PC 템플릿과 같은 계열. PC 템플릿이 켜는 `_REFLECTION_PROBE_BLENDING`·`_BOX_PROJECTION`·`_ATLAS`가 빠졌다. `_LIGHT_COOKIES`는 쿠키 있는 광원이 있어야 켜진다 |
| `lit-reflection-probes` | **틀림** | `_REFLECTION_PROBE_ATLAS`는 Forward+·Deferred+에서만 켜진다(`ForwardLights.cs:592`). 이 프리셋은 `_ADDITIONAL_LIGHTS`(Forward)라 둘은 함께 켜질 수 없다 |
| `lit-deferred-decals` | 빠진 것 있음 | Deferred면 `_RENDER_PASS_ENABLED`가 항상 켜진다(`DeferredLights.cs:376`). Lit GBuffer 패스가 선언하는데 빠졌다. `_GBUFFER_NORMALS_OCT` + `_DBUFFER_MRT3`는 맞다(Accurate G-buffer normals면 Automatic이 DBuffer를 고른다). `_WRITE_RENDERING_LAYERS`는 Rendering Layers를 켰을 때 맞다 |
| `_SHADOWS_SOFT_LOW/MEDIUM/HIGH`를 쓰는 곳 | 주의 | XR 모바일 전용이다. 데스크톱 프리셋에는 `_SHADOWS_SOFT`만 둔다(지금 프리셋들은 그렇게 되어 있다) |
| 4단계 후보 "Deferred + Native RenderPass" | 후보에서 뺌 | 6.x에는 Native RenderPass 설정이 없고, `_RENDER_PASS_ENABLED`는 Deferred면 켜진다. "Deferred"와 같다 |

## 설정 모델로 옮길 때의 규칙 (5단계 입력)

- 설정 하나는 "값 → 켜는 키워드 목록"이다. 키워드는 그 값과 다른 설정, 장면 가정, 플랫폼을 함께 보고 정한다
  - 예: `_REFLECTION_PROBE_ATLAS = blending && (atlas || path == Deferred+ || gpuResidentDrawer) && path ∈ {Forward+, Deferred+}`
  - 예: `EVALUATE_SH_VERTEX = shEval == PerVertex || (shEval == Auto && (platform.SHADER_API_MOBILE || platform ∈ {switch, switch2, vulkan-quest}))`
- 장면 가정은 따로 묶는다: 주광 그림자, 추가광 있음, 추가광 그림자, 쿠키, Mixed 광원(Subtractive·Shadowmask), 라이트맵
- 패스마다 다른 것: `_WRITE_RENDERING_LAYERS`(어느 패스가 쓰는가), `_MAIN_LIGHT_SHADOWS_SCREEN`(불투명만), 후처리 키워드(후처리 셰이더만)
- 플랫폼 규칙은 위 "플랫폼에 따라 달라지는 것"을 그대로 쓴다
- 머티리얼 키워드(`_NORMALMAP`, `_EMISSION` …)와 오브젝트 키워드(`LIGHTMAP_ON`, `INSTANCING_ON`, `LOD_FADE_CROSSFADE`)는 설정 모델 밖이다. 지금처럼 개별로 켠다

## 한계

- 줄 번호는 6000.6.11f1의 17.6.0 사본 기준이다. 분석하는 6000.6.8f1 사본과 패키지 버전은 같지만, 파일을 직접 비교하지는 않았다(6.8 PackageCache가 이 PC에 없다)
- 실험 기능(`URP_SCREEN_SPACE_REFLECTION`, `SURFACE_CACHE`, `MODERN_SSAO`)은 C# 스크립팅 define이 있어야 존재한다. 기본 프로젝트에는 없다
- 런타임 조건을 Unity에서 실제 프레임으로 확인하지는 않았다(소스 읽기만). 6단계에서 Frame Debugger·키워드 덤프로 대조할 수 있다
