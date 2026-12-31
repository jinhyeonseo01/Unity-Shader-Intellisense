---
title: 검증·빌드 명령 사용법
status: active
updated: 2026-12-26
---

# 검증·빌드 명령 사용법

어떤 상황에서 어떤 명령을 어떤 순서로 돌리는지 정리한다. 시간은 i7-14700KF(28 스레드)에서 잰 값이다(2026-12-26. Unity가 필요한 명령은 만든 때의 값). 무거운 검사는 CPU 코어에 나눠 돌기 때문에 코어 수가 적으면 더 오래 걸린다.

## 1. 먼저 알아둘 것

- **색인(Index v6)은 입력이 바뀔 때만 다시 만든다.** 입력은 `Packages/`, `libs/engine/src/`, `tools/_lib/package-source-files.mjs`, `tools/build-index.mjs`, 그리고 생성기가 불러오는 `tools/_lib` 파일 4개다(`INDEX_INPUTS`, `tools/_lib/index-build.mjs`). 다시 만들 때는 약 36초가 걸린다.
  - `pnpm build`, `pnpm dev`, `pnpm test:core`, `pnpm check:index`는 색인이 낡았으면 알아서 먼저 만든다.
  - `pnpm check:file-view`는 이미 만들어진 색인을 읽기만 한다. 분석기를 고쳤다면 `node tools/ensure-index.mjs`나 `pnpm test:core`를 먼저 돌린다.
- **빌드가 필요한 검사가 있다.** `check:site`(SEO·레이아웃·Cloudflare 한도)는 `dist/`를 검사하므로 `pnpm build` 뒤에 돌린다.
- **포함 관계.** `check:file-view --profiles`에는 기본 `check:file-view`가 들어 있고, `check:site`에는 `pnpm check`(astro check)가 들어 있다. 둘을 같이 돌릴 필요는 없다.
- **`production`에 push하면 실제로 배포된다.** `production`은 배포할 때만 `main`을 머지하는 브랜치다(작업은 `dev`, 통합은 `main`). Cloudflare Pages가 사이트를 빌드해서 배포한다. Cloudflare 빌드는 검사를 돌리지 않고 색인도 만들지 않으므로, push 전에 `pnpm verify`를 통과시키고 `pnpm release:index`의 결과를 커밋한다.

## 2. 명령 목록

### 무거움 (30초 이상)

| 명령 | 시간 | 무엇을 잡나 |
|---|---|---|
| `pnpm verify:vscode` | 2분 | VS Code 확장: 언어 서버 단위 테스트(`test:server`), esbuild 번들, VSIX 파일 목록 확인과 묶기, VSIX를 설치한 VS Code(지원하는 가장 오래된 버전)에서 e2e 시험. 처음에는 그 VS Code를 `apps/vscode/.vscode-test/`에 받는다(131MB). e2e 시험 파일의 이름을 주면(`pnpm verify:vscode dashboard symbols`) 번들과 VSIX만 다시 만들고 그 시험만 돌린다. 고치는 중에는 이것으로 확인하고, 이름 없이 전체를 돌리는 것은 커밋이나 릴리스 전에 한다 |
| `pnpm check:file-view --profiles` | 92초 | 패키지 파일 598개의 색·어둡게 표시가 색인과 실시간 분석에서 같은지 확인한다. 키워드 프로파일 10,322개도 함께 본다 |
| `pnpm check:index` | 42초 | 새로 만든 색인과 현재 색인이 바이트 단위로 같은지(결정성) 본다. 파일 수, 중복 심볼 id, 색인만으로 답하는 골든 조회도 검사한다 |
| `pnpm build` | 31초 | 사이트 정적 빌드다. 색인이 낡았으면 36초가 더 걸린다 |
| `pnpm build:index` | 36초 | 색인을 무조건 다시 만든다. `--parse-errors`를 주면 파싱이 실패한 위치를 모두 보여 준다 |
| `pnpm check:environment-oracle` | 42초 | 렌더링 환경(플랫폼·URP 설정·엔진 설정)별 활성·비활성 줄 판단을 Unity 실측과 대조한다 |

### 중간 (5~20초)

