# 03. 목표 구조

## 1. 전체 그림

```
┌ VS Code 확장 (클라이언트, 얇다) ───────────┐   ┌ 다른 에디터 ─────────────┐
│ vscode-languageclient                      │   │ Neovim, Zed, Helix ...   │
│ 상태 표시줄, 사이드바 뷰, QuickPick         │   │ 표준 LSP만 쓴다          │
│ 비활성 영역 데코레이션, CodeLens 명령       │   │ (사용자 정의 요청은 선택)│
│ Webview 탭(그래프, 심볼 상세, 변형 보고서)  │   └────────────┬─────────────┘
└──────────────────────┬─────────────────────┘                │
                       │ LSP + unityShader/* 사용자 정의 메시지  │
┌ 언어 서버 (Node 프로세스) ──────────────────────────────────────────────┐
│ 프로젝트 문맥 ProjectContext (Unity 프로젝트마다 하나)                    │
│   프로젝트 모델(04) · 환경과 미리보기(05) · 프로젝트 색인(09)              │
│ 문서 관리: 열린 문서 overlay, 파일 감시, 버전                             │
│ 스케줄러: 입력 > 질의 > 열린 파일 진단 > 변형 진단 > 색인, 취소            │
│ LSP 어댑터: 언어 서비스 결과 → LSP 형식(0-based, URI)                     │
│ 작업 스레드(worker_threads): 프로젝트 색인, 변형 전체 진단                 │
└──────────────────────────────┬──────────────────────────────────────────┘
┌ engine (사이트와 공유, 순수 TS) ─────────────────────────────────────────┐
│ language-service/  완성, 진단, 코드 액션, 심볼, 호버, 시그니처, 파일 뷰   │
│ project/           ProjectHost, 논리 경로, 패키지 표                       │
│ index/             단위별 색인 생성과 조회 규칙(3a, 09 §3)              │
│ shaderlab/         ShaderLab CST 파서                                     │
│ text lexer preprocess hlsl bind types profile unit services index-client  │
└─────────────────────────────────────────────────────────────────────────┘
┌ Unity 에디터 브리지 (선택, C# UPM 패키지) ──────────────────────────────┐
│ Library/<확장 이름>/environment.json, compile-messages.json 를 쓴다(05)    │
└─────────────────────────────────────────────────────────────────────────┘
```

원칙:
- **엔진 규칙은 엔진(`libs/engine`) 한 곳에.** 자동 완성, 진단 수집, 아웃라인, 프로필 결정은 `language-service/`에 있다(06 §2). 사이트 워커와 언어 서버는 같은 모듈의 두 어댑터다.
- **프로젝트 인식과 환경 읽기는 서버에.** 그래야 VS Code가 아닌 에디터에서도 같은 결과가 나온다. VS Code 확장에는 UI만 둔다.
- **표준 LSP를 먼저.** 표준 메서드로 되는 것은 표준으로 하고, Unity 고유 정보(문맥, 키워드, 비활성 영역, 그래프)만 `unityShader/*`로 보낸다.

## 2. 프로세스와 스레드

- 언어 서버는 별도 Node 프로세스다(VS Code가 `vscode-languageclient`로 띄운다).
- 분석은 동기 코드라 긴 작업이 이벤트 루프를 막는다. 그래서 둘로 나눈다.
  - **대화형**(서버 주 스레드): 열린 문서의 증분 분석과 질의. 증분 분석(06 §3)으로 짧게 유지한다.
  - **백그라운드**(작업 스레드): 프로젝트 색인과 디스크 캐시를 처리한다. 서버는 열린 버퍼 스냅숏을 넘기고 진행 상태와 요약을 받는다. 입력이 바뀌면 공유 취소 플래그를 세우고, 최신 리비전의 완료 결과를 승인한다. 변형 전체 진단은 4단계다.
- 요청마다 문서 버전을 붙이고, 낡은 결과는 버린다(사이트 워커와 같은 규칙). LSP `$/cancelRequest`를 단계 사이에서 확인한다(06 §3.4).

## 3. 언어 서비스 API

