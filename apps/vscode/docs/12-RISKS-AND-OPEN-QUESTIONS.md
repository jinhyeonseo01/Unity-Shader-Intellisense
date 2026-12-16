# 12. 위험, 정할 것, 확인할 것

결정이 나면 해당 문서를 고치고 그 항목을 "정한 것"으로 옮긴다.

## 1. 정한 것

| # | 결정 | 날짜 | 반영한 곳 |
|---|---|---|---|
| D1 | 한 저장소(모노레포)에 엔진, 언어 서버, 사이트, 확장을 패키지로 둔다. 0단계 끝에 재배치한다. 공개(Apache-2.0) | 2026-12-15 | 13 §1, §2, 11 |
| D2 | 지원 범위는 등급제. 1등급 최신 Unity 6 정식판과 최신 LTS, 2등급 그 밖의 Unity 6와 2022.3 LTS | 2026-12-15 | 01 §5 |
| D3 | 표시 이름 "Shader IntelliSense for Unity", 게시자 `clerin`. 게시 전에 상표를 확인한다(R10) | 2026-12-15 | 13 §6.2 |
| D4 | 사이트도 논리 경로 파일 ID로 옮긴다(색인 v6). 두 체계를 함께 두지 않는다 | 2026-12-15 | 06 §6, 11 0f |
| D5 | 에디터를 못 찾으면 안내만 한다. 내장 CGIncludes 사본을 넣지 않는다 | 2026-12-15 | 04 §2, 13 §7 |
| D6 | 변형 전체 진단의 기본값은 `onSave` | 2026-12-15 | 03 §5, 05 §4.1 |
| D7 | 브리지는 Git URL 설치로 시작하고, 쓰는 사람이 늘면 OpenUPM | 2026-12-15 | 05 §5, 13 §6.2 |
| D8 | 텔레메트리 없음. 1.0 때 다시 본다 | 2026-12-15 | 13 §6.2 |
| D9 | 저장소 이름은 `Unity-Shader-Intellisense`(2026-12-16에 `Unity-Shader-Web-IDE`에서 바꿨다. 처음에는 그대로 두기로 했다). 사이트 이름은 Unity Shader Web IDE 그대로다. README가 사이트와 확장을 함께 소개한다 | 2026-12-16 | 13 §8 |
| D10 | 확장은 `main`의 태그 `vscode-vX.Y.Z`에서 낸다. 브랜치 구조(`dev` → `main` → `production`)는 그대로 | 2026-12-15 | 13 §6 |
| D11 | CI를 두지 않는다. 지금처럼 push 전에 로컬에서 검사하고, 확장도 로컬에서 게시한다 | 2026-12-15 | 13 §5, §6.2 |
| D12 | 라이브러리 패키지는 `libs/`에 둔다(`packages/` 아님: 대소문자를 가리지 않는 Windows·macOS에서 Unity의 `Packages/`와 같은 폴더다). 패키지 이름은 `@clerin/shader-*` | 2026-12-16 | 13 §3, 03 §6 |
| D13 | 1단계 의존성: `vscode-languageserver` 11, `vscode-languageserver-textdocument`, `vscode-languageclient` 12, esbuild 0.27(사이트와 같은 줄), `@vscode/test-electron`, `@vscode/vsce`, `@types/vscode`. mocha는 쓰지 않는다(e2e 실행기는 작게 직접). `ovsx`는 첫 게시 때 | 2026-12-16 | 03 §6 |
| D14 | 최소 VS Code는 1.91(`vscode-languageclient` 12가 요구하는 버전). `engines.vscode`, `@types/vscode`, e2e 시험의 VS Code 버전을 함께 올린다 | 2026-12-16 | `apps/vscode/AGENTS.md` |
| D15 | 언어 ID는 VS Code 내장 `hlsl`(`.hlsl`, `.hlsli`, `.cginc`, `.compute`)과 `shaderlab`(`.shader`)을 쓴다. 확장은 언어를 새로 등록하지 않는다. 문법은 카탈로그에서 만들어 내장 문법을 대신한다(같은 scopeName). 내장에 없는 `.raytrace`·`.urtshader`는 `hlsl`에 확장자만 더하고, 서버는 분석하지 않는다 | 2026-12-16 | 03 §7 |
| D16 | VS Code e2e 시험은 `pnpm verify`에 들어간다(`verify:vscode`). 묶은 VSIX를 새 프로필에 설치하고, 지원하는 가장 오래된 VS Code에서 돈다 | 2026-12-16 | 13 §5 |
| D17 | 편집기 동작: F12는 지금 프로필의 정의 하나, "선언으로 이동"은 꺼진 갈래까지 전부. `#pragma` 줄의 키워드 값은 CodeLens가 아니라 인레이 힌트. 비활성 흐리게는 전용 알림 + 데코레이션이고, 알림을 모르는 클라이언트에는 `Unnecessary` 진단. 패키지 파일은 실제 파일로 열고 `files.readonlyInclude`로 읽기 전용 | 2026-12-16 | 08 §7~§10, 04 §4 |
| D18 | 키워드 값은 프로젝트(렌더링 환경, 머티리얼, 브리지)가 정하고 사용자는 미리보기로 바꿔 본다. Rider의 상호작용(키워드 상태 모양, 키워드 위 켜고 끄기, 꺼진 갈래 힌트, include 지점 문맥 표기, 되돌리기 범위, 단축키)은 가져오고, 값을 손으로만 고르는 모델은 따르지 않는다 | 2026-12-16 | 05 §3, 08 §9, 01 §4 |
| D19 | TextMate 문법은 VS Code가 쓰는 토큰화기(`vscode-textmate`, `vscode-oniguruma`, `engines.vscode`에 든 버전)를 개발 의존성으로 두고 `verify:vscode`에서 상시 검사한다. 꺼진 매크로 이름은 토큰 색이 아니라 비활성 코드와 같은 흐림 데코레이션으로 그린다 | 2026-12-16 | 03 §7, 08 §10 |
| D20 | 머티리얼 키워드는 셰이더마다 하나인 머티리얼 칸이 정한다. 기본값은 새 머티리얼(Properties 기본값과 키워드 드로어로 계산)이고, 프로젝트 `.mat`, URP 셰이더 내장 프리셋(오라클로 측정), 사용자 프리셋, 브리지가 넘기는 선택한 머티리얼로 바꾼다. 여러 머티리얼을 합치거나 말없이 하나를 고르지 않는다 | 2026-12-17 | 05 §3.4, 11 3~5단계 |

