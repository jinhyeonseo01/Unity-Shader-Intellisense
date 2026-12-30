---
title: Workspaces
summary: 브라우저 안의 가상 Assets 폴더에서 셰이더를 직접 만들고 고치기
section: workspace
order: 10
updated: 2026-12-20
aliases: [workspace-files]
---

**Workspaces**는 브라우저 안에 가상 `Assets/` 폴더를 만들어 셰이더를 직접 써 보는 곳입니다. 패키지 셰이더를 include하면 정의 이동, 호버, 자동완성, 키워드 분석이 Shaders 페이지와 똑같이 동작합니다. 실제 Unity 프로젝트에는 아무 영향이 없습니다.

[![Workspaces에서 셰이더를 편집하는 화면](/images/ide-help/workspaces.webp)](/images/ide-help/workspaces.webp)

## 시작하기

1. 상단 메뉴에서 **Workspaces**를 엽니다.
2. 파일 패널 머리의 **파일 생성**, **폴더 생성** 버튼이나 폴더 우클릭으로 만듭니다. 트리 안에서 이름을 치고 `Enter`, 취소는 `Esc`입니다.
3. 도구 막대의 모드가 **편집**이면 바로 고칠 수 있습니다. **보기**로 바꾸면 읽기 전용이 됩니다.
4. 고친 내용은 입력하는 대로 브라우저에 저장됩니다. `Ctrl(Cmd)+S`는 지금 상태를 바로 저장합니다.

## 워크스페이스 여러 개

`Assets` 줄 오른쪽의 워크스페이스 이름을 누르면 워크스페이스 메뉴가 열립니다. 글자를 치면 위쪽 검색 칸으로 들어가 목록을 거릅니다. 줄마다 파일 수와 마지막으로 고친 때가 나오고 지금 것에 체크가 있으며, 고르면 그 워크스페이스로 바뀝니다.

- **워크스페이스 만들기**: 빈 워크스페이스, 시작 셰이더(URP Unlit)가 든 워크스페이스(바로 열림), ZIP으로 채운 워크스페이스(ZIP 파일 이름을 씀) 중에서 고릅니다.
- **워크스페이스 복제**: 지금 워크스페이스를 "<이름> 사본"으로 복사하고 같은 파일을 엽니다.
- **워크스페이스 이름 변경**, `Assets` 줄에서 `F2`, 또는 그 우클릭 메뉴의 **이름 바꾸기...**: 이름 버튼 자리에서 새 이름을 칩니다. `Enter` 저장, `Esc` 취소.
- **워크스페이스 삭제**: 먼저 묻습니다. 워크스페이스는 하나 이상 남습니다.

비어 있는 워크스페이스는 `Assets` 줄 아래에 **새 셰이더**, **새 템플릿**(템플릿 목록), **ZIP 가져오기…** 버튼을 보여 주고, **워크스페이스로 로컬화**로 패키지 셰이더를 복사해 올 수 있다고 알려 줍니다.

## 파일 템플릿

