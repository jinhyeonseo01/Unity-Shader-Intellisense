# 13. 저장소 구조

2026-12-15에 정했다(12 §1 D1): **사이트와 확장을 한 저장소(모노레포)에 두고, 저장소 안을 패키지로 나눈다.** 저장소는 지금 이 저장소이고, 공개(Apache-2.0)로 둔다.

## 1. 왜 한 저장소인가

- 같은 사람이 엔진, 사이트, 확장을 함께 고친다.
- 코어 API는 0~5단계 내내 바뀐다(06). 호환 층을 두지 않으므로, 코어를 바꾸는 변경은 사이트와 확장의 사용처까지 한 PR에서 고친다. 저장소가 나뉘면 같은 변경이 엔진 PR → 배포 → 사이트 PR → 확장 PR이 된다.
- 엔진의 정확도를 확인하는 자원(`Packages/`, 오라클, 골든 테스트)을 공유한다. 두 제품의 통합 검사와 별도 실측 대조는 §5를 따른다.
- 언어 도구에서 흔한 구조다. Tailwind CSS IntelliSense, Vue·Svelte의 language-tools, rust-analyzer가 공통 코어와 VS Code 확장을 한 저장소에 둔다.

고르지 않은 방법:

| 방법 | 버린 이유 |
|---|---|
| 엔진 저장소 분리(엔진, 사이트, 확장 셋) | 경계는 가장 분명하지만 변경 하나가 PR 셋과 배포 하나가 된다. 혼자 유지보수하고 API가 자주 바뀌는 지금은 비싸다 |
| 사이트 저장소가 코어를 npm으로 내고 확장은 별도 저장소 | 확장 단계(2~5)의 코어 변경마다 배포를 거친다. 새 일의 대부분이 거기 있다 |
| git 서브모듈·서브트리 | 저장소끼리 어긋나기 쉽고 기여자에게 어렵다 |
| 엔진만 비공개 | 코어는 이미 Apache-2.0으로 공개돼 있고, 사이트와 VSIX가 코어를 JS로 배포한다. 외부 기여가 고칠 곳을 볼 수 없게 된다 |

**다시 나누는 때**: 코어에 이 저장소 밖의 사용자가 생기거나, 엔진만 맡는 기여자가 생기거나, 코어 API가 1.0으로 안정될 때. 패키지 경계(§4)가 이미 있으므로 `git filter-repo`로 패키지 하나를 기록과 함께 떼어 낼 수 있다.

## 2. 재배치

0단계의 마지막 작업으로 저장소를 §3 구조로 옮겼다(2026-12-16). 파일 이동과 import 경로, 빌드 설정만 바꿨고 사이트 동작과 Cloudflare 설정은 그대로다. 같은 날 저장소 이름을 `Unity-Shader-Intellisense`로 바꾸고 README가 사이트와 확장을 함께 소개하게 했다(12 §1 D9).

## 3. 구조

```
libs/
  engine/            분석 코어(언어 서비스, 프로젝트 모델, 프로필 포함), 테스트, 생성 표, 심볼 설명, 언어 카탈로그
  language-server/   LSP 어댑터, 스케줄러, 프로젝트 문맥. VS Code 밖 에디터용으로 npm에도 낸다
  include-graph/     그래프: 모델, 배치, 화면. 사이트와 확장이 함께 쓴다
apps/
  site/              Astro 페이지, Monaco IDE, 사이트 다국어, 사이트 검사
  vscode/            VS Code 클라이언트, Webview, TextMate 문법, fixture 프로젝트, 이 계획 문서(docs/)
unity-bridge/        Unity 에디터 브리지(C#, UPM 패키지)
Packages/            Unity 소스. 엔진 테스트와 사이트 색인의 입력
tools/               색인 생성, 오라클, 엔진 검사, 패키지 동기화
docs/                저장소 전체 문서(아키텍처, 배포, 기여)
```

라이브러리 폴더 이름은 `libs/`다. `packages/`로 하면 파일 이름의 대소문자를 가리지 않는 Windows와 macOS에서 Unity 소스 폴더 `Packages/`와 같은 폴더가 된다(12 §1 D12). 패키지 이름은 `@clerin/shader-engine`, `@clerin/shader-site`, `@clerin/shader-language-server`다.