## 2. 정할 것

| 항목 | 문서 | 언제까지 |
|---|---|---|
| 사이드바(확장 탭) 구성: 뷰의 수와 묶음, 렌더링 환경을 Webview 폼으로 둘지 트리 + QuickPick으로 둘지, 셰이더 라이브러리를 사이드바에 둘지 탐색기에 둘지, include 계층이 활성 편집기를 따를 때 고정하는 법 | 10 §2 | 4단계 전 |
| 미리보기와 머티리얼 칸의 값을 어디에 남기나(창을 다시 열어도 남는가, 작업 공간 상태인가 파일인가), 사용자 프리셋을 어디에 두나(작업 공간 상태, 사용자 설정, 프로젝트 안 파일) | 05 §3, §3.4 | 4단계 전 |
| 서버가 쓰는 문장(호버의 안내, 키워드 상태, 비활성 코드를 진단으로 받는 클라이언트의 메시지)을 편집기 언어로 옮기는 방법: `initialize`의 `locale`과 서버 쪽 문구 표, 그 표를 어디에 두고 무엇으로 검사하나(사이트 `i18n`, `package.nls`와의 관계). 정할 때까지 서버의 호버와 시그니처 도움말에는 코드, 파일 이름, 소스 주석만 있다. 진단 메시지는 사이트처럼 엔진의 영어 그대로다 | 08 §8, 08 §9, 10 §6 | 4단계 전 |

## 3. 위험

