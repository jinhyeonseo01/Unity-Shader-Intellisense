# 개발 문서

사용자용 소개는 저장소 첫 화면의 [README](../README.md)에 있다. 이 폴더는 개발자용 문서이고 한국어로 쓴다. 처음이면 [구조 개요](architecture/OVERVIEW.md)부터 읽는다. 디렉터리, 페이지와 주소, 저장이 거기에 있다.

| 폴더 | 담는 것 |
|---|---|
| `architecture/` | 지금 어떻게 동작하나, 왜 그렇게 정했나. 동작을 바꾸는 변경이 같은 커밋에서 고친다 |
| `guides/` | 배포, 검증, 패키지 갱신의 순서 |
| `plans/` | 진행 중인 작업의 계획. 끝나면 지운다 |
| `reviews/` | 코드나 문서가 근거로 가리키는 측정과 검수 기록 |

남은 일은 [BACKLOG.md](BACKLOG.md)에 모은다. 끝난 계획과 진행 기록은 두지 않는다. git 기록에 있다.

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
| [architecture/VSCODE_EXTENSION.md](architecture/VSCODE_EXTENSION.md) | VS Code 확장, 언어 서버, Unity 패키지 |
| [architecture/AI_TOOLS.md](architecture/AI_TOOLS.md) | AI에게 주는 도구: 명령, 훅, MCP 서버, 플러그인 |
| [architecture/VSCODE_DECISIONS.md](architecture/VSCODE_DECISIONS.md) | 확장의 지원 범위, 정한 것과 이유, 하지 않을 것, 지킬 기준 |
| [guides/DEPLOYMENT.md](guides/DEPLOYMENT.md) | 브랜치, 사이트 배포, 확장과 플러그인 릴리스 |
| [guides/VERIFICATION_COMMANDS.md](guides/VERIFICATION_COMMANDS.md) | 검증·빌드 명령(상황별 조합) |
| [guides/UNITY_PACKAGE_UPDATE.md](guides/UNITY_PACKAGE_UPDATE.md) | Unity 셰이더 패키지 갱신 |
| [guides/I18N_GLOSSARY.md](guides/I18N_GLOSSARY.md) | 번역 용어집 |
| [BACKLOG.md](BACKLOG.md) | 남은 일, 후보, 사람 작업, 알려진 한계 |
| [reviews/](reviews/) | 코드가 근거로 가리키는 조사 기록(Unity 주입 define, URP 설정 → 키워드, 오라클, 정의 이동 표본, Unity 패키지 측정, 심볼 설명 검수) |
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
pnpm verify     # 전체 검증 (약 6분)
```

상황별 검증 조합(평소 검증, 빌드, 버그 분석)과 명령별 시간은 [guides/VERIFICATION_COMMANDS.md](guides/VERIFICATION_COMMANDS.md)에 있다.