그래프는 6c에서 `libs/include-graph/`로 옮겼다. 데이터·테마·문구·파일 열기는 쓰는 쪽이 넘기고, 사이트 쪽 연결은 `apps/site/src/scripts/reference-graph/`에 있다.

언어 카탈로그(`unity-language-catalog.json`)는 엔진의 `data/`에 있다. 사이트의 Monarch 문법과 확장의 TextMate 문법이 함께 읽는다.

3단계의 색인 코드는 분석 규칙과 호스트별 수집·저장으로 나뉜다.

| 위치 | 역할 |
|---|---|
| `libs/engine/src/index/` | `unit-index.ts`의 단위별 심볼·참조와 `static-includes.ts`의 정적 include 스캔, `line-conditions.ts`의 줄별 조건과 매크로 의존 관계. 디스크와 스레드에 의존하지 않는다 |
| `libs/language-server/src/indexing/` | `project-index.ts`의 전체·증분 색인, `index-worker.ts`의 실행과 검색, `index-cache.ts`의 저장·복구. `project-materials.ts`는 저장된 객체의 관계를 추적한다. |
| `libs/language-server/src/project/` | 프로젝트 탐색, 파일·YAML 입력 규칙, 프로젝트별 분석과 검색 범위. `ProjectAnalyses`가 문서의 질문을 받고, `ProjectIndexing`이 색인의 예약·승인·실패 전환과 취소를, `ShaderHosts`가 헤더를 분석할 Pass를, `ShaderProfiles`와 `ShaderMaterials`가 환경과 머티리얼을 맡는다. |
| `libs/language-server/src/features/` | 언어 기능별 요청 해석과 결과 구성. `materials.ts`가 머티리얼 조회 입력을 검증하고 프로젝트의 승인된 색인을 조회한다. |
| `libs/language-server/src/server.ts`와 `protocol.ts` | 서버 진입점은 요청·알림을 연결한다. 공유 프로토콜에는 이름과 전송 타입을 둔다. 작업 스레드 내부 메시지는 `indexing/index-worker-messages.ts`에서 관리한다. |
| `apps/vscode/src/` | `index-status.ts`가 편집 중인 프로젝트와 작업 공간의 표시 범위를 정하고 `status-items.ts`가 VS Code 상태 표시줄에 반영한다. |
| `tools/build-index.mjs` | 같은 엔진 함수를 호출해 웹용 Index v6 파일을 생성한다 |

## 4. 경계 규칙

폴더만 나누는 것이 아니라 도구가 경계를 지키게 한다.

- 패키지마다 `package.json`과 `tsconfig`가 따로다. pnpm은 `package.json`에 적지 않은 패키지를 해석하지 않으므로, 의존 방향은 각 `package.json`이 정한다.
- 의존 방향: `engine` ← `language-server` ← `vscode`, `engine` ← `site`, `include-graph` ← `site`·`vscode`. 거꾸로 가지 않는다. `engine`은 다른 패키지를 쓰지 않는다.
- 엔진은 `exports`에 공개 API만 적는다. 다른 패키지는 패키지 이름으로만 가져오고, 엔진 내부 파일을 경로로 가져오지 않는다. 지금은 모듈 단위로 적었다(`@clerin/shader-engine/<폴더>/<모듈>`). 사이트와 언어 서버가 함께 쓰는 진입점으로 줄이는 일은 남았다. 도구(`tools/`)와 엔진 테스트는 패키지가 아니라 저장소 경로로 엔진을 읽는다.
- 엔진의 `tsconfig`에는 DOM과 VS Code 타입이 없다. 엔진이 화면 코드에 기대면 타입 검사가 깨진다.
- 저장소 안의 의존은 `workspace:*`다. 엔진을 npm에 낼 필요가 없다. 언어 서버를 npm에 낼 때는 엔진을 번들에 넣어 낸다.
- 폴더마다 규칙이 다르면 그 폴더에 `AGENTS.md`를 둔다(예: `libs/engine/`의 "분석기 변경에는 테스트").

## 5. 검사

