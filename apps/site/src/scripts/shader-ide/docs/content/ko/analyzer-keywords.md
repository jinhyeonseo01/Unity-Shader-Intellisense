---
title: 분석기와 키워드
summary: 셰이더와 Pass, 렌더링 환경, 머티리얼 프리셋과 키워드, 흐려지는 코드
section: analysis
order: 10
updated: 2026-12-27
aliases: [intellisense-analyzer-host-pass, intellisense-direct-links-and-macros, intellisense-detailed-settings]
---

Unity 셰이더는 같은 소스가 키워드 조합마다 다르게 컴파일됩니다. `#pragma multi_compile _ _MAIN_LIGHT_SHADOWS_CASCADE`처럼 선언된 키워드가 켜졌는지에 따라 `#if` 구간이 들어가거나 빠집니다. IDE는 지금 고른 키워드로 `#if`를 계산해 **컴파일되지 않는 구간을 흐리게** 보이고, 정의 이동과 호버도 켜진 쪽을 기준으로 합니다.

워크스페이스에서 커서가 비활성 줄에 있으면 호버·자동 완성·시그니처 도움말·정의 이동은 그 줄을 켤 수 있는 임시 키워드 조합을 사용합니다. 호버에는 추가한 키워드 앞에 `+`가 붙습니다. 비활성 흐리기는 분석기에서 선택한 프로필을 따릅니다.

워크스페이스에서 `#` 또는 `#pragma` 뒤에 자동 완성을 열면 지시문 이름이 나옵니다. `#if` 조건에서는 해당 Pass의 선언 키워드와 주입 define을 제안합니다.

