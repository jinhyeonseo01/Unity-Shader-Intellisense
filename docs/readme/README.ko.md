<div align="center">

<a href="https://uslearn.clerindev.com/">
  <img src="../../apps/site/public/images/og-card.jpg" alt="Unity Shader Web IDE: Unity 셰이더 소스를 컴파일러가 보는 그대로 브라우저에서 읽기" width="820" />
</a>

<h1>Unity Shader Web IDE</h1>

<p><b>Unity URP·Core 셰이더 소스를 컴파일러가 보는 그대로 브라우저에서 읽습니다.</b><br />
패키지를 넘나드는 정의로 이동, 지금 키워드로 컴파일되는 <code>#if</code> 블록 표시, <code>#include</code> 관계 추적. 설치할 것은 없습니다.</p>

<p>
  <a href="https://uslearn.clerindev.com/"><b>IDE 열기</b></a> ·
  <a href="https://uslearn.clerindev.com/ide/index/">심볼 검색</a> ·
  <a href="https://uslearn.clerindev.com/ide/graph/">include 그래프</a> ·
  <a href="https://uslearn.clerindev.com/ide/workspaces/">워크스페이스</a> ·
  <a href="https://uslearn.clerindev.com/ide/docs/">사용 설명서</a>
</p>

<p>
  <a href="https://uslearn.clerindev.com/"><img alt="Website" src="https://img.shields.io/website?url=https%3A%2F%2Fuslearn.clerindev.com&label=uslearn.clerindev.com" /></a>
  <img alt="Unity 6000.6" src="https://img.shields.io/badge/Unity-6000.6.11f1-000000?logo=unity&logoColor=white" />
  <img alt="URP and Core 17.6.0" src="https://img.shields.io/badge/URP%20%C2%B7%20Core-17.6.0-2f6fb0" />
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

## 왜 만들었나

URP 셰이더 코드는 수백 개의 헤더에 흩어져 있습니다. `Lit.shader`의 Pass 하나가 수십 개 파일을 끌어오고, API 대부분은 매크로로 감싸여 있고, `#pragma multi_compile` 키워드가 어떤 `#if` 블록이 존재할지를 정합니다. GitHub나 텍스트 편집기로 읽으면 정의를 grep으로 찾고, 어느 분기가 컴파일되는지는 추측해야 합니다.

Unity Shader Web IDE는 URP·Core·Built-in 셰이더 소스의 모든 심볼을 미리 색인하고, 전처리기를 Unity처럼 돌립니다. 셰이더 Pass 단위로, 고른 키워드와 플랫폼 define을 넣어서요. `LitPassFragment`에서 `F12`로 `Core.hlsl`까지 따라 내려가고, 특정 렌더링 설정에서 실제로 컴파일되는 코드를 볼 수 있습니다.

## 기능

### 데스크톱 IDE처럼 탐색

함수, 구조체, 매크로, 변수에 마우스를 올리면 시그니처, 선언 바로 위의 주석, 정의된 파일과 줄이 보입니다. `F12`(또는 `Ctrl`+클릭)로 다른 패키지에 있는 정의까지 이동하고, `Alt+←`로 돌아옵니다. Outline은 파일의 함수, 구조체, 매크로를 모두 보여 줍니다.

<img src="../../apps/site/public/images/ide-help/editor-hover.webp" alt="함수에 마우스를 올리면 시그니처와 정의 위치가 보인다" width="720" />

### 키워드가 컴파일하는 코드만 또렷하게

셰이더는 키워드 조합마다 다르게 컴파일됩니다. 머티리얼 프리셋을 고르거나 키워드를 하나씩 켜면, 컴파일되지 않는 `#if` 블록이 흐려집니다. `.hlsl` 헤더는 그것을 include하는 셰이더 Pass 안에서 분석하므로(`LitForwardPass.hlsl` → `Lit.shader`의 ForwardLit Pass) 헤더의 키워드도 맞습니다.

**렌더링 환경**은 URP Asset 인스펙터처럼 동작합니다. 플랫폼(D3D11, Vulkan, Metal…), 렌더링 경로(Forward, Forward+, Deferred), 그림자 캐스케이드·SSAO·데칼 같은 설정을 고르면 Unity가 켜는 키워드와 define을 그대로 켭니다.

<img src="../../apps/site/public/images/ide-help/inactive-code.webp" alt="지금 키워드로 컴파일되지 않는 #if 블록이 흐리게 보인다" width="720" />

### include를 끝까지 추적