- 검사용 CI는 두지 않는다. 지금처럼 push 전에 로컬에서 검사한다(12 §1 D11). GitHub Actions는 확장 릴리스에만 쓴다(§6.2). 외부 PR은 머지 전에 직접 돌려 본다.
- 개발 중에는 바뀐 경로의 시험을 먼저 돌린다. 통합 전에는 `pnpm typecheck`와 `pnpm verify`를 돌린다. `verify`에는 사이트 빌드·검사와 `verify:vscode`가 들어간다. 전처리나 Unity 실측 입력이 바뀌면 `pnpm check:oracle`, `pnpm check:environment-oracle`을 별도로 실행한다. 측정은 성능을 평가할 때 한다.

| 자원 | 둘 곳 | 비고 |
|---|---|---|
| 엔진 단위·골든·오라클 테스트 | `libs/engine/tests/`, `tools/` | |
| 사이트 화면·빌드 검사 | `apps/site/tests/`, `tools/checks/` | 상태 테스트는 `apps/site/tests/`, 빌드·화면 검사는 `tools/checks/` |
| 언어 서버 단위 테스트 | `libs/language-server/` | 작은 가짜 `ProjectHost`(메모리 파일) |
| fixture Unity 프로젝트 | `apps/vscode/fixtures/` | 직접 쓴 셰이더만 담은 작은 프로젝트 여러 개(embedded·local 패키지, `Library/` 없음, 멀티 루트 등 04의 경우마다) |
| URP·Core 사본이 필요한 통합 테스트 | 테스트가 만든다 | 루트 `Packages/`를 임시 폴더에 PackageCache 모양으로 놓는다. 따로 받을 필요가 없다 |
| VS Code e2e | `apps/vscode/tests/e2e/` | `@vscode/test-electron`으로 지원하는 가장 오래된 VS Code를 받아, 묶은 VSIX를 새 프로필에 설치하고 fixture 프로젝트를 열어 확인한다. VSIX에서 빠진 파일은 여기서 드러난다 |

## 6. 배포

사이트와 확장은 버전과 배포를 따로 한다. **브랜치 구조는 바꾸지 않는다**: `dev`(관리자 작업) → `main`(통합, 외부 PR, 늘 빌드되는 상태) → `production`(사이트 배포). 확장 배포에는 브랜치를 더하지 않고 `main`의 태그를 쓴다. 확장 코드가 아직 게시 전이어도 `main`에 들어가는 것은 `pnpm verify`를 통과해야 한다. 이미 낸 확장 버전만 급히 고쳐야 하는데 `main`에 아직 내지 않을 변경이 있으면, 그때만 그 태그에서 임시 브랜치를 만들어 고친 뒤 `main`에 되돌린다.

### 6.1 사이트

- 지금처럼 `production`에 push하면 Cloudflare Pages가 배포한다. Cloudflare 설정은 바꾸지 않았다: 루트 `pnpm run build`가 `apps/site`의 빌드를 부르고, 결과는 루트 `dist/`에 나온다(`docs/guides/DEPLOYMENT.md` §5). 저장소 루트에서 빌드하므로 루트의 `Packages/`, `release/`를 그대로 읽는다. 색인 배포 방식(`release/`, `pnpm release:index`)도 그대로다.
- 태그는 지금처럼 `vX.Y.Z`.
- **Cloudflare Pages 파일 수 한도(무료 2만 개)는 사이트 빌드 결과(`dist`)만 센다.** 엔진·언어 서버·확장 코드와 `Packages/`는 올라가지 않으므로 모노레포로 바꿔도 늘지 않는다. 2026-12-15 빌드는 6,186개(31%)이고, 그중 심볼 페이지 3,921개, 색인 1,231개다. 늘어날 수 있는 것은 색인 형식 변경, 사이트가 보이는 패키지 추가, 사이트의 Unity 버전 추가다. 사이트는 최신 Unity 하나만 보이므로(`docs/guides/UNITY_PACKAGE_UPDATE.md`) 버전으로 늘지는 않는다. `check:cf-pages-limits`가 계속 지킨다.

### 6.2 확장

