# Shader IntelliSense for Unity — VS Code 확장 개발 계획

열려 있는 Unity 프로젝트를 이해하는 셰이더 편집 확장 "Shader IntelliSense for Unity"(게시자 `clerin`)의 개발 계획 문서 묶음이다. 작성 2026-12-15. 확장은 사이트와 같은 이 저장소의 `apps/vscode/`에 있다([13-REPO-LAYOUT.md](13-REPO-LAYOUT.md)).

- 2단계를 완료했다. ShaderLab 편집, 이름 바꾸기·접기·호출 계층, `.urtshader`의 두 백엔드와 `.raytrace`의 DXR 분석이 들어 있다. [로드맵 §2](11-ROADMAP.md#2-타이핑-경험), [2단계 통합 검토](../../../docs/reviews/stage-2-integration-2026-12-20.md), [현재 확장 구조](../../../docs/architecture/VSCODE_EXTENSION.md)를 참고한다.
- 3단계에서 프로젝트 증분 색인과 검색, 닫힌 셰이더의 호스트 자동 선택, 미포함 심볼 완성, 파일 간 이름 변경, 셰이더·Pass 이름 표와 머티리얼 색인과 첫 색인·복구 진행 표시를 완료했다. [3단계 통합 검토](../../../docs/reviews/stage-3-integration.md)
- 4단계에서 미리보기와 변형 진단·보고서, 머티리얼 칸, 단독 모드, 사이드바의 파일 탐색기를 완료했다. 
- 5단계 Unity 연결을 구현했다(2026-12-23). Unity 패키지 `unity-bridge/`가 셰이더를 VS Code로 열고, 저장하지 않은 환경과 선택한 머티리얼, 컴파일 오류를 보낸다. 개인 프리셋의 내보내기·가져오기도 있다. [5단계 세부 계획](15-STAGE-5-UNITY-BRIDGE.md), [구조](../../../docs/architecture/VSCODE_EXTENSION.md#6-unity-패키지)
- 6단계를 완료했다(2026-12-23). 호버 설명과 매크로 전개, 인레이 힌트, 전처리 출력, 추가 진단, 대시보드(홈·include 그래프·심볼 탐색기·설정), 새 셰이더와 둘러보기, 진단 번역이 들어 있다. [6단계 완성 검증](../../../docs/reviews/vscode-stage-6-2026-12-23.md)
- 2026-12-23에 GitHub Release와 VS Code Marketplace에 공개했고(7단계), 2026-12-25에 Open VSX에도 올렸다. macOS·Linux 확인이 남았다. npm 언어 서버는 요청이 오면 한다. [남은 것](11-ROADMAP.md#7-배포-준비와-공개), [출시 뒤](11-ROADMAP.md#8-출시-뒤)
- 지원하는 Unity는 6000.7과 그 뒤 버전이다(01 §5).
- 문서에서 "사이트 저장소"는 이 저장소를 말한다. 이 폴더 안의 문서끼리는 상대 링크로 잇는다.

## 한 줄 결론

분석 엔진(`libs/engine/src/`)의 의미 모델(토큰 단위 전처리기, Unity Pass 번역 단위, 실측 주입 define, 오라클 검증)은 그대로 쓸 만큼 정확하다. 확장이 되려면 그 둘레에 **언어 서버다운 층**이 필요하다. 언어 서비스 API, 증분 분석, 스코프 트리, 진단 체계, 완전한 ShaderLab 파서, 프로젝트 모델과 프로젝트 색인이 그것이다. 일의 대부분은 에디터 API가 아니라 이 층과 **Unity 프로젝트를 Unity처럼 해석하는 층**에 있다.

## 문서

| 문서 | 내용 |
|---|---|
| [docs/01-VISION.md](01-VISION.md) | 목표, 사용자, 차세대 확장의 조건(차별점), 하지 않을 것 |
| [docs/03-ARCHITECTURE.md](03-ARCHITECTURE.md) | 목표 구조: 언어 서버 + 얇은 클라이언트, 언어 서비스 층, 사용자 정의 프로토콜 |
| [docs/04-PROJECT-MODEL.md](04-PROJECT-MODEL.md) | Unity 프로젝트 인식, 버전과 에디터, 패키지 위치, 논리 경로 파일 ID, 실제 폴더 워크스페이스 |
| [docs/05-ENVIRONMENT-AND-VARIANTS.md](05-ENVIRONMENT-AND-VARIANTS.md) | 키워드: 값은 프로젝트가 정하고 미리보기로 바꿔 본다, 커서 기준 프로필, 변형 진단, 에디터 브리지 |
| [docs/06-CORE-CHANGES.md](06-CORE-CHANGES.md) | 분석기 코어: 증분 분석과 취소, 새 언어 기능이 따를 규칙 |
| [docs/07-SHADERLAB-PARSER.md](07-SHADERLAB-PARSER.md) | ShaderLab 파서 위의 기능: Unity가 읽는 방식, 명령·값 표, 여는 기능, 검증 |
| [docs/08-LANGUAGE-FEATURES.md](08-LANGUAGE-FEATURES.md) | LSP 기능 대응, 자동 완성 문맥, include 자동 추가, 진단 목록, 코드 액션, 정의와 선언, 호버, 편집기 안 키워드 표시, 비활성 흐리게, C# 문자열의 셰이더 이름·키워드 |
| [docs/09-PROJECT-INDEX.md](09-PROJECT-INDEX.md) | 프로젝트 색인 생성·갱신, 참조 후보 검증, 버퍼 우선순위와 복구 |
| [docs/10-UI.md](10-UI.md) | 작업별 화면 배치, 심볼·그래프·보고서의 연속 탐색과 복귀, 단계별 [사용성 검증](10-UI.md#8-사용성-검증) |
| [docs/11-ROADMAP.md](11-ROADMAP.md) | [공개 순서](11-ROADMAP.md#공개-순서)와 4a~4l 미리보기·변형·파일 탐색기, 5a~5g Unity 연결, 6a~6f 편집기 보강·시각화, 7a~7b 배포의 완료 기준, [출시 뒤](11-ROADMAP.md#8-출시-뒤)의 계획 |
| [docs/12-RISKS-AND-OPEN-QUESTIONS.md](12-RISKS-AND-OPEN-QUESTIONS.md) | 정한 것, 정할 것, 위험, 확인 필요 목록 |
| [docs/13-REPO-LAYOUT.md](13-REPO-LAYOUT.md) | 저장소 구조: 한 저장소 안의 패키지, 경계 규칙, 검사, 사이트·확장 배포 |
| [docs/14-STAGE-4-MATERIAL-CONTEXT.md](14-STAGE-4-MATERIAL-CONTEXT.md) | 4a 프로젝트 머티리얼 키워드의 Unity 오라클과 서버 조회 |
| [docs/15-STAGE-5-UNITY-BRIDGE.md](15-STAGE-5-UNITY-BRIDGE.md) | 5단계 세부 계획: 브리지의 역할, 셰이더 열기, 저장하지 않은 변경의 동기화, 잴 것, 파일 형식 초안, 작업별 단계 |
| [docs/16-UNITY-BRIDGE-NEXT.md](16-UNITY-BRIDGE-NEXT.md) | 브리지의 다음 구조와 작업: 브리지가 없을 때의 동작, 요청 통로, Shader Graph, 컴파일 검사, 셰이더 창 |

처음 읽는다면 01 → 03 → 11 순서로 본다. 구현된 동작은 [현재 확장 구조](../../../docs/architecture/VSCODE_EXTENSION.md), 작업 순서와 완료 기준은 [로드맵](11-ROADMAP.md), 결정과 미해결 위험은 [12](12-RISKS-AND-OPEN-QUESTIONS.md)에 둔다. 색인을 다룰 때는 [09 §5~6](09-PROJECT-INDEX.md#5-참조의-정확도)과 [08 §5.3](08-LANGUAGE-FEATURES.md#53-리팩터링)을 함께 본다.

## 쓰는 규칙

- 한국어로 쓴다. 사이트 저장소의 `docs/` 문체(짧은 평서문, 표, "확인 필요")를 따른다.
- 확인하지 않은 사실에는 **확인 필요**를 붙인다. 측정값에는 날짜와 측정 조건을 붙인다.
- 결정이 나면 해당 문서를 고치고 [12-RISKS-AND-OPEN-QUESTIONS.md](12-RISKS-AND-OPEN-QUESTIONS.md)의 항목을 "정한 것"으로 옮긴다. 진행 기록(누가 언제 무엇을 했나)은 문서에 쌓지 않고 git에 둔다.
- 구현이 시작되면 "지금 어떻게 동작하나"는 `docs/architecture/`로 옮기고, 이 계획 문서는 남은 계획만 담는다.
