# 02. 지금 상태

사이트 저장소 `main`(`91bd1f6a`, 2026-12-15) 기준이다. 경로도 그때(0f의 논리 경로 ID와 0h의 재배치 전) 것이다. 지금 경로는 13 §3의 표로 바꿔 읽는다. 사이트의 구조 문서는 `docs/architecture/`(특히 `OVERVIEW.md`, `ANALYSIS_AND_INDEX.md`, `EDITOR.md`)에 있다.

## 1. 층

```
┌ Monaco 연결층 (브라우저 전용) ──────────────────────────────────────┐
│ language/monaco-languages.ts         Monarch 문법, 테마, 호버용 언어 │
│ bootstrap/monaco-provider-registry.ts provider 7개 등록 (257줄)     │
│ bootstrap/file-view-controller.ts    비활성 영역 흐리게, 진단 표시   │
│ bootstrap/monaco-editor-actions.ts   단축키(F12, Alt+←, Ctrl+P ...)  │
└──────────────────────────────┬──────────────────────────────────────┘
┌ 질의 중계층 (브라우저 전용, 엔진 로직이 섞여 있다) ────────────────┐
│ bootstrap/index-v5-bridge.ts (691줄)  파일마다 "색인 or 워커" 선택, │
│                                       프로필(키워드·호스트 패스) 결정│
│ worker/analysis-v5-worker.ts (572줄)  WorkspaceAnalyzer 실행,        │
│                                       자동 완성·진단 수집·아웃라인   │
│ rendering-environment.ts              URP 설정 → 키워드              │
└──────────────────────────────┬──────────────────────────────────────┘
┌ 분석 엔진 src/analysis-core/ (순수 TS, 약 6,800줄 + 생성 표 4,500줄) ┐
│ text → lexer → preprocess → hlsl(parser) → bind/types → services    │
│ shaderlab(구조 스캐너) · profile · unit(Pass 단위, 호스트) · index-client│
└─────────────────────────────────────────────────────────────────────┘
┌ 사전 색인 public/generated/v5/<버전>-<digest>/ (빌드 산출물, 약 29MB) ┐
└─────────────────────────────────────────────────────────────────────┘
```

엔진은 DOM·Monaco·Node API를 쓰지 않는다. 같은 코드가 색인 생성기(Node, `tools/build-index.mjs`)와 분석 워커(브라우저)에서 돈다.

## 2. 그대로 쓸 수 있는 것

| 항목 | 상태 | 근거 |
|---|---|---|
| 전처리기 | 토큰 단위, hide-set 매크로 전개, 모든 토큰이 철자 위치와 전개 위치(origin)를 가진다. `#if`는 정수 상수식으로 정확히 평가, "모름" 없음 | `preprocess/preprocessor.ts` |
| Unity Pass 번역 단위 | `HLSLINCLUDE` → Pass 프로그램 순서, 실측 주입 define, `#pragma target`, 키워드는 그 단위가 선언했을 때만 | `unit/unity-pass-unit.ts`, `unit/unity-defines.generated.ts` |
| 호스트 브리지 | 헤더를 그것을 include하는 Pass 안에서 분석 | `unit/host-bridge.ts`, `unit/package-units.ts`, `unit/builtin-hosts.ts` |
| 파서 | 전처리된 토큰 위의 오류 허용 재귀 하강, 식은 Pratt, 복구는 panic mode | `hlsl/parser.ts`, `hlsl/ast.ts` |
| 바인더·타입 | 스코프 체인 이름 해석(점수 휴리스틱 없음), 구조화된 타입, C++식 변환 순위로 오버로드 선택, 스위즐, intrinsic·메서드 데이터 표 | `bind/binder.ts`, `types/` |
| 서비스 | 정의, 참조, 호버(오버로드 목록, 문서 주석), 시그니처 도움말, 시맨틱 토큰(LSP 형식 `Uint32Array`), 파일 뷰 | `services/` |
| 편집 중 텍스트 | `setDocument`/`removeDocument` overlay. LSP `didOpen`/`didChange`와 같은 모델 | `unit/workspace-analyzer.ts` |
| 소스 읽기 | `fetchSource(fileId)`, `exists(fileId)` 주입식 | 같은 파일 |
| 좌표 | 1-based 줄·열, UTF-16 오프셋. LSP 기본 인코딩과 같다 | `text/source-file.ts` |
| 렌더링 환경 모델 | URP Asset·Renderer·Renderer Feature·엔진 설정 → 키워드. URP C# 소스로 근거를 댔다 | `src/scripts/shader-ide/rendering-environment.ts`, `docs/reviews/urp-settings-keywords-2026-12-01.md` |
| 정확도 검사 | Unity 전처리기 출력과 대조(오라클), 렌더링 환경 오라클, 주입 define 표 검사, 골든 테스트 | `docs/architecture/ANALYSIS_AND_INDEX.md` §5 |
| include 그래프 모델 | 순수 함수(이웃, 이행 축약, include 트리, 경로) | `src/scripts/reference-graph/include-graph-model.ts` |