| 명령 | 시간 | 무엇을 잡나 |
|---|---|---|
| `pnpm check:site` | 10초 | 타입 검사(astro check), SEO(sitemap·canonical·noindex·페이지 누락), IDE 레이아웃, Cloudflare Pages 파일 수 한도. 빌드한 뒤에 돌린다 |
| `pnpm check` | 12초 | astro check(타입)만 |
| `pnpm test:core` | 11초 | 분석 코어 단위·골든 테스트(`libs/engine/tests/`). 색인이 낡았으면 처음에 36초가 붙는다(테스트 파일이 동시에 필요로 해도 한 번만 만든다) |
| `pnpm typecheck` | 10초 | 타입 검사 여섯 번: 엔진만 DOM·Node 타입 없이(`libs/engine/tsconfig.json`), 언어 서버, 명령 `shaderis`, VS Code 확장, 확장의 그래프 화면(`apps/vscode/webview`)을 각자의 설정으로, 그리고 나머지 저장소(`tsconfig.json`) |
| `pnpm test:server` | 9초 | 언어 서버 단위 테스트(`libs/language-server/tests/`): Unity 프로젝트·에디터·패키지 찾기, 색인, 언어 기능. 시험마다 임시 폴더에 작은 Unity 프로젝트를 만든다 |
| `pnpm test:cli` | 12초 | 명령 `shaderis`(`apps/cli/tests/`): 답의 모양, 인자, 훅, MCP 서버, URP 프로젝트에서 자주 하는 실수의 모음 |
| `pnpm check:host-bridge` | 16초 | 헤더를 혼자 해석할 때와 호스트 Pass 안에서 해석할 때의 미해석 비율을 비교한다 |
| `pnpm check:core-preprocess` | 16초 | 패키지 전체를 전처리·파싱하고 진단 통계를 낸다 |
| `pnpm check:file-view` | 8초 | `--profiles`에서 키워드 프로파일을 뺀 기본 검사 |
| `pnpm check:keywords` | 9초 | 키워드 목록·프리셋이 패키지에 실제로 선언된 키워드와 맞는지 본다 |
| `pnpm check:runtime` | 13초 | 뷰어 런타임 검사 11개: 모델 수명, 진행 표시, 색인 재시도, 최근 기록, 워크스페이스 템플릿, 워크스페이스 저장(여러 탭 포함), include 그래프 모델, Monaco 기능 포함 여부, ShaderLab 토큰, 쓰지 않는 의존성, 번역(`check:i18n`) |

### 설치한 Unity나 오라클 프로젝트가 필요한 것

`verify`에 들지 않는다. 오라클 프로젝트는 `tools/oracle/unity-project`이고, Unity로 한 번 열어 `Library/PackageCache`가 있어야 한다.

| 명령 | 시간 | 무엇을 하나 |
|---|---|---|
| `pnpm check:unity-bridge --unity <Unity.exe>` | — | 임시 프로젝트에 Unity 패키지를 설치하고 에디터를 띄워 확장과 주고받는 값을 확인한다 |
| `pnpm check:urp-keywords` | 약 1초 | URP와 Core의 C#이 켜고 끄는 전역 키워드를 렌더링 환경의 규칙과 비교한다. Unity를 실행하지 않는다. 다른 위치의 패키지는 `--packages <폴더>`로 준다. 쓰는 때와 결과를 읽는 법은 [UNITY_PACKAGE_UPDATE.md](UNITY_PACKAGE_UPDATE.md) §4 |
| `pnpm check:server-environment` | — | 렌더링 환경 사례를 언어 서버의 경로로 재생해 활성 줄을 Unity와 대조한다 |
| `pnpm check:server-latency` | — | 색인과 변형 검사가 도는 동안 완성이 답하는 시간을 잰다. 목표를 넘으면 실패한다 |
| `pnpm review:server-sample` | — | 정의 이동 표본의 검토 표와 응답 시간을 만든다. `docs/reviews/`에 파일이 생긴다(`--out`으로 바꾼다) |
| `pnpm check:urtshader`, `pnpm check:raytrace` | — | 설치된 패키지의 `.urtshader`와 HDRP의 `.raytrace`를 분석해 오류 진단이 없는지 본다 |
| `pnpm oracle:rendering-settings --unity <Unity.exe>` | — | URP 설정 fixture를 Unity가 읽은 값으로 고정 자료를 다시 만든다. 대조는 `pnpm test:server`가 한다 |
| `pnpm oracle:rendering-keywords --unity <Unity.exe>` | 약 4분 | 렌더링 설정을 바꿔 가며 그려서 URP가 Pass마다 켜는 키워드를 잰다. 에디터 셋을 함께 띄우고 임시 프로젝트를 쓴다. Windows에서 돈다. 대조는 `pnpm test:core`가 한다 |
| `pnpm oracle:material-defaults --unity <Unity.exe>` | — | 새 머티리얼의 키워드와 URP 프리셋을 다시 잰다. 대조는 `pnpm test:core`가 한다 |
| `pnpm oracle:templates --unity <Unity.exe>` | 약 3분 | 워크스페이스 템플릿(`.shader`, `.hlsl`·`.hlsli`는 감싼 `.shader`로)을 설치한 Unity로 컴파일한다. `*.deprecated.hlsl`의 include guard를 미리 정의해 지원 중단된 URP API를 쓰면 실패한다. Unity가 있어야 해서 `verify`에 없다 |
| `pnpm oracle:mistakes --unity <Unity.exe>` | 약 1분 | 실수 모음(`apps/cli/tests/mistakes/cases.mjs`)의 파일을 Unity가 컴파일하는지 물어 기대와 비교한다. 대조는 `pnpm test:cli`가 한다 |
| `pnpm oracle:shaderlab --unity <Unity.exe>` | 약 1분 | 패키지 `.shader`와 `tools/checks/oracle/shaderlab/probes/`를 Unity로 읽어 ShaderLab 오라클(`oracle.json`)을 다시 만든다. 대조는 `pnpm test:core`가 한다 |
| `pnpm oracle:material-keywords --unity <Unity.exe>` | 약 5분 | 머티리얼과 변형이 켜는 키워드를 Unity로 다시 재서 언어 서버 시험의 고정 자료를 만든다. 대조는 `pnpm test:server`가 한다 |
| `pnpm oracle:shader-properties --unity <Unity.exe>` | 약 2분 | 머티리얼 속성이 HLSL 변수에 닿는 값과 SRP Batcher 판정을 Unity로 다시 잰다. 대조는 `pnpm test:core`가 한다 |
| `pnpm oracle:programs --unity <Unity.exe>` | 약 2분 | 컴퓨트와 레이 트레이싱 셰이더에 Unity가 정의하는 매크로와, 두 컴파일러가 거절하는 코드를 다시 잰다. 대조는 `pnpm test:core`와 `pnpm check:unity-defines`가 한다 |
| `pnpm oracle:variant-counts --unity <Unity.exe>` | 약 2분 | 작은 셰이더를 빌드할 때 Unity가 스테이지마다 만드는 변형을 다시 잰다. 대조는 `pnpm test:core`가 한다 |