엔진의 `language-service/language-service.ts`(`LanguageService`)가 있다. 좌표는 엔진 그대로 1-based 줄·열, UTF-16이고, LSP 어댑터가 경계에서 0-based로 바꾼다. 질의는 비동기이고 프로필(`QueryProfile`: 키워드, 호스트 Pass)을 받는다. 지금 메서드는 문서(`setDocument`, `removeDocument`, `hostFileChanged`), 위치 질의(`definition`, `declarations`, `references`, `hover`, `signatureHelp`, `completion`), 파일 전체(`documentSymbols`, `fileView`(진단 포함), `unitFiles`), 문맥(`keywordContext`, `analysisHost`, `passAt`, `autoHost`)이다. 남은 단계가 더할 모양:

```ts
interface LanguageService {
  // 2단계
  requiredKeywords(fileId: string, at: Position, profile: QueryProfile): Promise<string[] | null>; // 그 줄을 켜는 가장 작은 키워드 조합(05 §3.3)
  prepareRename(fileId: string, at: Position, profile: QueryProfile): Promise<Range | null>;
  rename(fileId: string, at: Position, newName: string, profile: QueryProfile): Promise<WorkspaceEdit | null>;
  foldingRanges(fileId: string): Promise<FoldingRange[]>;
  callHierarchy(fileId: string, at: Position, profile: QueryProfile): Promise<CallHierarchy | null>;

  // 3단계
  resolveCompletion(item: CompletionItem): CompletionItem;  // 문서, include 편집을 늦게 채운다
  workspaceSymbols(query: string): SymbolRow[];

  // 4단계
  setPreview(scope: string, preview: Preview): void;

  // 6단계
  includeGraph(focus: string, options: GraphOptions): IncludeEdges;
}
```

사이트에서도 같은 API를 쓴다. 차이는 주입하는 것뿐이다.

| 주입 | 사이트 | 확장 |
|---|---|---|
| `ProjectHost`(파일 읽기·존재 확인, 06 §6) | 색인 `sources/`와 브라우저 워크스페이스 | 디스크와 Unity가 해석한 패키지 경로(04 §3) |
| 미리 계산한 답 | Index v6(패키지 파일 + 기본 프로필) | 프로젝트 색인(09) |
| 환경 | 사용자가 고른 프리셋 | 프로젝트 설정 + 미리보기(05) |

사이트에서는 `index-v6-bridge.ts`가 색인과 워커 중 어디에 질의할지 고른다. 사이트 도구는 공통 엔진의 단위별 색인과 정적 include 스캔 결과를 Index v6 파일로 기록한다. 언어 서버의 작업 스레드는 같은 함수로 닫힌 파일을 포함한 프로젝트별 색인을 백그라운드에서 만들고, 바뀐 입력의 영향을 받는 단위만 갱신한다.

미리 계산한 답을 그대로 쓰려면 프로필뿐 아니라 원문·의존 경로·분석 환경까지 일치해야 한다(09 §6). 참조 후보 검증은 09 §5, 자동 편집 조건은 08 §3.3과 §5.3을 따른다.

## 4. 사용자 정의 프로토콜

이름은 `unityShader/` 아래에 둔다. 표준 LSP 클라이언트는 이것 없이도 정의·호버·완성·진단을 쓸 수 있다.

