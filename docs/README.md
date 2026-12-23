# 개발 문서

사용자용 소개는 저장소 첫 화면의 [README](../README.md)에 있다. 이 폴더는 개발자용 문서이고 한국어로 쓴다.

## 문서

| 문서 | 내용 |
|---|---|
| [architecture/OVERVIEW.md](architecture/OVERVIEW.md) | **구조 개요(시작점)**: 레이어, 디렉터리, 페이지, 저장 |
| [architecture/ANALYSIS_AND_INDEX.md](architecture/ANALYSIS_AND_INDEX.md) | 분석 코어, Unity Pass 단위, 키워드 프로파일, Index v6 |
| [architecture/HIGHLIGHTING.md](architecture/HIGHLIGHTING.md) | 하이라이트, 파일 뷰, 비활성 코드 흐리게 표시 |
| [architecture/EDITOR.md](architecture/EDITOR.md) | 워크벤치, 편집기 기능, 분석기 패널과 설정 |
| [architecture/EXPLORERS.md](architecture/EXPLORERS.md) | 파일 트리 코어, Files 패널, 워크스페이스 |
| [architecture/GRAPH.md](architecture/GRAPH.md) | include 그래프 화면 |
| [architecture/SYMBOLS_AND_SEO.md](architecture/SYMBOLS_AND_SEO.md) | 심볼 검색, 진입 페이지, 검색 노출 |
| [architecture/SITE_COUNTER.md](architecture/SITE_COUNTER.md) | Cloudflare Pages + D1 방문자 카운터 |
| [architecture/VSCODE_EXTENSION.md](architecture/VSCODE_EXTENSION.md) | VS Code 확장과 언어 서버(개발 중) |
| [guides/DEPLOYMENT.md](guides/DEPLOYMENT.md) | 브랜치와 배포 |
| [guides/VERIFICATION_COMMANDS.md](guides/VERIFICATION_COMMANDS.md) | 검증·빌드 명령(상황별 조합) |
| [guides/UNITY_PACKAGE_UPDATE.md](guides/UNITY_PACKAGE_UPDATE.md) | Unity 셰이더 패키지 갱신 |
| [guides/I18N_GLOSSARY.md](guides/I18N_GLOSSARY.md) | 번역 용어집 |
| [BACKLOG.md](BACKLOG.md) | 남은 일, 사람 작업, 알려진 한계 |
| [reviews/](reviews/) | 코드가 근거로 가리키는 조사 기록(Unity 주입 define, URP 설정 → 키워드, 오라클, 심볼 설명 검수) |
| [../apps/vscode/docs/](../apps/vscode/docs/README.md) | VS Code 확장 개발 계획(목표, 구조, 코어 변경, ShaderLab 파서, 언어 기능, UI, 로드맵, 저장소 구조). 확장은 이 저장소에 패키지로 들어온다 |
| [../CONTRIBUTING.md](../CONTRIBUTING.md), [../AGENTS.md](../AGENTS.md) | 외부 기여 절차(이슈 먼저, PR은 `main`으로, AI 사용 공개)와 코드 규칙(영어). `CLAUDE.md`는 `AGENTS.md`를 불러온다. 컨벤션이 바뀌면 `AGENTS.md`를 고친다 |
| [readme/](readme/) | 저장소 README의 번역(한국어, 일본어, 중국어 간체). 영어 README를 고치면 같이 고친다. 마켓플레이스 소개인 `apps/vscode/README.md`에도 같은 내용이 있다 |

`apps/site/public/generated/**`, `dist/**`는 생성 결과물이라 직접 고치지 않는다.

라이선스: 이 프로젝트의 코드와 문서는 Apache-2.0(`LICENSE`, © 2026 Clerin)이다. `Packages/`의 Unity 소스와 그것으로 만든 색인(`release/index-v6/`, `apps/site/public/generated/`)은 Unity의 조건(Unity Companion License)을 따르며 Apache 범위에서 빠진다. 범위와 저작권 표시는 `NOTICE`에 있다. 새 서드파티 자료를 넣으면 `NOTICE`에 적는다.