### 가벼움 (5초 미만)

| 명령 | 시간 | 무엇을 잡나 |
|---|---|---|
| `pnpm build:cli` | 1초 미만 | 명령 `shaderis`와 플러그인을 묶는다 |
| `pnpm check:i18n` | 1초 | 번역 검사: 레지스트리와 언어 폴더(`apps/site/src/i18n/<code>/`, 도움말 `content/<code>/`)가 맞는지, 영어에 없는 키·문서, 빈 값, `{자리표시자}` 불일치, 도움말의 section·order·이미지. 빠진 항목(영어로 보이는 것)은 실패가 아니라 언어별 개수로 알린다 |
| `pnpm check:perf-core` | 4초 | 분석 코어 성능 표본(첫 분석, 편집 후 재분석, 정의·hover 조회) |
| `pnpm check:oracle` | 3초 | 활성·비활성 줄 판단과 매크로를 펼친 글을 Unity 전처리 정답 데이터와 대조한다. 글이 다르면 사례를 알리고, Unity의 원시 출력(`tools/oracle/unity-project/OracleOutput/raw`)이 이 컴퓨터에 있으면 처음 다른 자리도 보여 준다 |
| `pnpm check:unity-defines` | 1초 | 분석 코어가 넣는 Unity 주입 define을 Unity 실측(`tools/checks/oracle/unity-defines.json`)과 대조한다 |
| `pnpm test:site` | 1초 미만 | 사이트 상태 테스트(`apps/site/tests/`): 렌더링 환경 상태, 워크스페이스 include 간선 |
| `pnpm review:sample` | 1초 | 사람이 검수할 정의·hover 표본표를 만든다. `docs/reviews/`에 파일이 생긴다 |
| `pnpm check:cf-pages-limits` | 1초 | `dist/` 파일 수·크기를 Cloudflare Pages 한도와 비교한다 |
| `pnpm check:ide-layout` | 1초 미만 | IDE 화면 레이아웃 구조 |
| `node tools/ensure-index.mjs` | 1초 미만 | 입력 지문만 확인한다. 색인이 낡았으면 다시 만든다(36초). `--force`를 주면 무조건 만든다 |

## 3. 평소 검증 (작업 중, 커밋 전)

고친 곳에 맞춰 가벼운 것부터 돌린다. 앞 단계가 실패하면 거기서 멈추고 고친다.