| 메시지 | 방향 | 내용 |
|---|---|---|
| `unityShader/documentAnalysis` | 요청 | 열린 문서의 분석이 읽은 것: 파일 ID, 읽은 파일, 찾지 못한 include. e2e 시험이 명령 `unityShader.documentAnalysis`로 묻는다. `unityShader/debugDump`에도 들어간다 |
| `unityShader/projects` | 요청 | 인식한 Unity 프로젝트들: 루트, 에디터 버전, 에디터 경로, 해석한 패키지와 경로·읽기 전용 여부. e2e 시험은 명령 팔레트에 없는 명령 `unityShader.projects`로 묻는다 |
| `unityShader/projectIndex` | 요청 | 절대 프로젝트 루트 하나의 현재 색인을 생성하거나 갱신해 파일 ID, 단위 수, 읽을 수 없었던 파일을 반환한다. VS Code 통합 시험은 같은 이름의 내부 명령으로 호출한다 |
| `unityShader/context` | 요청 | 파일의 분석 문맥: 호스트 셰이더, Pass와 후보, 플랫폼, 품질 레벨, 키워드 그룹(프로젝트 값과 미리보기 값) |
| `unityShader/setPreview` | 요청 | 미리보기 바꾸기(호스트 Pass, 플랫폼, 품질 레벨, 머티리얼, 키워드 켬·끔), 되돌리기(이 셰이더, 전부) |
| `unityShader/fileView` | 알림(서버 → 클라이언트) | 비활성 줄 범위, 버려진 매크로 인자 구간, 키워드 이름 자리와 상태(미리보기로 켬, 켬, 기본으로 켬, 꺼짐, 밀려남). 클라이언트가 데코레이션으로 그린다(08 §9, §10). LSP에 "비활성 영역" 표준이 없다. 클라이언트가 받는다고 알릴 때만 보내고, 아니면 비활성 줄을 `Unnecessary` 진단으로 보낸다(08 §10) |
| `unityShader/includeGraph` | 요청 | 초점 파일 기준 include 간선(Graph Webview, 09) |
| `unityShader/includeTree` | 요청 | include / include하는 곳 트리(사이드바 트리 뷰) |
| `unityShader/symbolDetail` | 요청 | 이름 하나의 모든 정의, 시그니처, 매크로 전개, 사용처 수, 설명(심볼 상세 탭) |
| `unityShader/preprocessed` | 요청 | 지금 문맥의 전처리 결과 텍스트(읽기 전용 가상 문서) |
| `unityShader/variantReport` | 요청 | Pass별 키워드 그룹, 변형 수 추정, 변형 전체 진단 요약 |
| `unityShader/indexStatus` | 알림 | 프로젝트별 처리한 소스 수·전체 수와 상태(꺼짐·색인 중·준비됨·복구 중·실패) |
| `unityShader/searchScope` | 알림 | 표준 `textDocument/references`와 `workspace/symbol` 결과가 확인한 범위. VS Code는 일부 범위만 확인한 경우 상태 표시줄로 알린다(09 §5) |
| `unityShader/debugDump` | 요청 | 파일 하나의 분석 상태를 텍스트로: 프로젝트와 패키지 해석, 호스트와 프로필(주입 define, 키워드), include 해석 결과와 경로, 파스 트리 요약. 확장은 개발자 명령 "Unity Shader: 분석 상태 보기"로 제목 없는 문서에 연다. 버그 보고에 붙인다(shader-validator의 `debug/dumpAst`, `debug/dumpDependency`에 해당) |
| `unityShader/serverStatus` | 요청 | 서버가 가진 열린 문서와 문서마다 마지막으로 받은 버전. 문서 동기화 e2e 시험이 쓴다. 확장은 명령 팔레트에 없는 명령 `unityShader.serverStatus`로 묻는다 |

환경이 바뀌면 서버는 `workspace/semanticTokens/refresh`, `workspace/diagnostic/refresh`(pull 진단을 쓸 때), `workspace/inlayHint/refresh`, `workspace/codeLens/refresh`, `unityShader/fileView`를 보낸다.

## 5. 설정

현재 설정은 `docs/architecture/VSCODE_EXTENSION.md` §1에 있다. 아래에 이후 추가할 설정도 함께 정리한다.

| 키 | 기본 | 뜻 |
|---|---|---|
| `unityShader.editorPath` | 자동 | Unity 에디터 설치 폴더(04 §2) |
| `unityShader.platform` | `auto` | 프로젝트에서 분석에 쓸 그래픽 API(05 §2) |
| `unityShader.diagnostics.unresolved` | `warning` | 선언을 못 찾은 이름의 심각도 |
| `unityShader.diagnostics.variants` | `onSave` | 변형 전체 진단: `off`, `onSave`, `background` |
| `unityShader.preview.scope` | `shader` | 미리보기 범위: 셰이더 파일마다, 또는 프로젝트 전체 |
| `unityShader.index.enabled` | `true` | 프로젝트 색인 |
| `unityShader.completion.autoInclude` | `true` | include하지 않은 심볼을 완성에 보이고(두 글자 입력 뒤) include를 넣는다(08 §3.1) |
| `unityShader.inactiveCode.opacity` | `0.5` | 비활성 코드 흐림 정도(사이트의 약하게·보통·강하게에 대응) |
| `unityShader.inactiveCode.background` | `false` | 흐리게 대신 배경색. 색은 테마 색 `unityShader.inactiveCodeBackground`(08 §10) |
| `unityShader.inlayHints.keywords` | `true` | `#pragma` 줄 끝에 그 그룹의 지금 키워드 값(08 §9) |
| `unityShader.inlayHints.inactiveBranches` | `project` | 꺼진 갈래 줄 끝에 켜는 키워드: `project`(프로젝트 파일만), `all`, `off`(08 §9) |
| `unityShader.csharp.enabled` | `true` | C# 문자열의 셰이더 이름·키워드·속성 이름 완성과 검사(08 §11) |
| `unityShader.trace.server` | `off` | LSP 추적 |

