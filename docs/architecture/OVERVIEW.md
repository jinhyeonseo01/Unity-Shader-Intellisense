# 구조 개요

Unity Shader Web IDE의 현재 구조를 적은 문서다. 화면별 세부는 같은 폴더의 다른 문서에 있다. 코드와 다르면 코드가 맞고, 이 문서를 고친다.

| 문서 | 내용 |
|---|---|
| [ANALYSIS_AND_INDEX.md](ANALYSIS_AND_INDEX.md) | 분석 코어(렉서 → 전처리기 → 파서 → 바인더 → 서비스), Unity Pass 단위, 호스트 브리지, 키워드 프로파일, Index v5 |
| [HIGHLIGHTING.md](HIGHLIGHTING.md) | 하이라이트 두 층(Monarch, 시맨틱 토큰), 파일 뷰, 비활성 코드 흐리게 표시 |
| [EDITOR.md](EDITOR.md) | 워크벤치 페이지, 탭, 사이드 뷰, 편집기 기능(정의·참조·hover·시그니처·완성·아웃라인), 분석기 패널과 설정, 저장 |
| [EXPLORERS.md](EXPLORERS.md) | 파일 트리 공통 코어, Files 패널, 워크스페이스 탐색기와 저장소 |
| [GRAPH.md](GRAPH.md) | Graph 페이지(이웃 보기, 전체 구조, include 계층 패널) |
| [SYMBOLS_AND_SEO.md](SYMBOLS_AND_SEO.md) | Index 탭(심볼 검색), 파일·폴더·심볼 진입 페이지, 검색 노출 |
| [SITE_COUNTER.md](SITE_COUNTER.md) | Cloudflare Pages Functions + D1 방문자 카운터 |

운영 절차는 `docs/guides/`(배포, 검증 명령, 패키지 갱신, 번역 용어집), 남은 일은 [`docs/BACKLOG.md`](../BACKLOG.md), 근거 조사는 `docs/reviews/`에 있다. 문서 목록과 로컬 실행은 [`docs/README.md`](../README.md). 저장소 첫 화면 `README.md`는 사용자용 소개(영어)이고, 번역이 `docs/readme/`(한국어, 일본어, 중국어 간체)에 있다. 기능이 바뀌면 네 파일을 함께 고친다.

## 1. 한눈에 보기

```text
Packages/ (Unity 패키지 원본)                    브라우저
   │                                        ┌──────────────────────────────────────┐
   │ tools/build-index.mjs (Node)           │ 메인 스레드                              │
   ▼   analysis-core를 import                │  Monaco 편집기 · Monarch 하이라이트       │
public/generated/v5/<버전>-<digest>/ ───────▶│  bootstrap/index-v5-bridge.ts           │
   manifest · units · xref · search ...  fetch│   ├ 패키지 파일 + 기본 프로파일 → Index v5 │
release/index-v5/ (배포용 사본, git)         │   └ 그 밖(키워드, 워크스페이스) → 워커     │
                                            │ 분석 워커 worker/analysis-v5-worker.ts  │
                                            │   analysis-core 언어 서비스의 어댑터      │
                                            └──────────────────────────────────────┘
```

- **분석 코어 하나**: `src/analysis-core/`(순수 TypeScript, DOM·Node API 없음)를 색인 생성기(Node)와 분석 워커(브라우저)가 함께 쓴다. 그래서 색인 결과와 런타임 결과가 같은 규칙에서 나온다.
- **출처는 정확할 때만**: 패키지 파일을 기본 프로파일(키워드 없음)로 볼 때만 미리 만든 색인을 쓰고, 키워드를 고르거나 워크스페이스 파일을 볼 때는 워커가 다시 분석한다. 근사로 칠하지 않는다.
- **한 파일, 한 프로파일, 한 뷰**: 파일의 시맨틱 토큰, 비활성 줄, 버려진 매크로 인자는 한 번에 만든 "파일 뷰"로 함께 적용한다. 토큰과 흐림이 다른 프로파일을 보일 수 없다.

## 2. 디렉터리

