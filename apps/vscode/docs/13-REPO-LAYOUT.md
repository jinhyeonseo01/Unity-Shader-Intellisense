# 13. 저장소 구조

2026-12-15에 정했다(12 §1 D1): **사이트와 확장을 한 저장소(모노레포)에 두고, 저장소 안을 패키지로 나눈다.** 저장소는 지금 이 저장소이고, 공개(Apache-2.0)로 둔다.

## 1. 왜 한 저장소인가

- 같은 사람이 엔진, 사이트, 확장을 함께 고친다.
- 코어 API는 0~5단계 내내 바뀐다(06). 호환 층을 두지 않으므로, 코어를 바꾸는 변경은 사이트와 확장의 사용처까지 한 PR에서 고친다. 저장소가 나뉘면 같은 변경이 엔진 PR → 배포 → 사이트 PR → 확장 PR이 된다.
- 엔진의 정확도를 지키는 자원(`Packages/`, 오라클, 골든 테스트)과 그 엔진을 쓰는 두 제품이 한 번의 `pnpm verify`로 함께 검사된다.
- 언어 도구에서 흔한 구조다. Tailwind CSS IntelliSense, Vue·Svelte의 language-tools, rust-analyzer가 공통 코어와 VS Code 확장을 한 저장소에 둔다.

고르지 않은 방법:

| 방법 | 버린 이유 |
|---|---|
| 엔진 저장소 분리(엔진, 사이트, 확장 셋) | 경계는 가장 분명하지만 변경 하나가 PR 셋과 배포 하나가 된다. 혼자 유지보수하고 API가 자주 바뀌는 지금은 비싸다 |
| 사이트 저장소가 코어를 npm으로 내고 확장은 별도 저장소 | 확장 단계(2~5)의 코어 변경마다 배포를 거친다. 새 일의 대부분이 거기 있다 |
| git 서브모듈·서브트리 | 저장소끼리 어긋나기 쉽고 기여자에게 어렵다 |
| 엔진만 비공개 | 코어는 이미 Apache-2.0으로 공개돼 있고, 사이트와 VSIX가 코어를 JS로 배포한다. 외부 기여가 고칠 곳을 볼 수 없게 된다 |

**다시 나누는 때**: 코어에 이 저장소 밖의 사용자가 생기거나, 엔진만 맡는 기여자가 생기거나, 코어 API가 1.0으로 안정될 때. 패키지 경계(§4)가 이미 있으므로 `git filter-repo`로 패키지 하나를 기록과 함께 떼어 낼 수 있다.

## 2. 언제 바꾸나

- 0단계(코어 준비)는 지금 구조에서 한다.
- **0단계의 마지막 작업(11 0h)으로 저장소를 §3 구조로 재배치한다.** 0단계에서 언어 서비스 모듈(06 §2)과 `ProjectHost`(06 §6)가 생기면 엔진의 공개 API가 정해지므로 그때 떼기가 가장 쉽다. 재배치는 파일 이동과 import 경로, 빌드 설정만 바꾼다. 사이트 동작은 그대로다.
- 확장 코드는 재배치 뒤 1단계에서 시작한다.

## 3. 구조

```
libs/
  engine/            분석 코어(언어 서비스, 프로젝트 모델, 프로필 포함), 테스트, 생성 표, 심볼 설명, 언어 카탈로그
  language-server/   LSP 어댑터, 스케줄러, 프로젝트 문맥. VS Code 밖 에디터용으로 npm에도 낸다
  include-graph/     그래프(6단계 전에 사이트에서 옮긴다)
apps/
  site/              Astro 페이지, Monaco IDE, 사이트 다국어, 사이트 검사
  vscode/            VS Code 클라이언트, Webview, TextMate 문법, fixture 프로젝트, 이 계획 문서(docs/)
unity-bridge/        Unity 에디터 브리지(C#, UPM 패키지)
Packages/            Unity 소스. 엔진 테스트와 사이트 색인의 입력
tools/               색인 생성, 오라클, 엔진 검사, 패키지 동기화
docs/                저장소 전체 문서(아키텍처, 배포, 기여)
```