## 6. 코드 구성

사이트와 같은 저장소의 패키지로 둔다(저장소 전체 구조는 [13-REPO-LAYOUT.md](13-REPO-LAYOUT.md) §3).

```
libs/
  engine/              분석 코어(사이트와 함께 쓴다)
  language-server/     vscode-languageserver, 어댑터, 스케줄러, 프로젝트 문맥
  include-graph/       그래프(사이트와 함께 쓴다, 6단계 전에 옮긴다)
apps/vscode/
  src/                 vscode-languageclient, 뷰, 명령, 데코레이션, 상태 표시줄
  webviews/            그래프, 심볼 상세, 변형 보고서, 렌더링 환경 폼
  dist/                클라이언트·서버 번들과 생성된 TextMate 문법
  fixtures/            테스트용 작은 Unity 프로젝트들
unity-bridge/          Unity 에디터 패키지(C#, UPM)
```

엔진은 `workspace:*` 의존으로 쓴다(13 §4).

의존성(1a에서 확정, 12 §1 D13): 서버 `vscode-languageserver` 11·`vscode-languageserver-textdocument`, 클라이언트 `vscode-languageclient` 12(LSP 3.18), 번들러 esbuild(사이트의 Vite가 쓰는 0.27과 같은 줄), 테스트 `@vscode/test-electron`, 묶기 `@vscode/vsce`, 타입 `@types/vscode`. 그래프의 `@dagrejs/dagre`(사이트와 같음)는 6단계, Open VSX 게시의 `ovsx`는 첫 게시 때 더한다. e2e 시험은 mocha 없이 작은 실행기(`apps/vscode/tests/e2e/harness.ts`)로 돈다.

## 7. TextMate 문법

식별자 색은 시맨틱 토큰이 맡는다. TextMate 문법은 시맨틱 토큰이 오기 전의 첫 화면과 시맨틱 토큰이 없는 곳(주석, 문자열, 지시문, ShaderLab 명령)만 칠한다.

- 키워드 목록은 엔진의 언어 카탈로그 JSON과 어휘 목록(`text/highlight-lexicon.ts`)에서 빌드 때 생성한다. 사이트의 Monarch 문법도 같은 둘을 읽는다(손으로 두 벌을 관리하지 않는다).
- `.shader`는 ShaderLab 문법이 바깥이고, `HLSLPROGRAM`…`ENDHLSL`, `CGPROGRAM`…`ENDCG`, `HLSLINCLUDE`, `CGINCLUDE` 안을 HLSL 문법에 넘긴다(embedded language).
- VS Code는 `hlsl`과 `shaderlab`을 내장한다. 확장은 두 언어 ID를 사용하고 `.urtshader`와 `.raytrace`를 `hlsl`에 추가한다. `.urtshader`는 Unity Core 임포터에서 선택한 컴퓨트 또는 하드웨어 프로그램으로 분석하고, `.raytrace`는 독립 DXR 프로그램으로 분석한다. 확장 문법은 Unity pragma, 시맨틱과 렌더 상태 값도 표시한다.
- 언어 설정(괄호 자동 닫기, Enter 들여쓰기, 주석 토글): 내장 `shaderlab`·`hlsl`의 언어 설정이 이미 다룬다(`{` 자동 닫기, `{}` 사이 Enter 들여쓰기, Rider 2023.2의 ShaderLab 타이핑 보조에 해당). 확장은 `language-configuration.json`을 더하지 않는다.
- 시맨틱 토큰 수정자 `inactive`, `disabled`는 `package.json`의 `semanticTokenModifiers`에 등록한다. 꺼진 매크로 이름(`disabled`)은 토큰 색 대신 비활성 코드와 같은 흐림 데코레이션으로 그린다(08 §10). 주석 색이면 테마마다 "주석 처리됨"으로 읽히고, 흐림이면 `unityShader.inactiveCode` 설정 하나로 모양이 맞춰진다.
