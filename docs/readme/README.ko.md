# Shader IntelliSense for Unity

<img src="../../apps/vscode/images/banner.webp" alt="Shader IntelliSense for Unity: Visual Studio Code에서 쓰는 ShaderLab, HLSL, Cg" width="100%" />

[English](../../README.md) · **한국어** · [日本語](README.ja.md) · [简体中文](README.zh-CN.md)

[ShaderlabVSCode](https://assetstore.unity.com/packages/tools/utilities/shaderlabvscode-94653)의 편리함을 다음 세대로 끌어올리고, [Rider](https://www.jetbrains.com/help/rider/Enabling-shader-keywords.html)의 셰이더 전처리를 한 단계 더 밀어붙여 하나의 확장에 담았습니다. 그것도 무료, 오픈 소스로.

**셰이더의 진짜 코드는 전처리가 끝난 뒤에 드러납니다.** Shader IntelliSense for Unity는 `#include`, `#if`, 매크로를 Unity가 컴파일하는 그대로 풀어냅니다. 키워드를 켜면 살아나는 코드가 바로 밝아지고, 매크로는 마우스만 올려도 실제로 무엇이 되는지 보이고, Pass 전체의 전처리 결과는 원문 옆에 줄 단위로 이어집니다.

내 프로젝트의 Unity 버전, 패키지, URP 에셋, 머티리얼까지 파악해 Pass 하나, 키워드 하나의 차이도 놓치지 않습니다. 오류는 Unity의 두 컴파일러, FXC와 DXC가 받는 것을 기준으로 알려 줍니다.

<img src="https://github.com/user-attachments/assets/ca006807-5fb1-498b-bf7d-532f5ae7ce10" alt="VS Code에서 둘러보기: include 그래프, 꺼진 줄이 흐려진 셰이더 코드, 셰이더 패널" width="100%" />

[웹 버전](https://uslearn.clerindev.com/ko/) · [토론](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/discussions) · [버그 신고](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml)

## 퀵 스타트

### 1. 확장 설치

**[Visual Studio Code Marketplace에서 설치 →](https://marketplace.visualstudio.com/items?itemName=clerin.shader-intellisense-for-unity)**

터미널에서는 `code --install-extension clerin.shader-intellisense-for-unity`.

VSCodium, Cursor 같은 다른 빌드에는 [Open VSX](https://open-vsx.org/extension/clerin/shader-intellisense-for-unity)에 올라가 있으니 확장 화면에서 검색해 설치합니다. 파일로 설치하려면 [최신 릴리스](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/releases/latest)의 `.vsix` 파일을 받아 명령 팔레트(`Ctrl+Shift+P`)에서 **확장: VSIX에서 설치...** 명령으로 설치합니다.

### 2. Unity 프로젝트 열기

VS Code에서 **파일 > 폴더 열기**로 `Assets/`와 `Packages/`가 있는 폴더를 엽니다. 따로 설정할 것은 없습니다. 상태 표시줄에 **셰이더 색인 완료**가 나오면 셰이더를 열어 바로 쓰면 됩니다.

### 3. Unity 패키지 설치 (선택)

실행 중인 Unity 에디터를 연결합니다. Unity에서 셰이더를 더블클릭하면 VS Code로 열리고, 선택한 머티리얼과 Unity 컴파일러의 오류가 VS Code에 나옵니다. 나머지 기능은 이 패키지가 없어도 모두 됩니다.

1. Unity에서 **Window > Package Manager**를 열고 **+ > Install package from git URL**을 고릅니다.
2. 아래 URL을 붙여 넣고 설치합니다.

   ```text
   https://github.com/jinhyeonseo01/Unity-Shader-Intellisense.git?path=/unity-bridge
   ```

## 요구 사항

- VS Code 1.106 이상
- Unity 6000.7 이상. Unity 패키지도 같습니다. 더 오래된 프로젝트도 열리지만 Unity 6000.7로 분석합니다

## 기능

> [!TIP]
> 아래 그림은 **셰이더** 패널을 오른쪽에 둔 모습입니다. 보조 사이드바(`Ctrl+Alt+B`)를 열고 **Unity Shader** 탭을 고르면 패널이 그곳에 보입니다. 보조 사이드바를 닫으면 왼쪽으로 돌아옵니다.

### 자동 완성

URP, Core, 내 헤더의 모든 함수·매크로·타입을 제안합니다. 아직 include하지 않은 것도 나오고, 고르면 필요한 `#include`를 넣습니다. 멤버와 스위즐, 시맨틱, `#pragma` 지시문, ShaderLab 명령, C# 문자열의 속성·키워드 이름도 완성합니다.

<img src="../../apps/vscode/images/completion.webp" alt="SampleSceneDepth를 완성하면서 DeclareDepthTexture.hlsl을 넣는다고 알려 주는 목록" width="100%" />

### 호버 미리보기

이름에 마우스를 올리면 시그니처, 설명, 선언한 곳이 나옵니다. 매크로라면 이 Pass에서 실제로 무엇이 되는지도 보입니다.

<img src="../../apps/vscode/images/macro.webp" alt="SAMPLE_TEXTURE2D의 호버: 설명과 실제로 되는 SampleBias 호출" width="100%" />

### 키워드 미리보기

패널에서, `#pragma` 줄 끝에서, 또는 그 키워드가 여는 `#if`에서 바로 켭니다. 흐린 코드, 호버, 완성, 오류가 모두 따라 바뀝니다. 키워드는 URP 에셋, 품질 레벨, 머티리얼의 상태에서 시작하고, 미리보기는 프로젝트를 바꾸지 않습니다.

<img src="../../apps/vscode/images/keywords.webp" alt="#pragma 줄 끝에 보이는 키워드 상태와, 꺼진 #if 갈래를 켜는 버튼" width="100%" />

### 전처리 결과

모든 `#include`, `#if`, 매크로를 풀어 컴파일러가 읽는 Pass 전체를 원문 옆에 엽니다. 원문과 줄 단위로 이어지고, 두 Pass나 두 키워드 조합을 비교할 수 있습니다.

<img src="../../apps/vscode/images/preprocessed.webp" alt="왼쪽은 Crystal.shader, 오른쪽은 전처리된 ForwardLit Pass" width="100%" />

### 변형(Variants) 검사

화면에 보이지 않는 오류를 찾습니다. 저장하면 내 머티리얼의 키워드 조합과 키워드를 하나씩 바꾼 표본을 검사하고, 그중 하나에서만 나는 오류를 그 조합과 함께 알려 줍니다. 변형 보고서에는 검사한 조합과 Pass마다 컴파일되는 변형 수가 나옵니다.

<img src="../../apps/vscode/images/variants.webp" alt="변형 보고서: _ADDITIONAL_LIGHTS를 켜면 선언되지 않은 함수가 있다" width="100%" />

### 오류 검사

Unity를 기다리지 않고 입력하는 동안 오류를 봅니다. 기준은 Unity의 두 컴파일러, FXC와 DXC가 거절하는지입니다. 둘 중 하나라도 받는 코드는 오류로 표시하지 않습니다.

- **이름과 타입**: 모르는 이름, 받는 오버로드가 없는 호출, 맞지 않는 값, 조용히 잘리는 벡터, 읽기 전용에 쓰기
- **선언**: 두 번 선언하거나 스코프 밖에서 쓴 이름, 서로 맞지 않는 레지스터·수식어·원소 타입
- **셰이더 단계**: 정점 함수의 `clip`, `SV_Target9`, 빠진 시맨틱, 실행되는 코드의 범위 밖 인덱스, 지오메트리·헐·도메인 함수의 선언
- **Unity**: HLSL 변수와 맞지 않거나 변수가 없는 프로퍼티

많은 것이 빠른 수정으로 고쳐집니다. 이름의 오타, 쓰지 않는 변수, `Vector3`나 `Mathf.Lerp` 같은 C# 습관, `mix`·`vec3`·`fixed4` 같은 GLSL과 예전 Cg의 이름, 프로퍼티에 빠진 변수 선언입니다.

<img src="../../apps/vscode/images/diagnostics.webp" alt="Mathf.Lerp는 C#이고 HLSL은 lerp라고 알려 주는 진단과 빠른 수정" width="100%" />

### 컴퓨트와 레이 트레이싱

`.compute`, `.raytrace`, `.urtshader` 파일은 Unity가 넣는 매크로와 함께 파일 전체를 한 프로그램으로 분석합니다. 커널은 Pass처럼 패널에서 고르고, 커널마다 자기 `#pragma kernel` 줄의 매크로로 읽습니다. `[numthreads]`, 페이로드, 시맨틱, 그 단계에 없는 함수도 검사합니다.

### 서식 정리

**문서 서식**과 **선택 영역 서식**으로 들여쓰기, 연산자 둘레의 공백, 줄 끝, 이어진 빈 줄을 정리합니다. 줄 맞춤, 중괄호, 매크로는 적은 그대로 둡니다. 이어진 빈 줄을 몇 줄까지 남길지는 설정으로 정합니다. 전처리 결과도 정리된 모습으로 열립니다.

### 코드 탐색

정의 이동, 참조 찾기, 이름 바꾸기, 호출 계층이 매크로를 지나 URP와 Core 안까지 이어집니다. `UsePass`, `Fallback`, C# 문자열의 셰이더·속성·키워드 이름에서도 셰이더로 이동합니다. 키워드 이름을 바꾸면 바뀔 곳을 먼저 보여 주고 머티리얼과 C# 문자열도 함께 바꿉니다. 텍스처 이름을 바꾸면 그 샘플러와 `_ST`, `_TexelSize`, `_HDR` 변수도 함께 바뀝니다.

### Include 그래프

헤더가 왜 들어오는지 Pass 하나나 프로젝트 전체에서 봅니다.

<img src="../../apps/vscode/images/graph.webp" alt="RealtimeLights.hlsl 둘레의 include 그래프" width="100%" />

### 심볼 탐색기

프로젝트와 패키지의 이름과 설명을 검색하고 정의, 오버로드, 참조를 모두 봅니다.

<img src="../../apps/vscode/images/symbols.webp" alt="심볼 탐색기에서 본 GetMainLight의 정의 13개" width="100%" />

### 셰이더 템플릿

그대로 컴파일되는 파일 18가지에서 시작합니다. URP, Cg로 쓴 빌트인 파이프라인, 레이 트레이싱, 컴퓨트와 include 파일이 있습니다.

<img src="../../apps/vscode/images/new-shader.webp" alt="새 셰이더: 빌트인 파이프라인, 레이 트레이싱, 컴퓨트 템플릿" width="100%" />

### 대시보드

프로젝트 상태, 주제별로 고른 Unity의 주요 셰이더, 그래프, 심볼, 설정이 한 탭에 있습니다. 사이드바 맨 위의 **대시보드** 칸에서 전체나 원하는 화면을 바로 엽니다.

<img src="../../apps/vscode/images/dashboard.webp" alt="프로젝트의 대시보드" width="100%" />

### Unity 연결

위의 기능은 모두 Unity가 꺼져 있어도 됩니다. 선택으로 넣는 에디터 전용 패키지는 실행 중인 에디터만 아는 것을 더합니다. 선택한 머티리얼, 아직 저장하지 않은 설정, Unity 셰이더 컴파일러의 오류입니다. 설치 방법은 [퀵 스타트](#퀵-스타트)에 있습니다.

### AI 도구

Claude Code, Codex, Cursor 같은 AI 도구가 셰이더를 쓰면서 같은 분석기에 물어볼 수 있습니다. 기억이 아니라 지금 프로젝트에 맞는 답을 받습니다.

- 설치된 URP 버전에서 그 이름의 시그니처와 `#include`
- 모든 Pass와 커널의 문제, 다른 키워드에서만 나는 문제까지
- 프로퍼티와 키워드가 셰이더, C#, 머티리얼에서 쓰인 곳
- 새 셰이더의 템플릿, 그리고 Unity 패키지를 넣고 Unity를 켜 두었을 때 컴파일러의 결과

Claude Code에서는 이렇게 설치합니다.

```text
/plugin marketplace add https://uslearn.clerindev.com/plugin/marketplace.json
/plugin install shader-intellisense@clerin
```

설치하면 셰이더를 고칠 때마다, 그리고 작업을 끝내기 전에 바뀐 셰이더를 모두 검사합니다.

다른 도구에는 MCP 서버로 등록합니다: [설정 방법](../../apps/cli/plugin/README.md).

Node.js 22 이상이 필요하고, VS Code 확장이 없어도 됩니다. 셰이더가 컴파일되는지는 여전히 Unity가 정합니다.

## 다른 도구와 비교

| | 이 확장 | [Omni Shader Tools](https://marketplace.visualstudio.com/items?itemName=amlovey.amlovey-omnishader-vsc) | [Unity Shader](https://marketplace.visualstudio.com/items?itemName=ashiqi.UnityShader) | [ShaderLabFormatter](https://marketplace.visualstudio.com/items?itemName=LiteFeel.shaderlabformatter) | [JetBrains Rider](https://www.jetbrains.com/help/rider/Enabling-shader-keywords.html) |
|---|:---:|:---:|:---:|:---:|:---:|
| 자동완성과 호버 | ✅ | ✅ (전체 완성은 유료) | ✅ | — | ✅ |
| 정의로 이동 | ✅ | 유료 | ✅ | — | ✅ |
| 참조 찾기 | ✅ | 유료 | ✅ | — | ✅ |
| 이름 바꾸기 | ✅ | 유료 | ✅ | — | ✅ |
| 오류와 경고 | ✅ | 유료 | 안 쓰는 이름, 변형 수 | — | ✅ |
| 서식 | ✅ | 유료 | ✅ | ✅ | ✅ |
| 비활성 `#if` 갈래 흐리게 | ✅ | 유료 | — | — | ✅ |
| 키워드 켜고 끄기 | ✅ | 유료 (주석으로 지정) | — | — | ✅ |
| **프로젝트의 URP 설정과 머티리얼에서 키워드 읽기** | ✅ | — | — | — | — |
| **Pass 전체의 전처리 결과** | ✅ | — | — | — | — |
| **다른 키워드 조합에서만 나는 오류 찾기** | ✅ | — | — | — | — |
| **레이 트레이싱 셰이더 (`.raytrace`, `.urtshader`)** | ✅ | — | — | — | — |
| **셰이더 단계에 따른 오류 (정점 함수의 `clip` 등)** | ✅ | — | — | — | — |
| **Unity의 FXC·DXC 컴파일러와 대조한 오류 검사** | ✅ | — | — | — | — |
| **GLSL·Cg·C# 이름을 고치는 빠른 수정** | ✅ | — | — | — | — |
| **프로젝트의 include 그래프** | ✅ | — | — | — | — |
| C# 문자열의 셰이더·프로퍼티·키워드 이름 | ✅ | — | — | — | 일부 |
| 컴퓨트 셰이더 (`.compute`) | ✅ | ✅ | 완성, 구문 강조 | — | ✅ |
| 모바일 성능 힌트 | — | — | ✅ | — | — |
| 셰이더 단계별 디버깅 | — | — | — | — | ✅ (Windows) |
| 가격 | 무료, 오픈소스 | 무료, 추가 기능은 유료 | 무료, 오픈소스 | 무료, 오픈소스 | 유료, 비상업적 용도는 무료 |

2026년 12월 29일과 31일에 각 도구의 공식 문서를 보고 정리했습니다. **유료**는 유료판에만 있는 기능이고, `—`는 문서에 언급이 없는 기능입니다. 틀렸거나 바뀐 것이 있으면 [이슈](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues)로 알려 주세요.

## ShaderlabVSCode나 Rider를 써 봤다면

| 익숙한 기능 | 여기서는 |
|---|---|
| ShaderLab과 HLSL의 완성과 호버 | Pass를 분석한 결과로 답합니다. 오버로드는 인자 타입으로, 멤버는 실제 타입으로 고르고, 이름은 프로젝트가 실제로 쓰는 패키지에서 옵니다 |
| 정의로 이동 | 매크로를 지나서도, `UsePass`·`Fallback`과 C# 문자열의 이름에서도 이동합니다 |
| 헤더를 어느 셰이더로 읽을지 고르기 | 어떤 셰이더의 어떤 Pass든 `.hlsl` 파일의 문맥이 됩니다. 아직 그 파일을 include하지 않은 Pass도 됩니다 |
| 키워드 켜기 | 프로젝트의 URP 설정과 머티리얼에서 시작합니다. 미리보기는 프로젝트를 바꾸지 않고, 저장·공유·초기화할 수 있습니다 |
| 비활성 코드 흐리게 | 건너뛴 갈래마다 어떤 키워드가 켜는지 알려 주고, 그 안에서도 호버·완성·정의 이동이 됩니다 |
| 전처리된 코드 | 매크로 확장은 호버에서, Pass 전체의 결과는 원문과 줄 단위로 이어서 |
| 편집기의 오류 표시 | 타입, 레지스터, 시맨틱, 셰이더 단계에서 되는 것까지 보고, Unity의 컴파일러가 받는 것을 기준으로 합니다 |
| (없던 기능) | 다른 키워드 조합에서만 나는 오류를 그 조합과 함께 알려 줍니다 |

## 웹 버전

**[uslearn.clerindev.com](https://uslearn.clerindev.com/ko/)** 은 같은 엔진을 브라우저에서, Unity 6000.7의 셰이더 소스(URP·Core 17.7.0, 빌트인 CGIncludes)로 돌립니다. 설치도 로그인도 없습니다. Unity 셰이더를 읽고 배울 때, 편집 가능한 작업 공간에서 시험해 볼 때, 코드 한 줄을 누군가에게 보낼 때 쓰세요.

<img src="../../apps/vscode/images/web.webp" alt="웹 버전: LitForwardPass.hlsl의 호버와, 옆의 Pass·렌더링 환경" width="100%" />

| | 🧩 VS Code 확장 | 🌐 웹 버전 |
|---|---|---|
| **쓰임** | 내 프로젝트에서 셰이더를 쓴다 | Unity 셰이더 소스를 읽고 배운다 |
| **Unity 버전** | 프로젝트의 버전, 6000.7부터 | 최신: Unity 6000.7.1f1 |
| **키워드** | 프로젝트에서 읽고, 그 위에서 미리보기 | 직접 고른다: 머티리얼 프리셋, 렌더링 환경 |
| **내 파일** | 내 디스크에 그대로 | 브라우저 안의 작업 공간, 원하면 ZIP으로 |
| **여기에만** | 변형 검사, 전처리 결과, 머티리얼, C# 문자열, Unity 연결 | 코드 위치 링크와 임베드, 휴대폰 화면 |

둘은 이어져 있습니다. 확장 대시보드의 **웹 버전**을 누르면 보고 있던 화면(그래프, 심볼, 읽고 있던 Unity 파일)이 사이트에서 열립니다. 내 파일의 이름은 주소에 넣지 않습니다.

<details>
<summary><b>웹 버전의 셰이더 소스</b></summary>

<br />

사이트는 Unity 버전 하나의 소스만 보여 주며, 에디터 내장 패키지에서 수정 없이 가져왔습니다. 새 Unity 버전이 나오면 소스와 색인을 나란히 두지 않고 새 버전으로 바꿉니다.

| 패키지 | 버전 | IDE 안의 경로 |
|---|---|---|
| Universal RP (`com.unity.render-pipelines.universal`) | 17.7.0 | `Packages/com.unity.render-pipelines.universal/…` |
| URP Config (`com.unity.render-pipelines.universal-config`) | 17.7.0 | `Packages/com.unity.render-pipelines.universal-config/…` |
| Core RP (`com.unity.render-pipelines.core`) | 17.7.0 | `Packages/com.unity.render-pipelines.core/…` |
| Built-in CGIncludes (예전 `.cginc`) | Unity 6000.7.1f1 | `<BUILTIN>/…` |

</details>

## 명령과 설정

모든 명령은 명령 팔레트(`Ctrl+Shift+P`)의 **Unity Shader** 아래에 있습니다. macOS에서는 `Ctrl` 대신 `Cmd`를 씁니다.

| 명령 | 하는 일 |
|---|---|
| **대시보드 열기** | 프로젝트의 상태, 그래프, 심볼, 설정 |
| **키워드 미리보기...** (`Ctrl+K K`) | 키워드 켜고 끄기 |
| **미리보기 되돌리기...** (`Ctrl+K Backspace`) | 프로젝트의 상태로 되돌리기 |
| **호스트 Pass 고르기...** | 파일을 분석할 셰이더와 Pass |
| **전처리 결과 보기** | 전처리한 Pass를 원문 옆에 열기 |

<details>
<summary><b>모든 명령</b></summary>

<br />

| 명령 | 하는 일 |
|---|---|
| **대시보드 열기** | 프로젝트의 상태, 그래프, 심볼, 설정 |
| **대시보드 설정** | 대시보드의 설정 화면 |
| **새 셰이더...** | 템플릿으로 새 파일 만들기 |
| **호스트 Pass 고르기...** | 파일을 분석할 셰이더와 Pass |
| **키워드 미리보기...** (`Ctrl+K K`) | 키워드 켜고 끄기 |
| **플랫폼 미리보기...**, **품질 레벨 미리보기...**, **머티리얼 고르기...** | 그 상태에서 셰이더 보기 |
| **미리보기 되돌리기...** (`Ctrl+K Backspace`) | 프로젝트의 상태로 되돌리기 |
| **키워드를 프리셋으로 저장...**, **저장한 키워드 내보내기...**, **저장한 키워드 가져오기...** | 미리보기를 남기거나 다른 사람에게 주기 |
| **전처리 결과 보기** | 전처리한 Pass를 원문 옆에 열기 |
| **이 줄의 전처리 결과로 이동** | 커서가 있는 줄의 자리에서 열기 |
| **전처리 결과를 Unity와 비교** | 같은 Pass를 Unity가 전처리한 결과와 나란히 보기. Unity 패키지가 필요합니다 |
| **변형(Variants) 보고서 보기** | 검사한 조합과 변형 수. Unity 패키지가 있으면 고른 조합을 Unity에서 컴파일해 볼 수 있습니다 |
| **include 그래프 보기**, **심볼 탐색기 열기**, **심볼 찾기** | 프로젝트와 패키지 둘러보기 |
| **셰이더 파일 찾기** | 프로젝트·패키지·에디터의 셰이더 파일을 이름이나 경로로 찾아 열기 |
| **이전 심볼 검색 다시 열기** | 마지막 검색어로 **심볼 찾기** 열기 |
| **오류와 경고 표시 켜기/끄기** | 이 창에서 확장의 문제를 숨기거나 다시 보기 |
| **비활성 코드 흐리게 표시 켜기/끄기** | 컴파일되지 않는 코드를 흐리게 할지 |
| **셰이더 폴더의 Unity 버전 고르기** | Unity 프로젝트가 아닌 폴더에 쓸 Unity 버전 |
| **Unity 연결** | 선택 사항인 Unity 패키지의 URL과 설치 방법 |
| **색인 다시 시도** | 실패한 프로젝트 색인을 다시 만들기 |
| **분석 상태 보기** | 열린 파일을 어떻게 분석했는지. 버그 신고에 붙일 때 씁니다 |
| **문서 서식**, **선택 영역 서식** | 에디터의 명령이고 우클릭 메뉴에도 있습니다 |

</details>

자주 바꾸는 설정은 대시보드의 **설정** 화면에 있습니다.

<details>
<summary><b>모든 설정</b></summary>

<br />

| 설정 | 하는 일 | 기본값 |
|---|---|---|
| `unityShader.editorPath` | Unity 에디터 설치 폴더 | 자동으로 찾음 |
| `unityShader.platform` | 셰이더를 읽을 그래픽 API와 빌드 대상 | `auto` |
| `unityShader.completion.autoInclude` | 아직 include하지 않은 이름을 제안하고 include를 넣는다 | `true` |
| `unityShader.diagnostics.enabled` | 이 확장의 오류와 경고를 표시한다. 셰이더 패널의 스위치로 잠시 숨길 수 있다 | `true` |
| `unityShader.diagnostics.variants` | 다른 키워드 조합을 검사할 때: `onSave`, `background`, `off` | `onSave` |
| `unityShader.diagnostics.unresolved` | 선언이 없는 이름을 알리는 방식 | `warning` |
| `unityShader.inactiveCode.enabled` | 비활성 코드를 흐리게 | `true` |
| `unityShader.inactiveCode.opacity` | 비활성 코드가 보이는 정도 | `0.5` |
| `unityShader.inactiveCode.background` | 흐리게 하는 대신 배경색으로 표시 | `false` |
| `unityShader.shaderPanel.secondarySideBar` | 보조 사이드바에 탭이 보이는 동안 셰이더 패널을 그곳에 표시 | `true` |
| `unityShader.inlayHints.keywords` | `#pragma` 줄 끝에 지금 켜진 키워드 | `true` |
| `unityShader.inlayHints.inactiveBranches` | 건너뛴 갈래를 켜는 키워드 | `project` |
| `unityShader.inlayHints.endif` | 멀리 떨어진 `#endif`가 닫는 조건 | `true` |
| `unityShader.inlayHints.macroTypes` | `real3` 같은 매크로가 뜻하는 타입 | `false` |
| `unityShader.format.enabled` | **문서 서식**과 **선택 영역 서식**으로 셰이더 파일 정리 | `true` |
| `unityShader.format.generatedCode` | 전처리 결과와 Shader Graph의 코드를 정리해서 보기 | `true` |
| `unityShader.format.maxEmptyLines` | 서식을 정리할 때 이어진 빈 줄을 남길 줄 수(0~2) | `1` |
| `unityShader.csharp.enabled` | C# 문자열의 셰이더·키워드·속성 이름 | `true` |
| `unityShader.unifiedRayTracingBackend` | `.urtshader`를 읽는 방식: `compute` 또는 `hardware` | `compute` |
| `unityShader.standalone.unityVersion` | Unity 프로젝트 밖의 폴더와 파일에 쓸 Unity 버전 | `auto` |
| `unityShader.onlyUnityFiles` | Unity용이 아닌 `.hlsl` 파일을 다른 확장에 맡기기. 다른 HLSL 확장과 함께 쓸 때 켭니다 | `false` |
| `unityShader.index.enabled` | 프로젝트를 백그라운드로 색인 | `true` |
| `unityShader.analysis.cacheLimit` | 남겨 둘 분석의 메모리, 프로젝트마다 MiB | `768` |

</details>

## 문제 해결

무언가 이상하면 다음을 확인해 보세요.

- 대시보드를 엽니다. **홈**에 프로젝트에서 빠진 것(에디터, 패키지, 렌더 파이프라인, 색인)과 고치는 방법이 나옵니다.
- Unity 에디터를 못 찾으면 `unityShader.editorPath`에 설치 폴더를 적습니다.
- URP나 Core의 이름을 모른다고 나오면 Unity로 프로젝트를 한 번 여세요. 그래야 `Library/PackageCache`에 패키지가 생깁니다.
- `.hlsl` 파일의 이름을 모른다고 나오면 생각한 것과 다른 Pass로 읽고 있을 수 있습니다. **Unity Shader: 호스트 Pass 고르기...** 명령으로 고르세요.
- 블록이 흐린데 내 프로젝트에서는 컴파일된다면, **셰이더** 패널에서 Pass와 키워드를 확인하고 미리보기를 되돌려 보세요.
- 호버나 제안이 두 번 나오면 다른 셰이더 확장도 답하고 있는 것입니다. 이 작업 영역에서 그 확장을 끄세요.
- 그래도 이상하면 대시보드의 **설정**에서 로그와 분석 상태를 열 수 있습니다. 파일, 줄, 키워드를 적어 [이슈를 열어 주세요](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml).

## 한계

- Shader Graph: Unity가 그래프로 만든 코드는 Unity 패키지를 설치한 프로젝트가 Unity에 열려 있을 때 보입니다. 그렇지 않으면 그래프의 프로퍼티, 키워드, 함수만 보입니다.
- HDRP 파일은 정의 이동, 호버, 완성이 되지만 렌더링 환경은 없습니다.
- 서피스 셰이더는 펼치지 않습니다.
- Unity 컴파일러의 모든 오류를 찾지는 못합니다. 한 레지스터에 겹친 리소스나 프로그램 전체의 한도는 보지 않습니다. 최종 판단은 Unity가 합니다.
- 포매터는 공백만 고칩니다. 중괄호를 옮기거나 긴 줄을 나누거나 줄을 맞추지 않습니다.
- 문제 메시지는 영어, 한국어, 중국어 간체로 나오고 다른 표시 언어에서는 영어입니다. 나머지 화면은 10개 언어를 지원합니다.
- 웹 버전에서 패키지 파일은 읽기 전용이고, 키워드를 여러 개 켜면 현재 파일 밖의 참조는 근사치입니다.

## 자주 묻는 질문

<details>
<summary><b>Unity의 셰이더 컴파일러인가요?</b></summary>

<br />

아닙니다. Unity의 전처리기와 컴파일러 앞단을 본뜬 모델입니다. 코드를 읽을 뿐 셰이더를 컴파일하거나 그리지 않습니다. Unity와 연결하면 진짜 컴파일러의 오류가 옆에 함께 나옵니다.

</details>

<details>
<summary><b>내 코드가 밖으로 나가나요?</b></summary>

<br />

아닙니다. 확장은 프로젝트를 내 컴퓨터에서만 읽고 아무것도 보내지 않습니다. 텔레메트리가 없습니다. 웹 버전의 작업 공간은 브라우저에 저장되고 업로드되지 않습니다.

</details>

<details>
<summary><b>URP에서만 되나요?</b></summary>

<br />

아닙니다. 빌트인 파이프라인의 Cg 셰이더, 컴퓨트 셰이더, 레이 트레이싱 셰이더, 직접 쓴 HLSL도 똑같이 분석합니다. URP에는 한 가지가 더 있습니다. URP 에셋의 설정을 읽는 렌더링 환경입니다.

</details>

## 동작 방식

`Lighting.hlsl` 같은 헤더는 혼자서는 뜻이 정해지지 않습니다. 어느 Pass가 include하는지, 어떤 키워드와 플랫폼인지에 따라 내용이 달라집니다. 그래서 분석의 단위는 파일이 아니라 **Unity가 컴파일하는 Pass 하나**입니다.

### 소스에서 답까지

```mermaid
flowchart TB
  subgraph IN["코드를 정하는 것"]
    direction TB
    SRC["셰이더와 헤더"]
    KEY["키워드<br/>URP 에셋,<br/>품질 레벨,<br/>머티리얼,<br/>내 미리보기"]
    ENV["Unity 버전,<br/>플랫폼,<br/>셰이더 타깃"]
  end
  IN --> UNIT["① Pass 만들기<br/>HLSLINCLUDE +<br/>프로그램 +<br/>Unity의 define"]
  UNIT --> PRE["② 전처리<br/>include, if,<br/>매크로"]
  PRE --> PARSE["③ 파싱<br/>아직 쓰는<br/>중인 코드도"]
  PARSE --> BIND["④ 이름과<br/>타입 찾기<br/>스코프,<br/>오버로드, 멤버"]
  BIND --> A["호버, 완성,<br/>탐색"]
  BIND --> RULES["⑤ 규칙 검사<br/>변환, 레지스터,<br/>셰이더 단계"]
  RULES --> B["오류와<br/>빠른 수정"]
  PRE --> C["흐린 코드,<br/>전처리 결과"]
```

1. **Pass 만들기.** ShaderLab을 파싱해 Pass를 찾고, Unity가 넣을 define을 더합니다.
2. **전처리.** 모든 토큰이 자기가 나온 파일, 위치, 매크로를 기억합니다. 그래서 전처리 결과가 원문과 줄 단위로 이어지고, 매크로를 지나서도 정의로 이동할 수 있습니다.
3. **파싱.** 오류를 견디는 파서라서, 쓰다 만 줄이 있어도 파일의 나머지는 그대로 분석합니다.
4. **이름과 타입 찾기.** 이름은 HLSL의 스코프를 따라 찾고, 오버로드는 글자가 아니라 인자 타입으로 고릅니다.
5. **규칙 검사.** 이름과 타입을 모두 알아도 컴파일되지 않는 코드가 있습니다. 변환, 선언, 레지스터, 시맨틱, 셰이더 단계의 규칙은 Unity의 컴파일러가 실제로 받는 것에서 가져왔습니다.

헤더는 그것을 include하는 Pass 안에서 읽습니다. 다른 Pass로 읽으려면 **호스트 Pass 고르기...** 를 쓰세요.

### 얼마나 깊이 보나

URP Lit 셰이더의 Forward Pass는 전처리하면 파일 102개에서 온 토큰 약 72,000개입니다. 화면에 보이는 파일만이 아니라 이 전부를 파싱하고 이름과 타입을 찾습니다.

| 층 | 분석이 아는 것 | 알려 줄 수 있는 것 |
|---|---|---|
| **전처리** | 이 Pass, 플랫폼, 키워드 조합에서의 모든 `#include`, `#if`, 매크로 | 어느 줄이 컴파일되고, 매크로가 무엇이 되는지 |
| **구문** | Unity의 두 컴파일러가 읽는 HLSL. 상속, 메서드, 네임스페이스 포함 | 빠진 `;`. 다음 줄을 아직 쓰는 중이어도 됩니다 |
| **이름과 타입** | 스코프, 오버로드, 멤버, 모든 식의 타입 | 호출이 고르는 오버로드, 맞지 않는 값, 읽기 전용 버퍼에 쓰기 |
| **셰이더 단계** | Unity가 각 단계로 컴파일하는 함수와 거기서 닿는 코드 | 정점 함수의 `clip`, 그 단계에 없는 시맨틱 |
| **흐름** | 확실히 실행되는 코드, 상수, 출력에 닿는 값 | 범위 밖 인덱스, 재귀, 다 채우지 않은 위치 출력 |
| **변형** | 다른 키워드를 켠 같은 Pass | `_ADDITIONAL_LIGHTS`에서만 나는 오류 |

확실하지 않으면 추측하지 않고 표시하지 않습니다. 모르는 타입, 판단할 수 없는 조건, 찾지 못한 include 때문에 그것을 쓰는 코드를 오류라고 하지 않습니다.

### 정확한 이유

글자 모양을 맞춰 보는 방식이 아닙니다. Pass 전체의 구문 트리를 만들고 모든 식의 타입까지 구한 뒤, 거기서 답합니다.

| 기술 | 하는 일 |
|---|---|
| **매크로를 펼친 뒤의 구문 트리** | Unity 셰이더는 매크로로 선언합니다. `TEXTURE2D(_MainTex);`나 `CBUFFER_START(UnityPerMaterial)`은 적힌 글자만으로는 무엇을 선언하는지 알 수 없습니다. 그래서 `#include`, `#if`, 매크로를 먼저 처리하고, Unity의 HLSL에 맞춰 직접 만든 파서가 컴파일러가 받는 코드로 트리를 만듭니다 |
| **FXC를 따르는 전처리기** | Unity가 Direct3D에서 기본으로 쓰는 FXC는 표준 C와 달리 `##`의 양쪽을 먼저 펼친 뒤 붙입니다. 이 전처리기도 똑같이 하므로, URP가 매크로로 이어 붙인 이름이 Unity에서와 같습니다 |
| **변환 비용으로 고르는 오버로드** | 호출의 인자마다 정확히 맞는 것부터 벡터가 잘리는 것까지 순위를 매겨, 컴파일러처럼 가장 잘 맞는 오버로드를 고릅니다. 정의 이동은 이름이 같은 모든 함수가 아니라 바로 그 함수로 갑니다 |
| **미리 해 보고 고치는 편집** | 이름 바꾸기는 메모리에서 먼저 해 봅니다. 그 이름을 읽는 Pass를 관련된 키워드마다 다시 분석해 모든 이름을 비교하고, 하나라도 뜻이 달라지면 아무것도 바꾸지 않습니다. 서식 정리도 같은 방법으로 토큰을 하나씩 비교합니다 |
| **바뀐 곳만 다시 하는 분석** | 편집하면 그 앞의 `#include`부터 전처리를 이어 가고, 바뀌지 않은 선언은 다시 파싱하지 않습니다. Lit의 Forward Pass는 데스크톱 PC에서 처음에 약 300ms, 편집한 뒤에는 약 20ms가 걸립니다 |
| **네이티브 코드가 없는 엔진** | 의존하는 패키지가 없는 순수 TypeScript입니다. 컴파일러나 SDK를 설치할 필요가 없고, 프로젝트 색인과 변형 검사는 입력을 방해하지 않게 별도 스레드에서 돕니다 |

### 엔진 하나, 제품 셋

```mermaid
flowchart LR
  P["내 Unity<br/>프로젝트"] --> E
  S["Unity<br/>셰이더 소스"] --> E
  E["⚙️ <b>공용<br/>분석 엔진</b><br/>libs/engine"]
  E --> SV["언어 서버<br/>프로젝트 색인,<br/>변형 검사"]
  E --> WR["색인 생성기,<br/>Web Worker"]
  U["Unity 에디터<br/>(선택 패키지)"] -.-> SV
  SV --> X["🧩 VS Code<br/>확장"]
  SV --> A["🤖 AI 도구<br/>Claude Code,<br/>MCP"]
  WR --> W["🌐 웹 버전"]
```

셋 모두 같은 엔진(`libs/engine`)을 돌립니다. 그래서 같은 코드와 같은 설정이면 어디서나 같은 규칙으로 분석합니다. 확장과 AI 도구는 언어 서버의 코드도 함께 쓰고, AI 도구는 이것을 편집기 없이 씁니다. 웹 버전은 미리 만든 색인을 읽고, 다른 키워드와 내 파일은 브라우저의 Web Worker가 분석합니다.

### Unity와 대조

define의 값은 Unity에서 잰 것이고, 분석 결과는 Unity 전처리기의 출력을 기록한 것과 비교합니다.

- **활성·비활성 줄**: 플랫폼, URP 설정, 키워드를 바꿔 가며 기록한 URP Lit 셰이더의 500여 사례에서 모두 같습니다.
- **펼친 코드**: Lit, Simple Lit, Complex Lit, Unlit, Terrain Lit의 약 50개 사례에서 공백과 지시문을 빼면 모두 같습니다.
- **오류**: 작은 HLSL 코드 약 10,000개를 Unity 6000.7.1f1에서 FXC와 DXC로 컴파일했습니다(레이 트레이싱은 DXC만). 컴파일되는 3,900개에는 오류를 하나도 내지 않고, 거절되는 6,100개는 약 80개를 빼고 모두 알려 줍니다. 그 80개는 이유와 함께 테스트에 적혀 있습니다.
- **Unity의 셰이더**: URP와 Core의 Pass와 컴퓨트 셰이더에는 오류가 나오지 않습니다. 키워드를 하나씩 켜 가며 2,000번 넘게 분석한 결과입니다.

기록한 사례에 대한 결과이고, 규칙도 이 사례를 보고 만들었습니다. 모든 셰이더를 확인한 것은 아닙니다. 다른 점을 찾으면 [알려 주세요](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new/choose).

## 기여하기

코드를 쓰지 않아도 도울 수 있습니다. 영어나 한국어로 쓰면 됩니다.

| 하고 싶은 일 | 갈 곳 |
|---|---|
| 잘못된 점 알리기 | [버그 신고](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new/choose) |
| 기능 제안하기 | [기능 제안](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=feature_request.yml) |
| 질문하거나 아이디어 나누기 | [Discussions](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/discussions) |
| 심볼 설명 번역하기 | [번역 이슈](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/2): 몇 항목만 해도 충분합니다 |
| 코드 보내기 | [CONTRIBUTING.md](../../CONTRIBUTING.md)(영어): PR은 `main`으로 보내고, 기능은 이슈에 `accepted` 라벨이 붙은 뒤에 보냅니다 |

AI 도구를 써도 됩니다. 보내기 전에 직접 읽고, PR에 썼다고 적어 주세요. 보안 문제는 이슈로 올리지 말고 [SECURITY.md](../../SECURITY.md)를 따라 주세요.

## 개발

필요한 것: Node.js 22.18 이상(또는 24.12 이상), pnpm 11.

```bash
pnpm install
pnpm verify:vscode  # 확장을 빌드·시험하고 apps/vscode/out/에 묶는다
pnpm dev            # http://localhost:4321/ 의 웹 버전 (필요하면 셰이더 색인부터 만든다)
```

준비와 검사는 [CONTRIBUTING.md](../../CONTRIBUTING.md), 저장소 구조와 코드 규칙은 [AGENTS.md](../../AGENTS.md)에 있습니다(영어). 개발 문서는 [docs/README.md](../README.md)부터 보면 됩니다.

## 라이선스와 출처

- 이 프로젝트의 코드와 문서는 © 2026 Clerin이며 [Apache License 2.0](../../LICENSE)을 따릅니다. 적용되지 않는 부분은 [NOTICE](../../NOTICE)에 있습니다.
- [`Packages/`](../../Packages/)의 셰이더 소스는 © Unity Technologies이며 각 패키지에 든 라이선스를 따릅니다(URP와 Core는 [Unity Companion License](https://unity.com/legal/licenses/unity-companion-license)). 사이트에서 보여 주고 분석하려고 포함했으며 Apache License의 적용을 받지 않습니다. 여기서 만든 색인(`release/index-v6/`, `apps/site/public/generated/`)도 원래 소스의 조건을 따릅니다. 확장에는 이 소스를 넣지 않고, 내 프로젝트에 있는 사본을 읽습니다.
- 웹 버전은 [Astro](https://astro.build/), [Monaco Editor](https://microsoft.github.io/monaco-editor/), [dagre](https://github.com/dagrejs/dagre)로 만들었고 Cloudflare Pages에서 호스팅합니다.
- Unity와 Universal Render Pipeline은 Unity Technologies의, IntelliSense와 Visual Studio Code는 Microsoft의, JetBrains와 Rider는 JetBrains s.r.o.의 상표입니다. 이 프로젝트는 이 회사들이나 ShaderlabVSCode의 제작자와 관계가 없으며 보증을 받지 않았습니다.

<div align="center">

만든 사람: Clerin ([jinhyeonseo01](https://github.com/jinhyeonseo01)) · 도움이 됐다면 ⭐ 하나가 다른 사람이 이 저장소를 찾는 데 도움이 됩니다.

</div>