| 템플릿 | 시작 내용 |
|---|---|
| `.shader` (URP Unlit) | `.shader`의 기본값. URP Unlit.shader 구조를 따른 언릿 셰이더(포워드 Pass의 텍스처, 색, 알파 클립, 포그, 디퍼드 렌더러가 그리는 GBuffer Pass, DepthOnly·DepthNormalsOnly Pass) |
| `.shader` (URP Unlit, 패스 분리) | 같은 셰이더를 URP처럼 나눈 판. `.shader`는 Pass를 선언하고 `<이름>Input.hlsl`, `<이름>ForwardPass.hlsl`, `<이름>GBufferPass.hlsl`을 include |
| `.shader` (URP Lit, PBR) | URP Lit.shader 구조를 따른 PBR 셰이더. 정점 단계를 함께 쓰는 포워드·GBuffer Pass, 노멀 맵, 그림자, 라이트맵, 프로브 GI와 ShadowCaster·DepthOnly·DepthNormals·Meta Pass |
| `.shader` (URP Lit, 패스 분리) | 같은 셰이더를 URP처럼 나눈 판. `<이름>Input.hlsl`, `<이름>PassCommon.hlsl`(함께 쓰는 정점 단계), `<이름>ForwardPass.hlsl`, `<이름>GBufferPass.hlsl` |
| `.shader` (URP Simple Lit, Blinn-Phong) | 노멀 맵, 그림자, 추가 라이트, 라이트맵, 프로브 GI를 받는 forward-only 조명 셰이더와 ShadowCaster·DepthOnly·DepthNormalsOnly·Meta Pass |
| `.shader` (uGUI Image / Canvas UI) | Mask 스텐실, `UNITY_UI_CLIP_RECT`, `UNITY_UI_ALPHACLIP`을 처리하는 UI 셰이더 |
| `.shader` (URP Fullscreen Blit / PostFX) | Core `Blit.hlsl`(`Vert`, `_BlitTexture`)을 쓰는 풀스크린 효과 |
| `.shader` (URP Particles Unlit) | 정점 색, 블렌드 모드, 포그, 소프트 파티클을 파일 안에 직접 쓴 파티클 셰이더 |
| `.urtshader` (Unified RT) | Unified Ray Tracing 진입점과 함께 쓰는 HLSL 파일. 분석은 컴퓨트 백엔드를 사용합니다. |
| `.hlsl` (URP helper include) | `Core.hlsl`·`Lighting.hlsl`을 쓰는 주광 도우미 |
| `.hlsl` (Shader Graph Custom Function) | Shader Graph File 모드 사용자 함수(`_float`·`_half`) |
| `.hlsli` / `.cginc` | include guard를 갖춘 공용 도우미 |
| `.compute` (RWTexture kernel) | `CSMain` 커널 예제 |
| `.txt` | 빈 파일 |

저장할 수 있는 확장자는 `.shader`, `.urtshader`, `.hlsl`, `.hlsli`, `.cginc`, `.compute`, `.txt`이고, 이 중 하나가 없는 이름에는 `.hlsl`이 붙습니다. **새 파일**은 친 확장자의 기본 템플릿으로 시작합니다. 우클릭 메뉴의 **템플릿으로 새로 만들기**는 위 템플릿 중 하나로 시작하며, 템플릿의 파일 이름이 바로 고칠 수 있게 골라져 있습니다.

패스 분리 템플릿은 파일을 한꺼번에 나란히 만듭니다. 이름이 겹치면 묶음의 모든 파일이 같은 번호를 받고(`CustomLit_1.shader`, `CustomLit_1Input.hlsl`, …) include도 그 이름을 따릅니다.

## 파일 트리 다루기

파일 패널에 포커스가 있을 때:

- `↑`/`↓` 줄 이동, `→` 폴더 열기, `←` 접기 또는 상위 폴더로(Shaders 파일 패널과 같은 키)
- `F2` 그 자리에서 이름 바꾸기(확장자 앞부분이 선택됨)
- `Delete`/`Backspace` 선택한 것 삭제. 하나면 바로 지우고 도구 막대에 **실행 취소**가 몇 초 뜹니다. 여러 개면 먼저 묻습니다.
- `Ctrl(Cmd)+Z` 트리에서 마지막으로 한 이동·이름 바꾸기·삭제를 되돌립니다(편집기의 실행 취소는 따로).
- `Ctrl(Cmd)+C` / `X` / `V` 복사·잘라내기·붙여넣기, `Ctrl(Cmd)+D` 복제
- `Ctrl(Cmd)+Shift+C` 상대 경로 복사(`Assets` 기준, 예: `Shaders/Toon.hlsl`)
- `Ctrl(Cmd)`·`Shift`로 여러 개를 고를 수 있습니다. 삭제와 끌기는 고른 것 전부에, 나머지 명령은 마지막으로 고른 항목에 적용됩니다.
- 우클릭 메뉴: 열기·그래프에서 보기(이 파일을 루트로 한 Graph)·새 파일·템플릿으로 새로 만들기·새 폴더·잘라내기·복사·붙여넣기·복제·상대 경로 복사·이름 바꾸기·삭제·모두 접기/펼치기

끌어 놓기:

- 폴더 위에 놓으면 옮깁니다. 고른 것이 한꺼번에 움직입니다. `Ctrl`(Mac은 `Option`)을 누르고 놓으면 복사합니다.
- 닫힌 폴더 위에 잠시 머물면 열리고, 트리 위아래 끝 가까이에서는 스크롤됩니다.
- 그 자리에 같은 이름이 있으면 **바꾸기**와 **모두 유지**(번호 붙은 이름) 중에서 고릅니다.
- 컴퓨터에서 끌어 온 파일과 폴더는 그 폴더로 가져오고, ZIP은 풀어서 가져옵니다. 지원하지 않는 파일은 건너뜁니다.
- 트리의 파일을 편집기나 탭 줄에 놓으면 엽니다.

`Assets` 루트는 옮기거나 지울 수 없습니다. 루트의 이름을 바꾸면 워크스페이스 이름이 바뀝니다.

## 패키지 파일 고쳐 보기 — 워크스페이스로 로컬화

Shaders 페이지의 파일은 읽기 전용입니다. 탭이나 파일 목록에서 우클릭 → **워크스페이스로 로컬화**를 누르면 `Assets/Localized/...` 아래로 복사되고 Workspaces로 이동합니다. 예: `Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader` → `Assets/Localized/com.unity.render-pipelines.universal/Shaders/Lit.shader`. 원본은 그대로 두고 사본에서 실험합니다.

## include 경로

- 패키지 파일은 Unity와 같은 경로로 include합니다: `#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"`.
- 워크스페이스 파일끼리는 상대 경로(`#include "ToonLighting.hlsl"`, `"../Common.hlsl"`)나 `Assets/...` 경로를 씁니다. 트리에서 **상대 경로 복사**로 정확한 경로를 얻을 수 있습니다.

## 문제 표시와 빠른 수정

편집하는 동안 편집기가 파일의 문제에 밑줄을 긋습니다. 빨간색은 Unity 컴파일러가 거부하는 코드(모르는 타입, 성분 수가 맞지 않는 생성자, 맞는 오버로드가 없는 호출, 타입에 없는 스위즐, 구조체에 없는 멤버, 함수가 없는 `#pragma vertex`, 값을 돌려주지 않는 함수, 문법 오류, 두 번 선언한 이름, 시맨틱이 없는 진입 함수), 노란색은 경고(include한 파일들이 선언하지 않은 이름, 성분이 말없이 줄어드는 벡터, 한 번도 쓰지 않는 지역 변수)입니다. `.shader`에서는 `Properties`의 이름을 그 값을 받는 HLSL 변수와 대조합니다. 변수가 없는 속성, 값을 받을 수 없는 타입이나 어느 Pass도 선언하지 않은 키워드의 토글 등입니다. 파란색은 SRP Batcher로 그릴 수 없게 할 뿐인 문제입니다. 밑줄에 마우스를 올리면 내용이 보입니다. 고칠 방법이 있는 것은 호버의 **Quick Fix…**나 줄 앞의 전구로 고칩니다. `Vector3`, `Mathf.Lerp`, `new float3(...)` 같은 C# 습관과 `vec3`, `mix` 같은 GLSL 이름은 HLSL 표기로 바뀝니다. 철자가 틀린 이름과 ShaderLab 단어는 가장 가까운 것으로 바꾸고, 쓰지 않는 지역 변수는 지웁니다.

## ZIP 내보내기와 불러오기

- **ZIP 내보내기**(탐색기 **⋯** 메뉴): 워크스페이스 전체를 ZIP으로 내려받습니다. ZIP 안의 경로에서는 `Assets/`가 빠집니다.
- **ZIP 불러오기**(탐색기 **⋯** 메뉴): ZIP을 고른 뒤 가져올 확장자를 고릅니다. 같은 경로의 파일은 덮어씁니다.

## 링크와 임베드로 공유하기

Workspaces에서 **링크 복사**와 **임베드 복사**는 워크스페이스 파일을 압축해 주소에 넣습니다. 받는 사람은 같은 파일을 그대로 엽니다. 임베드는 기본으로 읽기 전용이고, 주소에 `embedMode=editable`을 붙이면 Workspaces 임베드에서만 편집할 수 있습니다. 워크스페이스가 크면 주소가 길어져 메신저 등에서 잘릴 수 있으니, 그럴 때는 ZIP으로 주고받으세요.