| 경로 | 내용 |
|---|---|
| `Packages/` | Unity 내장 셰이더 패키지(URP, Core, universal-config)와 출처 기록 `UNITY_PACKAGE_SOURCE.json`. 내장 CGIncludes는 `<BUILTIN>` |
| `src/analysis-core/` | 분석 코어. `text/` `lexer/` `preprocess/` `hlsl/` `bind/` `types/` `shaderlab/` `profile/` `unit/` `services/` `language-service/` `index-client/` |
| `src/scripts/shader-ide/` | IDE 화면. `bootstrap.ts`(마운트), `bootstrap/`(컨트롤러), `ui/`(DOM), `state/`(상태·저장), `workspace/`(워크스페이스 기능), `viewer/`(진행 표시·메뉴), `language/`(Monarch·카탈로그), `worker/`(분석 워커), `docs/`(도움말) |
| `src/scripts/reference-graph/` | Graph 페이지 |
| `src/scripts/shared/` | IDE와 Graph가 함께 쓰는 것: 우클릭 메뉴, lucide 아이콘, Monaco 로더, fetch, 클립보드 |
| `src/pages/`, `src/layouts/`, `src/components/` | Astro 페이지. IDE 페이지와 크롤링용 파일·폴더·심볼 페이지 |
| `src/lib/` | 빌드와 화면이 함께 쓰는 규칙: 언어 목록, 경로, 패키지 순서, SEO, 심볼 페이지 데이터 |
| `src/i18n/<언어>/` | `ui.ts`(화면 문구), `site.ts`(빌드 때 문구) |
| `src/data/` | 심볼 설명(`symbol-descriptions.json`) |
| `src/styles/` | `shader-ide.css`(IDE), `reference-graph.css`(Graph), `shader-viewer-shared.css`, `site.css`, `source-index.css`(목록 페이지) |
| `functions/` | Cloudflare Pages Functions(방문자 카운터) |
| `tools/` | 색인 생성·배포(`build-index.mjs`, `ensure-index.mjs`, `release-index.mjs`), 검사(`checks/`), Unity 오라클(`oracle/`), 패키지 동기화, 스크린샷 |
| `tests/analysis-core/` | 코어 단위 테스트(`pnpm test:core`) |
| `release/index-v5/` | 배포용 색인 사본(git). 개발 중에는 낡아 있어도 된다 |
| `public/generated/v5/` | 개발·빌드용 색인(git에 없음, 입력이 바뀌면 다시 만든다) |

## 3. 페이지

기본 언어는 영어(루트)이고, 다른 9개 언어(ko, zh-cn, zh-tw, ja, ru, fr, es, pt-br, de)는 주소 앞에 언어 코드가 붙는다. 예전 영어 주소 `/en/...`는 루트로 301 이동한다(`public/_redirects`). 언어 목록은 `src/lib/locale-codes.mjs` 한 곳에 있다.

| 경로 | 화면 |
|---|---|
| `/` | 코드 화면(Shaders) — 패키지 파일 보기 |
| `/ide/workspaces/` | 워크스페이스 — 브라우저 안의 `Assets` 파일 편집 |
| `/ide/index/` | 심볼 검색 |
| `/ide/graph/` | include 그래프 |
| `/ide/docs/` | 도움말 |
| `/ide/files/`, `/urp/**`, `/core/**`, `/urp-config/**`, `/builtin/**` | 파일 목록, 패키지 폴더·파일 진입 페이지(언어 접두어 없음) |
| `/symbols/`, `/symbol/<이름>/` | 심볼 목록과 심볼 진입 페이지 |

IDE 페이지들은 한 워크벤치(`IdeLayout.astro` + `mountShaderIde`)다. 위 탭으로 페이지를 바꿔도 다시 로드하지 않고 화면(`data-ide-page-mode`: code, index, graph, docs. 코드 화면과 워크스페이스는 같은 code 화면이다)만 바꾼다. 진입 페이지들은 자바스크립트 없이도 읽히는 정적 HTML이고, IDE로 여는 링크를 단다.

## 4. 브라우저 저장

- 저장 키는 모두 `shader-ide.*`, 이름공간 `main`(`src/lib/viewer-page.ts`).
- 워크스페이스: IndexedDB `shader-ide.virtual-workspace:main`([EXPLORERS.md](EXPLORERS.md) §3).
- 그 밖(localStorage): 세션(열린 탭·커서), 최근 기록, 사이드 뷰·패널 너비, 편집기 확대, 흐리게 표시, 줄 바꿈, 키워드·렌더링 환경, 분석기 브리지(파일별 셰이더·Pass). Files 패널의 펼침·필터는 sessionStorage(탭을 닫으면 사라진다). 설정 패널의 **설정 초기화**가 묶음별로 되돌린다(`state/settings-reset.ts`).

## 5. 검증과 배포

- 검증: `pnpm verify`(약 3분, 7개 검사). 상황별 조합은 `docs/guides/VERIFICATION_COMMANDS.md`.
- 브랜치와 배포: `dev`에서 작업 → 빌드되면 `main`에 머지(외부 PR도 `main`) → 배포할 때만 `production`. 절차는 `docs/guides/DEPLOYMENT.md`.
