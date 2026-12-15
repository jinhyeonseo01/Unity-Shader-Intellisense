# Shader IntelliSense for Unity — VS Code 확장 개발 계획

열려 있는 Unity 프로젝트를 이해하는 셰이더 편집 확장 "Shader IntelliSense for Unity"(게시자 `clerin`)의 개발 계획 문서 묶음이다. 작성 2026-12-15. 확장은 사이트와 같은 이 저장소에 패키지로 들어온다. 이 폴더는 0단계가 끝나 저장소를 패키지 구조로 재배치할 때 `apps/vscode/docs/`로 옮긴다([docs/13-REPO-LAYOUT.md](docs/13-REPO-LAYOUT.md)).

- 지금 상태: **0단계(엔진 준비) 끝**(2026-12-16). 확장 코드는 1단계부터 `apps/vscode/`에 쓴다.
- 기준 코드: 이 저장소 [Unity-Shader-Intellisense](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense)(그때 이름 `Unity-Shader-Web-IDE`)의 `main`(`91bd1f6a`, Unity 6000.7.0f1, URP·Core 17.7.0).
- 문서 안의 경로는 재배치(0h) 뒤 이 저장소 기준이다. 02만 작성 당시 경로 그대로이고, 13 §3의 표로 바꿔 읽는다. 문서에서 "사이트 저장소"는 이 저장소를 말한다. 이 폴더 안의 문서끼리는 상대 링크로 잇는다.
- 앞선 이식 검토 보고서(2026-12-11, `docs/VSCODE_EXTENSION_PORT.md`)의 내용은 모두 이 묶음으로 옮기고 고쳤다. 그 파일은 지웠다(git 기록에 있다).

## 한 줄 결론

분석 엔진(`libs/engine/src/`)의 의미 모델(토큰 단위 전처리기, Unity Pass 번역 단위, 실측 주입 define, 오라클 검증)은 그대로 쓸 만큼 정확하다. 확장이 되려면 그 둘레에 **언어 서버다운 층**이 필요하다. 언어 서비스 API, 증분 분석, 스코프 트리, 진단 체계, 완전한 ShaderLab 파서, 프로젝트 모델과 프로젝트 색인이 그것이다. 일의 대부분은 에디터 API가 아니라 이 층과 **Unity 프로젝트를 Unity처럼 해석하는 층**에 있다.

## 문서

| 문서 | 내용 |
|---|---|
| [docs/01-VISION.md](docs/01-VISION.md) | 목표, 사용자, 차세대 확장의 조건(차별점), 하지 않을 것 |
| [docs/02-CURRENT-STATE.md](docs/02-CURRENT-STATE.md) | 지금 엔진과 사이트의 구조, 재사용 범위, 측정값, 확인한 공백(자동 완성, 진단, 성능) |
| [docs/03-ARCHITECTURE.md](docs/03-ARCHITECTURE.md) | 목표 구조: 언어 서버 + 얇은 클라이언트, 언어 서비스 층, 사용자 정의 프로토콜 |
| [docs/04-PROJECT-MODEL.md](docs/04-PROJECT-MODEL.md) | Unity 프로젝트 인식, 버전과 에디터, 패키지 위치, 논리 경로 파일 ID, 실제 폴더 워크스페이스 |
| [docs/05-ENVIRONMENT-AND-VARIANTS.md](docs/05-ENVIRONMENT-AND-VARIANTS.md) | 키워드: 실제 설정 + 미리보기, 커서 기준 프로필, 변형 전체 진단, 에디터 브리지 |
| [docs/06-CORE-CHANGES.md](docs/06-CORE-CHANGES.md) | 분석기 코어의 구조 변경(파괴적 변경 허용 기준): 무엇을 바꾸고 무엇을 지키나 |
| [docs/07-SHADERLAB-PARSER.md](docs/07-SHADERLAB-PARSER.md) | 완전한 ShaderLab 파서: 왜 먼저 하나, 범위, 설계, 검증 |
| [docs/08-LANGUAGE-FEATURES.md](docs/08-LANGUAGE-FEATURES.md) | LSP 기능 대응, 자동 완성 문맥, include 자동 추가, 진단 목록, 코드 액션 |
| [docs/09-PROJECT-INDEX.md](docs/09-PROJECT-INDEX.md) | 프로젝트 색인: 패키지·Assets 색인과 캐시, 참조, 심볼 검색, 역 include 그래프 |
| [docs/10-UI.md](docs/10-UI.md) | 사이드바·편집기 탭·패널·상태 표시줄의 역할 분리, 그래프와 심볼 검색 이식 |
| [docs/11-ROADMAP.md](docs/11-ROADMAP.md) | 단계, 단계별 산출물과 완료 기준, 규모 |
| [docs/12-RISKS-AND-OPEN-QUESTIONS.md](docs/12-RISKS-AND-OPEN-QUESTIONS.md) | 위험, 정해야 할 것, 확인 필요 목록 |
| [docs/13-REPO-LAYOUT.md](docs/13-REPO-LAYOUT.md) | 저장소 구조: 한 저장소 안의 패키지, 경계 규칙, 검사, 사이트·확장 배포, 재배치 체크리스트 |

처음 읽는다면 01 → 02 → 03 → 11 순서가 빠르다. 구현을 시작할 때는 06, 07, 08을 본다.

## 쓰는 규칙

- 한국어로 쓴다. 사이트 저장소의 `docs/` 문체(짧은 평서문, 표, "확인 필요")를 따른다.
- 확인하지 않은 사실에는 **확인 필요**를 붙인다. 측정값에는 날짜와 측정 조건을 붙인다.
- 결정이 나면 해당 문서를 고치고 [12-RISKS-AND-OPEN-QUESTIONS.md](docs/12-RISKS-AND-OPEN-QUESTIONS.md)의 항목을 "정한 것"으로 옮긴다. 진행 기록(누가 언제 무엇을 했나)은 문서에 쌓지 않고 git에 둔다.
- 구현이 시작되면 "지금 어떻게 동작하나"는 `docs/architecture/`로 옮기고, 이 계획 문서는 남은 계획만 담는다.