라이브러리 폴더 이름은 `libs/`다. 처음에는 `packages/`로 정했지만, Windows와 macOS는 파일 이름의 대소문자를 가리지 않아 `packages/`가 Unity 소스 폴더 `Packages/`와 같은 폴더가 된다(0h에서 바꿨다, 12 §1 D12). 패키지 이름은 `@clerin/shader-engine`, `@clerin/shader-site`이고, 앞으로 `@clerin/shader-language-server` 식으로 붙인다.

재배치(0h, 2026-12-16)에서 옮긴 것:

| 재배치 전 | 재배치 뒤 |
|---|---|
| `src/analysis-core/`, `tests/analysis-core/` | `libs/engine/src/`, `libs/engine/tests/` |
| `src/data/symbol-descriptions.json` | `libs/engine/data/`(확장 호버도 쓴다) |
| `src/lib/package-source-files.mjs`, `src/lib/package-lines.ts` | `tools/_lib/`(저장소의 `Packages/`를 디스크에서 읽는 도구용이다. 엔진은 `ProjectHost`로만 읽는다) |
| `tests/analysis-core/workspace-include-edges.test.ts`, `rendering-environment.test.ts`의 사이트 상태 부분 | `apps/site/tests/`(`pnpm test:site`) |
| 나머지 `src/`, `public/`, Astro 설정, 사이트 `tsconfig` | `apps/site/` |
| `src/scripts/reference-graph/` | 재배치 때는 `apps/site/`, 6단계 전에 `libs/include-graph/`로(데이터 소스, 테마, 문구를 밖에서 받게 바꾸며) |
| `vscode-extension/` | `apps/vscode/docs/` |
| `Packages/`, `tools/`, `release/`, `docs/`, `functions/` | 그대로 루트. 빌드 결과 `dist/`도 루트에 나온다(Cloudflare 설정을 바꾸지 않으려고) |

언어 카탈로그(`unity-language-catalog.json`)는 아직 사이트의 Monarch 문법 옆에 있다. 엔진이나 TextMate 문법이 쓰기 시작할 때(1단계) 엔진으로 옮긴다.

## 4. 경계 규칙

폴더만 나누는 것이 아니라 도구가 경계를 지키게 한다.

- 패키지마다 `package.json`과 `tsconfig`가 따로다. pnpm은 `package.json`에 적지 않은 패키지를 해석하지 않으므로, 의존 방향은 각 `package.json`이 정한다.
- 의존 방향: `engine` ← `language-server` ← `vscode`, `engine` ← `site`, `include-graph` ← `site`·`vscode`. 거꾸로 가지 않는다. `engine`은 다른 패키지를 쓰지 않는다.
- 엔진은 `exports`에 공개 API만 적는다. 다른 패키지는 패키지 이름으로만 가져오고, 엔진 내부 파일을 경로로 가져오지 않는다. 0h에서는 사이트가 쓰던 모듈 23개를 그대로 `exports`에 적었다(모듈 단위, `@clerin/shader-engine/<폴더>/<모듈>`). 언어 서버가 생기면 두 사용처가 함께 쓰는 진입점으로 줄인다. 도구(`tools/`)와 엔진 테스트는 패키지가 아니라 저장소 경로로 엔진을 읽는다.
- 엔진의 `tsconfig`에는 DOM과 VS Code 타입이 없다. 엔진이 화면 코드에 기대면 타입 검사가 깨진다.
- 저장소 안의 의존은 `workspace:*`다. 엔진을 npm에 낼 필요가 없다. 언어 서버를 npm에 낼 때는 엔진을 번들에 넣어 낸다.
- 폴더마다 규칙이 다르면 그 폴더에 `AGENTS.md`를 둔다(예: `libs/engine/`의 "분석기 변경에는 테스트").

## 5. 검사

- CI는 두지 않는다. 지금처럼 push 전에 로컬에서 검사한다(12 §1 D11). 외부 PR은 머지 전에 직접 돌려 본다.
- 루트 `pnpm verify`가 모든 패키지를 검사한다. 바뀐 곳만 돌릴 수 있게 패키지별 스크립트(예: `verify:site`, `verify:vscode`)도 둔다. `libs/engine/`, `Packages/`, `tools/`가 바뀌면 전부 돌린다(엔진은 사이트와 확장 둘 다 쓴다).