**Graph**는 파일 하나를 가운데 두고, 그 파일이 include하는 파일을 오른쪽에, 그 파일을 include하는 파일을 왼쪽에 단계별 열로 보여 줍니다. **전체 구조** 보기로 바꾸면 셰이더가 닿는 모든 파일을 배치하고, Pass 하나만 골라 볼 수도 있습니다. 파일을 우클릭해 **여기까지 경로 보기**를 고르면 "이 헤더는 왜 들어오지?"에 답해 줍니다.

<img src="../../apps/site/public/images/ide-help/graph.webp" alt="Lit.shader를 가운데 둔 include 그래프" width="720" />

### 약 12,000개 심볼 검색

**Index**는 URP·Core·Built-in 패키지의 함수, 매크로, 변수, 구조체, 상수 버퍼, 필드를 종류·패키지·파일 형식으로 걸러 찾습니다. 결과를 누르면 정확한 줄이 열리고, 주요 심볼에는 설명이 담긴 전용 페이지가 있습니다.

<img src="../../apps/site/public/images/ide-help/index.webp" alt="심볼 검색 결과" width="720" />

### Workspaces에서 직접 셰이더 작성

**Workspaces**는 브라우저 안의 가상 `Assets/` 폴더입니다. URP 헤더를 include하면 hover, 정의로 이동, 키워드 분석이 똑같이 동작하고, 입력하는 동안 자동 완성과 매개변수 힌트가 나옵니다. 워크스페이스를 여러 개 두고, URP Unlit 템플릿으로 시작하거나 패키지 셰이더를 복사해 오고, 전체를 ZIP으로 가져오거나 내보낼 수 있습니다. 파일은 브라우저(IndexedDB)에 저장되고 어디에도 올라가지 않습니다.

<img src="../../apps/site/public/images/ide-help/workspaces.webp" alt="Workspaces에서 셰이더를 편집하는 화면" width="720" />

### 그 밖에

- **코드 위치 공유**: *링크 복사*는 파일과 줄이 담긴 주소를, *임베드 복사*는 선택한 줄만 보여 주는 `<iframe>` 코드를 복사합니다.
- **10개 언어**: English, 한국어, 日本語, 简体中文, 繁體中文, Русский, Français, Español, Português (Brasil), Deutsch.
- **휴대폰에서도**: 좁은 화면에 맞는 배치로 바뀝니다.
- **로그인·설치 없음**: 모두 브라우저에서 돌아갑니다. 분석기는 Web Worker에서 돌아서 편집기가 멈추지 않습니다.

## 셰이더 소스

사이트는 Unity 버전 하나의 소스만 보여 주며, 에디터 내장 패키지에서 수정 없이 가져왔습니다.

| 패키지 | 버전 | IDE 안의 경로 |
|---|---|---|
| Universal RP (`com.unity.render-pipelines.universal`) | 17.6.0 | `Packages/com.unity.render-pipelines.universal/…` |
| URP Config (`com.unity.render-pipelines.universal-config`) | 17.6.0 | `Packages/com.unity.render-pipelines.universal-config/…` |
| Core RP (`com.unity.render-pipelines.core`) | 17.6.0 | `Packages/com.unity.render-pipelines.core/…` |
| Built-in CGIncludes (예전 `.cginc`) | Unity 6000.6.11f1 | `<BUILTIN>/…` |

새 Unity 버전이 나오면 소스와 색인을 나란히 두지 않고 새 버전으로 바꿉니다.

## 단축키

| 키 | 동작 |
|---|---|
| `F12`, `Ctrl(Cmd)`+클릭, `Ctrl(Cmd)+Enter` | 정의로 이동 |
| `Alt+←` / `Alt+→` | 뒤로 / 앞으로 |
| `/`, `Ctrl(Cmd)+P` | 파일 검색 |
| `Ctrl(Cmd)+Space` | 자동 완성 |
| `F1`, `Ctrl(Cmd)+Shift+P` | 명령 목록 |

