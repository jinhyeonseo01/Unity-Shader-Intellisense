# 남은 일과 알려진 한계

끝난 계획 문서(재구축 계획·기록, Graph 재설계 계획)는 2026-12-09에 지웠다. 그 내용은 git 기록에 있고, 지금 구조는 `docs/architecture/`에 있다.

## 1. 남은 개발 작업

| 작업 | 내용 |
|---|---|
| Unity 6.7 패키지 마이그레이션 | Unity 6.7이 나왔다. `Packages/`를 지금의 6000.6.11f1(URP·Core 17.6.0)에서 Unity 6.7 에디터 내장 패키지로 갈아탄다. 절차는 `docs/guides/UNITY_PACKAGE_UPDATE.md`를 따른다. 이 문서의 알려진 한계에 적힌 지원 버전도 함께 고친다 |
| 디퍼드용 워크스페이스 템플릿 | Lit처럼 디퍼드 렌더링의 `UniversalGBuffer` Pass(GBuffer 출력)까지 갖춘 `.shader` 템플릿을 추가한다. Unlit도 GBuffer Pass를 갖춘 판을 만든다. 지금 템플릿(URP Unlit, Simple Lit 등)에는 GBuffer Pass가 없다 |
| 빈 Assets의 New Template 버튼 | 빈 `Assets`에서 처음 시작할 때 보이는 **New Shader** 버튼(`workspace.empty.newShader`) 옆에 템플릿을 고르는 **New Template** 버튼을 둔다. 지금은 우클릭 메뉴의 New from Template으로만 고를 수 있다 |
| 모바일: 스크롤 뒤 자판이 열림 | 편집기를 눌러 드래그로 스크롤하고 손을 떼면, 스크롤만 했는데도 매번 화면 자판이 열린다. 드래그한 터치는 커서를 놓지 않고 자판도 열지 않아야 한다. 탭만 커서를 놓고 자판을 연다 |
| 모바일: 핀치 확대 단계 | 두 손가락 확대·축소가 일정 단위로 끊겨 바뀐다. 더 잘게(부드럽게) 바뀌게 한다 |

### 보류한 기능

지금은 하지 않기로 한 것과 시작할 조건.

| 기능 | 시작할 때 |
|---|---|
| 완전한 ShaderLab 파서 | Properties hover·자동 완성, 머티리얼 속성과 HLSL 변수 연결, 렌더 상태 검사 같은 기능을 넣기로 할 때. 지금은 구조 스캐너(`shaderlab-structure.ts`)와 Monarch 문법뿐이다 |

## 2. 사람 작업

- Google Search Console·Bing·네이버에 `sitemap-index.xml` 제출.
- `docs/reviews/definition-sample-2026-11-21.md`의 판정 열 채우기(정의 이동 정확도 표본: 목표 정확 ≥ 95%, 오답 ≤ 1%).

## 3. 알려진 한계

- 키워드를 여러 개 함께 켰을 때 **파일 밖 참조**는 색인의 키워드 하나짜리 마스크를 합친 근사다(패키지 전체를 그 조합으로 다시 분석하지 않는다). 화면에 칠하는 파일 뷰는 근사가 아니다.
- 매크로 본문 안에 쓰인 호출의 인자는 원본 위치가 호출 파일에 없어 버려진 인자로 따로 표시하지 않는다. 다른 매크로를 거쳐 버려진 인자의 hover는 원본에 쓰인 바깥 매크로를 말한다.
- `Lit.shader`를 키워드와 함께 처음 볼 때 약 750ms(워커가 패키지 파일을 처음 적재하는 비용). 허용했다(2026-11-26). 1초를 넘으면 다시 본다.
- 워크스페이스 충돌 사본(두 탭이 같은 파일을 동시에 고침)은 fixture로만 확인했다. 브라우저에서는 번갈아 고치는 경우만 봤다.
- `navigator.storage.persist()`는 쓰지 않는다(Firefox가 권한 창을 띄운다). 넣는다면 사용자가 처음 저장할 때 한 번.
- 지원 Unity 버전은 최신 하나(지금 6000.6.11f1, URP·Core 17.6.0). 새 LTS는 `docs/guides/UNITY_PACKAGE_UPDATE.md`로 갈아탄다.