## 로컬 실행

```bash
pnpm install
pnpm dev        # http://localhost:4321/
pnpm build      # 정적 빌드 (셰이더 인덱스는 입력이 바뀌었을 때만 다시 생성)
pnpm preview    # dist/ 미리보기
pnpm verify     # 전체 검증 (약 3분)
```

상황별 검증 조합(평소 검증, 빌드, 버그 분석)과 명령별 시간은 [guides/VERIFICATION_COMMANDS.md](guides/VERIFICATION_COMMANDS.md)에 있다.

## 화면과 주소

기본 언어는 영어(루트)이고, 다른 9개 언어(ko, zh-cn, zh-tw, ja, ru, fr, es, pt-br, de)는 같은 이름의 주소 접두어가 붙는다. 예전 영어 주소 `/en/...`는 루트로 301 이동한다. 언어 목록은 `apps/site/src/lib/locale-codes.mjs` 한 곳, 번역은 `apps/site/src/i18n/<code>/`(`ui.ts` 화면 문구, `site.ts` 빌드 때 문구)와 도움말 `apps/site/src/scripts/shader-ide/docs/content/<code>/`. 빠진 번역은 영어로 보인다(`pnpm check:i18n`).

| 경로 | 내용 |
|---|---|
| `/` | 셰이더 코드 화면(Shaders) |
| `/ide/workspaces/` | 브라우저 안의 가상 `Assets` 파일 편집(IndexedDB 저장) |
| `/ide/index/` | 심볼 검색 |
| `/ide/graph/` | include 관계 그래프 |
| `/ide/docs/` | IDE 사용 도움말 |
| `/ide/files/`, `/urp/**`, `/core/**`, `/urp-config/**`, `/builtin/**` | 파일 목록과 셰이더 파일별 진입 페이지(언어 접두어 없음) |
| `/symbols/`, `/symbol/<이름>/` | 심볼 목록과 심볼별 진입 페이지 |

## 구조

- `libs/engine/src/`: 분석 코어(순수 TypeScript). 렉서 → 전처리기(매크로 전개, Unity Pass 규칙, 주입 define) → 파서 → 바인더·타입 → 서비스(정의·참조·hover·시맨틱 토큰). 색인 생성기(Node)와 분석 워커(브라우저)가 같은 코드를 쓴다
- `tools/build-index.mjs`: `Packages/`에서 Index v6(`apps/site/public/generated/v6/`)를 만든다. `pnpm dev`·`pnpm build`가 입력이 바뀌었을 때만 다시 만든다(`tools/ensure-index.mjs`)
- `apps/site/src/scripts/shader-ide/`: IDE 화면(Monaco). 패키지 파일을 기본 프로파일로 볼 때는 Index v6, 그 밖(키워드 선택, 워크스페이스 파일)은 분석 워커가 답한다
- `libs/include-graph/`: include 그래프(사이트와 확장이 함께 쓴다), `apps/site/src/scripts/reference-graph/`: 사이트의 그래프 페이지

배포 URL은 `SITE_URL` 환경 변수로 지정하고(기본 `https://uslearn.clerindev.com`), `sitemap`과 `robots.txt`는 빌드할 때 생성된다.

## 브랜치와 배포

`dev`에서 작업하고, 빌드되는 단위마다 `main`에 머지하고(외부 PR도 `main`), 배포할 때만 `production`에 머지해 push한다. `production`에 push하면 Cloudflare Pages가 사이트를 빌드해서 배포한다. 셰이더 색인은 Cloudflare에서 만들지 않고 개발 PC에서 만든 배포용 사본(`release/index-v6/`)을 쓴다. 절차는 [guides/DEPLOYMENT.md](guides/DEPLOYMENT.md).

## 셰이더 패키지 갱신

```bash
node tools/sync-unity-packages.mjs --editor "<Unity 에디터 설치 경로>"
```

자세한 절차는 [guides/UNITY_PACKAGE_UPDATE.md](guides/UNITY_PACKAGE_UPDATE.md)를 따른다.