| # | 위험 | 영향 | 줄이는 법 |
|---|---|---|---|
| R1 | 패키지 우선순위(`embedded`, `local`, `local-tarball`)가 lock에 기록되는 방식과 겹칠 때의 승자를 잘못 안다 | 엉뚱한 사본을 분석 | Unity 6000.7.0f1로 확인했다(04 §3). 단위 테스트가 그때 Unity가 쓴 lock으로 고정한다. 다른 Unity 버전은 지원 범위를 넓힐 때 확인 |
| R2 | `Library/`가 없는 프로젝트(클론 직후) | 패키지 해석 실패 | 예비 경로와 안내 문구(04 §3) |
| R3 | 에디터 위치 찾기 실패(Hub 추가 경로, macOS·Linux) | 내장 include 해석 불가 | 설정 + 안내. Windows의 Hub 기록 파일은 확인했다(04 §2). macOS·Linux는 §4 |
| R4 | 에셋 YAML 필드가 URP 버전마다 다름, 바이너리 직렬화, 활성 빌드 타깃 읽기 | 기본 환경이 틀림 | 파일에 없는 필드는 Unity처럼 URP C#의 초기값으로 읽는다(Unity 6000.7.0f1이 읽은 값과 fixture로 대조). 바이너리 파일이나 없는 에셋은 알리고 PC 템플릿으로 대신한다. 빌드 타깃은 `Library/`의 바이너리 파일이라 읽지 못하고 기본 플랫폼을 쓴다. 버전별 대응표(04 §6), 브리지 우선 |
| R5 | 분석하지 않은 패키지(Shader Graph 라이브러리, HDRP, 서드파티)의 정확도 | 정의·흐리게가 틀림 | 패키지별 표본 검토(사이트 `review:sample` 방식)를 단계 3 전에 |
| R6 | 첫 분석 시간과 기억 장치, 색인 시간(사용자 PC, 많은 패키지) | 느린 확장 | `check-perf-core` 기준 측정을 서버에서, 캐시 상한(06 §3.3) |
| R7 | 주입 define이 Unity 버전마다 다름 | 2등급 버전에서 흐리게가 틀림 | 버전별 실측 표, 브리지의 `defines.json`(05 §5) |
| R8 | 증분 분석(접두 스냅숏)이 전처리기·파서·바인더 구조를 크게 바꾼다 | 회귀 | 사이트 `check:oracle`, `check:file-view --profiles`, 골든 테스트가 모두 같은 결과인지로 지킨다. 스냅숏 있음/없음 결과 비교 테스트 |
| R9 | 진단의 거짓 양성(특히 error) | 신뢰를 잃는다 | Unity가 error를 내는 것만 error(06 §5), 패키지 셰이더 전체에서 error 0 검사 |
| R10 | 상표: 확장 이름 "Shader IntelliSense for Unity"와 아이콘. "Unity"는 Unity의, "IntelliSense"는 Microsoft의 이름이다 | 게시 거절, 이름 변경 요청 | 게시 전에 Unity 상표 지침 확인. "IntelliSense"는 Marketplace에 같은 꼴의 이름이 많지만 조건은 **확인 필요**. 아이콘에 Unity 로고를 쓰지 않는다 |
| R11 | Unity 소스 재배포 | 라이선스 | 확장에 넣지 않는다(13 §7) |
| R12 | 사이트와 확장이 같은 코어를 바꾸며 충돌 | 사이트 회귀, 확장 깨짐 | 한 저장소라 코어를 바꾸는 변경이 두 사용처를 함께 고치고, `pnpm verify`가 둘 다 검사한다(13 §4, §5) |
| R13 | CI가 없어 외부 PR이나 급한 변경에서 검사를 빠뜨린다 | 회귀가 `main`에 들어간다 | 머지 전에 로컬에서 `pnpm verify`(엔진이 바뀌면 전부). 빠뜨림이 잦아지면 CI를 다시 본다(D11) |
| R14 | pnpm workspace에서 VSIX 묶기 | VSIX에 파일이 빠지거나 `node_modules`가 들어가 커진다 | esbuild로 번들하고 `vsce package --no-dependencies`. 게시 전에 VSIX 내용 목록을 확인(13 §6.2) |
| R15 | 문법 e2e 시험이 VS Code 내부 명령 `_workbench.captureSyntaxTokens`(VS Code의 colorizer 시험이 쓰는 것)로 스코프를 읽는다. 공개 API가 아니다 | VS Code를 올리면 시험이 깨질 수 있다 | 스코프 검사는 Node에서 `vscode-textmate`로 한다(`scripts/check-grammars.mjs`). e2e는 VS Code가 확장의 문법을 쓰는지만 스코프 셋으로 보고, `engines.vscode`의 버전에서만 돈다(D14). 올릴 때 깨지면 이 시험만 고치거나 뺀다 |

