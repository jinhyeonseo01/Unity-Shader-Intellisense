# Shader IntelliSense for Unity

<img src="../../apps/vscode/images/banner.webp" alt="Shader IntelliSense for Unity: Visual Studio Code에서 쓰는 ShaderLab, HLSL, Cg" width="100%" />

[English](../../README.md) · **한국어** · [日本語](README.ja.md) · [简体中文](README.zh-CN.md)

[ShaderlabVSCode](https://assetstore.unity.com/packages/tools/utilities/shaderlabvscode-94653)의 편리함을 다음 세대로 끌어올리고, [Rider](https://www.jetbrains.com/help/rider/Enabling-shader-keywords.html)의 셰이더 전처리를 한 단계 더 밀어붙여 하나의 확장에 담았습니다. 그것도 무료, 오픈 소스로.

**셰이더의 진짜 코드는 전처리가 끝난 뒤에 드러납니다.** Shader IntelliSense for Unity는 `#include`, `#if`, 매크로를 Unity가 컴파일하는 그대로 풀어냅니다. 키워드를 켜면 살아나는 코드가 바로 밝아지고, 매크로는 마우스만 올려도 실제로 무엇이 되는지 보이고, Pass 전체의 전처리 결과는 원문 옆에 줄 단위로 이어집니다.

내 프로젝트의 Unity 버전, 패키지, URP 에셋, 머티리얼까지 파악해 Pass 하나, 키워드 하나의 차이도 놓치지 않습니다.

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

오류와 버그가 될 코드를 표시합니다. 모르는 이름, 받는 오버로드가 없는 호출, 조용히 잘리는 벡터, HLSL 변수와 맞지 않는 속성을 찾습니다. 이름의 오타, 쓰지 않는 변수, `Vector3`나 `Mathf.Lerp` 같은 C# 습관은 빠른 수정으로 고칩니다.

<img src="../../apps/vscode/images/diagnostics.webp" alt="Mathf.Lerp는 C#이고 HLSL은 lerp라고 알려 주는 진단과 빠른 수정" width="100%" />

### 코드 탐색

정의 이동, 참조 찾기, 이름 바꾸기, 호출 계층이 매크로를 지나 URP와 Core 안까지 이어집니다. `UsePass`, `Fallback`, C# 문자열의 셰이더·속성·키워드 이름에서도 셰이더로 이동합니다. 키워드 이름을 바꾸면 바뀔 곳을 먼저 보여 주고 머티리얼과 C# 문자열도 함께 바꿉니다.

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

## ShaderlabVSCode나 Rider를 써 봤다면

| 익숙한 기능 | 여기서는 |
|---|---|
| ShaderLab과 HLSL의 완성과 호버 | Pass를 분석한 결과로 답합니다. 오버로드는 인자 타입으로, 멤버는 실제 타입으로 고르고, 이름은 프로젝트가 실제로 쓰는 패키지에서 옵니다 |
| 정의로 이동 | 매크로를 지나서도, `UsePass`·`Fallback`과 C# 문자열의 이름에서도 이동합니다 |
| 헤더를 어느 셰이더로 읽을지 고르기 | 어떤 셰이더의 어떤 Pass든 `.hlsl` 파일의 문맥이 됩니다. 아직 그 파일을 include하지 않은 Pass도 됩니다 |
| 키워드 켜기 | 프로젝트의 URP 설정과 머티리얼에서 시작합니다. 미리보기는 프로젝트를 바꾸지 않고, 저장·공유·초기화할 수 있습니다 |
| 비활성 코드 흐리게 | 건너뛴 갈래마다 어떤 키워드가 켜는지 알려 주고, 그 안에서도 호버·완성·정의 이동이 됩니다 |
| 전처리된 코드 | 매크로 확장은 호버에서, Pass 전체의 결과는 원문과 줄 단위로 이어서 |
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

## 확장 명령

모든 명령은 명령 팔레트의 **Unity Shader** 아래에 있습니다. macOS에서는 `Ctrl` 대신 `Cmd`를 씁니다.

### `대시보드 열기`

프로젝트 상태, 그래프, 심볼, 설정.

### `새 셰이더...`

템플릿으로 새 파일 만들기.

### `호스트 Pass 고르기...`

파일을 분석할 셰이더와 Pass.

### `키워드 미리보기...` (`Ctrl+K K`)

키워드 켜고 끄기.

### `플랫폼 미리보기...`, `품질 레벨 미리보기...`, `머티리얼 고르기...`

그 상태에서 셰이더 보기.

### `미리보기 되돌리기...` (`Ctrl+K Backspace`)

프로젝트의 상태로 되돌리기.

### `키워드를 프리셋으로 저장...`, `저장한 키워드 내보내기...`, `저장한 키워드 가져오기...`

미리보기를 남기거나 다른 사람에게 주기.

### `전처리 결과 보기`

전처리한 Pass를 원문 옆에.

### `문서 서식`, `선택 영역 서식`

에디터의 명령이고 우클릭 메뉴에도 있습니다. 들여쓰기, 연산자 둘레의 공백, 줄 끝, 이어진 빈 줄을 정리합니다. 줄 맞춤, 중괄호, 매크로는 적은 그대로 둡니다.

### `변형(Variants) 보고서 보기`

검사한 조합과 변형 수.

### `include 그래프 보기`, `심볼 탐색기 열기`, `심볼 찾기`

프로젝트와 패키지 둘러보기.

### `비활성 코드 흐리게 표시 켜기/끄기`

컴파일되지 않는 코드를 흐리게 할지.

### `Unity 연결`

선택 사항인 Unity 패키지의 URL과 설치 방법.

## 확장 설정

중요한 설정은 대시보드의 **설정** 화면에 있습니다.

### `unityShader.editorPath`

Unity 에디터 설치 폴더. **기본값: 자동으로 찾음**

### `unityShader.platform`

셰이더를 읽을 그래픽 API와 빌드 대상. **기본값: `auto`**

### `unityShader.preview.scope`

환경 미리보기를 셰이더 하나에 적용할지, 프로젝트 전체에 적용할지. **기본값: `shader`**

### `unityShader.completion.autoInclude`

아직 include하지 않은 이름을 제안하고 include를 넣는다. **기본값: `true`**

### `unityShader.diagnostics.enabled`

이 확장의 오류와 경고를 표시한다. 셰이더 패널의 스위치로 잠시 숨길 수 있다. **기본값: `true`**

### `unityShader.diagnostics.variants`

다른 키워드 조합을 검사할 때: `onSave`, `background`, `off`. **기본값: `onSave`**

### `unityShader.diagnostics.unresolved`

선언이 없는 이름을 알리는 방식. **기본값: `warning`**

### `unityShader.inactiveCode.enabled`

비활성 코드를 흐리게. **기본값: `true`**

### `unityShader.inactiveCode.opacity`

비활성 코드가 보이는 정도. **기본값: `0.5`**

### `unityShader.inactiveCode.background`

흐리게 하는 대신 배경색으로 표시. **기본값: `false`**

### `unityShader.shaderPanel.secondarySideBar`

보조 사이드바에 탭이 보이는 동안 셰이더 패널을 그곳에 표시. **기본값: `true`**

### `unityShader.inlayHints.keywords`

`#pragma` 줄 끝에 지금 켜진 키워드. **기본값: `true`**

### `unityShader.inlayHints.inactiveBranches`

건너뛴 갈래를 켜는 키워드. **기본값: `project`**

### `unityShader.inlayHints.endif`

멀리 떨어진 `#endif`가 닫는 조건. **기본값: `true`**

### `unityShader.inlayHints.macroTypes`

`real3` 같은 매크로가 뜻하는 타입. **기본값: `false`**

### `unityShader.format.enabled`

**문서 서식**과 **선택 영역 서식**으로 셰이더 파일 정리. **기본값: `true`**

### `unityShader.format.generatedCode`

전처리 결과와 Shader Graph의 코드를 정리해서 보기. **기본값: `true`**

### `unityShader.csharp.enabled`

C# 문자열의 셰이더·키워드·속성 이름. **기본값: `true`**

### `unityShader.unifiedRayTracingBackend`

`.urtshader`를 읽는 방식: `compute` 또는 `hardware`. **기본값: `compute`**

### `unityShader.standalone.unityVersion`

Unity 프로젝트가 아닌 폴더에 쓸 Unity 버전. **기본값: `auto`**

### `unityShader.index.enabled`

프로젝트를 백그라운드로 색인. **기본값: `true`**

### `unityShader.analysis.cacheLimit`

남겨 둘 분석의 메모리, 프로젝트마다 MiB. **기본값: `768`**

## 문제 해결

무언가 이상하면 다음을 확인해 보세요.

- 대시보드를 엽니다. **홈**에 프로젝트에서 빠진 것(에디터, 패키지, 렌더 파이프라인, 색인)과 고치는 방법이 나옵니다.
- Unity 에디터를 못 찾으면 [`unityShader.editorPath`](#unityshadereditorpath)에 설치 폴더를 적습니다.
- URP나 Core의 이름을 모른다고 나오면 Unity로 프로젝트를 한 번 여세요. 그래야 `Library/PackageCache`에 패키지가 생깁니다.
- `.hlsl` 파일의 이름을 모른다고 나오면 생각한 것과 다른 Pass로 읽고 있을 수 있습니다. **Unity Shader: 호스트 Pass 고르기...** 명령으로 고르세요.
- 블록이 흐린데 내 프로젝트에서는 컴파일된다면, **셰이더** 패널에서 Pass와 키워드를 확인하고 미리보기를 되돌려 보세요.
- 호버나 제안이 두 번 나오면 다른 셰이더 확장도 답하고 있는 것입니다. 이 작업 영역에서 그 확장을 끄세요.
- 그래도 이상하면 대시보드의 **설정**에서 로그와 분석 상태를 열 수 있습니다. 파일, 줄, 키워드를 적어 [이슈를 열어 주세요](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml).

## 한계

- Shader Graph는 **View Generated Shader**로 연 생성 셰이더만 분석합니다.
- HDRP 파일은 정의 이동, 호버, 완성이 되지만 렌더링 환경은 없습니다.
- 서피스 셰이더는 펼치지 않습니다.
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

```mermaid
flowchart LR
  E["분석 엔진<br/>(libs/engine)"] --> S["언어 서버<br/>(libs/language-server)"]
  U["내 Unity 프로젝트<br/>Assets/ + 패키지 + 설정"] --> S
  B["Unity 에디터<br/>(unity-bridge, 선택)"] -.-> S
  S --> V["🧩 VS Code 확장"]
  E --> K["Web Worker"] --> W["🌐 웹 버전"]
  E --> G["색인 생성기<br/>(tools/)"] --> W
  P["Unity 셰이더 소스<br/>(Packages/)"] --> G
```

엔진 하나가 둘을 모두 움직입니다. 렉서 → 전처리기(매크로 확장, Unity의 Pass 규칙, 주입되는 define) → HLSL·ShaderLab 파서 → 바인더와 타입 → 언어 서비스 순서입니다. Unity가 주입하는 define은 Unity에서 직접 쟀고, 전처리 결과는 Unity 전처리기의 출력과 비교해 검사합니다.

## 기여하기

버그 신고, 아이디어, 번역, 코드 모두 환영합니다. 영어나 한국어로 쓰면 됩니다.

- **이슈부터 엽니다**: [버그 신고](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new/choose) 또는 [기능 제안](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=feature_request.yml). 확장인지 웹 버전인지 적어 주세요. 기능은 `accepted` 라벨이 붙은 뒤에 PR을 보내 주세요. 오타와 번역은 바로 PR을 보내도 됩니다.
- **PR은 기본 브랜치인 `main`으로** 보냅니다. `production`은 배포된 사이트라 배포할 때만 바뀝니다.
- **AI 도구를 써도 됩니다**: PR에 사용 여부를 밝히고, 이슈에 필요한 만큼만 작게 고치고, [AGENTS.md](../../AGENTS.md)의 컨벤션을 따라 주세요.
- 질문과 아이디어는 [Discussions](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/discussions), 보안 문제는 [SECURITY.md](../../SECURITY.md)를 봐 주세요.

자세한 내용은 [CONTRIBUTING.md](../../CONTRIBUTING.md)에 있습니다(영어).

## 개발

필요한 것: Node.js 22.18 이상(또는 24.12 이상), pnpm 11. 저장소는 pnpm workspace이고, 명령은 루트에서 실행합니다.

```bash
pnpm install
pnpm verify:vscode  # 확장을 빌드·시험하고 apps/vscode/out/에 묶는다
pnpm dev            # http://localhost:4321/ 의 웹 버전 (필요하면 셰이더 색인부터 만든다)
pnpm build          # dist/에 정적 사이트
pnpm typecheck      # 모든 패키지의 타입 검사
pnpm test:core      # 분석기 테스트
pnpm verify         # 전체 검사
pnpm shots:vscode   # 이 README의 이미지를 다시 찍는다
```

빌드한 확장은 `code --install-extension apps/vscode/out/shader-intellisense-for-unity-1.1.2.vsix`로 설치합니다.

| 경로 | 내용 |
|---|---|
| `libs/engine/` | 분석 엔진(`@clerin/shader-engine`) |
| `libs/language-server/` | 언어 서버: LSP 어댑터, 프로젝트 모델, 색인 |
| `libs/include-graph/` | 두 제품이 함께 쓰는 include 그래프 |
| `apps/vscode/` | VS Code 확장: 클라이언트, 웹뷰, 문법, e2e 테스트 |
| `apps/site/` | 웹 버전(`@clerin/shader-site`), Astro + Monaco Editor |
| `unity-bridge/` | 선택 사항인 Unity 패키지 |
| `tools/` | 셰이더 색인 생성기, 검사, Unity 오라클 도구 |
| `Packages/` | 웹 버전이 보여 주는 Unity 셰이더 소스 |

배포: 확장은 `main`의 `vscode-vX.Y.Z` 태그에서 같은 VSIX를 VS Code Marketplace와 Open VSX에 냅니다. 웹 버전은 `production` 브랜치에서 배포하고 `vX.Y.Z` 태그를 답니다.

개발 문서는 [docs/README.md](../README.md)와 [docs/architecture/OVERVIEW.md](../architecture/OVERVIEW.md)부터 보면 됩니다.

## 라이선스와 출처

- 이 프로젝트의 코드와 문서는 © 2026 Clerin이며 [Apache License 2.0](../../LICENSE)을 따릅니다. 적용되지 않는 부분은 [NOTICE](../../NOTICE)에 있습니다.
- [`Packages/`](../../Packages/)의 셰이더 소스는 © Unity Technologies이며 각 패키지에 든 라이선스를 따릅니다(URP와 Core는 [Unity Companion License](https://unity.com/legal/licenses/unity-companion-license)). 사이트에서 보여 주고 분석하려고 포함했으며 Apache License의 적용을 받지 않습니다. 여기서 만든 색인(`release/index-v6/`, `apps/site/public/generated/`)도 원래 소스의 조건을 따릅니다. 확장에는 이 소스를 넣지 않고, 내 프로젝트에 있는 사본을 읽습니다.
- 웹 버전은 [Astro](https://astro.build/), [Monaco Editor](https://microsoft.github.io/monaco-editor/), [dagre](https://github.com/dagrejs/dagre)로 만들었고 Cloudflare Pages에서 호스팅합니다.
- Unity와 Universal Render Pipeline은 Unity Technologies의, IntelliSense와 Visual Studio Code는 Microsoft의, JetBrains와 Rider는 JetBrains s.r.o.의 상표입니다. 이 프로젝트는 이 회사들이나 ShaderlabVSCode의 제작자와 관계가 없으며 보증을 받지 않았습니다.

<div align="center">

만든 사람: Clerin ([jinhyeonseo01](https://github.com/jinhyeonseo01)) · 도움이 됐다면 ⭐ 하나가 다른 사람이 이 저장소를 찾는 데 도움이 됩니다.

</div>