전체 단축키와 화면별 사용법은 [사용 설명서](https://uslearn.clerindev.com/ide/docs/)에 있습니다.

## 한계

- 분석은 Unity 전처리기와 컴파일러 앞단을 본뜬 모델이지 실제 컴파일러가 아닙니다. 코드를 읽을 뿐, 셰이더를 컴파일하거나 렌더링하지 않습니다.
- Shader Graph(`.shadergraph`) 파일은 보이지 않고 분석하지 않습니다. ShaderLab 블록(`Properties`, 렌더 상태)은 색만 칠하고 타입 검사는 하지 않습니다.
- 자동 완성과 매개변수 힌트는 Workspaces에서 동작합니다. 패키지 파일은 읽기 전용입니다.
- 키워드를 여러 개 함께 켰을 때 현재 파일 *밖*의 참조는 근사치입니다. 편집기가 현재 파일에 칠하는 결과는 정확합니다.

정의가 틀렸거나 블록이 잘못 흐려졌다면 파일, 줄, 키워드를 적어 [이슈를 열어](https://github.com/jinhyeonseo01/Unity-Shader-Web-IDE/issues) 주세요.

## 기여하기

버그 신고, 아이디어, 번역, 코드 모두 환영합니다. 영어나 한국어로 쓰면 됩니다.

- **이슈부터 엽니다**: [버그 신고](https://github.com/jinhyeonseo01/Unity-Shader-Web-IDE/issues/new?template=bug_report.yml) 또는 [기능 제안](https://github.com/jinhyeonseo01/Unity-Shader-Web-IDE/issues/new?template=feature_request.yml). 기능은 `accepted` 라벨이 붙은 뒤에 PR을 보내 주세요. 오타와 번역은 바로 PR을 보내도 됩니다.
- **PR은 기본 브랜치인 `main`으로** 보냅니다. `production`은 배포된 사이트라 배포할 때만 바뀝니다.
- **AI 도구를 써도 됩니다**: PR에 사용 여부를 밝히고, 이슈에 필요한 만큼만 작게 고치고, [AGENTS.md](../../AGENTS.md)의 컨벤션을 따라 주세요.
- 질문과 아이디어는 [Discussions](https://github.com/jinhyeonseo01/Unity-Shader-Web-IDE/discussions), 보안 문제는 [SECURITY.md](../../SECURITY.md)를 봐 주세요.

자세한 내용은 [CONTRIBUTING.md](../../CONTRIBUTING.md)에 있습니다(영어).

## 개발

필요한 것: Node.js 22.18 이상(또는 24.12 이상), pnpm 11.

```bash
pnpm install
pnpm dev        # http://localhost:4321/ (필요하면 셰이더 색인부터 만든다)
pnpm build      # dist/에 정적 사이트
pnpm verify     # 전체 검사, 약 3분
```

| 경로 | 내용 |
|---|---|
| `libs/engine/` | 순수 TypeScript 분석기: 렉서 → 전처리기(매크로 전개, Unity Pass 규칙, 주입 define) → 파서 → 바인더·타입 → 서비스(정의, hover, 시맨틱 토큰). 색인 생성기(Node)와 분석 워커(브라우저)가 함께 쓴다 |
| `tools/build-index.mjs` | `Packages/`에서 셰이더 색인을 만든다 |
| `apps/site/src/scripts/shader-ide/` | IDE 화면(Astro + Monaco Editor) |
| `apps/site/src/scripts/reference-graph/` | include 그래프 |
| `apps/vscode/docs/` | 같은 엔진으로 만들 VS Code 확장의 개발 계획(아직 출시 전) |
| `Packages/` | Unity 셰이더 소스(위의 셰이더 소스 표) |

개발 문서는 [docs/README.md](../README.md)와 [docs/architecture/OVERVIEW.md](../architecture/OVERVIEW.md)부터 보면 됩니다.

## 출처와 라이선스

- 이 프로젝트의 코드와 문서는 © 2026 Clerin이며 [Apache License 2.0](../../LICENSE)을 따릅니다. 적용되지 않는 부분은 [NOTICE](../../NOTICE)에 있습니다.
- [`Packages/`](../../Packages/)의 셰이더 소스는 © Unity Technologies이며 각 패키지에 든 라이선스를 따릅니다(URP와 Core는 [Unity Companion License](https://unity.com/legal/licenses/unity-companion-license)). 사이트에서 보여 주고 분석하려고 포함했으며 Apache License의 적용을 받지 않습니다. 여기서 만든 색인(`release/index-v6/`, `apps/site/public/generated/`)도 원래 소스의 조건을 따릅니다.
- [Astro](https://astro.build/), [Monaco Editor](https://microsoft.github.io/monaco-editor/), [dagre](https://github.com/dagrejs/dagre)로 만들었고 Cloudflare Pages에서 호스팅합니다.
- Unity와 Universal Render Pipeline은 Unity Technologies의 상표입니다. 이 프로젝트는 Unity Technologies와 관계가 없으며 보증을 받지 않았습니다.

만든 사람: Clerin ([jinhyeonseo01](https://github.com/jinhyeonseo01))