| 자원 | 둘 곳 | 비고 |
|---|---|---|
| 엔진 단위·골든·오라클 테스트 | `libs/engine/tests/`, `tools/` | 0h에서 옮겼다 |
| 사이트 화면·빌드 검사 | `apps/site/tests/`, `tools/checks/` | 상태 테스트는 0h에서 옮겼다. 빌드·화면 검사는 `tools/checks/`에 남았다 |
| 언어 서버 단위 테스트 | `libs/language-server/` | 작은 가짜 `ProjectHost`(메모리 파일) |
| fixture Unity 프로젝트 | `apps/vscode/fixtures/` | 직접 쓴 셰이더만 담은 작은 프로젝트 여러 개(embedded·local 패키지, `Library/` 없음, 멀티 루트 등 04의 경우마다) |
| URP·Core 사본이 필요한 통합 테스트 | 테스트가 만든다 | 루트 `Packages/`를 임시 폴더에 PackageCache 모양으로 놓는다. 따로 받을 필요가 없다 |
| VS Code e2e | `apps/vscode/tests/e2e/` | `@vscode/test-electron`으로 지원하는 가장 오래된 VS Code를 받아, 묶은 VSIX를 새 프로필에 설치하고 fixture 프로젝트를 열어 확인한다(1a: 문서 동기화. 이후 정의·호버·완성·진단·흐리게). VSIX에서 빠진 파일은 여기서 드러난다 |

## 6. 배포

사이트와 확장은 버전과 배포를 따로 한다. **브랜치 구조는 바꾸지 않는다**: `dev`(관리자 작업) → `main`(통합, 외부 PR, 늘 빌드되는 상태) → `production`(사이트 배포). 확장 배포에는 브랜치를 더하지 않고 `main`의 태그를 쓴다. 확장 코드가 아직 게시 전이어도 `main`에 들어가는 것은 `pnpm verify`를 통과해야 한다. 이미 낸 확장 버전만 급히 고쳐야 하는데 `main`에 아직 내지 않을 변경이 있으면, 그때만 그 태그에서 임시 브랜치를 만들어 고친 뒤 `main`에 되돌린다.

### 6.1 사이트

- 지금처럼 `production`에 push하면 Cloudflare Pages가 배포한다. Cloudflare 설정은 바꾸지 않았다: 루트 `pnpm run build`가 `apps/site`의 빌드를 부르고, 결과는 루트 `dist/`에 나온다(`docs/guides/DEPLOYMENT.md` §5). 저장소 루트에서 빌드하므로 루트의 `Packages/`, `release/`를 그대로 읽는다. 색인 배포 방식(`release/`, `pnpm release:index`)도 그대로다.
- 태그는 지금처럼 `vX.Y.Z`.
- **Cloudflare Pages 파일 수 한도(무료 2만 개)는 사이트 빌드 결과(`dist`)만 센다.** 엔진·언어 서버·확장 코드와 `Packages/`는 올라가지 않으므로 모노레포로 바꿔도 늘지 않는다. 2026-12-15 빌드는 6,186개(31%)이고, 그중 심볼 페이지 3,921개, 색인 1,231개다. 늘어날 수 있는 것은 색인 형식 변경(0단계의 v6), 사이트가 보이는 패키지 추가, 사이트의 Unity 버전 추가다. 사이트는 최신 Unity 하나만 보이므로(`docs/guides/UNITY_PACKAGE_UPDATE.md`) 버전으로 늘지는 않는다. `check:cf-pages-limits`가 계속 지킨다.

### 6.2 확장

