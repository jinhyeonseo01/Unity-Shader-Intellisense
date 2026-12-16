<div align="center">

<a href="https://uslearn.clerindev.com/ko/">
  <img src="../../apps/site/public/images/og-card.jpg" alt="Unity Shader Web IDE: Unity 셰이더 소스를 컴파일러가 보는 그대로 브라우저에서 읽기" width="820" />
</a>

<h1>Unity Shader IntelliSense</h1>

<p><b>Unity 셰이더를 컴파일러가 보는 그대로 읽고 씁니다.</b><br />
URP·Core를 넘나드는 정의로 이동, 지금 키워드로 컴파일되는 <code>#if</code> 블록 표시, 모든 <code>#include</code> 추적.<br />
브라우저에서는 <b>Unity Shader Web IDE</b>로, 내 프로젝트에서는 <b>VS Code 확장</b>으로.</p>

<p>
  <a href="https://uslearn.clerindev.com/ko/"><b>Web IDE 열기</b></a> ·
  <a href="#vs-code-확장"><b>VS Code에 설치</b></a> ·
  <a href="https://uslearn.clerindev.com/ko/ide/docs/">사용 설명서</a> ·
  <a href="https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml">버그 신고</a>
</p>

<!-- 🚧 확장 출시 때: "in development" 배지를 VS Code Marketplace 버전·설치 수 배지와 Open VSX 다운로드 배지로 바꾼다. -->
<p>
  <a href="https://uslearn.clerindev.com/ko/"><img alt="Website" src="https://img.shields.io/website?url=https%3A%2F%2Fuslearn.clerindev.com&label=uslearn.clerindev.com" /></a>
  <img alt="VS Code extension: in development" src="https://img.shields.io/badge/VS%20Code%20extension-in%20development-lightgrey" />
  <img alt="Unity 6000.7" src="https://img.shields.io/badge/Unity-6000.7.0f1-000000?logo=unity&logoColor=white" />
  <img alt="URP and Core 17.7.0" src="https://img.shields.io/badge/URP%20%C2%B7%20Core-17.7.0-2f6fb0" />
  <img alt="10 languages" src="https://img.shields.io/badge/UI-10%20languages-6f42c1" />
  <a href="../../LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue" /></a>
</p>

<p>
  <a href="../../README.md">English</a> ·
  <b>한국어</b> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.zh-CN.md">简体中文</a>
</p>

</div>

---

URP 셰이더 코드는 수백 개의 헤더에 흩어져 있습니다. `Lit.shader`의 Pass 하나가 수십 개 파일을 끌어오고, API 대부분은 매크로로 감싸여 있고, `#pragma multi_compile` 키워드가 어떤 `#if` 블록이 존재할지를 정합니다. 일반 텍스트 편집기에서는 정의를 grep으로 찾고, 어느 분기가 컴파일되는지 추측하고, 실수는 Unity가 컴파일할 때에야 알게 됩니다.

Unity Shader IntelliSense는 셰이더를 Unity가 컴파일하는 방식 그대로 분석합니다. 셰이더 Pass 하나씩, 실제 렌더링 설정의 키워드와 플랫폼 define을 넣어서요. 이 엔진 하나로 두 도구가 돌아갑니다.