[![현재 키워드로 컴파일되지 않는 #if 구간이 흐리게 보인다](/images/ide-help/inactive-code.webp)](/images/ide-help/inactive-code.webp)

이 키워드 설정을 고르는 곳이 **분석기**입니다.

## 분석기 열기

- 왼쪽 세로 막대의 **분석기** 버튼(돋보기 모양). 사이드 칸에 열리고, 다시 누르면 접힙니다. 좁은 화면에서는 이 버튼이 편집기 도구 막대 왼쪽 끝에 있고, 분석기가 편집기 위에 서랍처럼 열립니다.
- 패널 맨 위에 요약이 있고, 그 아래에 **셰이더와 Pass**, **렌더링 환경**, **키워드** 세 구역이 있습니다. 구역 제목 옆 ⓘ를 누르면 이 문서가 열립니다.

[![분석기 패널](/images/ide-help/analyzer.webp)](/images/ide-help/analyzer.webp)

## 요약

맨 위 상자는 지금 이 파일을 무엇으로 분석하는지 보여 줍니다.

- 셰이더와 Pass. 예: `Lit.shader › ForwardLit (UniversalForward)`.
- 렌더링 환경이 Forward 패스에서 켠 키워드 수와, 그중 직접 바꾼 키워드 수. 두 번째 수에 마우스를 올리면 어떤 키워드인지 보입니다. **되돌리기**를 누르면 환경 값으로 돌아갑니다.
- **비활성 코드 흐리게 표시** 스위치. [설정](?doc=display-settings)의 같은 설정이라, 키워드를 바꾸면서 바로 켜고 끌 수 있습니다.

## 셰이더와 Pass

`.hlsl` 헤더는 혼자서는 키워드가 무엇인지 모릅니다. 그 헤더를 include하는 셰이더의 Pass가 키워드를 선언하기 때문입니다.

- **셰이더**: 이 헤더를 쓰는 셰이더. 처음에는 색인이 이 헤더를 분석하는 셰이더입니다. 예를 들어 `LitForwardPass.hlsl`은 `Lit.shader`.
- **Pass**: 그 셰이더에서 이 파일을 include하는 Pass들이 이름과 LightMode 태그로 나옵니다. **자동**은 색인이 쓰는 Pass로, Forward Pass가 먼저이고 없으면 파일 수가 가장 적은 Pass입니다(`자동: ForwardLit (UniversalForward)`). 다른 Pass를 고르면 그 Pass에서 분석합니다.
- `.shader` 파일은 자기 Pass가 있으므로 셰이더는 그 파일 자신입니다. 모든 Pass에서 분석하며, 각 Pass의 프로그램은 그 Pass가 컴파일하는 대로 보입니다. `HLSLINCLUDE`처럼 여러 Pass가 함께 쓰는 코드는 Pass마다 다르게 컴파일될 수 있어, **Pass**에서 어느 Pass 기준으로 볼지 고릅니다. 흐림, 기호 색, 마우스 오버, 정의로 이동이 모두 그 Pass를 따릅니다. **자동**은 Forward Pass(없으면 첫 Pass)입니다.
- `.compute` 파일에는 Pass 대신 커널이 있습니다. Unity는 `#pragma kernel`에서 커널 이름 뒤에 적은 매크로로 커널마다 따로 컴파일합니다. 그래서 **Pass**에 커널이 나오고, 어느 커널 기준으로 볼지 고릅니다. **자동**은 첫 커널입니다.
- 어떤 셰이더 Pass도 include하지 않는 헤더와 워크스페이스 파일은 혼자 분석됩니다.

## 렌더링 환경

Unity의 URP Asset 인스펙터처럼 설정을 고르는 곳입니다. 고른 설정이 켜는 URP 키워드와 플랫폼 define으로 분석합니다.

- **플랫폼**: 빌드 대상 그래픽 API(D3D11, Vulkan Android, Metal iOS 등). 플랫폼마다 Unity가 넣는 define(`SHADER_API_*`, `UNITY_NO_DXT5nm` 등)이 바뀝니다. 직접 측정하지 못한 플랫폼은 **추론** 표시가 붙습니다. 기본은 D3D12입니다. 이 소스의 Unity 버전에서 Windows 에디터가 새 프로젝트를 그리는 API입니다.
- **환경 프리셋**: URP 템플릿의 **PC Forward+**(PC_RPAsset), 같은 Asset의 렌더링 경로만 바꾼 **PC Forward**·**PC Deferred**·**PC Deferred+**, **Mobile Forward**(Mobile_RPAsset), URP 키워드를 모두 끄는 **끔**. 아래 그룹의 값을 하나라도 바꾸면 **사용자 지정**이 됩니다. 장면 가정, 플랫폼, Player 설정은 그대로 둡니다.
- 아래 설정은 Unity에서 정해지는 곳에 따라 묶여 있습니다. **품질 레벨**은 품질 레벨마다 달라지는 설정입니다. **URP Asset**(광원, 그림자, 프로브, MSAA), **Renderer**(렌더링 경로), **Renderer Features**(SSAO, 데칼, 화면 공간 반사 등), **Quality**가 있습니다. **프로젝트 전체**는 품질 레벨과 상관없이 값이 하나인 설정입니다. **Graphics**(노출, 광원 감쇠, 반사 프로브 회전)와 **Player**(색 공간, 노멀맵 인코딩)가 있으며, Player 설정은 키워드가 아니라 Unity가 넣는 define을 바꿉니다. **장면과 카메라 (가정)**은 설정만으로는 정해지지 않는 것들입니다. 주광이 그림자를 드리우는지, 쿠키가 달린 광원이 있는지, Mixed 광원의 조명 모드, 포그 등.
- 묶음 안의 항목은 접힌 채로 시작하고, 접힌 제목에 주요 값이 요약됩니다. 맨 위의 **설정 찾기**에 입력하면 이름이 맞는 설정만 남습니다.

GBuffer·DepthNormals 같은 다른 패스는 그 패스에 맞는 키워드로 따로 분석합니다(예: Deferred는 GBuffer 패스에서만 `_RENDER_PASS_ENABLED`).

## 머티리얼 프리셋

**키워드** 맨 위의 **머티리얼 프리셋**은 재질과 오브젝트가 켜는 키워드를 고릅니다. 렌더링 환경은 건드리지 않으므로 어떤 프리셋이든 어떤 환경 프리셋과도 함께 쓸 수 있습니다.

| 프리셋 | 대상 Pass | 내용 |
|---|---|---|
| 없음 | — | 재질 키워드를 하나도 켜지 않습니다 |
| Lit | Lit ForwardLit | GPU 인스턴싱, 노멀·메탈릭·AO·이미션 맵 |
| ComplexLit | ComplexLit ForwardLit | Lit에 clear coat(`_CLEARCOAT`) |
| Terrain Lit | TerrainLit ForwardLit | 라이트맵, 노멀·마스크 맵, 높이 블렌드, 픽셀 단위 terrain 노멀 |
| Lit + Lightmaps | Lit ForwardLit | 라이트맵을 쓰는 오브젝트의 Lit(`LIGHTMAP_ON`, 방향 라이트맵). Shadowmask는 장면 가정의 **Mixed 광원의 조명 모드**에서 고릅니다 |
| Lit + DOTS Instancing | Lit ForwardLit | GPU 인스턴싱 대신 DOTS 인스턴싱(Entities Graphics) |
| Lit + Motion Vectors | Lit MotionVectors | GPU 인스턴싱, LOD cross-fade, precomputed velocity |
| Lit + XR Single Pass | Lit ForwardLit | Lit에 XR Single Pass Instanced(`STEREO_INSTANCING_ON`) |
| Unlit | Unlit Unlit | GPU 인스턴싱 |
| SimpleLit | SimpleLit ForwardLit | GPU 인스턴싱, 노멀·스페큘러·이미션 맵 |
| BakedLit | BakedLit BakedLit | GPU 인스턴싱, 노멀 맵, 라이트맵(`LIGHTMAP_ON`, 방향 라이트맵) |
| Particles Unlit | ParticlesUnlit ForwardLit | 반투명 표면, 소프트 파티클 |
| Particles Lit | ParticlesLit ForwardLit | 반투명 표면, 노멀 맵, 소프트 파티클 |
| SpeedTree8 | SpeedTree8 ForwardLit | GPU 인스턴싱, 가장 높은 바람 품질, 노멀 맵, 색조 변화 |

그 밖의 구성은 환경 프리셋과 설정으로 만듭니다. Deferred·Deferred+는 환경 프리셋, 데칼은 **Renderer Features**, 반사 프로브 회전은 **Graphics**, Adaptive Probe Volumes는 **URP Asset**, 쿠키가 달린 광원은 장면 가정에 있습니다.

프리셋을 고른 뒤 키워드를 바꾸면 프리셋 이름이 **사용자 지정**으로 바뀝니다.

## 키워드

[![키워드 목록](/images/ide-help/keywords.webp)](/images/ide-help/keywords.webp)

머티리얼 프리셋 아래에서 키워드를 하나씩 켜고 끕니다. 행을 누르면 켜지고 꺼지며, 행에 마우스를 올리면 선언 위치나 설명이 보입니다.

- 검색 상자는 이름으로 키워드를 찾고, 일치하는 키워드가 있는 그룹을 펼칩니다.
- 그룹 제목을 누르면 접히고 펼쳐집니다. 옆의 숫자는 항목 수입니다. **이 셰이더의 키워드**만 펼쳐진 채로 시작합니다.
- **이 셰이더의 키워드**는 `#pragma` 줄(키워드 그룹)마다 한 행입니다. 키워드가 하나인 그룹(`multi_compile _ _FOG`)은 스위치, 여러 개인 그룹은 하나를 고르는 목록입니다(**끔**은 그룹 전체를 끕니다). 렌더링 환경이 정하는 키워드에는 이유가 보입니다. **켜짐** 옆에는 켠 설정이, **꺼짐** 옆에는 하나만 바꾸면 켜지는 설정이 있습니다.
- 렌더링 환경이 정한 키워드를 직접 켜거나 끄면 그 행에 **변경됨** 표시와 어느 쪽으로 바꿨는지 알려 주는 줄이 붙습니다. 요약이 이런 변경을 세고, **되돌리기**로 취소합니다.

| 섹션 | 담긴 것 |
|---|---|
| 이 셰이더의 키워드 | 지금 파일을 분석하는 Pass가 `#pragma`로 선언한 키워드 전부. 아래 섹션에도 있는 키워드는 어느 섹션인지 함께 적습니다 |
| URP Asset / Renderer | 주광·추가광, 그림자와 소프트 섀도, 라이트 레이어와 쿠키, 렌더링 경로(cluster light loop, native render pass, G-buffer 노멀), 렌더링 레이어, LOD 크로스페이드, 알파 출력, 광원 감쇠, 노출 |
| GI / 프로브 | 프로브 볼륨, SH 평가, 반사 프로브 블렌딩·박스 투영·아틀라스, 라이트맵 바이큐빅 샘플링, 섀도마스크와 subtractive 혼합 |
| Renderer Feature | Renderer Feature가 켜는 키워드: 화면 공간 앰비언트 오클루전과 조도, 화면 공간 그림자, DBuffer 데칼, 화면 공간 반사, 볼륨 포그 |
| 오브젝트 / 엔진 상태 | 엔진이 그리기마다 정하는 키워드: 오브젝트의 라이트맵, 인스턴싱, 포그 모드, XR 스테레오, 점광원 그림자 Pass, 디버그 보기 |
| 머티리얼 | 머티리얼 인스펙터가 정하는 키워드(Lit, SimpleLit, ComplexLit, Terrain, Particles). `_NORMALMAP`, `_EMISSION` 등 |
| Shader Graph | Shader Graph가 생성하는 셰이더에 넣는 define: `SHADERGRAPH_PREVIEW`(그래프 편집기의 모든 미리보기)와 `SHADERGRAPH_PREVIEW_MAIN`(메인 미리보기). Custom Function 파일을 미리보기가 컴파일하는 그대로 읽을 때 켭니다. Unity 설정처럼 선언이 없어도 정의됩니다 |
| Unity Player 설정 | 키워드가 아니라 Unity가 Player 설정에서 정하는 define(색 공간, 라이트맵·노멀맵 인코딩, 셰이더 정밀도, 가상 텍스처링, Vulkan pre-transform). 켜면 선언이 없어도 1로 정의됩니다 |
| 포스트 프로세싱 | 포스트 프로세싱, 최종 블릿, HDR 출력, 업스케일, 렌즈 플레어 Pass의 키워드 |
| 2D / Nature / 유틸리티 | 2D 라이트와 스프라이트, SpeedTree, 디퍼드 라이팅, SSAO, 화면 공간 반사, 복사·블릿 Pass의 키워드 |
| 직접 추가한 키워드 | 목록에 없는 이름을 직접 추가한 것(**추가**). 이 브라우저에 저장됩니다 |

> 한 그룹(`multi_compile _ A B C`)의 키워드는 한 번에 하나만 켜집니다. **이 셰이더의 키워드**는 이 규칙을 지킵니다. 다른 그룹에서 같은 그룹의 키워드를 여러 개 켜면 Unity가 컴파일하지 않는 조합이 됩니다.

## 저장과 되돌리기

- 렌더링 환경, 키워드, 직접 추가한 키워드는 이 브라우저에 저장됩니다.
- 패널 맨 아래의 **설정 내보내기**와 **설정 가져오기**는 키워드 조합과 렌더링 환경(플랫폼, 설정, 장면 가정, 바꾼 키워드)을 파일로 저장하고 다시 불러옵니다. 환경이 없는 예전 파일을 가져오면 현재 환경을 그대로 두고, 환경과 다른 키워드는 바꾼 키워드로 남습니다.
- **셰이더와 Pass 초기화**: 현재 파일의 셰이더와 Pass를 자동으로 되돌립니다.
- 요약의 **되돌리기**: 직접 바꾼 키워드만 환경 값으로 되돌립니다.
- [설정](?doc=display-settings)의 **모두 초기화**: 키워드, 프리셋, 렌더링 환경까지 모두 처음으로 되돌립니다.