## 3. 측정값

2026-12-15, 이 저장소의 개발 PC(Windows 11), Node 24, `node --import ./tools/_lib/ts-register.mjs tools/checks/check-perf-core.mjs`. 대상은 `Lit.shader`의 ForwardLit Pass를 워크스페이스 파일로 분석한 것이다(패키지 소스는 디스크에서 읽음).

| 항목 | 값 |
|---|---|
| 단위 크기 | 파일 102개, 토큰 71,947개 |
| 첫 분석 | p50 353ms, p95 437ms |
| 한 글자 고친 뒤 다시 분석 | p50 114ms, p95 128ms |
| 정의 + 호버 질의 | p50 0.1ms |

읽는 법:
- 질의 자체는 빠르다. 비용은 **고칠 때마다 단위 전체를 다시 전처리·파싱·바인딩**하는 데 있다.
- `.shader` 파일의 파일 뷰와 진단은 모든 Pass를 분석한다(`allUnits`). `Lit.shader`에는 `Pass` 블록이 9개 있어 한 번 고칠 때 비용이 몇 배가 된다.
- 전처리기는 include한 파일을 분석할 때마다 다시 렉싱한다(`preprocessor.ts` `pushFile`이 매번 `lex(file)`). 바뀌지 않은 헤더 100여 개의 렉싱이 매번 반복된다.
- 브라우저 워커는 include 원문을 네트워크로 받으므로 "전처리 → 못 읽은 include 받기 → 다시 전처리"를 되풀이한다(`WorkspaceAnalyzer.preprocessUnit`). 디스크에서 동기로 읽는 언어 서버에서는 한 번이면 된다.

## 4. 확인한 공백

### 4.1 자동 완성

지금 자동 완성은 엔진이 아니라 브라우저 워커에 있다(`worker/analysis-v5-worker.ts` 501–541줄).

| 동작 | 한계 |
|---|---|
| 멤버 완성은 줄 텍스트에 정규식 `이름\s*\.\s*접두어$`를 적용 | `a.b.`, `arr[i].`, `GetMainLight().` 같은 식에서는 안 된다 |
| 객체 타입은 단위의 모든 심볼 중 **같은 이름**의 가장 가까운 선언에서 | 스코프를 보지 않는다. 가려진(shadowed) 이름에서 틀린다. 바인더가 이미 계산한 식 타입(`tokenTypes`)을 쓰지 않는다 |
| 지역 심볼은 "같은 파일, 커서보다 앞"이면 보인다 | 앞쪽 다른 함수의 지역 변수까지 보인다(스코프 트리가 없다) |
| 후보는 단위가 include한 심볼, 매크로, intrinsic | include하지 않은 함수·오버로드는 안 보인다. 타입 이름(`float3`, `Texture2D`), HLSL 키워드, 시맨틱(`SV_Target`), `#pragma`·`#include` 경로·키워드 이름은 없다 |
| 서버 쪽에서 대소문자 무시 **앞부분 일치**로 거른다 | VS Code의 퍼지 일치(`mainlight` → `GetMainLight`)를 막는다 |
| 커서가 지금 프로필에서 꺼진 `#if` 구간에 있으면 | 그 구간의 토큰이 없으므로 완성·호버가 없다 |
| ShaderLab 구간(Properties, 렌더 상태, Tags) | 없다(구조 스캐너뿐) |

### 4.2 진단