| | 🌐 Unity Shader Web IDE | 🧩 Shader IntelliSense for Unity |
|---|---|---|
| **쓰임** | Unity 셰이더 소스를 읽고 배운다 | 내 Unity 프로젝트에서 셰이더를 쓴다 |
| **어디서** | 브라우저, 설치 없음 | VS Code(Marketplace, Open VSX)와 그 밖의 LSP 에디터 |
| **Unity 버전** | 최신: Unity 6000.7, URP·Core 17.7.0 | 프로젝트가 쓰는 버전 |
| **키워드** | 직접 고른다: 머티리얼 프리셋, 렌더링 환경 | 프로젝트에서 읽고, 그 위에서 미리보기 |
| **받기** | [uslearn.clerindev.com](https://uslearn.clerindev.com/ko/) | [설치](#설치) 🚧 *아직 출시 전* |

## 특징

- 🎯 **Unity처럼 컴파일**: 셰이더 Pass 하나가 분석 단위이고, 플랫폼·스테이지·타깃 define은 Unity에서 잰 값입니다. 흐린 블록은 컴파일되지 않는 블록입니다.
- 🔑 **키워드를 안다**: 머티리얼 프리셋, URP 설정, 키워드 하나를 켜면 컴파일되는 코드가 함께 바뀝니다.
- 🧭 **어디로든 정의 이동**: 매크로와 `#include`를 지나 내 Pass에서 Core 안까지.
- 🕸️ **모든 include 추적**: "이 헤더는 왜 들어오지?"에 답하는 그래프.
- 🩺 **입력하는 동안 실수를 잡는다**: Unity 컴파일러가 낼 HLSL 오류, 그리고 `Vector3` → `float3` 같은 C# 습관 수정.
- ✅ **Unity와 대조**: 전처리 결과를 Unity 전처리기의 실제 출력과 비교해 검사합니다.

## 시작하기

**브라우저에서**, 설치 없이:

1. [uslearn.clerindev.com](https://uslearn.clerindev.com/ko/)을 열고 **Files**에서 셰이더를 고릅니다.
2. 함수에 마우스를 올려 읽고, `F12`로 정의로 이동합니다.
3. **Analyzer**를 열고 키워드를 켜면 `#if` 블록이 함께 바뀝니다.

**VS Code에서**:

1. **Shader IntelliSense for Unity**를 설치합니다 🚧 *Marketplace·Open VSX 링크는 출시 때*.
2. Unity 프로젝트 폴더(`Assets/`와 `Packages/`가 있는 폴더)를 엽니다.
3. `.shader`나 `.hlsl` 파일을 엽니다. 상태 표시줄에 Unity 버전과 분석 중인 Pass가 보입니다.

## Web IDE

Unity 셰이더 소스는 눌러 가며 읽을 수 있을 때 배우기 쉽습니다. [Web IDE](https://uslearn.clerindev.com/ko/)는 URP·Core·Built-in 소스의 모든 심볼을 미리 색인하고, 나머지는 브라우저 안에서 분석합니다.

### 데스크톱 IDE처럼 탐색

함수, 구조체, 매크로, 변수에 마우스를 올리면 시그니처, 선언 바로 위의 주석, 정의된 파일과 줄이 보입니다. `F12`(또는 `Ctrl`+클릭)로 다른 패키지에 있는 정의까지 이동하고, `Alt+←`로 돌아옵니다. Outline은 파일의 함수, 구조체, 매크로를 모두 보여 줍니다.

<img src="../../apps/site/public/images/ide-help/editor-hover.webp" alt="함수에 마우스를 올리면 시그니처와 정의 위치가 보인다" width="720" />

### 키워드가 컴파일하는 코드만 또렷하게

셰이더는 키워드 조합마다 다르게 컴파일됩니다. 머티리얼 프리셋을 고르거나 키워드를 하나씩 켜면, 컴파일되지 않는 `#if` 블록이 흐려집니다. `.hlsl` 헤더는 그것을 include하는 셰이더 Pass 안에서 분석하므로(`LitForwardPass.hlsl` → `Lit.shader`의 ForwardLit Pass) 헤더의 키워드도 맞습니다.

**렌더링 환경**은 URP Asset 인스펙터처럼 동작합니다. 플랫폼(D3D11, Vulkan, Metal…), 렌더링 경로(Forward, Forward+, Deferred), 그림자 캐스케이드·SSAO·데칼 같은 설정을 고르면 Unity가 켜는 키워드와 define을 그대로 켭니다.

<img src="../../apps/site/public/images/ide-help/inactive-code.webp" alt="지금 키워드로 컴파일되지 않는 #if 블록이 흐리게 보인다" width="720" />

### include를 끝까지 추적

**Graph**는 파일 하나를 가운데 두고, 그 파일이 include하는 파일을 오른쪽에, 그 파일을 include하는 파일을 왼쪽에 단계별 열로 보여 줍니다. **전체 구조** 보기로 바꾸면 셰이더가 닿는 모든 파일을 배치하고, Pass 하나만 골라 볼 수도 있습니다. 파일을 우클릭해 **여기까지 경로 보기**를 고를 수도 있습니다.

<img src="../../apps/site/public/images/ide-help/graph.webp" alt="Lit.shader를 가운데 둔 include 그래프" width="720" />

### 약 12,000개 심볼 검색

**Index**는 URP·Core·Built-in 패키지의 함수, 매크로, 변수, 구조체, 상수 버퍼, 필드를 종류·패키지·파일 형식으로 걸러 찾습니다. 결과를 누르면 정확한 줄이 열리고, 주요 심볼에는 설명이 담긴 전용 페이지가 있습니다.

<img src="../../apps/site/public/images/ide-help/index.webp" alt="심볼 검색 결과" width="720" />

### Workspaces에서 직접 셰이더 작성

**Workspaces**는 브라우저 안의 가상 `Assets/` 폴더입니다. URP 헤더를 include하면 hover, 정의로 이동, 키워드 분석이 똑같이 동작하고, 입력하는 동안 자동 완성과 매개변수 힌트가 나옵니다. Unity 컴파일러가 거부할 코드에는 밑줄이 그어지고, `Vector3`나 `Mathf.Lerp` 같은 C# 습관은 HLSL 형태로 고칠 수 있습니다. 워크스페이스를 여러 개 두고, URP Unlit 템플릿으로 시작하거나 패키지 셰이더를 복사해 오고, 전체를 ZIP으로 가져오거나 내보낼 수 있습니다. 파일은 브라우저(IndexedDB)에만 저장되고 어디에도 올라가지 않습니다.

<img src="../../apps/site/public/images/ide-help/workspaces.webp" alt="Workspaces에서 셰이더를 편집하는 화면" width="720" />

### 그 밖에

- 🔗 **코드 위치 공유**: *링크 복사*는 파일과 줄이 담긴 주소를, *임베드 복사*는 선택한 줄만 보여 주는 `<iframe>` 코드를 복사합니다.
- 🌍 **10개 언어**: English, 한국어, 日本語, 简体中文, 繁體中文, Русский, Français, Español, Português (Brasil), Deutsch.
- 📱 **휴대폰에서도**: 좁은 화면에 맞는 배치로 바뀝니다.
- ⚡ **로그인·설치 없음**: 분석기는 Web Worker에서 돌아서 편집기가 멈추지 않습니다.

<details>
<summary><b>Web IDE의 셰이더 소스</b></summary>

<br />

사이트는 Unity 버전 하나의 소스만 보여 주며, 에디터 내장 패키지에서 수정 없이 가져왔습니다. 새 Unity 버전이 나오면 소스와 색인을 나란히 두지 않고 새 버전으로 바꿉니다.

| 패키지 | 버전 | IDE 안의 경로 |
|---|---|---|
| Universal RP (`com.unity.render-pipelines.universal`) | 17.7.0 | `Packages/com.unity.render-pipelines.universal/…` |
| URP Config (`com.unity.render-pipelines.universal-config`) | 17.7.0 | `Packages/com.unity.render-pipelines.universal-config/…` |
| Core RP (`com.unity.render-pipelines.core`) | 17.7.0 | `Packages/com.unity.render-pipelines.core/…` |
| Built-in CGIncludes (예전 `.cginc`) | Unity 6000.7.0f1 | `<BUILTIN>/…` |

</details>

<details>
<summary><b>단축키</b></summary>

<br />

| 키 | 동작 |
|---|---|
| `F12`, `Ctrl(Cmd)`+클릭, `Ctrl(Cmd)+Enter` | 정의로 이동 |
| `Alt+←` / `Alt+→` | 뒤로 / 앞으로 |
| `/`, `Ctrl(Cmd)+P` | 파일 검색 |
| `Ctrl(Cmd)+Space` | 자동 완성 |
| `F1`, `Ctrl(Cmd)+Shift+P` | 명령 목록 |

전체 단축키와 화면별 사용법은 [사용 설명서](https://uslearn.clerindev.com/ko/ide/docs/)에 있습니다.

</details>

<details>
<summary><b>Web IDE의 한계</b></summary>

<br />

- Shader Graph(`.shadergraph`) 파일은 보이지 않고 분석하지 않습니다. ShaderLab 블록(`Properties`, 렌더 상태)은 색만 칠하고 타입 검사는 하지 않습니다.
- 자동 완성, 매개변수 힌트, 문제 표시는 Workspaces에서 동작합니다. 패키지 파일은 읽기 전용입니다.
- 키워드를 여러 개 함께 켰을 때 현재 파일 *밖*의 참조는 근사치입니다. 편집기가 현재 파일에 칠하는 결과는 정확합니다.

</details>

## VS Code 확장

> [!NOTE]
> 확장은 아직 출시 전입니다. 이 절은 [`apps/vscode/docs/`](../../apps/vscode/docs/README.md)의 계획대로 첫 출시판을 설명합니다. 🚧 표시는 출시 때 채울 곳입니다: 링크, ID, 버전, 스크린샷.

셰이더가 맞는지는 내 프로젝트의 Unity 버전, 패키지, 설정에 달려 있습니다. **Shader IntelliSense for Unity**는 연 프로젝트에서 이 셋을 읽고, 쓰는 동안 돕습니다. include를 대신 넣어 주는 자동 완성, 모든 변형에 대한 진단, ShaderLab·HLSL·머티리얼 사이의 연결.

🚧 *스크린샷: hover, 흐린 코드, 상태 표시줄의 문맥이 보이는 셰이더.*

### 설치

1. VS Code Marketplace 🚧 *링크*, 또는 VSCodium·Cursor 같은 VS Code 계열이라면 Open VSX 🚧 *링크*에서 **Shader IntelliSense for Unity**를 설치합니다. 터미널에서는 `code --install-extension clerin.shader-intellisense-for-unity` 🚧 *ID는 가칭*.
2. Unity 프로젝트 폴더를 엽니다.
3. `.shader`, `.hlsl`, `.cginc`, `.compute` 파일을 엽니다.

확장은 프로젝트의 Unity 버전과 그 버전의 설치된 에디터를 찾고, `Packages/packages-lock.json`을 읽어 프로젝트가 쓰는 패키지 파일을 찾습니다. 아무것도 복사하거나 함께 묶지 않고 이미 PC에 있는 파일을 읽습니다. 에디터를 못 찾으면 `unityShader.editorPath`를 설정합니다. `.hlsl`만 모은 폴더처럼 Unity 프로젝트가 아닌 폴더는 단독 모드로 열립니다. Unity 버전을 고르고, 키워드는 Web IDE처럼 프리셋에서 고릅니다.

필요한 것: VS Code 🚧 *최소 버전*, 지원하는 Unity 버전(아래 *지원하는 Unity 버전*).

### 내 프로젝트, 내 변형

상태 표시줄에 프로젝트(Unity·URP 버전)와 문맥(호스트 셰이더 › Pass · 플랫폼 · 품질 레벨)이 보입니다. 그 문맥에서 컴파일되지 않는 코드는 흐려지고, 그 hover는 어떤 키워드가 켜는지 알려 줍니다. 흐린 블록 안에서도 그 블록이 컴파일되는 설정으로 자동 완성과 hover가 계속 동작합니다.

- **키워드 뷰**: 프로젝트 설정에서 시작합니다. 키워드를 체크하면 프로젝트를 건드리지 않고 미리 봅니다.
- **저장할 때 모든 변형 검사**: 다른 변형에서만 나는 오류를 조건과 함께 알립니다. "`_NORMALMAP`일 때만".
- **변형 보고서**: Pass마다 컴파일되는 변형 수와 그것을 만드는 키워드 그룹.

### 입력하면서 완성

멤버(`light.`), 타입, 시맨틱, `#pragma`, include 경로, ShaderLab 블록, 스니펫.

- **include하기 전에도**: URP·Core 전체의 함수를 include하기 전부터 보여 주고, 고르면 보통 include하는 헤더(선언된 파일이 아니라 `Lighting.hlsl`)를 알맞은 자리에 넣습니다.
- **키워드로 꺼진 심볼**: include는 됐지만 컴파일에서 빠진 심볼에는 include 대신 "`_ADDITIONAL_LIGHTS`일 때만"을 붙입니다.

🚧 *애니메이션: `GetMainLight`를 완성하면 `#include "…/Lighting.hlsl"`이 들어간다.*

### 진단과 빠른 수정

- **HLSL**: 모르는 타입, 성분 수가 틀린 생성자, 맞는 오버로드가 없는 호출, 타입에 없는 스위즐, 말없이 잘리는 벡터.
- **Unity 개발자 습관**: `Vector3` → `float3`, `Mathf.Lerp` → `lerp`, `Time.time` → `_Time.y`, 모두 빠른 수정과 함께.
- **ShaderLab과 HLSL 함께**: `UnityPerMaterial` 변수가 없는 속성, `shader_feature`가 없는 `[Toggle(_KW)]`, SRP Batcher 호환을 깨는 Pass.
- **Unity의 실제 오류**: [Unity 브리지](#unity-브리지-선택)가 있으면 Unity의 컴파일 오류가 같은 문제 목록에 들어옵니다.

### 탐색, 읽기, 보기

- **탐색**: 패키지를 넘나드는 정의로 이동, 참조 찾기, 이름 바꾸기, 호출 계층, 아웃라인, `Ctrl+T` 심볼 찾기, 설명까지 찾는 **심볼 찾기**.
- **풍부한 hover**: 시그니처, 주석, 주요 심볼의 설명, 지금 설정에서 매크로를 펼친 결과. 인레이 힌트는 `real3` 뒤의 실제 타입과 `#endif`가 닫는 조건을 보여 줍니다.
- **ShaderLab과 머티리얼**: 속성 hover로 그 속성이 채우는 HLSL 변수를 보고, `UsePass`·`Fallback`에서 그 셰이더로 이동하고, 셰이더를 쓰는 머티리얼을 봅니다.
- **Unity Shader 사이드바**: 문맥, 키워드, 렌더링 환경, include 계층, 셰이더 라이브러리(프로젝트의 패키지, 읽기 전용).
- **편집기 탭**: include 그래프(Web IDE의 그래프), 심볼 상세, 변형 보고서, 그리고 컴파일러가 받는 코드를 보여 주는 읽기 전용 문서인 전처리 결과.

🚧 *스크린샷: 사이드바와 include 그래프 탭.*

### Unity 브리지 (선택)

Unity 에디터만 아는 것이 있습니다. 실행 중에 설정한 전역 키워드, 고른 머티리얼의 키워드, 실제 컴파일 오류. 작은 에디터 패키지가 이것을 확장에 보냅니다. Unity에서 **Package Manager → + → Add package from git URL**을 열고 입력합니다.

```
https://github.com/jinhyeonseo01/Unity-Shader-Intellisense.git?path=/unity-bridge#vscode-vX.Y.Z
```

🚧 *`vscode-vX.Y.Z`는 출시한 태그로 바꾼다. 나중에 OpenUPM에도 올릴 수 있다.*

### 다른 에디터

언어 서버는 독립된 프로그램이고 npm에도 올라가므로 Neovim, Zed, Helix 같은 LSP 에디터에서도 쓸 수 있습니다. 🚧 *패키지 이름과 설정 예는 출시 때.*

<details>
<summary><b>지원하는 Unity 버전</b></summary>

<br />

| 지원 | Unity | 되는 것 |
|---|---|---|
| 1등급 | 최신 Unity 6 정식판과 최신 LTS 🚧 *버전은 출시 때* | 전부: 그 Unity 버전에서 잰 define, 렌더링 환경 모델 전체 |
| 2등급 | 그 밖의 Unity 6, 2022.3 LTS | 정의, hover, 자동 완성, 흐리게. define은 가장 가까운 실측 버전. 모델이 모르는 설정은 뺀다 |
| 지원 밖 | 그 이전 | 동작은 하지만 정확도를 보장하지 않음 |

Unity 브리지가 있으면 등급과 상관없이 내 에디터에서 define을 직접 받습니다.

</details>

<details>
<summary><b>설정</b> 🚧 <i>가칭</i></summary>

<br />

| 설정 | 기본값 | 하는 일 |
|---|---|---|
| `unityShader.editorPath` | 자동으로 찾음 | Unity 에디터 설치 위치 |
| `unityShader.platform` | `auto` | 셰이더를 읽을 그래픽 API와 빌드 타깃. `auto`는 Unity 에디터가 그리는 API |
| `unityShader.inactiveCode.opacity` | `0.5` | 비활성 코드를 흐리게 하는 정도 |
| `unityShader.diagnostics.variants` | `onSave` | 모든 변형 검사: `off`, `onSave`, `background` |
| `unityShader.diagnostics.unresolved` | `warning` | 선언을 찾지 못한 이름의 심각도 |
| `unityShader.completion.autoInclude` | `true` | 아직 include하지 않은 심볼을 보여 주고 include를 넣는다 |
| `unityShader.preview.scope` | `shader` | 키워드 미리보기를 셰이더 파일마다, 또는 프로젝트 전체에 |
| `unityShader.index.enabled` | `true` | 프로젝트 색인(패키지와 `Assets/`) |

</details>

<details>
<summary><b>명령</b> 🚧 <i>가칭</i></summary>

<br />

| 명령 | 하는 일 |
|---|---|
| Unity Shader: Find Symbol | 모든 심볼을 설명까지 찾는다 |
| Unity Shader: Show Include Graph | 지금 파일의 include 그래프를 연다 |
| Unity Shader: Open Preprocessed Output | 지금 문맥에서 컴파일러가 받는 코드를 보여 준다 |
| Unity Shader: Show Variant Report | 지금 셰이더의 변형과 키워드 그룹 |
| Unity Shader: Select Pass | 헤더를 분석할 호스트 셰이더와 Pass를 고른다 |

</details>

<details>
<summary><b>확장의 한계</b></summary>

<br />

- Shader Graph: **View Generated Shader**로 연 생성 셰이더(Unity가 `Temp/`에 쓴다)만 분석합니다.
- HDRP 파일은 정의, hover, 자동 완성이 되지만 렌더링 환경 모델은 없습니다.
- HLSL 포매터는 없습니다.

</details>

## 동작 방식

```mermaid
flowchart LR
  P["Unity 패키지<br/>(Packages/)"] --> G["색인 생성기<br/>(tools/)"]
  G --> W["🌐 Web IDE"]
  E["분석 엔진<br/>(libs/engine)"] --> G
  E --> K["분석 워커<br/>(브라우저)"] --> W
  E --> S["언어 서버<br/>(libs/language-server)"]
  U["내 Unity 프로젝트<br/>Assets/ + 패키지 캐시"] --> S
  S --> V["🧩 VS Code"]
  S --> O["Neovim · Zed · Helix"]
  B["Unity 브리지<br/>(선택)"] -.-> S
```

엔진은 브라우저나 Node API를 쓰지 않는 순수 TypeScript입니다. 렉서 → 전처리기(매크로 전개, Unity Pass 규칙, 주입 define) → HLSL·ShaderLab 파서 → 바인더·타입 → 언어 서비스. Web IDE는 대부분의 질문에 미리 만든 색인으로 답하고 나머지는 Web Worker의 엔진이 답합니다. 확장은 같은 엔진을 언어 서버 안에서 내 프로젝트 파일로 돌립니다.

## 자주 묻는 질문

<details>
<summary><b>Unity의 셰이더 컴파일러인가요?</b></summary>

<br />

아닙니다. Unity 전처리기와 컴파일러 앞단을 본뜬 모델이라 코드를 읽을 뿐, 셰이더를 컴파일하거나 렌더링하지 않습니다. 전처리 결과는 Unity의 실제 출력과 대조해 검사하고, 확장에서는 Unity 브리지가 Unity의 실제 컴파일 오류를 더합니다.

</details>

<details>
<summary><b>내 코드가 밖으로 나가나요?</b></summary>

<br />

아닙니다. Web IDE의 Workspaces는 브라우저(IndexedDB)에 저장되고 올라가지 않습니다. 확장은 프로젝트를 내 PC에서 읽고 어디에도 보내지 않습니다. 텔레메트리도 없습니다.

</details>

<details>
<summary><b>어떤 렌더 파이프라인과 Unity 버전을 지원하나요?</b></summary>

<br />

URP와 Built-in 렌더 파이프라인의 include입니다. Web IDE는 최신 Unity 하나만 보여 줍니다. 확장은 프로젝트의 Unity 버전을 따르고([VS Code 확장](#vs-code-확장)의 *지원하는 Unity 버전*), HDRP 파일도 정의·hover·자동 완성은 되지만 렌더링 환경 모델은 없습니다.

</details>

<details>
<summary><b>블록이 흐린데 내 프로젝트에서는 컴파일돼요.</b></summary>

<br />

Web IDE에서는 **Analyzer**의 키워드와 렌더링 환경을 확인해 주세요. 내 프로젝트와 다를 수 있습니다. 같은데도 다르거나, 확장이 프로젝트 설정으로도 틀린다면 파일, 줄, 키워드를 적어 [이슈를 열어](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml) 주세요.

</details>

## 기여하기

버그 신고, 아이디어, 번역, 코드 모두 환영합니다. 영어나 한국어로 쓰면 됩니다.

- **이슈부터 엽니다**: [버그 신고](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml) 또는 [기능 제안](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=feature_request.yml). Web IDE인지 확장인지 적어 주세요. 기능은 `accepted` 라벨이 붙은 뒤에 PR을 보내 주세요. 오타와 번역은 바로 PR을 보내도 됩니다.
- **PR은 기본 브랜치인 `main`으로** 보냅니다. `production`은 배포된 사이트라 배포할 때만 바뀝니다.
- **AI 도구를 써도 됩니다**: PR에 사용 여부를 밝히고, 이슈에 필요한 만큼만 작게 고치고, [AGENTS.md](../../AGENTS.md)의 컨벤션을 따라 주세요.
- 질문과 아이디어는 [Discussions](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/discussions), 보안 문제는 [SECURITY.md](../../SECURITY.md)를 봐 주세요.

자세한 내용은 [CONTRIBUTING.md](../../CONTRIBUTING.md)에 있습니다(영어).

## 개발

필요한 것: Node.js 22.18 이상(또는 24.12 이상), pnpm 11. 저장소는 pnpm workspace이고, 명령은 루트에서 실행합니다.

```bash
pnpm install
pnpm dev        # http://localhost:4321/ 의 Web IDE (필요하면 셰이더 색인부터 만든다)
pnpm build      # dist/에 정적 사이트
pnpm typecheck  # 엔진만 먼저, 그다음 전체 타입 검사
pnpm test:core  # 분석기 테스트
pnpm verify     # 전체 검사, 약 3분
```

🚧 *확장 빌드, 디버그(`F5`), 패키징 명령.*

| 경로 | 내용 |
|---|---|
| `libs/engine/` | 분석 엔진(`@clerin/shader-engine`) |
| `libs/language-server/` | 언어 서버: LSP 어댑터, 스케줄러, 프로젝트 문맥. npm에도 낸다 |
| `libs/include-graph/` | Web IDE와 확장이 함께 쓰는 include 그래프 |
| `apps/site/` | Web IDE(`@clerin/shader-site`), Astro + Monaco Editor |
| `apps/vscode/` | VS Code 확장: 클라이언트, Webview, TextMate 문법, 시험용 프로젝트, 그리고 `docs/`의 개발 계획 |
| `unity-bridge/` | Unity 에디터 브리지(C#, UPM 패키지) |
| `tools/` | 셰이더 색인 생성기, 검사, Unity 오라클 도구 |
| `Packages/` | Web IDE가 보여 주는 Unity 셰이더 소스 |
| `release/index-v6/` | 사이트 배포가 쓰는 셰이더 색인(`pnpm release:index`로 만든다) |

배포: Web IDE는 `production` 브랜치에서 배포하고 `vX.Y.Z` 태그를 답니다. 확장은 `main`의 `vscode-vX.Y.Z` 태그에서 같은 VSIX를 VS Code Marketplace와 Open VSX에 냅니다.

개발 문서는 [docs/README.md](../README.md)와 [docs/architecture/OVERVIEW.md](../architecture/OVERVIEW.md)부터 보면 됩니다.

## 라이선스와 출처

- 이 프로젝트의 코드와 문서는 © 2026 Clerin이며 [Apache License 2.0](../../LICENSE)을 따릅니다. 적용되지 않는 부분은 [NOTICE](../../NOTICE)에 있습니다.
- [`Packages/`](../../Packages/)의 셰이더 소스는 © Unity Technologies이며 각 패키지에 든 라이선스를 따릅니다(URP와 Core는 [Unity Companion License](https://unity.com/legal/licenses/unity-companion-license)). 사이트에서 보여 주고 분석하려고 포함했으며 Apache License의 적용을 받지 않습니다. 여기서 만든 색인(`release/index-v6/`, `apps/site/public/generated/`)도 원래 소스의 조건을 따릅니다. 확장에는 이 소스를 넣지 않고, 내 프로젝트에 있는 사본을 읽습니다.
- Web IDE는 [Astro](https://astro.build/), [Monaco Editor](https://microsoft.github.io/monaco-editor/), [dagre](https://github.com/dagrejs/dagre)로 만들었고 Cloudflare Pages에서 호스팅합니다.
- Unity와 Universal Render Pipeline은 Unity Technologies의, IntelliSense는 Microsoft의 상표입니다. 이 프로젝트는 두 회사와 관계가 없으며 보증을 받지 않았습니다.

<div align="center">

만든 사람: Clerin ([jinhyeonseo01](https://github.com/jinhyeonseo01)) · 도움이 됐다면 ⭐ 하나가 다른 사람이 이 저장소를 찾는 데 도움이 됩니다.

</div>