## 4. 확인 필요 (사실 확인)

| 항목 | 어디서 쓰나 | 확인 방법 |
|---|---|---|
| 한 키워드 그룹에서 둘 이상 켜졌을 때(머티리얼, 전역 키워드) Unity가 쓰는 키워드 | 08 §9 | 오라클 프로젝트 |
| Unity가 새 머티리얼을 만들 때(프로젝트 창의 Create › Material, 셰이더 바꾸기, `new Material`) 키워드 드로어의 기본 키워드를 `m_ValidKeywords`에 넣는가. `CustomEditor`가 있으면 ShaderGUI가 대신 정하는가 | 05 §3.4 | 오라클 프로젝트 |
| 머티리얼 변형(`m_Parent`가 있는 `.mat`)의 키워드가 그 파일에 다 적히는가, 부모에서 받아야 하는가 | 09 §2 | 오라클 프로젝트 |
| Unity 에디터의 로컬 문서(설치했을 때) 위치와 ShaderLab 명령별 페이지 이름 | 08 §8 | 설치본 확인 |
| 확장 단축키(키워드 고르기, 미리보기 되돌리기)의 키 조합이 VS Code 기본 단축키와 겹치지 않는가 | 08 §9 | 4단계 전, 기본 단축키 목록 |
| Webview 안에서 Web Worker를 쓸 수 있나 | 10 §5 | 작은 시험 확장 |
| Webview에서 파일 아이콘 테마를 쓸 수 있나 | 10 §5 | 같음 |
| macOS·Linux에서 Hub의 설정 폴더(`secondaryInstallPath.json`)와 에디터 폴더 구조. Windows는 확인했다 | 04 §2 | macOS·Linux에서 Hub로 설치해 보기 |
| macOS 에디터의 CGIncludes 경로 | 04 §2 | 설치본 확인 |
| 에디터가 그리는 그래픽 API: Player 설정의 데스크톱 목록 첫째를 따르는가(`ProjectSettings/ProjectSettings.asset`의 `m_BuildTargetGraphicsAPIs`, 텍스트라 읽을 수 있다), 자동일 때 OS마다 무엇인가(Unity 6의 Windows 기본이 DX11인가 DX12인가). 따른다면 `auto`가 그 목록을 읽는다 | 11 1단계에서 남긴 것(플랫폼 설정) | 오라클 프로젝트에서 목록을 바꿔 `SHADER_API_*` 확인 |
| `ShaderUtil.GetShaderMessages` 계열의 지원 버전과 줄 정보 | 05 §5 | 오라클 프로젝트 |
| ShaderLab 대소문자 구분, 기본값 모양, `Queue` 식, `PackageRequirements` 동작, 같은 `LightMode` 두 Pass | 07 §2, §4, §5 | 잘못된 입력 묶음을 Unity로 가져오기(07 §6) |
| 렌더 상태를 공개 API로 읽을 수 있나 | 07 §6 | 오라클 프로젝트 |
| 값 반환 함수의 return 누락에 대한 FXC/DXC 동작 | 08 §4.1 | 컴파일 메시지 비교 |
| 심볼 설명을 다른 버전에 그대로 보여도 되는 규칙 | 04 §6 | 버전별 정의 비교 |
| OpenUPM이 저장소 하위 폴더(`unity-bridge/`)의 패키지를 받나 | 13 §6.2 | OpenUPM 문서, 브리지를 올리기 전 |
| 하위 폴더(`apps/vscode/`) README의 상대 링크가 Marketplace에서 맞게 바뀌나 | 13 §6.2 | `vsce`의 `--baseContentUrl`, 첫 게시 전 |