- **공개**는 7단계에서 한 번이다([로드맵](11-ROADMAP.md#공개-순서)). 그 전에는 로컬에서 설치한 VSIX와 시험 프로젝트로 검증한다. 게시 전에는 배포 후보와 같은 커밋에서 확장과 브리지의 설치를 재현한다.
- **이름**: 표시 이름 "Shader IntelliSense for Unity", 게시자 `clerin`, 확장 ID `clerin.shader-intellisense-for-unity`(12 §1 D3). 상표 검토를 마쳤다(2026-12-23, 12 R10). ID를 바꾸면 새 확장이 되어 설치 수와 평점이 이어지지 않으므로 첫 게시 뒤에는 바꾸지 않는다. Marketplace 설명과 확장 README에 두 회사와 제휴하지 않았다는 문구와 상표 고지를 넣는다.
- `main`에 태그 `vscode-vX.Y.Z`를 붙이면 `.github/workflows/release-vscode.yml`이 VSIX를 만들어 GitHub Release에 올리고 VS Code Marketplace(`@vscode/vsce`)에 게시한다. Open VSX(`ovsx`, VSCodium·Cursor 등)에는 그 VSIX를 받아 직접 올린다(12 §1 D10, D11). 버전 기준과 순서는 [`docs/guides/DEPLOYMENT.md`](../../../docs/guides/DEPLOYMENT.md) §8. `production`은 사이트 배포에만 쓰므로 확장만 낼 때 사이트가 다시 배포되지 않는다.
- 확장은 esbuild로 번들한 뒤 `vsce package --no-dependencies`로 묶는다. pnpm workspace의 `node_modules`를 VSIX에 넣지 않기 위해서다. 하위 폴더의 README 상대 링크가 Marketplace에서 맞는 주소로 바뀌는지는 **확인 필요**(`vsce`의 `--baseContentUrl`).
- 언어 서버는 VSIX에 묶는다. 독립 실행 패키지는 확장을 공개한 뒤 npm에 낸다(12 §1 D46). Neovim에서 배포 후보를 실행해 확인한 기능·버전과 Zed·Helix용 설정 예시를 README에 구별해 적는다. 그 시험은 전용 메시지가 없는 표준 LSP 경로로 한다.
- **브리지**: `unity-bridge/`를 Package Manager의 Git URL로 설치한다. README의 주소(`...?path=/unity-bridge`)는 `main`의 최신 커밋을, 확장이 안내하는 주소(`#vscode-vX.Y.Z`)는 그 확장과 함께 나온 것을 가리킨다. 이 저장소가 커서 첫 설치가 느릴 수 있다. 7a의 후보 확인에서 시간을 재고, 너무 느리면 브리지만 담은 저장소나 OpenUPM을 처음부터 쓴다. 쓰는 사람이 늘면 OpenUPM에 올린다(12 §1 D7). OpenUPM이 저장소 하위 폴더의 패키지를 받는지는 **확인 필요**.
- **텔레메트리 없음**. 아무것도 보내지 않는다. 1.0 때 다시 본다(12 §1 D8).
- 플랫폼별 VSIX는 필요 없다(네이티브 모듈 없음).
- **README의 설치 안내**: 저장소 README(영어와 번역 3개)는 Marketplace를 가리키고, VSCodium 같은 다른 빌드에는 최신 GitHub Release의 VSIX를 안내한다(2026-12-23). Open VSX에 올라가면 그쪽 링크로 바꾼다.

## 7. 라이선스와 배포물

- 저장소 전체가 Apache-2.0이다.
- Unity 소스(`Packages/`의 URP·Core, 내장 CGIncludes)는 Unity의 조건을 따른다(`NOTICE`).
- **VSIX에는 Unity 소스를 넣지 않는다.** 확장은 사용자 PC의 사본만 읽는다(04 §3). 에디터를 찾지 못하면 내장 include를 해석하지 못한다고 알릴 뿐, 이 저장소의 CGIncludes 사본을 넣지 않는다(12 §1 D5). 사이트용 색인도 넣지 않는다.
- VSIX에 들어가는 엔진 데이터: 생성 표(`unity-defines.generated.ts`, Unity에서 잰 define 이름과 값), 심볼 설명(이 프로젝트가 새로 쓴 글), 언어 카탈로그. 지금 사이트가 코어와 함께 내는 것과 같다.
- 상표: 확장 이름과 아이콘(§6.2, 12 R10).