| 고친 곳 | 돌릴 명령 | 시간 |
|---|---|---|
| 분석 코어(`libs/engine/src/`) | `pnpm test:core` → `pnpm check:file-view` | 약 55초(색인 재생성 포함) |
| 전처리·키워드·`#if` 처리 | 위 명령 + `pnpm check:oracle` + `pnpm check:file-view --profiles` | 약 2분 |
| 렌더링 환경·주입 define(`environment-rules.ts`, `urp-versions.ts`, `unity-pass-unit.ts`) | 위 명령 + `pnpm check:unity-defines` + `pnpm check:environment-oracle`. 오라클 프로젝트가 있으면 `pnpm check:urp-keywords` + `pnpm check:server-environment` | 약 3분 |
| 생성기(`tools/build-index.mjs`) | `pnpm test:core` → `pnpm check:index` | 약 1.2분 |
| 뷰어·IDE 스크립트(`apps/site/src/scripts/`) | `pnpm test:site` → `pnpm check:runtime` → `pnpm check` | 약 16초 |
| 워크스페이스 템플릿(`libs/engine/src/shaderlab/file-templates.ts`) | 위 명령 + `pnpm oracle:templates --unity <Unity.exe>` | 약 3분 |
| ShaderLab 오라클 프로브(`tools/checks/oracle/shaderlab/probes/`) | `pnpm oracle:shaderlab --unity <Unity.exe>` → `pnpm test:core` | 약 1분 |
| 페이지·레이아웃·SEO(`apps/site/src/pages/`, `apps/site/src/components/`, `apps/site/src/lib/`) | `pnpm build` → `pnpm check:site` | 약 50초 |
| VS Code 확장·언어 서버(`apps/vscode/`, `libs/language-server/`) | `pnpm typecheck` → 고친 기능의 시험만(`pnpm verify:vscode dashboard`), 커밋 전에 한 번 `pnpm verify:vscode` | 전체는 약 2분 10초 |
| AI에게 주는 도구(`apps/cli/`, 서버의 `src/offline/`) | `pnpm typecheck` → `pnpm test:cli`. 실수 모음을 고쳤으면 `pnpm oracle:mistakes --unity <Unity.exe>` | 약 25초 |
| Unity 패키지(`unity-bridge/`) | `pnpm check:unity-bridge --unity <Unity.exe>` | Unity를 띄운다 |
| 검사 도구만(`tools/checks/`) | 고친 검사 자체 | 그 검사의 시간 |
| 문서만 | 없음 | — |

**전체 검증(`pnpm verify`, 약 6분).** 한 단계를 끝냈을 때, 여러 곳을 고쳤을 때, 브랜치를 마무리하거나 배포하기 전에 돌린다. 겹치는 일 없이 이 순서로 돌고 단계마다 시간을 찍는다.

```powershell
pnpm verify
```

1. `ensure-index`(낡았으면 생성, 36초)
2. `test:core`
3. `test:site`
4. `check:index`
5. `check:file-view --profiles`
6. `check:runtime`
7. `build`
8. `check:site`
9. `test:cli`
10. `build:cli`
11. `verify:vscode`

`verify`에 들어 있지 않은 `typecheck`(사이트 타입은 `check:site`의 astro check가 본다), `check:oracle`, `check:environment-oracle`, `check:unity-defines`, `check:core-preprocess`, `check:host-bridge`, `check:keywords`, `check:perf-core`는 해당 영역을 고쳤을 때만 돌린다(§5).

## 4. 빌드

| 상황 | 명령 |
|---|---|
| 개발 서버 | `pnpm dev` (색인이 낡았으면 먼저 만든다) |
| 사이트 빌드 | `pnpm build` (Node 버전 확인 → 색인 확인 → `dist/` 비우기 → `apps/site`에서 astro build. 결과는 저장소 루트의 `dist/`) |
| 빌드 결과 미리 보기 | `pnpm preview` |
| 플러그인 묶기 | `pnpm build:cli` (`apps/cli/dist/plugin/`. `claude --plugin-dir`로 불러온다) |
| 배포 전 | `pnpm verify` 통과 확인 |
| 배포 | `main`에서 `pnpm release:index` → `release/index-v6` 커밋 → `production`에 머지 → push (`docs/guides/DEPLOYMENT.md`) |
| 색인을 처음부터 다시 만들기 | `node tools/ensure-index.mjs --force` (또는 `pnpm build:index`) |
| Unity 패키지 갱신 뒤 | `docs/guides/UNITY_PACKAGE_UPDATE.md` §3.6 |
| 도움말 스크린샷 다시 찍기 | `pnpm shots:help` (`pnpm preview` 실행 중. `apps/site/public/images/ide-help/`) |
| README와 마켓플레이스 소개 그림 다시 찍기 | `pnpm shots:vscode` (묶은 VSIX, 한 번 연 오라클 프로젝트, `pnpm preview --port 4323` 필요. `--only 이름,이름`으로 일부만. `apps/vscode/images/`) |
| 공유 미리보기 카드(og:image) 다시 만들기 | `pnpm shots:og` (`pnpm preview` 실행 중. 실제 IDE 화면으로 `apps/site/public/images/og-card.jpg` 1200×630을 만든다) |