- **이름**: 표시 이름 "Shader IntelliSense for Unity", 게시자 `clerin`, 확장 ID 예 `clerin.shader-intellisense-for-unity`(12 §1 D3). 게시 전에 Unity 상표 지침과 "IntelliSense" 사용을 확인한다(12 R10).
- `main`에 태그 `vscode-vX.Y.Z`를 붙이고, 로컬에서 VS Code Marketplace(`@vscode/vsce`)와 Open VSX(`ovsx`, VSCodium·Cursor 등)에 같은 VSIX를 낸다(12 §1 D10, D11). `production`은 사이트 배포에만 쓰므로 확장만 낼 때 사이트가 다시 배포되지 않는다.
- 확장은 esbuild로 번들한 뒤 `vsce package --no-dependencies`로 묶는다. pnpm workspace의 `node_modules`를 VSIX에 넣지 않기 위해서다. 하위 폴더의 README 상대 링크가 Marketplace에서 맞는 주소로 바뀌는지는 **확인 필요**(`vsce`의 `--baseContentUrl`).
- 언어 서버는 확장 안에 번들(Node 스크립트). 다른 에디터용으로 언어 서버만 npm에도 낸다(`npx` 실행). Neovim(`nvim-lspconfig`), Zed, Helix 설정 예를 README에 둔다.
- **브리지**: `unity-bridge/`를 Package Manager의 Git URL로 설치한다(`...?path=/unity-bridge#vscode-vX.Y.Z`). 쓰는 사람이 늘면 OpenUPM에 올린다(12 §1 D7). OpenUPM이 저장소 하위 폴더의 패키지를 받는지는 **확인 필요**.
- **텔레메트리 없음**. 아무것도 보내지 않는다. 1.0 때 다시 본다(12 §1 D8).
- 플랫폼별 VSIX는 필요 없다(네이티브 모듈 없음).
- **README의 🚧**: 저장소 README(영어와 번역 3개)는 확장이 나온 것처럼 쓰여 있다. 첫 출시 때 🚧 표시(설치 링크, 확장 ID, 최소 VS Code 버전, 1등급 Unity 버전, 스크린샷과 애니메이션, 설정·명령 이름, 확장 개발 명령, npm 패키지 이름)를 채우고, "in development" 배지를 Marketplace·Open VSX 배지로 바꾼다. 바뀐 계획이 있으면 README도 같이 고친다.

## 7. 라이선스와 배포물

- 저장소 전체가 Apache-2.0이다.
- Unity 소스(`Packages/`의 URP·Core, 내장 CGIncludes)는 Unity의 조건을 따른다(`NOTICE`).
- **VSIX에는 Unity 소스를 넣지 않는다.** 확장은 사용자 PC의 사본만 읽는다(04 §3). 에디터를 찾지 못하면 내장 include를 해석하지 못한다고 알릴 뿐, 이 저장소의 CGIncludes 사본을 넣지 않는다(12 §1 D5). 사이트용 색인도 넣지 않는다.
- VSIX에 들어가는 엔진 데이터: 생성 표(`unity-defines.generated.ts`, Unity에서 잰 define 이름과 값), 심볼 설명(이 프로젝트가 새로 쓴 글), 언어 카탈로그. 지금 사이트가 코어와 함께 내는 것과 같다.
- 상표: 확장 이름과 아이콘(§6.2, 12 R10).

## 8. 재배치 체크리스트

0단계가 끝난 `main`에서 시작한다. 0h(2026-12-16)에서 1~6을 했고, 같은 날 저장소 이름을 바꾸며 7을 했다. README는 확장이 나온 것처럼 쓰고, 출시 때 정할 것에는 🚧를 붙였다(§6.2).

1. pnpm workspace(`pnpm-workspace.yaml`)와 패키지마다 `package.json`, `tsconfig`를 만든다. 엔진의 `exports`를 정한다.
2. §3 표대로 옮긴다. 파일 이동만 하는 커밋과 import 경로·설정을 고치는 커밋을 나눈다(기록을 따라가기 쉽게).
3. 사이트의 상대 경로 import(`../analysis-core/...`)를 엔진 패키지 이름(`@clerin/shader-engine/...`)으로 바꾼다.
4. 루트 스크립트(`pnpm dev`, `pnpm build`, `pnpm verify`, `test:core` 등)와 Cloudflare 빌드 명령을 고친다. `pnpm verify`와 `check:cf-pages-limits`가 통과하고, 빌드한 사이트의 페이지 목록(`dist`의 HTML 경로)이 재배치 전과 같아야 한다(11 0h).
5. `AGENTS.md`의 저장소 구조 표와 명령, `docs/architecture/`의 경로, `docs/guides/DEPLOYMENT.md`를 고친다.
6. `vscode-extension/`을 `apps/vscode/docs/`로 옮기고, 이 문서들의 지금 경로(`src/...`)를 새 경로로 바꾼다.
7. 저장소 README가 사이트와 확장을 함께 소개하게 고친다. 저장소 이름은 `Unity-Shader-Intellisense`(12 §1 D9).