진단은 세 가지뿐이다(`analysis-v5-worker.ts` `collectDiagnostics`, 428줄): 선언을 못 찾은 이름(`CORE_UNRESOLVED`, 경고), 파스 오류(`CORE_PARSE`, 경고), 전처리 진단(`CORE_PREPROCESS`).

입력 중 흔한 실수를 2026-12-15에 `WorkspaceAnalyzer`로 돌려 본 결과:

| 코드(함수 본문 안) | 지금 결과 | 있어야 할 진단 |
|---|---|---|
| `Vector3 p = 0;` | 파스 오류 `expected ';'`(`p`에서) + 미해결 `Vector3`, `p` | "알 수 없는 타입 `Vector3`" 하나 + 빠른 수정 `float3` |
| `float3 a = float3(1, 2);` | 없음 | 생성자 성분 수 오류(2 ≠ 3) |
| `f(1, 2)` (`float f(float3)`만 있음) | 없음. 바인더는 `calls`에 "후보 1개, 고른 것 없음"을 기록하지만 진단으로 내지 않는다 | "맞는 오버로드 없음" + 후보 목록 |
| `float3 d = c;` (`c`는 `float4`) | 없음 | 암시적 잘림 경고(FXC/DXC도 경고) |
| `d.xyw` (`d`는 `float3`) | 없음 | 스위즐 범위 오류 |
| `Light l = GetMainLight();` (include 없음) | 파스 오류 + 미해결 `Light`. `GetMainLight`는 문장이 깨져 진단에서도 빠진다 | "include하지 않은 심볼" + include 추가 빠른 수정 |

정리:
- 모르는 타입 이름 하나가 **문장 해석을 깨뜨려** 진단이 엉뚱한 곳에 나고 뒤의 이름이 빠진다.
- 바인더가 아는 정보(오버로드 실패, 타입)가 진단으로 나오지 않는다.
- 진단 코드, 관련 위치, 빠른 수정용 데이터를 담는 틀이 없다.

### 4.3 ShaderLab

`shaderlab/shaderlab-structure.ts`는 줄 단위 구조 스캐너다. SubShader·Pass 범위, 프로그램 블록, Pass의 `Name`·`LightMode`, `Fallback`, `UsePass`만 찾는다. Properties, 다른 Tags, 렌더 상태, 블록 주석(`/* */`), `PackageRequirements`, `Category`는 읽지 않는다. 사이트 BACKLOG가 이 파서를 "Properties 호버·자동 완성, 머티리얼 속성과 HLSL 변수 연결, 렌더 상태 검사를 넣기로 할 때" 시작한다고 보류해 두었고, 확장이 바로 그 경우다(07).

### 4.4 파일 ID와 패키지

- 파일 ID는 사이트용이다: `<URP>/...`, `<CORE>/...`, `<URP_CONFIG>/...`, `<BUILTIN>/...`, 워크스페이스는 `virtual:Assets/...`(`preprocess/include-resolver.ts`).
- 엔진이 아는 패키지는 URP, Core, URP Config 셋과 내장 CGIncludes뿐이다. Shader Graph 라이브러리, VFX, HDRP, 서드파티 패키지는 별칭이 없다.
- 주입 define 표(`unity-defines.generated.ts`)는 Unity 한 버전(지금 6000.7.0f1)에서 잰 것이다.

### 4.5 엔진 밖에 있는 엔진 로직

언어 서버가 그대로 가져갈 수 없는 위치에 엔진 수준의 규칙이 있다.

| 로직 | 위치 |
|---|---|
| 자동 완성 | `worker/analysis-v5-worker.ts` 501–541 |
| 진단 수집 | 같은 파일 `collectDiagnostics` |
| 아웃라인(최상위 심볼 모으기) | 같은 파일 `collectTopLevel` |
| 키워드 문맥, 호스트 선택 질의 | 같은 파일 `keywordContext`, `analysisHost` |
| 분석 결과 캐시(파일·Pass·키워드별) | 같은 파일 `servicesFor` |
| 프로필 결정(키워드 + 호스트 셰이더·Pass) | `bootstrap/index-v5-bridge.ts` `resolveProfile` |
| 렌더링 환경 → 키워드 | `src/scripts/shader-ide/rendering-environment.ts` |