- Node 버전은 `package.json`의 `engines.node`를 따르고, 기본 버전은 `.nvmrc`에 고정되어 있다. 범위를 벗어나면 `dev`·`build`·`preview`·`check`가 시작 전에 멈춘다.
- Cloudflare 쪽 빌드에서는 색인을 만들지 않는다. 배포하는 `dist/`는 항상 로컬에서 빌드한 것이다.
- `pnpm astro`는 Astro CLI가 아니라 이 명령 안내를 보여 준다. Astro CLI를 직접 쓰려면 사이트 폴더에서 `pnpm -C apps/site exec astro <명령>`을 쓴다.

## 5. 버그 분석

먼저 증상에 맞는 검사를 **좁혀서** 돌리고, 원인을 찾아 고친 뒤 §3의 평소 검증으로 넓힌다.

| 증상 | 명령 |
|---|---|
| 패키지 파일의 색·어둡게 표시가 틀리다 | `pnpm check:file-view --filter <경로 일부>` → 키워드를 켰을 때만 틀리면 `pnpm check:file-view --profiles --filter <경로 일부>` |
| 비활성 영역(`#if`)이 틀리다 | `pnpm check:oracle` (Unity 정답과 줄 단위로 비교하고, 가장 많이 틀린 파일을 보여 준다) → `pnpm check:core-preprocess` |
| 특정 플랫폼·설정에서만 비활성 영역이 틀리다 | `pnpm check:unity-defines` → `pnpm check:environment-oracle` |
| 정의 이동·hover·참조가 틀리다 | 해당 테스트만: `node --import ./tools/_lib/ts-register.mjs --test --test-name-pattern="<이름>" libs/engine/tests/<파일>.test.ts` → 헤더 문맥 문제면 `pnpm check:host-bridge` → 표본 검수 `pnpm review:sample` |
| 이름이 해석되지 않는다(미해석) | `pnpm check:host-bridge` → `pnpm build:index --parse-errors` (파싱 실패 위치) |
| 색인 내용이 이상하다·빌드마다 다르다 | `pnpm check:index` → 따로 출력해서 비교: `pnpm build:index --out <임시 폴더>` |
| 색인이 낡은 것 같다 | `node tools/ensure-index.mjs --force` |
| 키워드 목록·프리셋이 틀리다 | `pnpm check:keywords` |
| 뷰어 동작(탭, 최근 기록, 템플릿)이 틀리다 | `pnpm check:runtime` |
| 번역을 고쳤거나 언어를 더했다 | `pnpm check:i18n` |
| 페이지가 없다·SEO 오류 | `pnpm build` → `pnpm check:seo-indexability` |
| 배포 파일 수 초과 | `pnpm build` → `pnpm check:cf-pages-limits:all` (모든 항목을 보여 준다) |
| 분석이 느리다 | `pnpm check:perf-core`. 병렬 검사의 작업별 시간은 `TASK_TIMING=1`로 본다(아래) |

### 병렬 실행 조정

`build-index`와 `check:file-view`는 작업을 자식 프로세스에 나눈다(`tools/_lib/parallel-tasks.mjs`).

| 환경 변수 | 뜻 |
|---|---|
| `TASK_THREADS=<n>` | 자식 프로세스 수(기본: 코어 수 − 2, 최대 16). 메모리가 부족하거나 다른 작업과 같이 돌릴 때 줄인다 |
| `TASK_TIMING=1` | 전체 시간, 작업 시간 합, 가장 느린 작업들을 출력한다 |

```powershell
$env:TASK_TIMING = "1"; pnpm check:file-view; Remove-Item Env:TASK_TIMING
```

### 검사가 실제로 실패할 수 있는지 확인

검사를 고쳤다면 일부러 틀린 입력을 넣어 실패하는지 본다. 예: `pnpm check:file-view --keywords _SHADOWS_SOFT`는 실시간 분석 쪽만 그 키워드로 분석하므로, 그 키워드가 영향을 주는 파일에서 불일치가 나야 한다(실패가 정상이다).
