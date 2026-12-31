# VS Code 확장과 언어 서버

VS Code 확장 "Shader IntelliSense for Unity"가 지금 하는 일을 적은 문서다. 2026-12-23에 공개했다. 왜 이렇게 만들었는지는 [VSCODE_DECISIONS.md](VSCODE_DECISIONS.md), 남은 일은 [BACKLOG.md](../BACKLOG.md)에 있다. 코드는 `apps/vscode/`(클라이언트)와 `libs/language-server/`(서버)에 있다. 코드와 다르면 코드가 맞고, 이 문서를 고친다.

## 1. 프로세스와 메시지

- 확장(`apps/vscode/src/extension.ts`)은 작업 공간에 `ProjectSettings/ProjectVersion.txt`가 있거나 `hlsl`이나 `shaderlab` 파일이 열리면 켜진다. 번들한 서버 `dist/server.js`를 Node 프로세스로 띄우고 IPC로 잇는다.
- 확장은 VS Code 내장 언어 ID를 사용한다. `.hlsl`, `.hlsli`, `.hlslinc`, `.cginc`, `.compute`, `.urtshader`와 `.raytrace`는 HLSL, `.shader`는 ShaderLab과 HLSL을 분석한다(§3.3).
- Microsoft의 Unity 확장 등은 같은 확장자를 `UnityShader`라는 자기 언어로 등록하고, VS Code는 그 등록을 내장 언어보다 앞에 둔다. 그래서 확장은 매니페스트의 `configurationDefaults`로 `files.associations`의 기본값을 내어 위 언어로 열리게 한다. 사용자가 이 설정에 적은 값이 기본값보다 앞선다.
- 서버(`libs/language-server/src/server.ts`)는 열린 문서를 증분 동기화로 받아, 문서가 든 Unity 프로젝트의 분석 엔진 언어 서비스(`LanguageService`)에 넘긴다(§3). 정의·선언 이동, 호버, 완성, 시그니처 도움말, 아웃라인, 시맨틱 토큰을 답하고, 열린 문서의 진단과 비활성 코드를 보낸다(§4).
- LSP 밖 메시지는 `src/protocol.ts`에 있다. 이름과 타입만 있고, 확장도 이 모듈을 가져다 쓴다.

| 메시지 | 내용 |
|---|---|
| `unityShader/serverStatus` | 서버가 가진 열린 문서와 각 문서의 마지막 버전 |
| `unityShader/projects` | 찾은 Unity 프로젝트(§2): 루트, 에디터 버전, 에디터 설치 폴더, 패키지(이름, 버전, source, 폴더, 읽기 전용 여부), 렌더링 환경(§2.4) |
| `unityShader/shaderFiles` | 작업 공간의 프로젝트마다 셰이더 파일 목록(§4.7 파일 뷰). 파일이 있는 최상위 폴더(`Assets`, 패키지, 에디터의 CGIncludes)의 종류·경로·버전·읽기 전용 여부와 그 아래 파일, 읽지 못한 폴더를 담는다. 프로젝트 밖의 폴더는 `null`이다. 색인을 시작하거나 기다리지 않는다 |
| `unityShader/shaderFilesChanged` | 초기화 옵션 `shaderFiles: true`를 보낸 클라이언트에 보내는 알림. 셰이더 파일이 생기거나 지워졌거나 프로젝트를 다시 읽어 위 목록이 낡았다 |
| `unityShader/graphShader` | 그래프의 셰이더를 보이는 읽기 전용 문서(`unity-shader-graph:<그래프 경로>.shader`)의 글(§3.7). 연결된 Unity가 바쁘면 답이 올 때까지 기다린다 |
| `unityShader/graphShaderChanged` | 위의 열린 문서의 글이 바뀌었다는 알림. 클라이언트가 다시 묻는다 |
| `unityShader/compileVariant` | 변형 보고서의 조합 하나를 Unity에서 컴파일하게 한다(§4.10). 보고서의 `id`와 그 안의 자리로 조합을 가리킨다. 결과는 보고서에 담기고, 못 하면 이유(`UnityRefusal`)를 돌려준다 |
| `unityShader/comparePreprocessed` | 문서의 한 줄을 컴파일하는 Pass의 전처리 결과를 확장과 Unity가 만든 것으로 나란히 준다(§4.3) |
| `unityShader/projectIndex` | 절대 프로젝트 루트의 색인 요약. 파일 ID, 분석 단위 수, 읽지 못한 파일을 반환한다 |
| `unityShader/projectMaterial` | 프로젝트 절대 루트·GUID와 선택적 객체 ID로 찾은 저장값과 부모 체인, 해석 상태. 체인을 모두 확인하면 머티리얼이 켜는 키워드 집합(빈 집합 포함)을 함께 준다 |
| `unityShader/projectShaderMaterials` | 프로젝트 절대 루트·셰이더 파일 ID에 대응하는 머티리얼 목록과 색인 범위의 완전성 |
| `unityShader/indexStatus` | 초기화 옵션 `indexStatus: true`를 보낸 클라이언트에 프로젝트별 상태와 처리한 소스 수·전체 수를 보낸다. 읽을 수 있는 소스를 집계하기 전의 전체 수는 `null`이다. 꺼지거나 사라진 프로젝트는 `off`로 철회한다 |
| `unityShader/searchScope` | 프로젝트 참조 또는 작업공간 심볼 검색이 확인한 범위. 현재 단위에서만 검색했으면 전체 수가 `null`이다 |
| `unityShader/context` | 문서 하나(`uri`)를 어디서 무엇으로 분석하나(§3.5, §4.6): 파일 ID, 프로젝트, 셰이더와 Pass, 호스트를 고른 쪽, 머티리얼, Pass의 키워드 그룹마다 기준값·적용값·출처·밀려난 값·켜지고 꺼진 이유(§4.7)와 주로 정하는 쪽(환경, 머티리얼, 장면), 파일의 조건이 검사하는 이름(§3.5)과 그 이름을 정의하는 다른 Pass, 미리보기로 고른 키워드와 환경 값, 전체 개수, 플랫폼, 렌더링 환경, 미리보기 리비전. `.shader`에서는 커서 줄(`line`)의 Pass다. 프로젝트 밖 파일이면 `null`이다. 물어도 아무것도 바뀌지 않는다 |
| `unityShader/keywordCatalog` | Unity의 키워드 이름을 정하는 곳으로 묶은 목록과, 선언하지 않아도 적용되는 이름, Pass가 하나만 쓰는 이름의 묶음(엔진의 `profile/keyword-catalog.ts`). 사이드바의 고급 목록이 쓴다 |
| `unityShader/setPreview` | 미리보기 하나를 바꾸거나 되돌린다(§3.5). 화면이 본 리비전을 함께 보내고, 그 뒤에 다른 변경이 있었으면 적용하지 않고 `stale`을 준다 |
| `unityShader/previewChanged` | 초기화 옵션 `preview`를 보낸 클라이언트에 보내는 알림. 미리보기가 바뀔 때마다 전체 상태와 리비전, 빠진 머티리얼을 담는다. 클라이언트가 저장했다가 다음 초기화 때 돌려준다 |
| `unityShader/environment` | 렌더링 환경 폼에 그릴 값(§4.7): 고를 수 있는 플랫폼, 품질 레벨과 그 요약(렌더링 경로, 그림자, SSAO), 설정이 정해지는 곳마다 요약과 프로젝트의 파일, 항목마다 기준값·적용값과 미리보기 중인지, 장면의 것으로 고른 Volume Profile |
| `unityShader/volumeProfiles` | 프로젝트 `Assets/`의 Volume Profile. 고르기 목록이 쓴다 |
| `unityShader/shaderKeywords` | 프로젝트의 셰이더 하나를 바꾸는 키워드 이름들. 선언하지 않아도 적용되는 이름을 포함한다. 없는 셰이더면 `null`이다. 프리셋을 가져올 때 쓴다 |
| `unityShader/hostChoices` | 헤더를 include하는 Pass 목록과 지금 쓰는 Pass. 목록마다 헤더로 이어지는 첫 include의 줄이 있다. `assumable`은 include하지 않는 Pass도 고를 수 있는지다(§3.5) |
| `unityShader/shaderPasses` | 프로젝트의 `.shader` 하나에서 프로그램이 있는 Pass 목록. 헤더가 들어 있다고 가정할 Pass를 고를 때 쓴다 |
| `unityShader/entered` | 클라이언트가 보내는 알림. 사용자가 셰이더 파일 하나(`from`: 문서와 줄)에서 다른 문서(`uri`)로 옮겼다(§4.1). `unityShader/context`보다 먼저 보낸다 |
| `unityShader/resourceUsage` | 서버와 색인이 지금 쓰는 자원(§3.6). 대답하려고 분석을 시작하거나 기다리지 않는다 |
| `unityShader/rebuildIndex` | 프로젝트 하나의 색인 캐시 파일을 지우고 소스부터 다시 색인한다(§3.6). 답은 지운 파일의 크기이고, 색인이 없는 프로젝트면 `null`이다 |
| `unityShader/clearAnalyses` | 모든 프로젝트에서 편집용으로 담아 둔 분석을 버린다. 답은 버린 추정 크기다 |
| `unityShader/includeGraph` | 프로젝트의 파일이 적은 모든 `#include`: 파일(ID, URI, 읽기 전용 여부)과 줄(파일, 적은 경로, 찾은 파일). 색인이 가진 것이라 조건은 따지지 않는다. 색인이 없으면 `null`이다 |
| `unityShader/includeTrace` | Pass 하나가 지금 키워드로 읽는 include(§4.12). 문서의 자리(`place`)나 프로젝트의 셰이더와 Pass(`program`)로 묻는다. 줄마다 읽음(`read`), 이미 읽음(`again`), 컴파일하지 않음(`skipped`)과 건너뛴 조건을 담는다. 그 Pass가 없으면 `null`이다 |
| `unityShader/symbolSearch` | 프로젝트 하나의 선언을 이름·종류·경로·시그니처·설명으로 찾는다(§4.13). 이름과 종류마다 한 줄이고, 정의 네 개까지와 설명, 필터마다 남는 수를 담는다 |
| `unityShader/templateFiles` | 새 셰이더의 파일(§4.14). 템플릿과 파일 이름을 받아 `.shader`와 그것이 옆에서 include하는 헤더의 이름과 내용을 준다. 파일을 만드는 것은 클라이언트다 |
| `unityShader/symbol` | 이름 하나의 모든 정의와, 문서의 자리(`place`)가 속한 Pass가 그 가운데 무엇을 선언하는지 |
| `unityShader/documentAnalysis` | 열린 문서 하나(`uri`)의 분석이 읽은 것(§3): 파일 ID, 읽은 파일 ID들(문서가 처음), 찾지 못한 include 문자열. 프로젝트 밖 파일이면 파일 ID가 `null`이다 |
| `unityShader/debugDump` | 문서 하나(`uri`)의 분석 상태를 적은 글(§4.3) |
| `unityShader/fileView` | 서버가 보내는 알림. 열린 문서 한 버전(`uri`, `version`)의 비활성 코드: 건너뛴 `#if` 갈래의 첫 줄과 끝 줄, 매크로 전개가 버린 인자의 범위, 꺼진 매크로 이름의 범위(§4.4). 키워드 그룹과 값, 키워드 이름의 자리, `.shader`의 Pass 머리 줄도 담는다(§4.8) |
| `unityShader/skippedBranches` | 문서(`uri`)의 줄 범위(`first`~`last`)에서 시작하는 건너뛴 갈래마다 조건, 켜는 키워드나 이름의 값, 켜는 미리보기 변경(§4.8). 건너뛴 갈래 안의 갈래는 뺀다 |
| `unityShader/skippedBranch` | 한 줄이 시작하거나 든 건너뛴 갈래 하나. 건너뛰지 않는 줄이면 `null`이다 |
| `unityShader/variantCheck` | 초기화 옵션 `variantChecks: true`를 보낸 클라이언트에 보내는 알림(§4.9). 저장한 파일 하나의 검사 상태, 플랫폼, 검사한 조합·Pass·머티리얼 수, 멈춘 한도, 찾은 문제 수를 담는다. 진단 자체는 표준 진단으로 보낸다 |
| `unityShader/variantReport` | 파일(`uri`)의 마지막 검사 결과(§4.10). Pass마다 스테이지별 변형 수, 키워드 그룹, 검사한 조합과 머티리얼, 문제를 담는다. 결과가 없으면 `null`이다. 검사를 시작하지 않는다 |
| `unityShader/checkVariants` | 클라이언트가 보내는 알림. 열린 파일(`uri`)을 설정과 관계없이 지금 검사한다 |

- e2e 시험은 명령 팔레트에 없는 `unityShader.serverStatus`, `unityShader.projects`, `unityShader.projectIndex`, `unityShader.documentAnalysis`를 쓴다. `unityShader.inactiveCode`는 문서에 그린 비활성 코드의 범위와 모양을, `unityShader.statusItems`는 상태 항목의 표시 내용을, `unityShader.sidebar`는 사이드바 뷰의 내용을(셰이더 뷰의 페이지가 보내는 메시지를 넘기면 그대로 처리한다), `unityShader.variantReports`는 열린 변형 보고서 탭을 준다. `unityShader.changePreview`는 미리보기를 바꾼다.
- 확장이 실행 중에 보이는 글(상태 항목, 사이드바, 목록)은 영어 원문을 `l10n.t`에 넘기고, 번역은 `apps/vscode/l10n/bundle.l10n.<언어>.json` 9개에 있다. `scripts/package.mjs`가 번역 파일마다 확장이 쓰는 문구와 키가 같은지, 치환 인자가 영어와 같은지, `package.nls.<언어>.json`에 빠지거나 남은 이름이 없는지 검사한다. 용어는 [I18N_GLOSSARY.md](../guides/I18N_GLOSSARY.md)를 따른다.
- 명령 팔레트에는 "Unity Shader: 분석 상태 보기"(`unityShader.showAnalysisState`, §4.3), 전처리 결과를 여는 명령(§4.3), 비활성 코드 흐리게 표시와 오류·경고 표시 켜기/끄기(§4.4), 미리보기를 바꾸는 명령(§4.7)이 있다. 한 줄에만 쓰는 동작(이 값 되돌리기, 선언으로 이동, 보기 거르기)은 명령이 아니라 사이드바의 단추다. 제목과 범주는 `package.nls*.json`에 있다.
- 확장은 `contributes.configurationDefaults`로 Unity가 관리하는 파일을 읽기 전용으로 연다(§3.4).
- 설정 설명은 `apps/vscode/package.nls*.json`에 사이트와 같은 10개 언어로 있다.
  - `unityShader.editorPath`: Unity 에디터 설치 폴더. 비워 두면 자동으로 찾는다. 범위는 `machine-overridable`이다. 서버가 읽는다.
  - `unityShader.onlyUnityFiles`: Unity의 것이 아닌 `.hlsl`과 `.hlsli`를 다른 확장에 맡긴다. 기본은 꺼짐이고 범위는 `resource`다. 서버가 읽는다(§2.7).
  - `unityShader.standalone.unityVersion`: Unity 프로젝트 밖의 폴더와 파일을 분석할 Unity 버전. `auto`(기본), 버전, `none`이다. 범위는 `resource`다. 서버가 읽는다(§2.6).
  - `unityShader.platform`: 셰이더를 분석할 플랫폼. `auto`(기본)와 엔진이 잰 플랫폼 ID(`UNITY_PLATFORM_IDS`)다. 범위는 `resource`다. 서버가 읽는다(§2.4). 목록이 엔진과 같은지는 e2e 시험이 본다.
  - `unityShader.unifiedRayTracingBackend`: `.urtshader`의 분석 백엔드. `compute`(기본) 또는 `hardware`다. 범위는 `resource`다.
  - `unityShader.index.enabled`: 프로젝트 백그라운드 색인. 기본값은 `true`이며 범위는 `resource`다.
  - `unityShader.completion.autoInclude`는 색인으로 검증한 미포함 심볼의 완성·진단·빠른 수정을 제어한다. 기본값은 `true`이며 범위는 `resource`다.
  - `unityShader.csharp.enabled`는 C# 문자열의 셰이더 이름·키워드·속성 이름 완성과 검사를 제어한다. 기본값은 `true`이며 범위는 `resource`다.
  - `unityShader.diagnostics.enabled`: 이 확장의 오류와 경고를 표시할지. 기본값은 `true`다. 확장이 읽는다(§4.4).
  - `unityShader.diagnostics.unresolved`: 선언을 못 찾은 이름(`HLSL_UNRESOLVED`, 헤더 안이면 `HLSL_HEADER_NEEDS`의 warning)의 심각도. `error`, `warning`(기본), `information`, `hint`, `off`. 범위는 `resource`다. 서버가 읽는다(§4.4).
  - `unityShader.diagnostics.variants`: 다른 키워드로 검사할 때. `onSave`(기본), `background`, `off`. 범위는 `resource`다. 서버가 읽는다(§4.9).
  - `unityShader.inlayHints.keywords`: `#pragma` 줄 끝의 키워드 값 힌트. 기본값은 `true`다. 확장이 읽는다(§4.8).
  - `unityShader.inlayHints.inactiveBranches`: 건너뛴 갈래를 켜는 키워드 힌트. `project`(기본, Unity가 관리하는 파일은 뺌), `all`, `off`다. 확장이 읽는다(§4.8).
  - `unityShader.inlayHints.endif`(기본 `true`), `unityShader.inlayHints.macroTypes`(기본 `false`): `#endif`가 닫는 조건과 매크로 타입의 실제 타입 힌트. 서버가 읽는다(§4.2).
  - `unityShader.shaderPanel.secondarySideBar`: 셰이더 뷰를 보조 사이드바에도 둘지. 기본값은 `true`다. 매니페스트의 표시 조건이 읽는다(§4.7).
  - `unityShader.inactiveCode.enabled`: 비활성 코드를 흐리게 그릴지. 기본값은 `true`다. 사이드바의 스위치와 명령이 이 값을 바꾼다(§4.4).
  - `unityShader.inactiveCode.opacity`, `unityShader.inactiveCode.background`: 비활성 코드의 모양(§4.4). 확장이 읽는다.
- 테마 색 `unityShader.inactiveCodeBackground`를 정의한다(§4.4).

## 2. Unity 프로젝트 찾기

코드는 `libs/language-server/src/project/`에 있다. 서버는 Node 프로세스이므로 디스크를 직접 읽는다.

### 2.1 프로젝트 (`unity-project.ts`)

- `ProjectSettings/ProjectVersion.txt`, `Packages/manifest.json`, `Assets/`가 모두 있는 폴더를 Unity 프로젝트로 본다.
  - `.sln`과 `.csproj`는 보지 않는다. Unity의 IDE 패키지가 만드는 파일이라 없거나 낡았을 수 있다.
- 워크스페이스 폴더마다 이렇게 찾는다. 워크스페이스 폴더를 지원하지 않는 LSP 클라이언트라면 그 클라이언트가 연 폴더(`rootUri`) 하나로 찾는다.
  1. 그 폴더나 위쪽 폴더가 프로젝트면 그것을 쓴다. `Assets/` 안을 연 경우다.
  2. 아니면 아래로 4단계까지 찾는다. 프로젝트가 하위 폴더에 있는 저장소를 연 경우다.
     - `Library`, `Temp`, `Logs`, `obj`, `UserSettings`, `node_modules`와 `.`으로 시작하는 폴더는 건너뛴다.
     - 찾은 프로젝트의 안쪽은 더 찾지 않는다.
- 여러 워크스페이스 폴더가 같은 프로젝트를 가리키면 한 번만 넣는다. 프로젝트가 없으면 빈 목록이다.
- 에디터 버전은 `ProjectVersion.txt`의 `m_EditorVersion`이다. 이 버전으로 `UNITY_VERSION`을 정한다. 에디터를 못 찾거나 설정으로 다른 설치 경로를 지정해도 프로젝트의 버전은 바뀌지 않는다.

### 2.2 에디터 (`unity-editor.ts`)

에디터 설치 폴더는 아래 순서로 찾는다.

1. 설정 `unityShader.editorPath`
2. Hub 기본 설치 폴더의 `<버전>` 폴더
3. Hub 설정에서 고른 설치 폴더의 `<버전>` 폴더. Hub는 이 폴더를 설정 폴더의 `secondaryInstallPath.json`에 JSON 문자열로 적는다.

후보 폴더에 에디터의 Resources 폴더가 있어야 에디터로 본다. 설정한 폴더가 에디터가 아니면 다음 후보로 넘어간다.

| OS | Hub 기본 설치 폴더 | Hub 설정 폴더 | 에디터의 Resources |
|---|---|---|---|
| Windows | `%ProgramFiles%\Unity\Hub\Editor` | `%APPDATA%\UnityHub` | `Editor\Data\Resources` |
| macOS | `/Applications/Unity/Hub/Editor` | `~/Library/Application Support/UnityHub` | `Unity.app/Contents/Resources` |
| Linux | `~/Unity/Hub/Editor` | `$XDG_CONFIG_HOME/UnityHub`(없으면 `~/.config/UnityHub`) | `Editor/Data/Resources` |

- 실제 설치로 확인한 것은 Windows뿐이다. macOS와 Linux 경로는 Hub(Electron 앱)의 규칙을 따른 것이다.
- Hub에서 "Locate"로 더한 에디터 목록(`editors-v2.json`)은 형식을 확인하지 못해 읽지 않는다. 그런 에디터는 설정으로 지정한다.

### 2.3 패키지 (`unity-packages.ts`)

`Packages/packages-lock.json`의 항목마다 Unity가 고른 폴더를 그대로 따른다. 버전이나 폴더 이름으로 추측하지 않는다.

| lock의 `source` | 폴더 | 읽기 전용 |
|---|---|---|
| `embedded` | lock의 `file:<폴더>`(`Packages/` 기준). 폴더 이름은 패키지 이름과 다를 수 있다 | 아니오 |
| `local` | lock의 `file:` 경로(`Packages/` 기준). 프로젝트 밖일 수 있다 | 아니오 |
| `builtin`, `registry` | `Library/PackageCache/<이름>@<해시>`(엔진 모듈은 `<이름>`) 가운데 `package.json`의 버전이 lock과 같은 폴더 | 예 |
| `git`, `local-tarball` | 같은 PackageCache 폴더. lock의 버전이 URL이나 파일 경로라서 이름으로만 고른다 | 예 |

- 패키지의 버전은 `builtin`·`registry`면 lock의 것이다. 나머지는 lock의 버전 자리에 경로나 URL이 있어서, 찾은 폴더의 `package.json`에서 읽는다. 폴더가 없으면 모르는 버전(`null`)이다.
- Unity는 PackageCache에 패키지마다 폴더를 하나만 두고, 버전이 바뀌면 옛 폴더를 지운다. 폴더가 여럿 남아 있으면 마지막에 풀린 것, 곧 폴더 수정 시각이 가장 늦은 것을 쓴다.
- `Library/`가 없으면(클론 직후):
  - `builtin` 패키지는 찾은 에디터의 `Resources/PackageManager/BuiltInPackages/<이름>`을 쓴다. 그 폴더의 버전이 lock과 같을 때만 쓴다.
  - 나머지 패키지는 `path: null`이다. Unity로 프로젝트를 한 번 열어야 생긴다.
- lock이 없거나 읽을 수 없으면 `packages: null`이다.
- 2026-12-16에 Unity 6000.7.0f1로 확인했다. 서버가 고른 폴더는 Unity의 `PackageInfo.resolvedPath`와 모두 같았다.
  - 오라클 프로젝트: 29개 패키지
  - 임시 프로젝트: 8개 패키지. embedded, local, local-tarball이 있고, embedded 패키지가 같은 이름의 레지스트리 패키지와 local 패키지를 대신하는 경우가 들어 있다.
  - 단위 시험은 Unity가 그때 쓴 lock을 그대로 쓴다.

### 2.4 렌더링 환경 (`rendering-settings.ts`, `settings-files.ts`, `unity-yaml.ts`)

셰이더는 프로젝트가 정한 렌더링 환경의 키워드로 분석한다. 설정을 키워드로 바꾸는 규칙은 엔진 `profile/environment-rules.ts`(사이트와 같은 모델)이고, 어느 버전의 규칙을 쓸지는 프로젝트의 URP 버전으로 고른다(`profile/urp-versions.ts` `urpVersionOf`). 서버는 그 입력을 프로젝트 파일에서 읽는다. Unity를 실행하지 않는다. 파일과 GUID로 가리킨 에셋을 찾아 읽는 것은 `settings-files.ts`, 그 값의 뜻은 `rendering-settings.ts`가 안다.

- 읽는 차례:
  1. `ProjectSettings/QualitySettings.asset`: 품질 레벨 이름과 에디터가 쓰는 레벨(`m_CurrentQuality`), 레벨마다 Shadowmask Mode와 Billboards Face Camera Position
  2. 그 레벨의 `customRenderPipeline`. 없으면 `ProjectSettings/GraphicsSettings.asset`의 `m_CustomRenderPipeline`. 둘 다 없거나 URP Asset이 아니면(Built-in, 다른 파이프라인) 환경 키워드가 없다
  3. URP Asset의 필드, `m_RendererDataList[m_DefaultRendererIndex]` Renderer의 렌더링 경로와 Accurate G-buffer normals, 그 Renderer에서 켜진(`m_Active`) Feature: SSAO, Decal, Screen Space Shadows, Screen Space Reflection, Volumetric Fog
  4. URP 전역 설정(GraphicsSettings의 `m_RenderPipelineGlobalSettingsMap`)의 그래픽 설정: 노출, 광원 감쇠, 바이큐빅 라이트맵, 반사 프로브 회전. 전역 설정 파일이 없으면 Unity처럼 기본값이다
  5. Volume Profile(`volume-profiles.ts`): 전역 설정의 기본 Profile, 그 위에 URP Asset의 Profile. Unity의 `VolumeManager`처럼 켜진(`active`) 컴포넌트에서 덮어쓴(`m_OverrideState`) 값만 차례로 얹고, 아무도 덮어쓰지 않은 값은 C#의 초기값이다. 오브젝트 셰이더의 키워드에 영향을 주는 셋만 읽는다: SSAO(세기, 반지름, 감쇠 거리가 모두 0보다 커야 켜진다. After Opaque), 화면 공간 반사의 `mode`, 볼륨 포그(둘 다 켜져 있으면 볼류메트릭). 볼륨 포그는 스크립팅 define `VOLUMETRIC_FOG`를 넣은 프로젝트에만 있고 Renderer Feature도 있어야 하므로, 그 밖의 프로젝트에서는 값이 있어도 아무것도 바꾸지 않는다. Profile이 없으면 건너뛴다
  6. `ProjectSettings/ProjectSettings.asset`(Player): 색 공간, 정밀도 모델, 라이트맵 인코딩, 노멀맵 인코딩(아래)
- 참조(`{fileID, guid}`)의 에셋은 `Assets/`와 `Packages/`(프로젝트 안 패키지)의 `.asset.meta`에서 GUID로 찾는다. 숨은 폴더와 `~`로 끝나는 폴더는 Unity처럼 건너뛴다. 객체의 종류(URP Asset, Renderer, Feature)는 스크립트 GUID로 가린다. Unity는 패키지 스크립트의 GUID를 버전이 바뀌어도 지킨다.
- 파일에 없는 필드는 URP C#의 초기값이다. Unity가 파일을 읽을 때와 같다.
  - 광원 감쇠: 전역 설정에 항목이 없으면, 품질 레벨과 Graphics 설정이 가리키는 URP Asset 가운데 하나라도 예전 필드(`m_LightFalloffMode`)가 Quadratic이면 Quadratic이다. Unity는 `Assets/`의 URP Asset을 모두 본다(`URPLightFalloffSettings.MigrateLightFalloffMode`).
  - Decal의 Automatic은 DBuffer 표면 데이터가 늘 Albedo+Normal+MAOS다(URP `GetDBufferSettings`).
  - MSAA(`_WRITE_RENDERING_LAYERS`를 쓰는 Pass를 가른다)는 URP Asset의 `m_MSAA`에서 읽는다.
- 뜻을 모르는 번호(예: 처음 보는 렌더링 경로)는 초기값으로 읽고 `rendering.unknownValues`에 설정의 이름을 담는다. 환경 탭의 그 줄과 분석 상태 보고에 나온다.
- 프로젝트의 URP에 없는 설정과 선택지는 환경 탭에 보이지 않는다(`fieldIn`). 저장된 미리보기에 남아 있으면 쓰지 않는다(`ShaderProfiles`).
- 플랫폼(`editor-platform.ts`)은 에디터가 그리는 그래픽 API다. Scene·Game 뷰가 그 API로 셰이더를 컴파일하기 때문이다.
  - 설정 `unityShader.platform`이 플랫폼 ID면 그것이다(출처 `setting`). 이때 Player 설정의 그래픽 API 목록은 보지 않는다.
  - `auto`면 `ProjectSettings/ProjectSettings.asset`의 `m_BuildTargetGraphicsAPIs`에서 에디터 OS의 목록(`WindowsStandaloneSupport`, `MacStandaloneSupport`, `LinuxStandaloneSupport`)을 본다. Auto Graphics API가 꺼져 있으면(`m_Automatic: 0`) 목록에서 엔진에 플랫폼이 있는 첫 API다(출처 `player-settings`). `m_APIs`는 `GraphicsDeviceType` 값을 32비트 리틀 엔디언 16진수로 이어 쓴 것이고, 새 에디터는 끝에 형식 글자(`i`)를 붙인다.
  - 켜져 있거나 목록이 없으면 에디터가 스스로 고르는 API다(출처 `editor-default`): Windows는 d3d12(Unity 6.1부터의 기본이라 확장이 지원하는 6000.7 이상은 모두 그렇다), macOS는 metal-macos, Linux는 glcore-linux.
  - 근거: Unity 매뉴얼("Configure graphics APIs")은 에디터가 자기 OS 설정의 목록 첫 API를 쓰고, 다른 플랫폼의 목록은 빌드에만 쓴다고 한다. 에디터 로그로 잰 것도 같다: Windows 목록을 `[D3D11, D3D12]`로 정한 6000.6 프로젝트는 Direct3D 11로, Windows 목록이 없는 6000.6 프로젝트는 Direct3D 12로 그렸다. "What's new in Unity 6.1"은 새 Windows 프로젝트의 기본이 DirectX 12라고 한다. Linux는 오라클 프로젝트(6000.7)의 자동 목록이 OpenGL Core가 먼저이고, 매뉴얼은 Vulkan이 기본인 곳을 Android로만 적는다.
  - 활성 빌드 타깃은 쓰지 않는다. 에디터의 API를 바꾸지 않고, Unity는 그것을 `Library/`의 바이너리 파일(`EditorUserBuildSettings.asset`, `BuildProfileContext.asset`)에 둔다. 그래픽 하드웨어가 첫 API를 못 쓰면 Unity는 다음 API로 넘어가지만 서버는 알 수 없다. 명령줄 `-force-d3d11` 같은 강제도 모른다.
  - Player 설정 파일이 텍스트가 아니면 에디터가 고르는 API다. 그때는 다른 설정 파일도 텍스트가 아니라 알림이 나온다.
- Player 설정(`player-settings.ts` `readPlayer`, `engineSettings`)은 키워드가 아니라 Unity가 넣는 define을 바꾼다. 색 공간(`m_ActiveColorSpace`)과 정밀도 모델(`shaderPrecisionModel`)은 프로젝트에 하나이고, 라이트맵 인코딩(`m_BuildTargetGroupLightmapEncodingQuality`)과 노멀맵 인코딩(`m_BuildTargetNormalMapEncoding`)은 빌드 타깃마다 있다. 목록에 없으면 그 타깃의 Unity 기본값이다. 엔진의 기본값과 다른 것만 `@setting` 토큰으로 준다.
- 읽지 않는 것: 장면(광원, 포그 모드, 혼합 조명)은 엔진의 기본 가정이고 XR 모바일은 끔이다. 장면의 Volume이 쓰는 Profile은 사용자가 고르면 프로젝트의 Profile 위에 얹는다(§4.7). 하나만 고르고, 온전히 섞인 것으로 본다. SSAO를 Renderer Feature에 저장한 예전 에셋의 값은 URP가 에디터에서 Profile로 한 번 옮긴 뒤에 읽힌다. 규칙은 투명 오브젝트만 받는 경우를 구분하지 않고 불투명을 기준으로 한다.
- 필요한 파일이 텍스트 직렬화가 아니면(Asset Serialization이 Force Text가 아님) `binary`, 참조한 에셋이 없으면 `missing`을 `rendering.notice`에 담는다. 그때 URP 패키지가 있는 프로젝트는 URP 템플릿의 PC 설정으로, 없는 프로젝트는 환경 없이 분석한다. 파일 하나만 빠져도 환경 전체를 템플릿으로 바꾼다. 섞으면 어느 값이 프로젝트 것인지 알 수 없다. 알림은 서버 출력과 분석 상태 보기(§4.3)에 나온다.
- 결과는 `UnityProject.rendering`이다: 품질 레벨 이름, 쓰는 레벨, 파이프라인 에셋 경로, 출처(`project`, `preset`, `none`), 알림, 플랫폼(ID와 출처), 키워드, 읽은 파일.
  - 키워드는 분석 프로필 토큰이다. 첫째가 플랫폼 `@platform:<ID>`다. URP 환경이 없어도 있다. 환경 키워드는 그 플랫폼에서 푼다(플랫폼마다 다른 키워드가 있다). 모든 Pass 종류에 같은 키워드는 이름만, 나머지는 `이름@종류`다(엔진 `passKindKeywordTokens`, 사이트와 같은 규칙).
  - 키워드는 선언한 단위에서만 정의되므로(엔진 `unity-pass-unit.ts`) URP 키워드를 선언하지 않는 셰이더에는 영향이 없다.
- YAML 읽기(`unity-yaml.ts`)는 Unity가 쓰는 부분만 다룬다: `--- !u!<클래스> &<fileID>` 문서, 블록 맵과 목록(목록은 키와 같은 들여쓰기), 여러 줄로 감싼 흐름 맵, 따옴표 문자열. 모르는 줄(감싼 긴 문자열)은 건너뛴다. 의존성을 더하지 않으려고 직접 썼다.
- 확인: 서버 시험 fixture `libs/language-server/tests/fixtures/urp-settings`를 Unity 6000.7.1f1이 읽은 값(`pnpm oracle:rendering-settings`가 쓰는 `urp-settings.unity.json`)과 비교한다. 품질 레벨 다섯(URP 템플릿의 Mobile과 PC, 설정 대부분을 바꾼 Deferred+, 필드를 쓰지 않은 에셋, 파이프라인 없는 레벨)이 모두 같다. Volume 값도 프로젝트의 Profile만 있을 때와 장면의 Profile을 얹었을 때를 비교한다. 오라클은 Unity가 에셋을 고쳐 쓰므로 fixture의 복사본에서 돈다.

### 2.5 다시 읽기

- 서버는 프로젝트 목록을 처음 물을 때 읽는다. 아래 일이 생기면 그 결과를 버리고, 다음에 물을 때 다시 읽는다.
  - 감시하는 파일 가운데 셰이더 소스(§3.3)가 아닌 것이 바뀔 때: `**/ProjectSettings/ProjectVersion.txt`, `**/Packages/manifest.json`, `**/Packages/packages-lock.json`, `**/Library/PackageCache/*/package.json`
  - 렌더링 환경을 읽은 파일(`rendering.files`, 없던 파일 포함)이 바뀔 때. `**/*.asset`을 감시하지만, Unity는 다른 에셋도 자주 쓰므로 어느 프로젝트도 읽지 않은 에셋의 변경은 무시한다.
  - 서버가 읽는 설정(§1)이 바뀔 때. 서버는 자기가 읽는 설정만 등록해 변경을 받는다. 확장의 설정이 바뀌어도 프로젝트를 다시 읽지 않는다.
  - 워크스페이스 폴더가 바뀔 때
- 프로젝트를 다시 읽으면 §3의 분석도 새로 만든다.
- Unity가 패키지를 풀면서 파일을 한꺼번에 바꿔도 다시 읽기는 한 번이다.
- 읽다가 실패하면 다음 요청에서 다시 읽는다.
- 감시하는 glob과 "바뀌면 의미가 있는 파일"의 규칙은 `project/watched-files.ts`에 있다.
- 폴더의 이름을 바꾸거나 지우면 VS Code는 폴더만 알리고 그 안의 파일은 알리지 않는다. 그래서 `**/{Assets,Packages}/**`의 생성과 삭제도 감시하고, `WatchedFolders`가 폴더 알림을 파일 알림으로 바꾼다. 그 뒤는 파일이 하나씩 바뀐 것과 같다.
  - 지워진 폴더에 무엇이 있었는지 알려고 프로젝트마다 `Assets`와 `Packages`의 감시 대상 파일 목록을 처음 한 번 읽고, 알림으로 갱신한다. 새 폴더는 디스크에서 읽는다.
  - 텍스처, `.meta`처럼 분석이 읽지 않는 파일은 여기서 버린다. 색인이나 프로젝트를 다시 읽게 하지 않는다.
  - 프로젝트 밖의 폴더(§2.6)에서는 폴더의 변경을 보지 못한다. 파일의 변경은 본다.
- 파일 감시는 클라이언트가 동적 등록을 지원할 때만 한다(VS Code는 지원한다). 워크스페이스 폴더 밖의 파일은 감시하지 않는다. 열린 폴더보다 위에 있는 프로젝트나 프로젝트 밖의 local 패키지가 그렇다.

### 2.6 프로젝트 밖의 폴더 (`standalone-folder.ts`)

Unity 프로젝트가 없는 워크스페이스 폴더는 폴더 하나를 프로젝트 하나처럼 읽는다(`UnityProject.standalone`). 분석, 미리보기, 화면은 프로젝트와 같은 코드를 쓴다.

- **대상**: 프로젝트나 그 패키지 안에 있지 않고, 안에 프로젝트도 없는 폴더다. 겹친 폴더는 바깥 것만 쓴다. 프로젝트의 local 패키지를 품은 폴더에서는 그 패키지의 파일을 프로젝트가 맡는다.
- **버전과 패키지**: `unityShader.standalone.unityVersion`이 정한다. `auto`는 `unityShader.editorPath`의 에디터, 없으면 Hub 설치 폴더의 6000.7 이상 중 가장 새 것이다. 패키지는 그 에디터의 `BuiltInPackages` 전부다. lock이 없어 무엇을 쓰는지 알 수 없기 때문이다.
- **파일 ID**: `Assets/...`다. 폴더에 Unity 패키지 이름을 가진 `package.json`이 있으면 `Packages/<이름>/...`이고, 같은 이름의 에디터 패키지 대신 쓴다.
- **환경**: 품질 레벨 자리에 URP 템플릿의 `PC`(기본), `Mobile`과 URP 없는 `Built-in`이 있다. 고르기와 저장은 품질 레벨 미리보기(§3.5) 그대로다. 저장 열쇠가 폴더 경로라 프로젝트와 섞이지 않는다.
- **에디터가 없거나 `none`일 때**: 파일을 따로 분석한다. 패키지의 매크로와 이름을 모르므로 `HLSL_*` 진단은 내지 않는다. 찾지 못한 `Packages/...`와 `.cginc` include는 정보로 낮춘다. 폴더 안의 include가 없으면 그대로 경고한다.
- **없는 것**: 색인, 머티리얼, C# 이름, 변형 검사. 아무 저장소나 열 수 있는 폴더라 전체를 읽지 않는다. 이름은 열린 파일과 그 include에서 찾는다.
- **화면**: 사이드바 아래쪽의 폴더 칸에 버전(누르면 `unityShader.pickUnityVersion`), 에디터가 없다는 경고, 색인이 없다는 안내가 있다. 고른 버전은 폴더의 `.vscode/settings.json`에 남는다.
- **못 찾은 include**: 분석이 읽은 include 가운데 찾지 못한 것이 있으면 `HLSL_*` 진단을 내지 않는다. 그 헤더가 선언하는 이름과 매크로를 모르기 때문이다. 다른 엔진의 셰이더가 그렇다. 찾지 못한 include 자체는 경고한다. 열려 있지 않은 프로젝트(§2.7)도 같다.

### 2.7 작업 공간 밖의 파일 (`unopened-files.ts`)

작업 공간의 어느 프로젝트나 폴더에도 없는 셰이더 파일을 열면, 그 파일을 위한 프로젝트를 하나 읽어 붙인다(`UnityProject.unopened`). 그 안의 열린 파일이 모두 닫히면 뺀다. 분석과 화면은 다른 프로젝트와 같은 코드를 쓴다.

- **무엇으로 읽나**: 위쪽 폴더에 Unity 프로젝트(§2.1)가 있고 그 프로젝트의 `Assets`나 패키지에 든 파일이면 그 프로젝트다. 아니면 프로젝트 밖의 폴더(§2.6)처럼 읽는다. 폴더 자리에는 파일이 든 Unity 패키지를, 없으면 드라이브 전체를 쓴다. 파일 위쪽 폴더의 include(`../Common.hlsl`)를 찾기 위해서다. 폴더를 나열하지는 않는다.
- **순서**: 작업 공간의 프로젝트가 든 파일은 붙인 프로젝트가 맡지 않는다. 붙인 프로젝트끼리는 안쪽 폴더의 것이 먼저다.
- **없는 것**: 색인과 C# 이름. 호스트 셰이더를 찾을 수 없으므로 헤더에서 모르는 이름은 진단하지 않는다. 파일 뷰, 새 셰이더, Unity 연결에도 나오지 않는다.
- **설정**: 폴더에 속하지 않으므로 사용자와 작업 공간의 값을 쓴다. 고른 Unity 버전은 사용자 설정에 남는다.
- **다른 확장에 맡기기**(`unityShader.onlyUnityFiles`): 켜면 Unity 프로젝트 밖의 `.hlsl`과 `.hlsli` 가운데 Unity의 것이 아닌 파일에는 아무 답도 하지 않는다. 순수 HLSL로도 답하지 않는 것은, VS Code가 모든 확장의 호버와 완성을 합쳐 보이기 때문이다.
  - Unity의 것(`isUnityFile`): 옆에 `.meta`가 있거나, `unity` 항목이 있는 `package.json`의 폴더 안에 있거나, `Packages/`의 파일이나 `.cginc`를 include한다. `.shader`, `.cginc`, `.compute` 같은 확장자는 늘 Unity의 것이다.
  - 열 때와 저장할 때만 판단한다. 입력하는 동안 기능이 나왔다 사라지지 않게 하기 위해서다.
  - 맡긴 파일도 다른 셰이더가 include하면 열린 본문으로 읽는다.
  - 의미별 색과 접기에는 빈 목록이 아니라 `null`로 답한다. 빈 목록이면 VS Code가 다른 확장의 색과 들여쓰기 접기를 쓰지 않는다. 맡긴 파일이 열려 있는 동안 서식은 맡지 않은 파일의 경로마다 등록한다.
  - TextMate 색, `.hlsl`의 언어 연결, 편집기 메뉴의 명령은 매니페스트에 있어 그대로 남는다.

## 3. 파일과 분석

코드는 `libs/language-server/src/project/`에 있다. 프로젝트마다 다음을 하나씩 만든다.

- `project-files.ts` `ProjectFiles`: 파일 ID와 디스크 위치.
- `project-indexing.ts` `ProjectIndexing`: 색인을 언제 다시 만드는지, 그 상태, 지금 답할 수 있는 스냅숏.
- `shader-hosts.ts` `ShaderHosts`: 파일을 어느 셰이더의 어느 Pass에서 분석하는지(§4.1).
- `shader-profiles.ts` `ShaderProfiles`와 `shader-materials.ts` `ShaderMaterials`: 어떤 환경, 머티리얼, 키워드로 분석하는지(§3.5).

`project-analyses.ts`의 `ProjectAnalyses`가 이들을 묶는다. 문서가 어느 프로젝트의 것인지 정하고, 문서와 파일의 변경을 전하고, 질문의 문맥(`documentContext`)을 만든다.

### 3.1 파일 ID와 디스크 위치

엔진의 파일 ID는 Unity가 `#include`에 쓰는 논리 경로다. 서버는 프로젝트마다 ID의 뿌리를 디스크 폴더에 잇는다.

| 파일 ID | 디스크 폴더 |
|---|---|
| `Assets/...` | `<프로젝트>/Assets` |
| `Packages/<이름>/...` | Unity가 고른 패키지 폴더(§2.3). 폴더가 없는 패키지의 파일은 없는 것으로 본다 |
| `<BUILTIN>/...` | 에디터의 `Resources/CGIncludes`(Windows·Linux `Editor/Data/Resources/CGIncludes`, macOS `Unity.app/Contents/Resources/CGIncludes`). 에디터를 못 찾으면 없다 |

- 디스크 경로를 ID로 바꿀 때는 가장 깊은 폴더부터 본다. `Library/PackageCache`의 패키지는 프로젝트 폴더 안에 있지만 `Packages/<이름>`이다.
- 어느 폴더에도 없는 파일(프로젝트 밖, `Library/`의 다른 파일)은 그 프로젝트에서 ID가 없다. 열면 따로 읽은 프로젝트에서 분석한다(§2.7).
- Windows에서는 대소문자를 가리지 않고 폴더를 맞춘다. ID의 나머지 부분은 디스크 경로의 대소문자를 따른다.
- Windows의 CGIncludes 위치는 Unity 6000.7.0f1 설치본으로 확인했다. macOS는 확인하지 못했다.

### 3.2 프로젝트마다 언어 서비스 하나

- 프로젝트마다 엔진의 `LanguageService`를 하나 둔다. 두 프로젝트의 `Assets/...`는 ID가 같아도 다른 파일이기 때문이다.
- 호스트(`diskProjectHost`)는 부를 때마다 디스크를 읽는다. 읽은 내용은 언어 서비스가 들고 있다가, 서버가 그 파일이 바뀌었다고 알리면 버린다.
  - 파일 앞의 BOM은 뗀다. 편집기는 BOM 없이 보이므로 위치가 맞아야 한다.
  - 실시간 언어 서비스는 최신 프로젝트 색인의 역 include 후보로 닫힌 셰이더의 호스트 Pass도 확인한다(§4.1).
- 두 프로젝트가 함께 쓰는 파일(프로젝트 밖 local 패키지)은 두 서비스 모두에 문서와 변경으로 넘긴다. 질문은 앞 프로젝트가 답한다. 프로젝트 밖의 폴더(§2.6)는 다른 프로젝트에 없는 파일만 맡는다.
- 분석은 프로젝트 렌더링 환경의 키워드(§2.4) 위에 머티리얼과 미리보기를 얹은 프로필로 한다(§3.5). 헤더는 현재 환경에서 선택한 호스트 Pass 안에서 분석한다(§4.1).
- 서버는 초기화가 끝나면 프로젝트를 읽으면서 열린 문서를 모은다. 함께 들어오는 문서 이벤트와 질의는 같은 프로젝트 준비 작업을 기다린다.

### 프로젝트 전체 색인

서버는 프로젝트가 준비되면 백그라운드 색인을 예약한다. `unityShader/projectIndex` 요청은 인식한 절대 프로젝트 루트를 지정해 해당 작업을 시작하거나 실행 중인 작업을 기다린다. `ProjectAnalyses`는 열린 버퍼 스냅숏을 넘긴다. 작업 스레드(`dist/index-worker.js`)가 디스크 파일을 열거하고 `indexing/project-index.ts`로 현재 문맥의 최상위 선언·매크로·정적 및 실제 include를 수집한다. 참조 검색은 이 스냅숏에서 후보 단위를 찾아 바인딩을 다시 확인한다. `reference-profiles.ts`의 `ReferenceScope`가 단위마다 닿는 파일과 이름의 철자, 그 줄에 영향을 주는 조건을 구하고, `UnitProfiles`가 그 조건에 걸리는 키워드 변형을 하나씩 내준다. 검색은 모든 단위의 기본 변형을 먼저 분석하고, 이름 변경은 단위마다 관련 변형을 끝까지 확인한다. 작업 스레드는 스냅숏을 보관하고 서버로 진행 상태와 요약을 보낸다.

같은 스냅숏에서 `shader-links.ts`는 CST의 셰이더와 Pass 선언을 `UsePass`, `Fallback`, `Dependency` 및 지원하는 C# `Shader.Find` 리터럴과 연결한다. C# 이름 완성은 마지막 승인된 셰이더 이름 표와 열린 버퍼의 리터럴을 사용한다. `shader-name-query.ts`는 현재 리비전의 표로 누락 진단과 이름 변경을 처리한다. C# 편집은 명시적인 `global::UnityEngine.Shader.Find`로 한정한다. 이름 변경은 최신 스냅숏의 원문과 디스크 인벤토리를 확인하고, HLSL과 같은 파일별 버전·쓰기 가능 여부 검사를 거친다. 패키지 소스에서 찾을 수 없는 항목은 색인 범위를 명시한 정보 진단으로 남긴다. `Fallback`·`UsePass`·`Dependency`의 문자열 안에서도 셰이더 이름을 완성하고, `UsePass`는 `셰이더/PASS`까지 준다. Unity 에디터가 연결돼 있으면 내장 셰이더와 Shader Graph의 이름(§6)도 완성에 넣고 있는 이름으로 친다. 이런 셰이더의 Pass는 모르므로 `UsePass`의 Pass 이름은 검사하지 않는다.

C#의 키워드·속성 문자열은 요청할 때 읽는다. 색인에는 따로 저장하지 않는다.

- `csharp-lexer.ts`는 C#을 토큰으로 나눈다. `Shader.Find` 스캐너와 함께 쓴다.
- `csharp-material-names.ts`는 한 파일에서 유니티 호출의 문자열과, 파일이 보여 주는 셰이더 이름을 찾는다. 수신자의 타입이나 셰이더를 확정하지 못하면 비워 둔다. 다른 파일이 유니티와 같은 이름의 타입을 선언하면 네임스페이스와 `using`으로 가려지는지 판단한다.
- `shader-reach.ts`는 셰이더마다 어떤 변형에서든 읽을 수 있는 파일과 거기서 선언한 키워드, Properties를 색인 하나에 한 번만 모은다. 조건과 관계없이 적힌 include를 따라간다.
- `csharp-name-query.ts`는 그 이름을 색인과 맞춘다. 완성은 열린 버퍼와 마지막 승인된 색인을, 진단(`CS_PROPERTY_NOT_FOUND`·`CS_KEYWORD_NOT_FOUND`)은 현재 색인을 쓴다. 진단은 셰이더와 `Fallback`·`UsePass` 대상을 빠짐없이 읽은 경우에만 낸다.
- `name-uses.ts`는 속성·키워드 이름이 쓰인 곳을 셰이더, C# 문자열, 머티리얼에서 찾는다. C# 문자열의 정의로 이동·참조·호버와 셰이더에서 시작한 참조가 쓴다. 파일이 셰이더를 보여 주지 않으면 그 이름을 가진 모든 셰이더를 답하고, 사용자의 셰이더를 먼저 둔다. 셰이더가 드러나지 않는 패키지의 C# 문자열은 참조에 넣지 않는다.
- VS Code는 모든 확장의 답을 기다린 뒤 정의를 보인다. 그래서 C#에서 커서가 문자열 안이 아니면 서버는 색인에 묻지 않고 바로 빈 답을 준다(`inCSharpString`).

`project-materials.ts`는 Unity YAML `m_Shader`와 `m_Parent`의 GUID·`fileID`를 프로젝트별 `.meta` 표에 연결한다. `unityShader/projectMaterial`은 확인된 부모 체인과 조회 상태를, `unityShader/projectShaderMaterials`는 확인된 머티리얼 목록과 색인 범위를 제공한다. 다른 에셋의 `.meta`나 YAML을 읽을 수 없어도 해당 요청에서 확인한 항목은 유지한다. 유지하는 원시값은 `m_ValidKeywords`와 `m_InvalidKeywords`다. `.meta`가 없는 파일은 Unity가 아직 가져오지 않은 새 파일로 본다. 가리키는 머티리얼이 있을 수 없으므로 목록이 불완전하다고 알리지 않는다. GUID가 없는 `.mat`만 셰이더와 이을 수 없어 불완전으로 센다.

머티리얼이 켜는 키워드는 **자기 파일의 두 목록을 합친 것**이다(`materialKeywords`). 부모가 있는 변형도 같다. Unity는 변형을 만들 때 부모의 키워드를 복사할 수는 있어도, 그 뒤의 부모 변경을 자식에 넘기지 않는다. `m_InvalidKeywords`를 넣는 까닭은 저장한 뒤에 셰이더가 그 키워드를 선언하면 다시 켜지기 때문이다. 셰이더가 더는 선언하지 않는 키워드는 엔진이 Pass의 선언과 맞출 때 빠진다. 부모 누락·중복 GUID·순환·지원하지 않는 형식·체인 안의 셰이더 불일치에서는 집합 대신 이유(`status`)를 준다.

- 확인: `pnpm oracle:material-keywords --unity <Unity.exe>`가 Unity로 사례를 만들고, 새 에디터 프로세스에서 다시 읽은 API 값과 시험 Pass가 그린 픽셀을 `libs/language-server/tests/fixtures/material-keywords.unity.json`에 쓴다. 서버 시험(`tests/materials.test.ts`)이 같은 파일을 읽어 활성 갈래를 픽셀과 대조한다. 2026-12-22, 6000.7.1f1에서 머티리얼 50개가 모두 일치했다.

파일 원문과 후보 경로의 존재 여부가 같으면 직전에 승인한 스냅숏이나 디스크 캐시의 단위를 재사용한다. 실제로 읽은 include의 역색인(`includedBy`)과 확인만 한 경로의 역색인(`triedBy`)은 별도로 유지한다. 다른 파일의 매크로 선언이 바뀐 것만으로는 단위를 다시 분석하지 않는다. 단위에는 그 단위가 선언한 것만 담고, 선언 표는 이름을 찾을 때 읽는다. 버퍼·감시 파일·설정이 바뀌면 이전 작업을 취소한다. 완성한 스냅숏이 아직 없으면 버퍼나 감시 파일이 바뀌어도 첫 색인을 취소하지 않는다. 취소하면 편집할 때마다 처음부터 다시 시작해 끝나지 않는다. 바뀌기 전 입력으로 완성한 첫 스냅숏은 준비 상태로 알리지 않고, 이어서 도는 색인이 바뀐 단위만 다시 분석한다. 원문이 그대로인 열기·닫기는 변경으로 보지 않는다. 그 밖에는 현재 리비전에 해당하는 작업만 스냅숏 교체를 승인한다. 재색인 중에도 닫힌 헤더 호스트는 마지막으로 완성한 스냅숏의 후보에서 찾고, 언어 서비스가 최신 원문으로 확인한다. 입력이 같으면 스냅숏과 캐시 파일을 그대로 둔다. 저장하지 않은 버퍼의 스냅숏은 메모리에서 쓴다. 디스크 캐시는 별도 파일에 완전히 쓴 뒤 최신 리비전을 확인한 서버가 이름을 바꿔 공개한다. 잘렸거나 손상된 캐시는 원본에서 재생성한다.

색인 입력은 한 번에 최대 16개씩 읽고 논리 경로 순서로 묶는다. 디스크 원문과 열린 버퍼의 줄바꿈은 `project-files.ts`에서 같은 규칙으로 정규화한다. 정상 캐시를 열었을 때부터 손상된 캐시를 다시 만들 때까지 복구 상태를 사용한다. 재사용한 소스도 한 번씩 센다. 파일 수가 모두 찬 뒤에도 스냅숏 승인이 남을 수 있다.

작업 스레드는 처리 중인 상태만 보고한다. `ProjectIndexing`이 프로젝트별 준비·실패·꺼짐과 검색 취소를 관리한다. 공유 스레드가 종료되면 준비된 모든 스냅숏을 철회하고 해당 문서의 뷰를 갱신한다. 재색인에 성공한 프로젝트부터 다시 검색한다. `features/materials.ts`는 요청의 GUID와 문자열 객체 ID를 검증하고 승인된 범위에서 조회한다. 요청 취소와 스냅숏 교체 이후의 응답은 버린다.

자동 include를 켜면 작업 스레드가 스냅숏을 승인받기 전에 후보 표를 준비한다. 여러 Pass에 나타난 같은 헤더의 같은 이름·종류를 한 번만 보관한다. 이 표는 스냅숏에 연결된 메모리에서만 유지한다. 새 스냅숏으로 교체할 때 첫 완성 요청이 프로젝트 선언을 전부 순회할 필요가 없다.

완성 목록은 include를 확인할 때까지 이름을 숨기지 않는다. 프로젝트의 헤더와 패키지의 `ShaderLibrary/`에 있는 이름은 색인에서 바로 넣고(`tried: false`), 고른 이름의 include만 `completionItem/resolve`가 확인해 edit로 돌려준다. 헤더 하나를 시험하는 데 100ms가 넘기도 해서, 확인한 이름만 보이면 이름이 많은 접두사에서 사용자의 함수가 빠진다. 고른 이름의 include가 모두 거절되면 edit 없이 이유를 옆 창에 적고, 그 단어를 치는 동안 목록에서 뺀다. 그 밖의 패키지 헤더(URP의 Pass 구현, 내장 `.cginc`)에 있는 이름은 추측이라 확인한 뒤에 넣는다. 글자마다 한 번은 시험하고 30ms가 넘으면 멈추며, 거절된 헤더가 적은 이름부터 시험해 헤더가 많은 이름 하나가 차례를 독차지하지 않게 한다. 항목을 고를 때 `additionalTextEdits`를 받지 못하는 클라이언트에는 확인한 이름만 보낸다. 이름의 종류는 그 자리에 쓸 수 있는 것만 넣는다(엔진 `nameKindsAt`). 순서는 끝까지 친 이름, 접두사가 맞는 정도, 프로젝트의 이름, 읽는 Pass가 많은 이름 순이다.

자동 include 후보는 최신 버퍼에 include를 넣어 분석해 확인한다. 글자마다 거의 같은 원문을 다시 분석하므로 작업 스레드는 마지막으로 입력하던 프로젝트의 원문과 전처리 결과를 남겨 둔다(`trial-sources.ts`). 디스크에서 바뀐 파일은 서버가 `fileChanged`로 알려 다시 읽는다. 단어를 치는 동안에는 헤더마다 확인한 결과도 남겨 두고, 글자마다 다른 헤더를 더 확인한다. 단어 밖의 원문이나 다른 파일이 바뀌면 버린다. 완성은 보이는 이름과 이 후보를 동시에 구한다. 후보를 확인하는 동안 색인은 다음 작업을 시작하지 않는다. 확인한 후보는 현재 원문에서 검증한 것이므로, 그 사이에 새 스냅숏이 승인돼도 버리지 않는다.

### 3.3 열린 문서와 디스크 변경

- 열린 문서는 디스크 대신 편집기의 버퍼로 분석한다. 저장하지 않은 헤더 수정도 그 헤더를 include하는 셰이더의 분석에 들어간다.
- 열린 C#과 `.mat` 버퍼는 프로젝트 색인에 전달한다. 감시하는 C#·머티리얼·Shader Graph·관련 `.meta`가 디스크에서 바뀌면 프로젝트 색인을 갱신한다.
- 문서를 닫으면 다음 분석부터 디스크의 파일을 읽는다.
- 셰이더 소스 `**/*.{shader,compute,hlsl,hlsli,hlslinc,cginc}`를 감시한다. 디스크에서 바뀌거나 생기거나 지워지면 언어 서비스의 `hostFileChanged`를 부른다.
  - 그 파일을 다시 읽고, 찾지 못했던 include는 다시 찾는다.
  - 열린 문서면 버퍼가 우선이므로 아무것도 하지 않는다.
  - 엔진은 바뀐 파일에 의존하는 분석과 호스트 후보 목록만 버린다. 이미 읽은 파일과 include를 찾을 때 확인한 경로를 함께 추적한다.
- 다른 확장자의 include 파일, 작업 폴더 밖의 파일(에디터 폴더, 프로젝트 밖 local 패키지)은 디스크 변경을 보지 못한다.
- 서버는 셰이더 소스 확장자(`project-files.ts` `SOURCE_EXTENSIONS`)를 분석한다. `.fx`에는 편집기의 HLSL 문법을 적용한다.
  - `.urtshader`는 Core 임포터의 컴퓨트 또는 하드웨어 템플릿을 따른다. 프로젝트 설정 `unityShader.unifiedRayTracingBackend`의 기본값은 `compute`이며 `hardware`를 선택하면 DXR 단위를 분석한다. 백엔드 define, 원본, `#include_with_pragmas`로 읽는 해당 raygen 헤더 순서다. 원본 위치를 보존하며, 백엔드를 분석 키에 넣어 결과와 의존성을 구분한다. 상태 표시줄에는 선택한 Unity 에셋 종류인 `ComputeShader` 또는 `RayTracingShader`를 표시한다.
  - `.compute`는 커널 하나로 읽는다(ANALYSIS_AND_INDEX.md §2). 첫 커널이거나, 셰이더 패널에서 고른 커널이다. 고른 커널은 헤더의 호스트와 같은 자리(`ProjectPreview.hosts`)에 이름과 함께 두므로 순서가 바뀌어도 찾는다. 다른 커널의 문제는 저장할 때의 검사가 어느 커널인지와 함께 알린다.
  - `.shader`에서 `#pragma raytracing`이 있는 Pass는 레이 트레이싱 단계로 분석한다. `SHADER_STAGE_RAY_TRACING`과 `UNITY_COMPILER_DXC`를 켜고 나머지 단계 define은 켜지 않는다(6000.7.1f1에서 잰 값).
  - `.raytrace`는 독립된 DXR 단위다. 공통 레이 트레이싱 단계 및 `.raytrace` 임포트에 해당하는 두 define을 켜고, pragma와 include를 일반 Unity 프로그램 경로에서 해석한다. 엔진은 DXR 함수와 광선 레코드, 인라인 레이 쿼리의 반환 타입과 시그니처를 제공한다.
- 분석은 질문이 올 때, 그리고 진단과 비활성 코드를 보낼 때 한다. 바뀐 파일이 닿는 열린 문서만 다시 분석해 보낸다(§4.4).
- 같은 Pass와 프로필의 동시 요청은 분석을 공유한다. 문서를 닫거나 편집 뒤 파일 뷰를 만들면 열린 문서와 캐시에서 더 이상 쓰지 않는 원문을 정리한다(`ANALYSIS_AND_INDEX.md` §2).
- LSP 취소는 해당 요청의 응답 대기를 끝낸다. 공유 분석은 유효한 요청이 기다리는 동안 계속한다. 편집·파일 감시·프로젝트 설정이 바뀌면 이전 상태에서 시작한 위치 질의 결과는 버린다.
- 서버는 이미 읽은 헤더에 들어가기 직전과 전처리·파싱·바인딩·서비스 구축 사이에 메시지를 처리한다. 무효화된 입력이나 기다리는 요청이 없는 분석은 경계에서 멈춘다. 진단과 의존 경로를 같은 분석에서 얻고, 파일 뷰를 기다리던 중 프로젝트 상태가 달라지면 다음 차례에 갱신한다.
- 비활성 줄의 완성·호버·시그니처와 정의·선언 이동은 엔진이 확인한 커서 프로필로 답한다. 켤 키워드가 없으면 조건의 이름에 값을 준 프로필이다(§4.8). 추가 키워드·값과 줄의 조건은 확장의 호버가 보인다(§4.8). 그런 호버가 없는 클라이언트(`unityShaderFileView`를 알리지 않음)에는 서버의 호버가 적는다. 상태 표시줄은 현재 커서 줄에 추가된 키워드를 표시한다. 진단, 시맨틱 토큰과 흐리게는 프로젝트 프로필을 쓴다.

### 3.4 읽기 전용 파일

확장의 `configurationDefaults`가 `files.readonlyInclude`에 아래 glob을 넣는다. VS Code가 이 파일들을 읽기 전용으로 열고 편집을 막는다. 객체 설정이라 사용자가 적은 값과 합쳐진다.

- `**/Library/PackageCache/**`
- `**/Editor/Data/Resources/CGIncludes/**`, `**/Editor/Data/Resources/PackageManager/BuiltInPackages/**`(Windows·Linux 에디터)
- `**/Unity.app/Contents/Resources/CGIncludes/**`, `**/Unity.app/Contents/Resources/PackageManager/BuiltInPackages/**`(macOS 에디터)

`**/`로 시작하는 glob은 작업 폴더 밖의 에디터 폴더에도 맞는다. VS Code 1.91(Windows)에서 e2e 시험으로 확인했다. embedded와 local 패키지는 편집할 수 있다.

서버는 Unity가 관리하는 파일의 진단을 보내지 않는다. 사용자가 고칠 수 없어서다. 그런 파일은 §2.3에서 읽기 전용인 패키지의 파일과 에디터의 CGIncludes(`<BUILTIN>/...`)다(`ProjectFiles.readOnly`). 비활성 코드는 보낸다.

### 3.5 키워드 문맥과 미리보기

셰이더를 분석하는 키워드는 네 층으로 정한다. 뒤의 층이 앞의 층을 이긴다. 규칙은 엔진 `profile/keyword-layers.ts`에 있다.

1. 기본값: 그룹에 `_`가 있으면 꺼짐, 없으면 첫 항목
2. 렌더링 환경(§2.4). 미리보기한 플랫폼·품질 레벨·환경 값을 넣어 다시 푼다
3. 머티리얼. 고르지 않으면 새 머티리얼이다. 개인 프리셋이면 켤 키워드와 함께, 환경보다 앞서는 그룹의 값(끔 포함)도 갖는다
4. 사용자가 미리보기로 고른 그룹의 값

- 그룹은 선언한 항목으로 구별한다. 그룹마다 기준값(미리보기를 뺀 값)과 적용값, 출처(`default`, `environment`, `material`, `preview`), 같은 그룹에서 밀려난 키워드를 구한다. 기준값과 같은 값을 고르면 미리보기가 남지 않는다.
- 여러 층이 한 그룹의 키워드를 둘 이상 켜면 `#pragma`에 먼저 적힌 것이 쓰인다. 어느 층이 켰는지, 어떤 순서로 켰는지는 상관없다.
- 새 머티리얼의 키워드는 Properties의 기본값과 드로어(`Toggle`, `ToggleOff`, `KeywordEnum`)로 계산한다(엔진 `shaderlab/property-keywords.ts`). 셰이더 원문만으로 정해지므로 색인도 같은 키워드로 분석한다. `CustomEditor`의 C# 코드가 더 켜는 것은 알 수 없어 `origin`에 그 클래스를 담는다.
- URP의 Lit·ComplexLit·SimpleLit·BakedLit·Unlit에는 인스펙터 설정별 프리셋이 있다(엔진 `profile/urp-presets.ts`, 데이터 `data/urp-material-presets.json`). 프로젝트의 URP 버전에 측정값이 없으면 가장 가까운 버전을 쓰고 `origin`에 그 버전을 담는다.
- 두 규칙은 `pnpm oracle:material-defaults --unity <Unity.exe>`로 잰다. `new Material`, 저장한 에셋, `Material.shader` 대입, 인스펙터의 셰이더 바꾸기, `ApplyMaterialPropertyDrawers`의 결과가 모두 같았다(2026-12-22, 6000.7.1f1). 엔진 시험 `tests/material-defaults.test.ts`가 그 값과 대조한다.
- 플랫폼·품질·환경 값은 늘 프로젝트 전체에, 머티리얼과 키워드는 셰이더마다 적용한다. 허용하는 값은 엔진의 항목 표(`profile/environment-fields.ts`)로 검사한다. 사이트의 설정 화면도 이 표로 만든다. Player 설정도 미리 볼 수 있다. 프로젝트를 바꾸지 않고 `UNITY_COLORSPACE_GAMMA` 같은 갈래를 확인하기 위해서다.
- 상태는 `PreviewStore`(`project/preview-store.ts`)가 든다. 프로젝트를 다시 읽어 분석을 새로 만들어도 남는다. 프로젝트 루트로 나누므로 다른 프로젝트의 같은 파일 ID와 섞이지 않는다. 색인은 이 상태를 읽지 않는다. 키워드를 바꿔도 색인을 다시 만들지 않는다.
- `ShaderProfiles`(`project/shader-profiles.ts`)가 파일마다 프로필을 만들고, 셰이더의 머티리얼은 `ShaderMaterials`(`project/shader-materials.ts`)가 정한다. `documentContext`는 그 프로필과 만든 때의 리비전을 함께 준다. 도중에 미리보기가 바뀐 답은 버린다.
- 변경은 닿는 문서만 다시 분석해 보낸다. 셰이더의 값은 그 셰이더와 그 안에서 분석되는 헤더, 프로젝트의 값은 그 프로젝트의 열린 문서다.
- 고른 머티리얼은 새 색인이 승인될 때마다 다시 확인한다. 없어졌거나 다른 셰이더를 쓰면 새 머티리얼로 돌아가고 알림의 `dropped`에 이유를 담는다. 색인이 준비되기 전에는 `pending`이다.
- 헤더의 호스트 Pass를 고르면 셰이더와 Pass 이름으로 다시 찾는다. 그 Pass가 헤더를 더는 include하지 않으면 고르지 않은 때의 호스트(§4.1)를 쓰고 `chosen-unavailable`로 알린다. 고른 값은 남아 있어서 include가 돌아오면 다시 쓴다.
- 헤더를 include하지 않는 Pass도 고를 수 있다(`HostPass.assumed`). 새 헤더나 Shader Graph의 Custom Function 파일처럼 include하는 Pass가 없는 파일을 위해서다.
  - 그 Pass가 헤더를 include한다고 가정하고 분석한다(`ANALYSIS_AND_INDEX.md` §2). `.shader`와 그 안의 다른 파일은 원래대로 분석한다. 키워드와 머티리얼은 그 셰이더의 것이다.
  - 문맥에는 `assumed`로 알리고, 상태 표시줄과 사이드바는 Pass 이름 뒤에 "(가정)"을 붙인다. Pass가 헤더를 실제로 include하면 그 include를 쓰고 `chosen`이 된다. Pass가 없어지면 `chosen-unavailable`이다.
  - Unity가 컴파일하는 것을 다루는 기능에는 쓰지 않는다. 색인은 이 값을 모르고, 변형 검사는 가정한 Pass를 빼며, 이름 변경은 가정 없이 대상을 찾는다.
  - 에디터 내장 CGIncludes와 프로젝트 밖 폴더의 헤더에는 없다. 내장 파일은 미리보기가 다루지 않고, 프로젝트 밖 폴더에는 셰이더 목록이 없다.
- 미리보기가 켠 include도 호스트가 된다. 색인은 프로젝트의 값으로 만들어 이런 include를 따라가지 않으므로, 미리보기가 있는 셰이더를 직접 확인한다. 프로젝트 전체의 환경을 미리보면 열린 셰이더와, 조건과 관계없이 include를 따라 헤더에 닿는 셰이더(최대 32개)도 확인한다.
- 정의·호버·완성·시그니처·자동 include·진단·시맨틱 토큰·흐리게는 모두 `documentContext`의 프로필 하나로 답한다. 참조는 지금 프로필의 단위에서 찾은 자리와 색인이 변형별로 확인한 자리를 합친다. 이름 변경은 색인의 확인만 믿는다.
- 커서 프로필과 조회 요청은 미리보기를 바꾸지 않는다.

**파일의 조건이 검사하는 이름.** 키워드가 아닌 이름(`#if QUALITY > 1`, 다른 파일이 include 전에 정의하는 옵션)에도 미리보기로 값을 줄 수 있다. 엔진의 `language-service/condition-names.ts`가 파일의 `#if`·`#ifdef`·`#ifndef`·`#elif`에서 찾는다.

- include 가드, 함수형 매크로, 플랫폼과 Unity가 정하는 이름, Pass의 키워드는 뺀다.
- 정의됐는지나 0이 아닌지만 묻는 이름은 켜고 끄는 값(`toggle`)이다. 비교하는 이름에는 판정이 갈리는 값(`QUALITY > 1`이면 1과 2)을, 비트 검사에는 0과 그 비트를 준다. 식이 복잡해 알 수 없으면 목록이 비고 직접 입력만 남는다.
- 코드가 `#define`하는 이름은 그 값과 자리만 준다. Pass 앞에 무엇을 정의해도 코드가 이기기 때문이다. `#ifndef X` 안의 `#define X 값`은 기본값(`fallback`)이고 바꿀 수 있다.
- 준 값은 Pass 맨 앞에 `#define 이름 값`이 있는 것과 같다. 프로필 토큰 `@define:<이름>=<값>`으로 전한다.
- 상태의 `defines`에 파일마다 둔다. `documentContext`가 그 파일을 볼 때만 프로필에 넣는다. 다른 파일, 색인, 다른 키워드로 하는 검사(§4.9), 개인 프리셋에는 들어가지 않는다. 헤더는 셰이더마다 다르게 정의되어 include되므로 한 파일에서 넣어 본 값이 다른 파일의 결과를 바꾸면 안 된다.
- 헤더를 include하는 다른 Pass가 그 이름을 정의하면 그 Pass를 함께 준다(`passes`). Unity가 실제로 컴파일하는 조합은 그쪽이다.

### 3.6 자원 사용량

`ProjectAnalyses.resourceUsage`가 이미 집계한 값만 모은다. 서버 프로세스의 메모리와 힙, 프로젝트별 분석 캐시의 추정 크기와 한도, 마지막 색인의 파일·단위·재사용 수와 캐시 파일 크기다. 작업 스레드의 힙은 스레드가 색인 메시지와 함께 보낸 마지막 값이라 측정 시각이 따로 있다. 모르는 값은 `null`이다.

분석 캐시의 한도는 프로젝트마다 설정 `unityShader.analysis.cacheLimit`(기본 768 MiB)이고, 모든 프로젝트를 합쳐 4 GiB를 넘지 않는다. 한도에서 접두 스냅숏(최대 128 MiB)과 호스트 후보(최대 4 MiB)를 뺀 나머지를 분석 결과가 쓴다. 설정이 바뀌면 분석을 새 한도로 다시 만든다.

색인을 다시 만드는 요청(`ProjectIndexing.rebuild`)은 앞의 색인에서 아무것도 이어받지 않는다. 캐시 파일을 지우고 작업 스레드가 가진 색인도 쓰지 않는다. 끝날 때까지는 편집이 있어도 처음부터 다시 시작하지 않으며, 완성과 호스트 찾기는 마지막 스냅숏으로 계속 답한다. 다른 프로젝트의 색인은 그대로다.

### 3.7 Shader Graph

`.shadergraph`에는 HLSL이 없고, 셰이더는 Unity가 임포트할 때 만든다. 확장은 그래프를 고치지 않고 읽기만 한다.

**Unity 없이** 그래프 파일의 JSON을 읽는다(`shader-graph.ts`). 파일은 빈 줄로 나뉜 JSON 객체들이다. 그 전의 한 객체짜리 형식은 읽지 않는다.

- 색인(`indexing/graph-links.ts`)은 그래프와 서브그래프마다 쓰는 서브그래프와 HLSL 파일의 GUID를 둔다. 파일의 시각과 크기가 그대로면 다시 읽지 않는다. 헤더를 쓰는 그래프는 서브그래프를 거쳐서도 찾는다.
- Custom Function 노드가 부르는 이름(`이름_float`, `이름_half`)이 그 HLSL 파일에 없으면 `GRAPH_FUNCTION_MISSING`, 있지만 인자의 수·방향·형식이 맞지 않으면 `GRAPH_FUNCTION_ARGUMENTS`를 Warning으로 그 HLSL 파일에 보인다. 이름이 꺼진 갈래에 있거나 파일이 `##`로 이름을 만들면 알리지 않는다. 모르는 타입은 맞는 것으로 본다. 새 `ProviderNode`(반사로 찾는 함수)는 보지 않는다.

**Unity가 연결돼 있으면** 생성 코드를 받는다(`project/graph-shaders.ts`, 작업 `source` §6.7).

- 받은 Pass마다의 HLSL에 `Properties`와 태그를 붙여 ShaderLab 하나로 만든다. Unity가 앞에 넣은 define은 뺀다. Unity는 이 코드를 거의 들여 쓰지 않으므로 기본으로 포맷한다(`unityShader.format.generatedCode`). 문서와 분석이 같은 글을 쓴다. 렌더 상태는 공개 API가 주지 않아 없다.
- 프로젝트에 파일을 만들지 않는다. 서버의 메모리에만 있고(`ProjectFiles.generated`), 파일 ID는 `Assets/X.shadergraph.shader`다. 정의 이동, 호버, 키워드 미리보기, include 그래프는 다른 셰이더와 같다. 읽기 전용이라 진단은 보내지 않고(§3.4), 색인과 프로젝트 전체 검색에도 들지 않는다.
- 그래프를 열거나, 그래프가 쓰는 HLSL 파일을 열 때 묻는다. 프로젝트의 모든 그래프를 미리 묻지 않고, HLSL 파일 하나에 네 개까지만 묻는다. 헤더의 분석은 답을 기다리지 않는다. 답이 오면 다시 분석한다.
- 다시 받는 때는 Unity가 그 그래프를 다시 임포트했을 때다. `shaders.json`의 해시(§6.6)로 안다. Unity 밖에서 파일을 바꾸면 Unity로 돌아갈 때까지 앞의 코드가 남는다.
- 연결이 끊겨도 받은 코드는 남는다. 받은 적이 없으면 문서에 이유와 함께 속성, 키워드, Custom Function의 이름을 보인다.

## 4. 언어 기능

코드는 `libs/language-server/src/features/`에 있다. 기능마다 파일 하나다.

### 4.1 질문에 답하는 곳

- 질문은 문서가 든 첫 프로젝트의 언어 서비스가 답한다(`ProjectAnalyses.documentContext`). 다른 확장에 맡긴 문서(§2.7)에는 답이 없다.
- 편집 알림과 질문은 같은 분석 객체를 순서대로 기다린다. 그래서 질문은 앞선 편집이 들어간 분석에 답한다.
- 위치는 LSP가 0부터, 엔진이 1부터 센다. 둘 다 UTF-16 단위다(`positions.ts`). 답의 파일 ID는 디스크 경로의 `file://` URI로 바꾼다. 디스크에 없는 파일(Unity가 모든 Pass에 넣는 `<unity>/...`)을 가리키는 답은 뺀다.
- 헤더(`.hlsl`·`.hlsli`·`.hlslinc`·`.cginc`)는 프로젝트의 호스트 Pass에서 분석한다. 사용자가 고른 Pass(§3.5, 가정한 Pass 포함), 직전에 보던 셰이더, 아래의 순위 순으로 정한다.
  - 셰이더 파일에서 헤더로 옮기면 클라이언트가 `unityShader/entered`로 떠난 문서와 줄을 알린다. 떠난 곳이 `.shader`면 그 줄의 Pass, 헤더면 그 헤더의 호스트(고른 것도)를 이어받는다. 그 Pass가 include하지 않으면 같은 셰이더의 다른 Pass를 쓰고, 셰이더가 include하지 않으면 순위로 정한다.
  - 헤더의 탭에 들어올 때만 바뀐다. 옆에 보이는 헤더는 다른 셰이더를 눌러도 그대로다. 서버가 기억하고 창을 닫으면 잊는다. 셰이더가 아닌 파일을 거쳐도 마지막 셰이더 파일에서 온 것으로 본다.
  - 이어받을 곳을 구하는 동안 온 질문은 그 답을 기다린다(`ProjectAnalyses.enter`).
  - 작업 스레드는 승인된 색인의 `includedBy`에서 현재 렌더링 프로필로 헤더를 실제로 읽은 Pass 목록을 가져온다. 서버의 현장 언어 서비스가 후보의 Pass 위치와 실제 include를 확인한다.
  - 순위는 웹 색인과 같은 엔진 함수(`rankHosts`, ANALYSIS_AND_INDEX.md §2)를 쓴다. 내장 헤더의 분석 호스트, Lit의 ForwardLit, 이름에 Forward가 든 Pass, 단위 파일이 적은 Pass, 셰이더 경로와 Pass 번호 순이다.
  - 헤더를 읽는 `.shader` Pass가 없으면 그 헤더를 읽는 `.compute`·`.raytrace`·`.urtshader`를 파일 전체 단위의 호스트로 쓴다(엔진 `isWholeFileProgram`). 이런 호스트에는 머티리얼과 미리볼 키워드가 없다. `.compute`면 커널을 고를 수 있다.
  - 이런 파일도 없으면 Shader Graph의 Pass에서 분석한다. Unity에서 코드를 받은 그래프만이다(§3.7). 헤더를 Custom Function으로 쓰는 그래프가 먼저고, 다음은 창에서 코드를 받은 적이 있는 그래프를 최근 것부터 네 개까지 본다. 그래프의 코드가 그 밖에 무엇을 include하는지는 색인에 없기 때문이다. 문서를 닫아도 후보로 남는다.
  - Pass 안에서 분석하면 셰이더가 include 앞에 둔 `#define`과 그 Pass의 주입 define이 헤더에도 보인다.
  - 색인이 준비되기 전에는 열린 셰이더(없으면 열린 파일 전체 단위 프로그램)에서 같은 현재 프로필과 순위를 사용한다. 유효한 호스트가 없으면 헤더를 단독 분석한다.
  - 후보 목록은 승인된 스냅숏 동안 공유한다. 실제 include 확인은 현장 언어 서비스의 Pass와 프로필별 전처리 캐시를 쓰며, 입력이 바뀌면 해당 경로의 캐시를 무효화한다.

### 4.2 기능

| LSP | 답 |
|---|---|
| `textDocument/definition` | 지금 프로필에서 그 자리가 쓰는 정의 하나: 호출이 고른 오버로드, 효과 있는 `#define`, include 대상 파일, `#pragma vertex` 같은 진입 pragma가 적은 함수. 꺼진 줄에서는 커서 프로필(§3.3)로 찾는다. 그래도 없는 이름은 프로젝트의 같은 이름 후보를 모두 준다(아래 "이름 후보") |
| `textDocument/declaration` | 그 이름의 선언 전부(엔진 `declarations`): 단위가 읽은 파일의 `#define` 줄(꺼진 갈래 포함), 같은 이름의 함수(오버로드와 프로토타입). 꺼진 갈래 안의 함수는 파싱하지 않아 빠진다 |
| `textDocument/references` | 커서의 선언으로 바인딩된 참조. 작업 스레드가 최신 색인의 include 경로와 키워드 조합을 확인한다. 색인이 준비되지 않으면 현재 단위에서 확인한 위치를 반환한다. 속성과 키워드에는 그 이름을 쓰는 C# 문자열이, 키워드에는 `.mat`의 키워드 목록과 드로어(`[Toggle(_RIM)]`)도 들어간다 |
| `workspace/symbol` | 준비된 프로젝트의 기본 프로필에서 최상위 선언과 매크로 이름을 검색한다. 이름과 원문 위치를 반환한다 |
| `textDocument/hover` | 마크다운. 선언 한 줄(` ```hlsl ` 코드 블록), 검토한 설명, 선언 위 주석, `종류 · 파일:줄`. 설명은 Unity 쪽 함수·구조체·매크로·전역 변수에 있다. 설명과 주석이 다 있으면 설명을 먼저 쓰고 주석을 그 아래 인용으로 쓴다(`features/markdown.ts` `aboutMarkdown`). 설명은 이름이 무엇인지 한두 문장으로 말하지만 주석은 길거나 참고 링크, `Deprecated`뿐인 곳이 많고, 주석은 번역이 없기 때문이다. 영어(`libs/engine/data/symbol-descriptions.json`)가 원본이고, 편집기 언어의 번역(`symbol-descriptions.<언어>.json`)에 그 이름이 있으면 번역을 보인다(`indexing/symbol-description.ts`). 심볼 탐색기도 같은 설명을 쓰고 두 언어의 글로 모두 찾는다. 색인 작업 스레드는 시작할 때 언어를 받는다. 사용자의 Assets와 Unity 것이 아닌 패키지에 있는 같은 이름, 이름이 같은 지역 변수에는 붙이지 않는다. HLSL 내장 함수와 텍스처·버퍼의 메서드는 그 호출의 타입으로 쓴 시그니처, 설명(편집기 언어의 번역이 있으면 번역), Microsoft 문서 링크를 보인다(ANALYSIS_AND_INDEX.md §2). 매크로 호출에는 구분선 아래에 지금 프로필의 전개 결과를 10줄까지 보이고, 잘리면 전처리 결과로 가는 링크를 붙인다. 파일 전역의 이름에는 심볼 탐색기로 가는 "자세히" 링크가 있다(§4.13). 링크의 글은 확장이 초기화 때 준다(`preprocessedLink`, `symbolLink`). 파일:줄은 그 줄로 가는 `file://…#L줄` 링크다. 패키지 파일이면 패키지 이름과 버전, 에디터 파일이면 `Unity <버전>`이 붙는다. 함수의 다른 오버로드는 두 번째 코드 블록에 있다 |
| `textDocument/completion` | 엔진이 위치에 맞는 후보와 `sortText`를 돌려준다. 지시문·시맨틱·ShaderLab 값과 include 경로의 교체 범위는 `textEdit`로 전달하고, 스니펫을 지원하는 클라이언트에는 스니펫 형식을 보낸다. `labelDetails`를 지원하는 클라이언트에는 자료형을 줄 오른쪽에(`description`), 함수의 매개변수를 이름 옆에(`detail`) 두어 고르지 않은 줄에도 보이게 한다. 이때 항목의 `detail`은 줄에서 잘릴 수 있는 함수 시그니처(호버의 제목과 같은 꼴)와, 자료형이 없는 매크로에만 남긴다. 이름마다 한 줄이라 오버로드가 여럿이면 하나가 대표한다: 프로토타입보다 정의, 그다음 `*.deprecated.hlsl` 밖의 것, 그다음 먼저 선언한 것(엔진 `declarationRank`). URP의 헤더는 새 함수의 프로토타입과 옛 함수가 든 `*.deprecated.hlsl`을 맨 앞에서 include한다. 고른 항목의 옆 창에는 `completionItem/resolve`가 그 이름의 호버에서 제목 아래에 나오는 내용(설명, 주석, 선언 위치, 다른 오버로드)을 채운다. 호버와 완성은 같은 함수를 쓴다: 엔진의 `describeSymbol`·`describeMacro`·`describeBuiltin`과 서버의 `features/hover.ts` `described`. 이름마다 붙이면 목록이 커지므로, 다시 찾을 자리는 목록에 한 번만 적고(`itemDefaults.data`) 이것을 지원하는 클라이언트에만 보낸다. 서버가 include 폴더를 읽을 때는 Unity가 해석한 프로젝트·패키지·내장 헤더 경로를 쓴다(ANALYSIS_AND_INDEX.md §2). 단위가 읽은 파일에 있지만 지금 조건에서 꺼진 함수·구조체·매크로는 두 글자 이상 치면 자동 include 후보와 같은 규칙(엔진 `nameFit`)으로 최대 8개를 끝에 덧붙이고 줄 오른쪽에 자료형 대신 그 갈래의 지시문(`#if defined(_ADDITIONAL_LIGHTS)`)을 적는다. 켜는 키워드는 전처리를 여러 번 해 봐야 알므로 항목을 고를 때(`completionItem/resolve`) 찾아 선언 위치와 함께 보인다. 찾지 못하면 키워드를 적지 않는다 |
| `textDocument/inlayHint` | `#if`와 10줄 이상 떨어지고 뒤에 주석이 없는 `#endif`에 그 `#if` 지시문을, 타입 하나로 펼쳐지는 매크로(`real3`)에 실제 타입을 보인다(`features/inlay-hints.ts`). 종류마다 설정으로 끈다. 키워드 힌트는 확장이 만든다(§4.8) |
| `textDocument/formatting`, `textDocument/rangeFormatting` | 엔진의 포매터([ANALYSIS_AND_INDEX.md](ANALYSIS_AND_INDEX.md))를 열린 문서의 글에 쓴다. 프로젝트가 없어도 된다. 범위는 고른 줄의 편집만 준다. 이어진 빈 줄은 `unityShader.format.maxEmptyLines`(0~2, 기본 1)줄까지 남기고, 이 값은 요청마다 읽는다. 전처리 결과와 Shader Graph의 코드는 언제나 1줄이다. `unityShader.format.enabled`가 켜진 동안만, 언어가 `hlsl`·`shaderlab`인 `file:` 문서에 동적으로 등록한다. 서버의 문서에는 C#과 `.mat`도 있어 정적으로 알리면 VS Code가 C#의 포매터로도 여기기 때문이다. 우클릭 메뉴의 항목은 VS Code가 붙인다. 저장할 때 정리하는 것도 VS Code의 `editor.formatOnSave`에 맡긴다 |
| `textDocument/codeAction` | 엔진 진단이 가진 수정(`fixes`)을 지금 문서의 분석에서 다시 찾아 준다(`quick-fixes.ts`). `HLSL_NOT_INCLUDED`는 진입 헤더를 다시 검증한다. 편집에는 문서 버전을 붙인다. 다른 키워드로 찾은 진단에는 수정이 없다 |
| `textDocument/foldingRange` | ShaderLab CST의 닫힌 블록, 원본 HLSL 토큰의 중괄호 블록(함수, 구조체, 제어문)과 `..._START`~`..._END` 매크로 사이, 조건부 분기, `//#region`·`//region`·`#pragma region` 구간(`kind: region`). 분석 결과를 쓰지 않으므로 꺼진 분기의 코드도 접힌다. 중괄호가 다음 줄에 있으면 이름이 있는 머리 줄에서 접는다. |
| `textDocument/documentColor`, `textDocument/colorPresentation` | `Color` 속성의 기본값(`features/colors.ts`). 분석하지 않고 지금 글에서 찾으므로 컴파일할 Pass가 없어도 된다. 색을 고르면 괄호 안의 수만 소수 셋째 자리까지 고친다. 알파 없이 적은 색은 불투명한 동안 그대로 셋만 적는다. 색 고르기는 1보다 밝은 값을 담지 못하므로 `[HDR]` 속성과 0~1을 벗어난 값에는 붙이지 않는다 |
| `textDocument/prepareRename`, `textDocument/rename` | 지역 이름은 현장 분석과 소스 글자로 확인하고(아래) 최상위 HLSL 이름은 최신 프로젝트 색인으로 파일과 키워드 조합을 확인한다. 가상 편집으로 기존 바인딩을 대조하고, 범위가 불완전하거나 읽기 전용 파일·이름 충돌·입력 변경이 있으면 편집하지 않고 이유를 오류로 알린다. 확인할 조합은 아래. 열린 파일은 문서 버전을 붙이고 닫힌 파일은 반환 직전 원문을 확인한다. 머티리얼 속성은 아래 |
| `callHierarchy/*` | 같은 분석 단위의 바인더가 해석한 호출에서 들어오는 방향과 나가는 방향을 계산한다. 두 방향을 탐색할 때 최초 요청의 문서·Pass를 유지한다. |
| ShaderLab 호버와 진단 | 명령, 태그와 값, 상태 값(`Cull Back`, `Blend SrcAlpha …`), 속성 드로어의 설명과 Unity 매뉴얼 링크, 알 수 없는 명령·열거 값·기본값 모양. 컴파일할 Pass가 없는 문서에도 적용한다. |
| `textDocument/signatureHelp` | 둘러싼 호출의 오버로드, 고른 오버로드와 지금 인자. 오버로드마다 호버와 같은 설명과 선언 위 주석이 붙고, 매크로에는 위치도 붙는다. 이름의 설명은 호버·완성·시그니처가 모두 `features/hover.ts`의 `aboutName`에서 얻고, 엔진은 설명을 찾을 사실(`NameFacts`와 선언한 파일)만 준다. 트리거 문자는 `(`, `,` |
| `textDocument/documentSymbol` | `.shader`의 SubShader·Pass와 파일이 분석되는 모든 단위의 최상위 선언·매크로. 선언은 그 자리를 품은 SubShader나 Pass 아래에 놓여 빵부스러기가 `SubShader 0 › ForwardLit › frag`가 된다. SubShader·Pass의 범위는 블록 전체(엔진 아웃라인 행의 `end`), 선언의 범위는 이름이다 |
| `textDocument/semanticTokens/full` | 엔진 파일 뷰의 토큰([HIGHLIGHTING.md](HIGHLIGHTING.md)). 범례는 엔진 `SEMANTIC_LEGEND` 그대로다. 확장이 수정자 `inactive`·`disabled`를 등록하지 않아서 테마는 이 둘을 모른다 |

- **이름 후보**(`features/name-candidates.ts`): 분석이 설명하지 못한 이름은 프로젝트 색인에서 같은 이름의 선언을 찾는다. Shader Graph가 만든 코드만 include하는 헤더에서는 필요한 `#include`가 헤더 밖에 있고, 어떤 값으로도 켜지지 않는 줄도 있기 때문이다. 이름만 같으므로 호버는 그렇다고 먼저 말하고(확장이 초기화 옵션 `candidatesNote`로 준 문장) 서로 다른 선언을 5개까지 보이며, 정의 이동은 하나를 고르지 않고 모두 준다. 호출이면 함수와 매크로만, 아니면 함수와 키워드를 뺀 나머지만 본다. 지시문의 이름, `.` 뒤의 멤버, 파일이 변수나 매개변수로 선언한 이름은 찾지 않는다(엔진 `unresolvedName`). 색인을 기다리지 않고 마지막 색인으로 답한다. 참조, 이름 바꾸기, 진단, 완성에는 쓰지 않는다.
- 이름 후보의 문장 말고는 호버와 시그니처 도움말에 서버가 쓴 안내 문장이 없다. 코드, 파일 이름, 소스의 주석, 영어로 된 심볼·내장 함수 설명만 있다. 키워드의 상태와 바꾸는 링크처럼 문장이 필요한 것은 확장이 자기 호버로 10개 언어로 덧붙인다(§4.8). 사이트 호버의 안내(이 프로필에서 꺼진 매크로, 펼치지 않는 매크로 본문의 이름, 오버로드 수, 버려진 매크로 인자)는 아직 없다.
- 머티리얼 속성(`indexing/project-properties.ts`): 참조와 이름 변경은 속성과 HLSL 변수를 한 이름으로 다룬다. 그 변수를 선언한 파일을 읽는 모든 셰이더의 Properties와 `[_Name]`이 들어간다. 이름 변경은 그 셰이더들의 다른 Pass가 따로 선언한 같은 이름의 변수도 바꾼다. 변수가 텍스처면 Unity가 이름으로 잇는 `sampler_X`, `_X_ST`, `_X_TexelSize`, `_X_HDR`도 함께 바꾼다(엔진 `tiedNames`). `TRANSFORM_TEX(uv, _X)`처럼 매크로가 `##`로 만드는 이름은 인자를 바꾼 뒤 가상 편집에서 새 이름의 변수에 이어지는지로 확인한다. 다음이면 이름 변경을 하지 않고 이유를 오류로 알린다.
  - 텍스처에 딸린 이름이 따로 속성으로 선언돼 있다(`_X_ST ("Tiling", Vector)`).
  - C# 파일에 `"_Name"` 문자열이 있다(텍스처에 딸린 이름도 본다). 그 셰이더를 쓰는 `.mat`이 값을 저장했다. `.anim`·`.playable`·`.prefab`·`.unity`·`.asset`이 그 속성을 움직이거나 저장했다. 이 파일들은 합쳐 1GB까지 읽고, 넘으면 확인할 수 없다고 알린다.
  - 다른 셰이더가 `UsePass`로 이 셰이더의 Pass를 쓰면서 같은 속성을 가졌다.
  - 속성 이름에서 키워드 이름이 나온다(`[Toggle] _Rim` → `_RIM_ON`). 새 이름의 속성이 이미 있다.
  - HLSL 변수가 없는 속성은 확인할 사용처가 없어 이름을 바꿀 수 없다.
- 키워드(`indexing/keyword-rename.ts`, `features/keyword-rename.ts`): 셰이더 파일의 `#pragma`, `#if`, 드로어에서 시작한다. 이름을 글자로 나눠 쓰는 것이라 키워드 조합을 분석하지 않고, 셰이더가 읽는 파일을 따라 바꾼다.
  - 함께 바뀌는 셰이더: 공유 헤더에 그 이름이 있으면 그 헤더를 읽는 모든 프로그램, `Fallback`·`UsePass`로 이어진 셰이더. 이어지지 않은 셰이더의 같은 이름은 건드리지 않는다.
  - 시작하지 않는 경우: Unity 프로젝트 폴더가 아니다. 디스크에 없는 패키지가 있다. 색인이 준비되지 않았다. 셰이더가 읽는 패키지 파일이 옛 이름이나 새 이름을 쓴다. `CustomEditor`가 패키지의 것이고(상속 포함) 그 패키지가 이름을 문자열로 쓴다. Unity나 URP가 이름으로 켜는 키워드다(`KEYWORD_SECTIONS`, 단축 pragma). 새 이름이 이미 쓰인다. 프로젝트의 `Packages/`에 들어 있는 패키지는 고칠 수 있으므로 사용자 코드로 본다.
  - 속성 이름에서 나온 키워드: `[Toggle] _Rim`은 `[Toggle(_NEW)] _Rim`으로 적는다. `[KeywordEnum]`은 목록의 항목을 바꾸고, 속성 이름에서 온 앞부분은 바꾸지 못한다.
  - 편집은 묶음(`KeywordEditGroup`)으로 나눠 LSP의 변경 주석으로 보낸다. 셰이더 코드, 이 셰이더로 확인한 C# 문자열, `.shadervariants`는 선택된 채로, 셰이더를 모르는 C# 문자열, `.mat`, 씬·프리팹·`.asset` 안의 머티리얼은 선택하지 않은 채로 미리보기에 나온다. 디스크의 머티리얼이 바뀌면 Unity가 저장하지 않은 변경을 버리므로(2026-12-25 실측) 먼저 저장하라고 적는다.
  - 찾지 못한 include, 코드를 모두 찾지 못한 인스펙터, 바뀐 헤더를 쓰는 Shader Graph, 읽기 전용이라 남긴 파일은 경고 알림으로 알린다. 변경 주석을 모르는 클라이언트에는 선택된 묶음만 보내고 나머지 파일 이름을 알린다.
- 지역 변수와 매개변수의 이름 변경(엔진 `rename.ts`, `local-uses.ts`)은 `Assets/`와 프로젝트가 가진 패키지에서 된다. 분석하지 않은 코드의 이름은 같은 변수라고 보일 수 있을 때만 함께 바꾸고, 아니면 줄 번호와 함께 거절한다.
  - 꺼진 `#if` 안과 매크로가 버린 인자: 선언한 블록 안에 있고, 선언이나 호출이 아니어야 한다. `.` 뒤의 이름은 멤버라서 그대로 둔다.
  - 선언이 `#if`의 한 갈래에 있으면 다른 갈래의 같은 자리 선언도 같은 변수로 본다. 함수 머리가 갈래마다 따로 있으면 매개변수를 바꾸지 않는다.
  - 매크로 인자로 쓴 이름은 바꾼다. 읽을 수 있는 파일에 있는 그 매크로의 정의 중 하나라도 인자를 `#`, `##`, `.` 뒤에 쓰거나 본문에 그 이름을 직접 적었으면 거절한다.
- 이름을 바꿀 수 없는 자리에서는 이유를 오류로 알린다. HLSL의 이름, 구조체 멤버, 매크로, 편집할 수 없는 파일의 선언, 지금 컴파일되지 않는 줄, 색인이 없거나 아직 준비되지 않은 경우다.
- 최상위 HLSL 이름의 이름 변경(`indexing/project-rename.ts`, `reference-profiles.ts`)은 결과를 바꿀 수 있는 조합만 확인한다.
  - 그 이름이나 `##`로 그 이름을 만들 수 있는 매크로를 쓰는 줄의 조건에 든 키워드만 조합한다.
  - 오버로드가 둘 이상이면 호출이 고르는 오버로드를 바꿀 수 있는 조건도 더한다. 오버로드의 매개변수와 호출 인자의 타입을 정하는 이름들이다(엔진 `overloadDependencies`).
  - 그 조건에 `SHADER_STAGE_*`가 있으면 편집하지 않는다. 한 단계만 분석하기 때문이다. 이와 관계없는 패키지 코드의 단계 조건은 막지 않는다.
  - 조합이 분석 한도(`MAX_SEARCH_ANALYSES`)를 넘거나, 한 파일이 셰이더나 키워드에 따라 다른 선언을 쓰면 그 파일 이름을 이유에 적는다.
- 미포함 심볼 완성과 `HLSL_NOT_INCLUDED`는 같은 작업 스레드 검증을 쓴다. 색인에서 선언·진입 헤더를 찾고 최신 버퍼에 include를 가상 적용한다. 대상 바인딩, 기존 전처리 토큰·바인딩과 새 진단을 확인한 경우에만 edit를 반환한다. 모르던 타입이 정해지는 것은 바뀐 것으로 보지 않는다(`Light l = GetMainLight();`의 `l`). 모르는 타입에도 같은 방법으로 권한다. 이름이 풀린다고 맞는 헤더는 아니다. Properties에 있는 이름, 패키지의 `ShaderLibrary/` 밖에만 있는 변수(Terrain의 `_MainTex`), HLSL에서 달리 쓰는 이름(`fixed4`)에는 고칠 수 없는 파일의 헤더를 권하지 않는다. 프로젝트의 헤더는 권한다. 공용 헤더에 선언을 모아 두는 프로젝트가 있다.
- `HLSL_HEADER_NEEDS`의 수정은 그 `#include` 줄 바로 앞에 헤더를 넣는다. 모자란 것이 매크로일 수 있어 헤더의 토큰은 달라지는 것이 맞다. 그래서 그 이름이 풀리고 새 문제가 없는지만 본다.
- 헤더의 순서(`include-plans.ts`): `ShaderLibrary/`의 헤더나 다른 패키지의 셰이더가 include하는 헤더(Core의 `Blit.hlsl`) 중 패키지의 셰이더 둘 이상이 직접 들어가는 것, 이름을 선언한 `ShaderLibrary/` 헤더, 셰이더 하나만 들어가는 것, 그 밖의 헤더 순이다. 같은 등급에서는 그 패키지의 Pass 절반 이상이 들어가는 바탕 헤더(URP의 `Core.hlsl`), 이름을 선언한 헤더, 읽는 Pass가 많은 헤더 순이다. 바탕 헤더는 어차피 있다. 선언한 헤더를 Pass 수보다 먼저 보는 것은, `GBufferOutput.hlsl`을 읽는 Pass가 `PackNormalsTexture.hlsl`보다 많아도 노멀을 쓰려고 읽는 것이 아니기 때문이다. 가장 앞선 등급이 모두 거절되면 낮은 등급은 시험하지 않고 권하지 않는다. 폐기된 헤더와 다른 셰이더의 `UnityPerMaterial`이 있는 헤더는 뺀다. 2026-12-30에 URP 이름 40개로 재어 39개가 관례의 헤더였다. 현재 단위에 이미 포함된 헤더의 비활성 선언은 자동 include 대상에서 제외한다.

### 4.3 분석 상태 보기

- "Unity Shader: 분석 상태 보기"(`unityShader.showAnalysisState`)는 `hlsl`·`shaderlab` 편집기에서 명령 팔레트에 나온다. 활성 파일의 `unityShader/debugDump`를 받아 제목 없는 편집기에 연다. 버그 보고에 붙이는 용도다.
- 내용은 로그처럼 영어로 쓴다(`debug-dump.ts`):
  - 문서 URI, Node 버전과 OS
  - 프로젝트 루트, 에디터 버전과 폴더, 패키지(이름, 버전, source, 읽기 전용, 폴더), 렌더링 환경(출처, 품질 레벨, 파이프라인 에셋, 읽지 못한 파일, 플랫폼과 출처)
  - 파일 ID, 호스트(셰이더, SubShader, Pass), 키워드(플랫폼 토큰 포함)
  - 주입 매크로와 값(엔진 `unitFiles`의 `injected`)
  - 읽은 파일과 디스크 경로, 찾지 못한 include
  - 아웃라인, 진단
- 프로젝트 밖 파일이면 그렇다고 적고, 찾은 프로젝트 루트를 적는다.

**전처리 결과**(`preprocessed.ts`): "전처리 결과 보기"(`unityShader.openPreprocessed`, 명령 팔레트, 편집기 제목 단추, 셰이더 뷰 머리의 단추)는 커서의 줄을 컴파일하는 Pass의 전처리 결과를 옆에 읽기 전용 문서(`unity-shader-preprocessed:`)로 연다. "이 줄의 전처리 결과로 이동"(`unityShader.goToPreprocessedLine`)은 그 줄의 결과가 있을 때만 열고, 없으면 이유를 알린다. 두 명령 모두 `unityShader/preprocessed`로 묻고, 답에는 글과 줄마다의 원문 자리가 있다.

- 앞의 두 줄에 셰이더와 Pass, 플랫폼과 켜진 키워드를 적는다.
- 기본으로 포맷해서 보인다. `unityShader.format.generatedCode`를 끄면 원문의 줄과 들여쓰기 그대로다. 같은 설정이 Shader Graph의 코드(§3.7)에도 쓰인다.
- 문서는 바뀌지 않는다. 결과가 이미 연 문서와 같으면 그 문서를 보이고, 다르면 새로 연다. 그래서 두 Pass나 두 키워드의 결과를 비교할 수 있다.
- 결과 문서에서 F12를 누르면 그 줄이 나온 원문으로 간다. 디스크에 없는 파일(Unity가 넣는 줄)에서 나온 줄은 갈 곳이 없다.
- "전처리 결과를 Unity와 비교"(`unityShader.comparePreprocessed`)는 Unity 패키지가 있을 때 같은 Pass를 Unity에도 전처리하게 해(§6.7 `preprocess`) 비교 편집기로 연다. Unity는 줄과 공백을 다시 쓰므로 양쪽 모두 토큰에서 한 문장에 한 줄로 새로 적는다(`features/preprocessed-comparison.ts`). 꺼진 키워드의 `static const int` 줄은 순서에 뜻이 없어 정렬하고, 남은 `#pragma`와 `dynamic_branch` 키워드의 선언은 뺀다. 확장은 Pass를 프래그먼트 스테이지로 읽으므로 그 스테이지를 비교한다. Unity가 글을 주지 않는 플랫폼(Vulkan, OpenGL, WebGPU)에서는 그렇게 알린다.
- 결과는 창이 떠 있는 동안만 있다. 닫은 문서는 최근 10개까지 남긴다. 다시 연 창의 탭에는 셰이더에서 다시 열라는 안내가 보인다.

### 4.4 진단과 비활성 코드

코드는 서버의 `document-views.ts`(언제, 어느 문서)와 `document-diagnostics.ts`(어떤 진단), `features/file-view.ts`(무엇을), 확장의 `inactive-code.ts`(그리기)에 있다.

- 보내는 때: 문서가 열리거나 바뀌거나 닫힐 때, 셰이더 소스가 디스크에서 바뀔 때, 프로젝트를 다시 읽을 때(§2.5), 최신 프로젝트 색인이 승인될 때.
  - 마지막 변경 뒤 300ms를 기다렸다가, 닿는 문서를 하나씩 분석해 보낸다. 분석 하나가 1초쯤 걸릴 수 있고(URP의 Lit.shader), 입력은 글자마다 파일을 바꾸기 때문이다.
  - 분석하는 사이 다시 바뀐 문서는 보내지 않고 다음 차례에 보낸다.
  - 열린 문서를 저장해 생긴 디스크 변경은 무시한다. 그 문서는 버퍼로 분석한다.
- 닿는 문서(`ProjectAnalyses.reachedBy`). 문서마다 마지막 분석이 읽은 파일을 기억해 고른다.
  - 바뀐 문서 자신과, 마지막 분석이 그 파일을 읽은 열린 문서
  - `.shader`·`.compute`·`.raytrace`·`.urtshader`면 열리거나 닫히거나 디스크에서 생기거나 지워질 때는 해당 프로젝트의 열린 헤더, 편집할 때는 그 파일을 읽은 헤더와 호스트 없는 헤더. 새 색인이 승인되면 해당 프로젝트의 열린 헤더를 다시 분석한다(§4.1).
  - 새 분석이 전에 읽지 않던 열린 문서를 읽으면 그 문서. 다른 셰이더에서 분석되던 헤더를 이 셰이더가 새로 include하면 그 Pass가 호스트가 될 수 있다. 같은 차례에 분석한다(`ProjectAnalyses.documentView`의 `reaches`)
  - 마지막 분석이 include를 찾으며 확인한 후보 경로가 바뀌면 그 문서. 찾지 못한 헤더가 생긴 경우와 내장 헤더보다 먼저 찾는 상대 경로에 파일이 생긴 경우를 모두 포함한다. 후보 경로는 실제로 읽은 파일과 구별해 호스트 선정과 분석 상태 표시에서 제외한다.
  - 프로젝트를 다시 읽으면 모든 열린 문서
- 편집하지 않은 문서에 보낸 것이 있으면 `workspace/semanticTokens/refresh`를 보낸다(클라이언트가 지원할 때). 편집한 문서의 토큰은 편집기가 스스로 다시 묻는다.
- 진단(`textDocument/publishDiagnostics`, 문서 버전과 함께)
  - 엔진 파일 뷰의 진단이다. 토큰, 비활성 코드와 같은 분석·버전·프로필에서 나온다.
  - 심각도 error·warning·info는 Error·Warning·Information, `code`는 엔진의 코드(`HLSL_UNKNOWN_TYPE` 등), `source`는 `unity-shader`다. 관련 위치는 `file://` URI로 바꾸고, 디스크에 없는 파일은 뺀다.
  - `HLSL_UNRESOLVED`와 `HLSL_HEADER_NEEDS`의 warning은 심각도가 문서의 `unityShader.diagnostics.unresolved` 설정을 따르고, `off`면 보내지 않는다. 서버는 뷰를 만들 때마다 문서 URI로 설정을 묻는다(`workspace/configuration`). 바뀌면 프로젝트를 다시 읽으므로(§2.5) 모든 뷰를 다시 보낸다.
  - 호스트를 찾지 못해 단독으로 분석한 헤더(`.hlsl`·`.hlsli`·`.hlslinc`·`.cginc`)에서는 HLSL의 진단(`HLSL_*`)을 Warning보다 높이지 않는다. 셰이더가 헤더 앞에 선언하는 타입, 매크로, 오버로드를 모르므로 오류라고 할 수 없다. 설정이 `information`, `hint`나 `off`면 그대로 따른다. Pass를 고르거나(가정 포함) 셰이더가 include하면 원래 심각도다. 사이드바가 이유와 Pass를 고르는 단추를 보인다(§4.7).
  - 확장은 `unityShader.diagnostics.enabled`가 꺼져 있으면 받은 진단을 그리지 않는다(`Problems`). 사이드바의 스위치와 명령 "오류와 경고 표시 켜기/끄기"(`unityShader.toggleProblems`)는 설정을 바꾸지 않고 이 창에서만 켜고 끈다. 창을 다시 불러오거나 설정을 바꾸면 설정값으로 돌아간다. 서버는 계속 분석해 보내고 확장이 마지막 것을 들고 있으므로 다시 켜면 바로 보인다. Unity 컴파일러의 오류(§6.3)와 C#·머티리얼 파일의 진단도 함께 숨긴다.
  - 엔진은 진단과 빠른 수정의 글을 키와 인자로 준다(`text/message.ts`의 `Message`). 보이는 쪽이 `formatMessage`로 글을 만든다. 서버는 초기화 때 받은 편집기 언어(`InitializeParams.locale`)로 표를 고른다(`messages/`): 한국어, 중국어(간체), 그 밖에는 엔진의 영어다. 사이트는 영어 표를 쓴다. 코드·심각도·범위·수정 내용은 언어와 관계없이 같다. 새 문구는 `MESSAGES`와 두 표에 함께 넣는다. 빠진 키는 타입 검사가, 인자는 시험(`messages.test.ts`)이 찾는다.
  - Unity가 관리하는 파일은 진단이 없다(§3.4). 닫힌 문서에는 빈 진단을 보낸다.
- 비활성 코드
  - 클라이언트가 초기화 때 `capabilities.experimental.unityShaderFileView`를 알리면 `unityShader/fileView`로 보낸다. VS Code 확장은 알린다.
  - 알리지 않는 클라이언트(Neovim, Zed 등)에는 Hint 심각도에 `Unnecessary` 태그를 단 진단(코드 `INACTIVE_CODE`)으로 보낸다. 편집기가 흐리게 그린다. 메시지는 영어 한 문장이다.
  - 꺼진 매크로 이름: 지시문이 검사하는데 지금 키워드로 정의되지 않은 매크로 이름(`#if defined(_NORMALMAP)`, 시맨틱 토큰 수정자 `disabled`)도 알림에 담는다. 단위 어디에도 선언이 없는 이름도 같다. 건너뛴 줄 위의 이름(꺼진 갈래 뒤의 `#elif`)은 줄과 함께 흐려지므로 뺀다. 알리지 않는 클라이언트는 토큰 수정자로만 받는다.
- 확장의 그리기(`InactiveCode`)
  - 알림의 버전이 문서 버전과 같을 때만 그린다. 다르면 다음 알림을 기다리고, 그동안 편집기가 편집에 맞춰 옮겨 둔 데코레이션이 남는다.
  - 다시 보이는 편집기에는 마지막 알림으로 다시 그린다.
  - `unityShader.inactiveCode.enabled`를 끄면 그리지 않는다. 사이드바 머리의 스위치(§4.7)와 명령 "비활성 코드 흐리게 표시 켜기/끄기"(`unityShader.toggleInactiveCode`)가 바꾸며, 작업 공간에 값이 있으면 작업 공간, 없으면 사용자 설정에 쓴다. 분석, 키워드 힌트(§4.8)와 호버는 그대로다.
  - 모양은 `unityShader.inactiveCode.opacity`(0~1, 기본 0.5)의 투명도다. `unityShader.inactiveCode.background`를 켜면 투명도 대신 테마 색 `unityShader.inactiveCodeBackground`의 배경이다. 갈래는 줄 전체, 버려진 인자와 꺼진 매크로 이름은 그 글자만 칠한다. 설정이 바뀌면 다시 그린다.
  - 진단이 아니라 데코레이션이라서 Problems 패널에 나오지 않고, 모양을 따로 정할 수 있다. 꺼진 매크로 이름도 토큰 색 대신 같은 데코레이션이라서 테마와 관계없이 같은 설정을 따른다(사이트는 매크로 색을 흐린 색으로 칠한다, HIGHLIGHTING.md).
- 저장소의 URP·Core 패키지를 편집할 수 있는 local 패키지로 두고 `Lit.shader`와 `Lighting.hlsl`을 열면 error 진단이 없다(단위 시험).

### 4.5 문법과 타이핑

이름의 색은 시맨틱 토큰이 정한다. TextMate 문법은 서버가 답하기 전의 첫 화면과, 시맨틱 토큰이 없는 곳(주석, 문자열, 숫자, 지시문, attribute, semantic, ShaderLab)을 칠한다.

- 확장은 VS Code 내장 문법과 같은 이름 `source.hlsl`·`source.shaderlab`으로 문법을 낸다. 그래서 내장 문법 대신 쓰이고, 호버의 ` ```hlsl ` 코드 블록도 이 문법으로 칠해진다. 언어 ID는 내장 `hlsl`·`shaderlab` 그대로다.
- `scripts/build.mjs`가 빌드 때 `scripts/textmate-grammars.ts`로 `dist/syntaxes/`의 두 JSON을 쓴다. 목록은 사이트의 Monarch 문법과 같은 곳에서 온다.
  - 엔진의 언어 카탈로그(`data/unity-language-catalog.json`): HLSL 키워드·한정자·타입·attribute, `#pragma` 이름, semantic, ShaderLab 명령·속성 attribute
  - `text/highlight-lexicon.ts`: 렌더 상태 명령, Stencil 명령, 선언 키워드, 타입 패턴, Unity 매크로 이름
  - intrinsic 이름(`types/builtins.ts`), ShaderLab 속성 타입(`shaderlab-parser.ts` `PROPERTY_TYPES`)
- 호버의 코드 블록에는 시맨틱 토큰이 없다. 그래서 HLSL 문법은 선언 모양으로 구조체 같은 사용자 타입과 선언한 이름도 칠한다.
- HLSL: `#pragma vertex`처럼 Unity pragma 이름까지 지시문으로 칠한다. semantic은 `:` 뒤에서 대소문자와 끝 번호(`TEXCOORD3`)를 가리지 않는다. 파이프라인이 정하는 시스템 시맨틱(`SV_`)은 상수의 스코프(`variable.other.constant`)라서 테마가 다른 시맨틱과 조금 다른 색으로 칠한다. attribute는 `[`로 시작하는 자리에서만 칠한다.
- ShaderLab: 렌더 상태 명령 뒤의 값은 그 줄 끝(또는 `{`, `}`, `Stencil` 앞)까지, `Stencil { ... }` 안은 스텐실 명령과 값으로 칠한다. 속성 선언(`_BaseMap ("Albedo", 2D)`)의 이름과 타입, `[HDR]` 같은 속성 attribute와 그 괄호 안의 인자(머리글, 키워드, `[Enum(...)]`의 네임스페이스·타입·항목), 값 자리의 `[_Cull]`도 칠한다. `HLSLPROGRAM`…`ENDHLSL`, `CGPROGRAM`…`ENDCG`과 두 `INCLUDE` 블록 안은 `meta.embedded.block.hlsl`이고 `hlsl` 언어(`embeddedLanguages`)라서, 그 안에서는 HLSL의 주석 토글과 괄호 규칙을 쓴다.
- 스코프는 테마가 이미 아는 이름이다(`keyword.control.directive`, `support.type`, `entity.other.attribute-name`, `support.variable`, `constant.language` 등).
- 언어 설정은 내장 것을 쓴다. 괄호 자동 닫기, `{}` 사이 Enter 들여쓰기, `//`·`/* */` 주석 토글이 이미 있다. 그래서 확장은 `language-configuration.json`을 더하지 않는다.
- 시맨틱 토큰 수정자 `inactive`, `disabled`는 `semanticTokenModifiers`에 설명과 함께 등록한다. `editor.semanticTokenColorCustomizations`에서 `*.disabled` 같은 규칙으로 고를 수 있다. 둘 다 흐림 데코레이션(§4.4)이 그리므로 TextMate 스코프에 잇지 않는다(`semanticTokenScopes` 없음).

### 4.6 상태 항목

코드는 서버의 `features/shader-context.ts`와 `ProjectAnalyses`, 확장의 `shader-context.ts`(문맥 모델)와 `status-items.ts`에 있다. 활성 편집기의 셰이더 파일에 따라 항목을 표시한다.

- 문맥 항목(상태 표시줄 오른쪽): `Pass · 미리보기 수 · 커서 프로필`(예: `ForwardLit · 미리보기 2`). 미리보기와 커서 프로필은 있을 때만 붙는다.
  - `.shader`는 커서가 있는 줄의 Pass다. 프로그램 밖 줄(공유 코드, Properties)은 공유 코드가 보이는 Pass(엔진 `passAt`, 기본은 Forward Pass)다. 헤더는 호스트의 파일 이름과 Pass다(예: `ToonLit.shader › ForwardLit`, §4.1). 호스트가 없으면 "호스트 셰이더 없음"이다.
  - Pass가 없는 셰이더는 파일 이름을 쓴다.
  - 도움말(일반 글)에 값마다 어디서 왔는지 적는다. 이 파일이나 이 파일을 include하는 셰이더, 커서의 Pass, 플랫폼을 정한 곳, 에디터가 쓰는 품질 레벨과 파이프라인 에셋 또는 템플릿을 쓴 까닭, 머티리얼과 그 출처를 보여 준다.
  - 누르면 사이드바의 셰이더 뷰로 간다(§4.7).
- 프로젝트 항목(언어 상태 항목, 언어 이름 옆 `{}`): `Unity 6000.7.0f1 · URP 17.7.0`. 세부 글은 프로젝트 폴더 이름이다.
  - 경고가 있으면 심각도가 Warning이 되고 세부 글이 경고다: 설정 파일이 텍스트가 아님(Force Text로 바꾸라는 안내), 설정이 가리키는 에셋이 없음, 그 버전의 에디터를 못 찾음(`unityShader.editorPath` 안내). VS Code가 `{}`에 경고 표시를 띄우고, 사용자는 항목을 상태 표시줄에 고정할 수 있다.
  - 열려 있지 않은 Unity 프로젝트의 파일이면 그 프로젝트의 이름과 새 창에서 여는 동작을 보인다(§4.11). 다른 확장에 맡긴 파일(§2.7)이면 그렇다고 적고 설정을 여는 동작을 둔다.
- 색인 항목(상태 표시줄 오른쪽)은 활성 셰이더의 프로젝트를 따른다. 누르면 대시보드의 홈으로 간다(§4.11). 빈 편집기나 C# 파일에서는 작업 공간을 요약한다. `index-status.ts`는 한 프로젝트면 색인·복구 중 처리한 소스 수와 전체 수를, 여럿이면 진행 중인 프로젝트 수와 전체 프로젝트 수를 표시한다. 도움말에 경로별 상태와 수를 남긴다. 실패와 준비를 구별하고 색인이 꺼지거나 제거된 프로젝트는 빼며 서버가 멈추면 표시를 지운다.
- 검색 결과가 일부 범위만 확인했으면 상태 표시줄에 현재 셰이더 단위만 확인했는지, 후보 단위 또는 프로젝트를 몇 개 확인했는지 표시한다.
- 다시 묻는 때: 활성 편집기가 바뀔 때, `.shader`에서 커서가 다른 줄로 갈 때, 활성 문서의 `unityShader/fileView`가 올 때. 답이 오기 전에 셰이더가 아닌 탭으로 옮겨 가도 그 답은 마지막 셰이더로 남아, 그래프와 사이드바가 그 파일을 따라간다. 마지막 알림은 분석마다 오므로 호스트, 프로젝트, 설정이 바뀐 것을 따라간다. 늦게 온 앞 요청의 답은 버린다.
- `unityShader/fileView` 알림은 확장이 한 곳에서 받아 `FileViews`(`file-views.ts`, 문서마다 마지막 뷰)와 문맥 모델에 넘긴다. 비활성 코드와 §4.8의 표시는 `FileViews`에서 지금 본문 버전의 뷰만 읽는다. 상태 항목과 사이드바는 모델이 바뀔 때 다시 그린다. 클라이언트는 메시지마다 처리기를 하나만 둔다.

### 4.7 사이드바와 미리보기 명령

활동 표시줄의 "Unity Shader"에 뷰가 넷 있다. 트리 뷰 "대시보드"와 "파일"(`files-view.ts`), 웹뷰 "셰이더"(`shader-panel.ts`), 접힌 채 시작하는 트리 뷰 "include 계층"(`includes-view.ts`, §4.12)이다. 맨 위의 트리 뷰 "대시보드"(`dashboard-view.ts`)는 펼친 채 시작하고, 대시보드(§4.11)와 그 그래프·심볼·설정 페이지, 새 셰이더를 여는 줄이 있다. VS Code는 펼친 뷰의 본문을 120픽셀 이상으로 잡는데, 다섯 줄이 그 높이를 채운다. 컨테이너의 제목 줄에 단추를 두는 메뉴(`viewContainer/title`)는 제안 단계의 API라서 공개하는 확장이 쓸 수 없다. 셰이더 뷰의 제목 줄에도 대시보드를 여는 단추가 있다. 셰이더 뷰의 HTML과 스타일, 페이지 스크립트는 `shader-panel-html.ts`에, 그중 렌더링 환경 탭의 HTML은 `environment-html.ts`에, 대시보드와 함께 쓰는 컨트롤은 `controls.ts`에, 문제 수와 "다른 문제" 줄은 `shader-status.ts`에 있다. 색은 모두 테마 변수다.

- **셰이더 뷰의 자리**: 왼쪽(`unityShader.shader`)과 보조 사이드바(`unityShader.shaderSide`, 컨테이너 `unityShaderSide`)에 하나씩 있고 한쪽만 보인다. VS Code에는 뷰 하나를 저절로 옮기는 기능이 없어서 둘로 두었다.
  - 어디에 보일지는 코드가 아니라 매니페스트의 `when`이 정한다. 보조 사이드바에 보이는 탭(`activeAuxiliary`)이 우리 것이면 왼쪽을 숨긴다. 보조 사이드바를 닫거나 다른 탭으로 바꾸면 왼쪽으로 돌아온다. 보조 사이드바가 열린 것만으로 왼쪽을 숨기지 않는 까닭은, 그곳에 채팅을 띄운 사람에게 패널이 어디에도 없게 되기 때문이다.
  - 설정 `unityShader.shaderPanel.secondarySideBar`를 끄면 보조 사이드바의 탭이 없어지고 늘 왼쪽에 있다.
  - 두 뷰를 `ShaderPanel` 하나가 그린다(`form-view.ts`). 고른 탭과 키워드 필터는 작업 공간 저장소에 두어 자리가 바뀌어도 이어진다.
  - `when`으로 숨긴 뷰의 `focus` 명령은 아무 일도 하지 않는다. 그래서 상태 표시줄과 대시보드는 보이는 쪽을 여는 `unityShader.showShaderPanel`을 쓴다.
  - 사용자가 VS Code의 뷰 옮기기로 왼쪽 뷰를 옮겨 두었으면 그 자리에 남고, 보조 사이드바에 우리 탭이 보이는 동안만 숨는다.
- 문맥 모델(`shader-context.ts`)이 활성 셰이더의 `unityShader/context`, 프로젝트 목록, 색인 상태를 한 번씩만 받아 들고 상태 항목과 뷰가 그것을 그린다. 셰이더가 아닌 파일로 옮기면 마지막 셰이더를 남기되 값을 바꾸는 컨트롤을 끈다(잠금). 서버가 멈추면 모두 비운다.
- **파일**: 색인이 읽는 셰이더 파일과 Shader Graph, 그것이 든 폴더만 보인다. 그래프를 누르면 Unity가 만든 코드(§3.7)를 연다. VS Code의 탐색기에서 여는 것은 그대로 JSON이다. Unity가 임포트하지 않는 `Samples~`의 그래프와 서브그래프는 뺀다. 프로젝트가 여럿이면 프로젝트가 최상위다.
  - 최상위는 `Assets`, `Packages`(embedded와 local), `PackageCache`(Unity가 관리하는 패키지, 읽기 전용), `CGIncludes`(에디터 내장 헤더, 읽기 전용)이고, 셰이더 파일이 없는 것은 뺀다. 패키지 이름 옆에 `package.json`의 버전을 적고, 프로젝트 밖의 local 패키지와 에디터의 사본을 읽는 패키지는 그렇다고 적는다. lock에 없는 PackageCache 폴더는 나오지 않는다.
  - 서버의 `project/shader-files.ts`가 색인과 같은 함수(`ProjectFiles.sourceFileIds`)로 폴더를 읽는다. 색인 중이거나 색인을 꺼도 나온다. 읽지 못한 폴더는 트리에 경고로 남는다. 파일 약 920개와 CGIncludes 58개인 프로젝트에서 0.13초 걸렸다(2026-12-22, Windows에서 되풀이해 잰 값).
  - 뷰가 보일 때만 묻는다. 다시 묻는 때는 뷰가 다시 보일 때, 서버의 `unityShader/shaderFilesChanged`가 올 때다. 폴더의 이름을 바꾸거나 지워도 이 알림이 온다(§2.5). 답이 전과 같으면 다시 그리지 않고, 항목 ID가 경로라서 펼침과 선택이 남는다.
  - 파일 아이콘은 종류마다 다르다(`file-icons.ts`, `media/file-*.svg`). 모양은 사이트의 파일 트리와 같은 Lucide 아이콘이고, 색은 밝은 테마와 어두운 테마에서 모두 읽히게 한 벌로 정했다. 파일 아이콘 테마는 대부분 셰이더 종류를 나누지 않아서 따르지 않는다. include 계층 뷰(§4.12)도 같은 아이콘을 쓴다.
  - 편집 중인 파일을 트리에서 선택하되 포커스는 가져오지 않는다. VS Code의 `explorer.autoReveal`이 `true`가 아니면 하지 않는다.
  - 제목 줄의 단추와 명령 "셰이더 파일 찾기"(`unityShader.findFile`, `find-file.ts`)는 트리의 모든 파일을 이름이나 경로로 찾는 목록을 연다. 거르기와 순서는 VS Code의 것이다. 경로는 `#include`에 적는 꼴(`Packages/<이름>/...`)이고 에디터 헤더는 `CGIncludes/...`다. VS Code의 "파일로 이동"은 작업 공간 밖과 제외한 폴더의 파일을 빼서 따로 둔다. 뷰가 숨어 있으면 트리가 갱신되지 않으므로, 목록을 열 때마다 서버에 다시 묻는다. 트리 뷰 안에는 입력칸을 둘 수 없다. 그 왼쪽 단추는 "심볼 찾기"(`unityShader.findSymbol`)다.
  - 오른쪽 메뉴에는 이미 있는 파일을 바꾸는 동작이 없다. 이름 바꾸기, 삭제, 옮기기는 `.meta`와 `#include`까지 맞춰야 하고, 폴더에는 이 뷰에 보이지 않는 파일도 있어서다.
    - 파일과 그래프: 옆에서 열기. 파일만: include 그래프에서 보기(§4.12), 비교할 파일로 선택, 선택한 파일과 비교, include 경로 복사(CGIncludes의 파일은 이름만). 비교는 VS Code의 명령을 써서 탐색기에서 고른 파일과도 된다.
    - 폴더: 이 폴더에서 찾기, 새 셰이더(§4.14). 새 셰이더는 `Assets`와 프로젝트 안의 쓸 수 있는 패키지에만 나온다. 찾기는 전체 경로로 범위를 잡아서 작업 공간 밖이나 git이 무시하는 `Library` 안도 찾는다.
    - 모두: 시스템 파일 관리자에서 보기, 경로 복사. 작업 공간 안의 것만: VS Code 탐색기에서 보기, 상대 경로 복사.
    - 매니페스트의 `when`은 항목의 `contextValue`로 고른다. 종류(`file`, `graph`, `folder`) 뒤에 `workspace`(작업 공간 안)와 `add`(새 셰이더를 만들 수 있음)가 붙는다.
  - 프로젝트 밖의 폴더(§2.6)는 이름만 보이고 파일을 나열하지 않는다. 빈 창에서는 폴더 열기를 안내한다.
  - 처음 열 때의 높이는 매니페스트의 `initialSize`로 정한다(대시보드 1, 파일 20, include 계층 3, 셰이더 27). 대시보드의 몫이 작아야 셰이더 뷰를 다른 사이드바로 옮긴 뒤에도 남는 높이가 파일로 간다. 한 뷰라도 값을 빼면 비율이 달라져서(VS Code 1.91에서 잼) 모든 뷰에 적는다.
- **머리**: 파일, 지금 Pass의 문제 수, "다른 문제" 줄(§4.9), Pass 고르기 단추, 비활성 코드를 흐리게 표시하는 스위치와 오류·경고를 표시하는 스위치(§4.4), "전처리 결과 보기" 단추(§4.3), 탭 셋이 있고 스크롤해도 남는다. 문제 수는 편집한 버전의 분석이 끝난 뒤에만 말하고 그 전에는 "확인 중"이다. 숨긴 동안에는 숨겼다고 말하고, 누르면 다시 보인다. 색인이 끝났는데 호스트가 없는 헤더에는 이름을 확인할 수 없다는 안내와 Pass를 고르는 단추를 둔다. 단추는 헤더면 Pass 앞에 셰이더 파일 이름을 붙이고, 도움말에 어떻게 정했는지(커서, 고름, 가정, 직전에 보던 셰이더, 자동) 적는다. Pass 목록의 마지막 항목은 다른 셰이더의 Pass를 가정하는 것으로, 셰이더와 Pass를 차례로 고른다. 탭 이름 아래에 켜진 키워드 수, 품질 레벨, 머티리얼이 보인다.
- **키워드 탭**: 값을 주로 정하는 쪽(렌더링 환경, 머티리얼, 오브젝트와 장면)으로 묶는다. 키워드가 하나인 그룹은 스위치, 여럿이면 목록이다. 목록의 값은 공통 앞부분을 뺀 이름이다. "꺼짐"은 `_`가 있는 그룹에만 있다. 바꾼 줄에는 원래 값과 되돌리기가 있다. 이름을 누르면 선언으로 가고, 도움말에 `#pragma`와 값의 출처가 있다. 렌더링 환경이 정한 줄에는 켠 설정("켜짐 · Soft Shadows")이나, 하나만 바꾸면 켜지는 설정("꺼짐 · 켜려면 Rendering Path: Forward+")이 있다. 두 개까지 적고 나머지는 수로 줄이며, 도움말에 모두 있다. 엔진 `profile/environment-reasons.ts`가 설정을 하나씩 바꿔 규칙을 다시 돌려 찾는다. 지금 보는 Pass의 종류로 계산한다. 둘 이상을 바꿔야 켜지면 말하지 않는다. 이 Pass가 선언하지 않는 미리보기 키워드는 따로 모은다.
- **이 파일의 조건**: 키워드 탭의 맨 위에 파일의 조건이 검사하는 이름(§3.5)을 보인다. 셰이더에 연결되지 않은 헤더에도 있다. 켜고 끄는 이름은 스위치, 비교하는 이름은 "정의 안 함"과 값, "직접 입력"이 있는 목록이다. 정의하는 Pass가 있으면 이름 아래에 링크가 있고, 누르면 그 Pass로 본다. 코드가 정의한 이름은 접힌 목록에 값과 함께 모으고, 누르면 `#define`으로 간다.
- **고급**: 모든 키워드를 이름으로 보인다. 홀로 선언된 키워드는 자동·켜짐·꺼짐을 고르고, 한 그룹의 키워드는 한 묶음에서 자동·꺼짐·키워드 가운데 하나만 고른다. 묶음은 Pass가 선언한 그룹이다. 선언하지 않은 키워드는 Unity 셰이더가 함께 선언하는 것끼리 묶고(`KEYWORD_CHOICES`, `pnpm check:keywords`가 패키지와 비교), Pass가 그 가운데 일부만 선언했으면 나머지도 같은 묶음에 둔다. 셰이더 고유 키워드 다음에 Unity의 키워드(`unityShader/keywordCatalog`)를 사이트의 고급 설정과 같은 구역으로 보이고, Pass가 선언하지 않은 것은 그렇다고 적는다. 고급 여부는 작업 공간 저장소에 남는다.
- **렌더링 환경 탭**: 위에서부터 플랫폼, 품질 레벨, 설정이다. 값은 서버가 준다(`unityShader/environment`, 서버의 `project/environment-form.ts`). 항목 표는 사이트와 같은 `profile/environment-fields.ts`다.
  - 품질 레벨은 머티리얼 탭과 같은 세로 목록에서 고른다. 줄마다 그 레벨의 렌더링 경로, 그림자, SSAO가 있고, 프로젝트가 쓰는 레벨에는 "프로젝트 값", 설정을 바꾸면 고른 레벨에 "수정됨"이 붙는다.
  - 설정은 **어디서 정해지는가**로 묶는다: 품질 레벨(URP Asset, Renderer, Renderer Features, Quality), 프로젝트 전체(Graphics, Player), 장면과 카메라(조명, 포그와 Volume). 마지막은 프로젝트 설정으로 알 수 없어 가정이라고 적는다. 그 가운데 SSAO, 화면 공간 반사, 볼륨 포그는 프로젝트의 Volume Profile에서 읽은 값에서 시작한다. 큰 묶음 셋은 펼치고 안쪽은 접은 채 시작하며, 접힌 줄에 주요 값을 요약한다. 바꾼 개수는 묶음 제목에 있다.
  - 묶음 제목 옆의 파일 이름을 누르면 그 설정이 있는 프로젝트의 파일을 연다. 템플릿 값으로 분석하는 프로젝트와 프로젝트 밖의 폴더에는 없다.
  - 볼륨 묶음의 첫 줄에서 장면의 Volume Profile을 고른다(명령 `unityShader.pickVolumeProfile`, 변경의 키 `volumeProfile`). 고르면 기준값이 그 Profile을 얹은 값이 되고, 하나씩 바꾼 값은 그 위에 남는다. 파일이 사라지면 고르지 않은 것과 같다. 품질 레벨 고르기와 같은 방식이다.
  - "설정 찾기"와 "바뀐 것만"은 보이는 줄만 거른다. 거르는 동안 펼친 묶음은 기억하지 않는다.
  - 목록은 어떤 셰이더를 열어도 같다. 지금 플랫폼이나 다른 설정 때문에 아무것도 바꾸지 않는 항목은 숨긴다. 바꾼 값은 프로젝트의 모든 셰이더에 적용되고, 원래 값을 고르면 미리보기에서 빠진다.
- **머티리얼 탭**: 새 머티리얼, URP 프리셋, 저장한 프리셋, 이 셰이더를 쓰는 프로젝트 머티리얼에서 하나를 고른다. 목록은 명령의 고르기 목록과 같다(`material-choices.ts`).
- **프로젝트**: 맨 아래에 프로젝트와 폴더마다 버전, 경고, 색인 상태가 있고, 실패한 색인은 이유와 다시 시도를 보여 준다.
- 웹뷰는 보이는 동안만 그린다. 확장이 HTML을 만들고 페이지는 바뀐 값의 키만 돌려준다. 탭, 찾기, 거르기는 보이는 것만 바꾸므로 페이지가 스스로 하고 다시 그려도 남는다. 스크립트와 스타일은 nonce로 막아 둔 CSP 안에 있다.

바꾸는 길은 하나다. 명령과 사이드바가 모두 `Preview`(`preview.ts`)에 변경을 넘긴다.

- 변경은 차례로 보낸다. 값은 "이 키워드를 이 값으로"처럼 결과로 적으므로, 서버가 리비전 때문에 거절하면 새 리비전으로 한 번 더 보낸다. 본문의 버전에 기댄 변경은 다시 보내지 않고 알린다.
- 서버가 보낸 `unityShader/previewChanged`를 작업 공간 저장소(`unityShader.preview`)에 둔다. 서버를 띄울 때마다 초기화 옵션으로 돌려주므로 창을 다시 열거나 서버가 다시 떠도 이어진다.
- 개인 프리셋도 작업 공간 저장소(`unityShader.presets`)에 있다. 머티리얼이 켠 키워드와 미리보기로 고른 그룹 값을 담고, 환경 값은 담지 않는다. 저장하면 그 프리셋이 셰이더의 머티리얼이 되고 담긴 미리보기는 되돌린다. 쓰던 프리셋을 지우면 새 머티리얼로 돌아간다.
- 개인 프리셋은 JSON 파일로 내보내고 가져온다(`preset-files.ts`, 명령과 머티리얼 탭). 형식 이름과 버전, 프리셋마다 ID·이름·셰이더 파일 ID·키워드·그룹 값을 담고 프로젝트나 폴더는 적지 않는다. 가져올 때 프로젝트에 없는 셰이더면 대상을 고르게 한다. 이름이나 ID가 겹치는 것과 셰이더에 없는 키워드(`unityShader/shaderKeywords`)를 목록의 앞에 보이고, 덮어쓸 것은 선택하지 않은 채로 둔다. 항목 하나라도 읽을 수 없으면 파일 전체를 거절한다.
- 고른 머티리얼이 없어졌으면 이유를 알린다(§3.5의 `dropped`). 색인이 에셋을 다 읽지 못했으면 없다고 단정하지 않고 "미확정"으로 남긴다.

### 4.8 편집기 안의 키워드

서버는 값과 자리만 주고(`features/keywords.ts`), 확장이 VS Code의 제공자로 힌트·코드 액션·호버·CodeLens를 만든다(`editor-keywords.ts`, `keyword-names.ts`). 글이 10개 언어의 UI이고, 누르면 실행되는 명령이 확장에만 있어서다. 모두 사이드바와 같은 명령 `unityShader.changePreview`, `unityShader.pickKeyword`, `unityShader.pickCondition`을 쓴다. 본문을 편집하지 않는다.

- **값 힌트**: 그룹을 선언한 `#pragma` 줄 끝에 지금 값(`◂ _DETAIL_B`)을 보인다. 키워드가 하나인 그룹은 켜짐·꺼짐이다. 미리보기로 달라졌으면 `· 미리보기`를 붙인다. 힌트를 Ctrl+클릭하면 그 그룹의 목록이 열린다.
- **갈래 힌트**: 건너뛴 `#if`·`#elif`·`#else` 줄 끝에 켜는 키워드(`◂ +_DETAIL_B`)를 보인다. Ctrl+클릭하면 미리보기에서 켠다. 키워드로 켤 수 없고 조건의 이름 하나에 값을 주면 켜지는 갈래에는 그 값(`◂ QUALITY = 2`)을 보인다. 둘 다 없으면 보이지 않는다.
- **모양**: 키워드 이름을 미리보기로 켬(굵게+밑줄), 켬(굵게), 기본으로 켬(기울임), 켜졌지만 밀려남(취소선)으로 그린다. 꺼진 이름은 그대로다.
- **코드 액션**: 키워드 이름 위에서는 그 그룹의 다른 값, 조건의 이름 위에서는 그 이름의 다른 값, 건너뛴 구간이나 그 갈래의 줄에서는 구간 켜기다.
- **호버**: 키워드 이름의 상태와 값을 정한 곳, 바꾸는 링크를 보인다. 건너뛴 줄에는 조건과 켜는 링크를 보이고, 조합이 없으면 그렇다고 적는다. 건너뛴 갈래의 지시문 줄에도 켜는 링크를 보인다. 키워드 이름 위에서는 그 키워드의 링크만 보인다. 키워드가 아닌 조건의 이름에는 지금 값과 다른 값, 직접 고르기 링크가 있고, 그 이름을 정의하는 Pass가 있으면 그 Pass로 보는 링크가 먼저 온다. 정의되지 않은 매크로의 `#define`과 조건은 서버의 호버가 보인다(ANALYSIS_AND_INDEX.md §2). 링크로는 위의 세 명령만 실행된다(`enabledCommands`).
- **CodeLens**: Pass 머리 줄 위에 Pass 이름과 LightMode, 변형 보고서를 여는 단추를 보인다. 단추에는 pragma가 허용하는 변형 수를 모든 스테이지에 걸쳐 더해 적고(`변형 보고서 (최대 12개)`), 툴팁에 스테이지마다의 수를 적는다. 보고서의 "pragma가 허용하는 수"와 같은 계산이다(엔진 `profile/variant-count.ts`, 파일 뷰 알림의 `passes`). Unity가 수를 정하는 pragma(`multi_compile_fwdbase` 등)가 있으면 "적어도"로 적는다.
- **단축키**: 셰이더 파일에서 키워드 고르기 `Ctrl+K K`, 미리보기 되돌리기 `Ctrl+K Backspace`(macOS는 `Cmd`). 고르기 목록은 커서 줄이 선언한 그룹에서 시작한다.
- 변경은 문서의 URI와 버전을 함께 보낸다. 본문이 달라졌으면 서버가 거절한다. 새 뷰가 오면 힌트와 CodeLens를 다시 묻는다.
- 명령이 묻는 사이 파일이나 미리보기가 바뀌면 서버가 `ContentModified`로 거절하고, 명령은 다시 묻는다(`ask-again.ts`).

갈래를 켜는 키워드는 엔진이 실제로 전처리해 확인한다(`language-service/cursor-profile.ts` `branchKeywords`). 가장 작은 조합부터 다음 순서로 시도한다.

1. 갈래를 감싼 조건에 나오는 키워드 하나. 조건이 검사하는 매크로가 파일 안의 `#define`으로 정해지면, 그 `#define`을 감싼 조건의 키워드도 후보다(예: `REQUIRES_TANGENT`). 단위의 파일에 정의가 없는 매크로는 건너뛴 include가 이끄는 파일에서도 찾고, 그 include를 감싼 조건의 키워드도 후보로 한다(예: `ProbeVolume.hlsl`의 `USE_APV_PROBE_OCCLUSION`).
2. 조건에 나오는 키워드 둘.
3. 그런 `#define` 하나를 감싼 서로 다른 두 조건에서 하나씩(최대 24쌍).
4. 바깥 갈래를 켜는 조합에 하나를 더한 것.

같은 그룹에서 이미 켜진 키워드는 새 키워드가 대신한다. 대신하지 않는 후보를 먼저 시도한다. 키워드를 켜서 풀리는 조건만 찾는다. 키워드를 끄거나 플랫폼을 바꿔야 하는 갈래에는 답이 없다. 시도한 결과는 파일·Pass마다 들고 있다가 키워드, 그 파일의 지시문, 다른 파일이 바뀌면 버린다. 키워드로 답이 없으면 그 갈래와 그것을 감싼 꺼진 갈래의 조건이 검사하는 이름 하나씩에 값을 넣어 같은 방법으로 확인하고(최대 16번), 안 되면 이름 여럿에 함께 넣는다(이름이 적은 것부터 최대 24번). 호버·완성·시그니처·정의 이동도 이 값으로 답한다(§3.3).

### 4.9 다른 키워드로 검사하기

화면에 적용한 키워드에서는 드러나지 않는 오류를 저장할 때 찾는다. 서버의 `variant-checks.ts`가 언제 무엇을 검사할지 정하고, 색인 작업 스레드의 `indexing/variant-check.ts`가 분석한다.

- **대상**: 저장한 `.shader`의 모든 Pass. 헤더면 색인이 아는 호스트 Pass 전부이고, 지금 보이는 호스트가 먼저다. Unity가 관리하는 파일은 검사하지 않는다.
- **순서**: 화면에 적용한 조합 → 그 셰이더를 쓰는 머티리얼의 조합 → 새 머티리얼의 조합 → 새 머티리얼에서 그룹 하나를 바꾼 표본. 표본은 Pass마다 하나씩 돌아가며 고르고, 프로젝트 파일의 조건문에 영향을 주는 그룹을 먼저 바꾼다. 미리보기로 바꾼 키워드는 첫 조합에만 들어간다. 환경 미리보기는 모든 조합에 들어간다.
- **같은 조합**: Pass가 선언한 그룹에서 실제로 켜지는 키워드가 같으면 한 번만 분석한다.
- **한도**(`VARIANT_BUDGET`): 분석 시간 10초, 분석 256번, 작업 스레드 힙의 70%. 머티리얼까지의 검사와 표본까지의 검사에 각각 적용한다. 한도에 걸린 조합은 수를 세어 알린다. 분석 결과는 읽은 파일이 바뀔 때까지 작업 스레드에 남으므로, 같은 파일을 다시 저장하면 남은 조합부터 이어서 본다.
- **양보**: 색인, 검색, 자동 include 요청이 있으면 끝날 때까지 기다린다. 기다린 시간은 한도에 넣지 않는다. 색인이 준비되지 않았으면 준비된 뒤 시작한다. 시작을 준비하는 동안 파일이나 문맥이 바뀌면 문서는 대기 목록에 남아 다시 시작한다.
- **취소**: 저장한 파일을 고치거나 문맥이 바뀌면 멈춘다. 검사가 읽은 다른 파일이 그 사이 바뀌었으면 결과를 버리고, 디스크에서 바뀐 것이면 다시 검사한다. 끝난 결과도 읽은 파일이 바뀌면 지운다. 머티리얼·미리보기·설정·디스크의 소스가 바뀌면 다시 검사한다.
- **진단**: 위치·코드·인자가 같은 진단은 한 번만 보인다. 열린 문서가 이미 보이는 진단은 뺀다. 나머지는 출처를 `unity-shader variant`로 하고, 글 뒤에 화면의 조합에 가장 가까운 조건을 붙인다(`Seen with _A, !_B, as in Assets/M.mat.`). 관련 위치로 키워드를 선언한 `#pragma`와 Pass를 준다. 열지 않은 프로젝트 파일의 오류와 경고도 Problems에 보인다.
- **요약**: 사이드바 머리의 "다른 문제" 줄이 상태와 검사한 조합 수, 멈춘 한도를 보인다. 툴팁에는 Pass·플랫폼·머티리얼 수와 검사하지 않은 조합이 있다는 안내가 있다. 줄 오른쪽 끝이 단추 모양("변형(Variants)")이고, 줄 어디를 눌러도 보고서가 열린다. 출력 채널에는 Pass마다 검사한 조합을 모두 적는다.

### 4.10 변형 보고서

파일 하나의 마지막 검사 결과를 편집기 탭에서 보인다. 확장의 `variant-report.ts`가 그리고, 웹뷰의 공통 동작(초점·스크롤·펼침 유지, 메시지)은 사이드바의 뷰와 함께 `page.ts`를 쓴다.

- **여는 곳**: Pass 위의 "변형(Variants) 보고서" 버튼, 사이드바의 "다른 문제" 줄, 변형 진단의 빠른 수정, 명령 팔레트. 파일마다 탭이 하나다. Pass 버튼과 명령은 결과가 없을 때만 검사를 시작한다. 나머지는 있는 결과를 보일 뿐이다.
- **변형 수**(엔진 `profile/variant-count.ts`): 스테이지마다 둘을 구분한다.
  - pragma가 허용하는 수: 그 스테이지의 그룹에서 나올 수 있는 서로 다른 키워드 집합의 수. 그룹끼리 키워드가 겹치면 같은 집합은 한 번 센다. `dynamic_branch`는 변형을 만들지 않으므로 뺀다.
  - 빌드 추정치: `multi_compile` 집합의 수 × 머티리얼이 쓰는 서로 다른 `shader_feature` 집합의 수. Unity는 쓰는 머티리얼이 없어도 키워드를 켜지 않은 집합을 만들므로 그것도 센다.
  - Unity·URP·프로젝트 스크립트가 빌드에서 제거하는 변형은 아직 들어 있다고 적는다. 변형을 Unity가 정하는 pragma(`multi_compile_fwdbase` 등)와 키워드를 모르는 머티리얼이 있으면 "최소"를 붙인다.
- **검사한 수**: 머티리얼에서 나온 조합, 검사한 조합, 한도 때문에 생략한 조합을 따로 적는다. 같은 조합을 쓰는 머티리얼은 한 줄로 묶고 개수를 보인다.
- **목록과 상세**: 목록은 화면에 적용한 조합과 다른 키워드만 `+`와 `−`로 적는다. 상세에는 전체 키워드, 머티리얼, 문제가 있고 문제마다 원문을 열거나 옆에서 연다. 탭 안의 선택은 미리보기를 바꾸지 않는다. 폭이 좁으면 목록과 상세를 번갈아 보인다.
- **마지막 빌드**: Unity의 렌더 파이프라인이 플레이어를 빌드할 때 `Temp/shader-stripping.json`에 쓴 수를 이 Pass의 스테이지마다 제거 전과 후로 보인다(`build-variants.ts`). 추정치에는 쓰지 않는다. 그래픽 API마다 나온 수는 더한다. 프로젝트의 빌드 스크립트가 그 뒤에 지운 변형은 빠지지 않은 수다. 검사가 읽은 파일 중 하나라도 빌드보다 새것이면 이전 빌드의 수라고 적는다. 한 SubShader에 이름이 같은 Pass가 둘이면 가를 수 없어 비운다. 파일이 없으면 만드는 방법(`Export Shader Variants`)을, 형식을 모르면 읽을 수 없다고 적는다. 브리지는 필요 없다.
- **Unity가 알려 준 내용**: Unity의 컴파일 메시지(§6.3) 중 이 Pass의 것을 따로 보인다. 메시지의 변형 글에서 셰이더, SubShader 번호, Pass 이름이 모두 맞을 때만 이 Pass의 것으로 본다(`unity-variants.ts` `messagesOfPass`). 키워드는 스테이지마다 다르므로, 검사한 조합에서 그 스테이지의 키워드만 남겨 똑같으면 그 조합으로 가는 링크를 붙인다. 검사한 수와 문제 수에는 넣지 않는다. 메시지가 바뀌면 서버가 마지막 상태를 다시 알려 열린 탭이 갱신된다.
- **Unity에서 컴파일**: Unity 패키지가 있으면 조합의 상세에 "Unity에서 컴파일" 단추가 있다. 사용자가 누를 때만 그 조합의 스테이지마다 요청 하나씩(§6.7 `compile`) 보낸다(`unity-compile.ts`. AI에게 주는 도구도 쓴다). 상태는 셋이다: 컴파일하지 않음, 컴파일됨, 컴파일되지 않음. 결과에는 스테이지의 크기, 상수 버퍼와 상수의 오프셋, 바인딩, 메시지가 있다. Vulkan·OpenGL·WebGPU의 컴파일러는 모든 스테이지를 첫 스테이지와 함께 컴파일하므로 한 줄로 묶는다.
  - 결과는 검사 결과(`VariantChecks`)에 붙어 있어, 파일이나 문맥이 바뀌면 함께 사라진다. 기다리는 동안 바뀌면 답을 버린다.
  - 저장하지 않은 파일이 있으면 묻지 않고 알린다. 저장했지만 Unity가 아직 읽지 않은 파일이 있으면 Unity가 `unread`로 답한다. Unity로 돌아가면 읽는다.
  - 표면 셰이더(`#pragma surface`)와 컴퓨트 셰이더에는 단추가 없다. 앞의 것은 Pass를 Unity가 만들고, 뒤의 것은 이 API가 다루지 않는다.
- **이전 결과**: 파일이나 문맥이 바뀌면 탭은 보이던 결과를 두고 이전 결과라고 알린다. 사용자가 최신 결과를 고르거나 다시 검사할 때 바꾼다.
- 확인: `pnpm oracle:variant-counts --unity <Unity.exe>`가 작은 셰이더를 머티리얼과 함께 빌드해 스테이지마다 Unity가 만든 키워드 집합을 적는다. `libs/engine/tests/variant-count.test.ts`가 그 수와 비교한다. 프로젝트 설정이 제거하는 안개·인스턴싱·`multi_compile_fwdbase` 사례는 수가 달라 비교하지 않는다.

### 4.11 대시보드

프로젝트의 상태를 보는 편집기 탭이다. 명령 "대시보드 열기", 사이드바의 대시보드 뷰, 셰이더 뷰의 단추와 색인 줄, 상태 표시줄의 색인 항목에서 열고 저절로 열지 않는다. Unity에서 셰이더를 처음 열 때만 예외다(§6.1). 탭은 하나다. `dashboard.ts`가 탭과 동작을, `dashboard-html.ts`가 화면을 맡는다. 페이지는 홈, 주요 셰이더, 그래프(§4.12), 심볼(§4.13), 설정이다. 보던 페이지와 고른 프로젝트는 웹뷰의 상태에 두어 창을 다시 열면 탭과 함께 돌아온다. 프로젝트가 여럿이면 오른쪽 위에서 고르고, 고르지 않으면 마지막 셰이더의 프로젝트를 따른다.

- **웹 버전, GitHub, Marketplace**: 페이지 줄의 오른쪽 끝에 링크 셋이 있다(`web-links.ts`). 웹 버전은 보던 페이지에 맞는 사이트의 페이지를 편집기의 언어로 연다. 홈에서는 편집 중인 파일이, 그래프에서는 가운데 파일이 사이트에도 있는 Unity 소스면 그 파일을 연다. 사용자의 파일 이름은 주소에 넣지 않는다. `env.openExternal`은 쿼리를 한 번 더 인코딩해서 페이지의 `<a href>`로 연다.
- **홈**: 에디터, 패키지, 렌더링 설정, 색인, Unity 연결의 상태다. 고칠 것이 있거나 색인하는 중이면 줄마다 펼치고 오류와 경고를 맨 위에, 푸는 동작을 그 줄에 둔다. 아니면 한 줄로 접는다. Unity 패키지는 선택 사항이므로 설치하지 않았거나 Unity가 꺼져 있어도 문제로 세지 않고 경고 색도 쓰지 않는다. 그 아래에 마지막 셰이더의 문제 수와 변형 검사 결과, §3.6의 수치가 있다. 상태 바로 아래의 "시작하기"는 새 셰이더, 키워드 미리 보기, 주요 셰이더, 심볼, 그래프로 가는 단추와 둘러보기 링크다. 접으면 모든 작업 영역에서 접힌 채로 남는다(`globalState`). 수치는 홈이 보이는 동안만 2초마다 묻는다(`resource-usage.ts`). 한도가 있는 값에만 막대를 그리고, 모르는 값은 그리지 않는다.
- **열려 있지 않은 프로젝트의 파일**: 작업 공간 밖의 셰이더 파일이 Unity 프로젝트에 있으면 그 프로젝트로 분석하고(§2.7), 홈과 셰이더 뷰의 맨 위에 프로젝트 이름, Unity 버전, 새 창에서 여는 단추를 보인다. 새 창은 보던 파일도 함께 연다. 대시보드는 편집기가 아니므로 안내는 다른 셰이더로 옮기거나 그 파일을 닫을 때까지 남는다. 알림 창은 띄우지 않는다. 외부 파일을 잠깐 볼 때 방해가 되기 때문이다.
- **주요 셰이더**(`main-shaders.ts`): 자주 보는 Unity 셰이더 파일을 주제별로 보인다. 홈의 "시작하기"에서 키워드 미리 보기 아래 줄로 연다. 페이지 줄에는 탭이 없고 홈이 선택된 채로 있어, 홈을 누르면 돌아간다. 목록은 웹 버전의 시작 페이지와 같은 `libs/engine/data/start-files.ts`다. 고른 프로젝트에 있는 파일만 보이고, 그 프로젝트가 쓰는 버전의 파일을 연다. 파일이 없는 주제는 뺀다. 파일 목록은 이 페이지가 보일 때만 서버에 묻는다(`unityShader/shaderFiles`).
- **설정**: 색인 다시 만들기, 분석 캐시 비우기, 서버 다시 시작, 로그와 분석 상태 열기가 있다. 동작마다 무엇이 지워지고 남는지 옆에 적고, 실행하면 줄어든 크기를 그 자리에 보인다. 어느 것도 파일, 저장한 키워드, 설정을 지우지 않는다.
- **자주 바꾸는 설정**(`settings.ts`): VS Code의 `unityShader.*` 값을 그대로 읽고 쓴다. 이미 값이 있는 곳(언어별 값, 폴더, 작업 영역, 사용자)에 쓰고 어디의 값인지 적는다. 값이 없으면 사용자 설정에 쓴다. 에디터 경로만은 작업 영역이나 폴더에 쓴다. 사용자 설정에 두면 버전이 다른 다른 프로젝트도 그 에디터를 쓰기 때문이다. 기본값이 아닌 줄은 왼쪽에 색 줄이, 값이 있는 곳 옆에 "기본값으로"가 붙고, 제목 옆의 "모두 기본값으로 (n)"은 이 페이지에 없는 것까지 확장의 설정 전부를 되돌린다. 뒤의 것은 바뀌는 설정의 이름을 보이고 먼저 묻는다. 둘 다 폴더, 작업 영역, 사용자의 값을 모두 지운다. 작업 영역의 값만 지우면 그 아래의 사용자 값이 나타나 기본값이 되지 않기 때문이다.

### 4.12 include 그래프와 계층

그래프는 대시보드의 페이지이고, 단추 "새 탭으로 열기"로 자기 탭에 떼어 낼 수 있다(`graph-tabs.ts`, 몇 개든). 떼어 낸 탭의 틀은 심볼과 함께 쓰는 `page-tabs.ts`다. 모델·배치·화면은 사이트와 같은 `libs/include-graph`다([GRAPH.md](GRAPH.md)). 명령 "include 그래프 보기", 파일 뷰와 include 계층의 오른쪽 메뉴에서 연다. 그래프는 미리보기를 보일 뿐 바꾸지 않는다.

- **무엇을 그리나**: "현재 Pass"는 서버가 그 Pass를 전처리한 결과(`unityShader/includeTrace`)다. 읽는 줄은 실선, 컴파일하지 않는 줄은 점선과 그 조건이다. "전체 후보"는 프로젝트 색인이 가진 모든 `#include`(`unityShader/includeGraph`)다. 헤더를 읽는 Pass를 모르면 전체 후보를, 색인이 없으면 Pass의 include만 보이고 그렇다고 적는다. 파일을 못 찾은 경로도 점선 테두리의 노드로 남긴다.
- **따라가기와 고정**(`graph-page.ts`): 대시보드의 그래프는 편집하는 파일과 커서의 Pass를 따라간다. 고정하면 파일과 Pass가 그대로다. Pass를 목록에서 고르거나 메뉴로 파일을 열어도 고정된다. 떼어 낸 탭은 고정된 채 시작하고, 그 가운데 하나만 따라갈 수 있다. 두 번째 탭의 고정을 풀면 이미 따라가는 탭을 앞에 보인다.
- **오래된 답**: 따라가는 그래프는 셰이더, 미리보기, 색인이 바뀌면 다시 읽는다. 고정한 그래프는 다시 묻되 답이 다르면 그림을 바꾸지 않고 "읽은 뒤에 include가 바뀌었습니다"와 새로 고침 단추를 보인다. 프로젝트나 Pass가 없어졌으면 이유를 적는다. 보이지 않는 동안에는 묻지 않는다. 바뀌는 중에 온 답은 버리고, 서버가 도중에 멈춘 요청은 "없음"으로 치지 않는다.
- **상세**: 고른 파일의 경로, Pass가 처음 읽는 길, include와 include하는 곳의 줄, 열기·옆에서 열기·경로 보기가 있다. 좁으면 그래프 아래로 간다. 파일은 편집기가 있는 열에 연다.
- **돌아오기**: 가운데 파일, 고른 파일, 확대와 위치, 앞뒤 기록은 페이지가 확장에 알려 두고 웹뷰의 상태에도 둔다. 원문에 갔다 오거나 창을 다시 열어도 같은 자리다. 돌아온 탭은 프로젝트와 Pass를 다시 확인한다. 보기 설정(단계 수, 방향 등)은 작업 공간에 하나로 저장해 다음 그래프가 이어받는다.
- **페이지**(`webview/graph.ts`): `Page`가 HTML을 다시 그려도 그래프의 자리는 그 밖에 있어 그대로다. 문구는 확장이 보낸다. 전체 구조의 배치 워커는 번들에 글로 들어 있고 blob URL로 띄운다. CSP는 이 페이지에서만 `worker-src blob:`을 연다. 파일 아이콘은 사이트의 lucide 아이콘이다. 웹뷰에서는 사용자의 파일 아이콘 테마를 읽을 수 없다.
- **include 계층**: 편집 중인 파일의 include와 그것을 include하는 곳을 줄마다 보인다. 줄 번호와 상태(이미 읽음, 컴파일하지 않음, 찾지 못함)를 적고, 이미 읽었거나 컴파일하지 않는 줄은 펼치지 않는다. 자기 자신으로 돌아온 줄도 거기서 멈춘다. include하는 곳은 색인이 있으면 프로젝트 전체다. 뷰가 보일 때만 묻는다.
- 그래프와 계층은 `IncludeGraphs`(`include-graphs.ts`)에 함께 묻는다. 답은 무엇이든 바뀔 때까지 다시 쓴다. URP의 Lit.shader와 비슷한 셰이더에서 Pass의 첫 답은 0.37초(파일 115개, 줄 264개), 전체 후보(파일 600개, 줄 1,958개)는 7ms였다(2026-12-23, 이 저장소의 `Packages/`).

### 4.13 심볼 탐색기와 심볼 찾기

프로젝트의 셰이더 파일이 선언한 이름을 찾고 비교한다. 대시보드의 페이지이고(명령 "심볼 탐색기 열기"), 그래프처럼 자기 탭으로 떼어 낼 수 있다. 셰이더를 열지 않아도 된다.

- **찾는 자료**: 색인이 가진 최상위 선언이다(`indexing/symbol-search.ts`). 함수, 구조체, 매크로, 전역 변수와 cbuffer 멤버, cbuffer, typedef, 키워드가 나온다. 구조체의 필드와 지역 변수는 없다. 검색어의 단어가 이름, 종류, 파일 경로, 시그니처, 설명 어디든 모두 있으면 맞는다. 설명은 호버와 같은 검토한 설명과 선언 위 주석이다. 목록에는 설명을, 없으면 주석을 한 줄로 보인다. 고른 심볼에는 설명을 맨 위에, 주석을 그 정의의 칸에 보인다. 설명이 없으면 첫 주석이 맨 위에 온다. `#pragma` 줄 위의 주석은 키워드 하나의 설명이 아니어서 쓰지 않는다. 빗금 줄 사이에 쓴 구획 제목도 설명으로 치지 않는다.
- **순서**: 이름이 같은 것, 검색어로 시작하는 것, 이름에 든 것, 나머지다. 같은 순위에서는 프로젝트의 파일, 패키지 순서, 이름 순이고 키워드는 코드 뒤에 온다. 정의끼리도 같은 순서이며 Unity의 `.deprecated.` 파일은 뒤로 간다.
- **필터**: 패키지(또는 Assets, CGIncludes)와 종류다. 목록에는 고르면 남을 수를 함께 적는다. 고른 필터는 하나씩 빼거나 한꺼번에 지울 수 있고, 지워도 검색어와 보기는 남는다. 결과가 없을 때 필터 때문인지, 맞는 이름이 없는지, 색인이 덜 됐거나 꺼졌는지를 나눠 말한다.
- **보기**: 목록은 200줄씩 늘리고, 종류별로 묶으면 종류마다 20줄을 보인 뒤 "모두 보기"로 그 종류만 본다. 묶기 여부만 작업 공간에 저장해 다음에 이어 쓴다.
- **상세**(`symbols-html.ts`): 설명, 지금 셰이더의 Pass가 이 이름을 선언하는지, 정의마다 시그니처나 매크로의 원문, 파일과 줄, 참조 찾기, 그래프가 있다. 고른 종류와 지금 Pass의 정의가 먼저 온다. 그 Pass가 선언하는 정의에서는 셰이더부터 그 파일까지의 include 경로를, 아니면 프로젝트 그래프를 연다. 색인에서 찾았다는 것만으로 지금 Pass가 쓴다고 말하지 않는다.
- **다시 묻기**(`symbols-page.ts`): 색인이나 지금 셰이더가 바뀌면 다시 묻는다. 색인하는 동안에는 바뀌기 전의 결과를 보이고 그렇다고 적는다. 같은 화면의 새 질문은 앞의 질문을 멈춘다. 사라진 이름, 프로젝트에서 빠진 패키지의 필터, 닫힌 프로젝트는 그렇다고 알리고 다른 것으로 바꾸지 않는다. 검색어, 필터, 고른 이름은 탭마다 웹뷰의 상태에 남는다. 떼어 낸 탭은 뗄 때의 프로젝트에 머문다.
- **입력**(`page.ts`의 `data-live`): 글자마다 묻고 화면을 다시 그린다. 늦게 온 답이 그사이 친 글자를 되돌리지 않고, 한글처럼 조합하는 동안에는 묻지도 그리지도 않는다.
- **심볼 찾기**(`find-symbol.ts`): 같은 검색을 QuickPick으로 한다. 정의마다 한 줄이고 Enter로 그 자리를 연다. 줄의 단추는 검색어와 함께 탐색기로 넘긴다. 취소하면 편집기는 그대로다. "이전 심볼 검색 다시 열기"는 마지막 검색어와 고른 줄로 돌아간다. 이름만으로 찾는 Ctrl+T는 그대로 있다.
- 검색은 서버의 색인 작업 스레드가 한다. 표는 색인마다 한 번 만든다. URP 프로젝트(이름 8,671개)에서 첫 검색은 0.17초, 그다음은 1~11ms였다. 선언 줄의 시그니처는 색인에 담고, 파일이 같은 단위끼리는 선언 목록을 함께 쓴다. 그래서 캐시 파일이 125MB에서 40MB로 줄었다(2026-12-23, 이 저장소의 `Packages/`).

### 4.14 새 셰이더와 둘러보기

- **새 셰이더**(`new-shader.ts`, 명령 `unityShader.newShader`): 템플릿을 고르고 경로를 적으면 파일을 만들어 연다. 명령 팔레트, 탐색기의 폴더 메뉴, "새 파일" 목록, 대시보드의 홈에서 부른다.
  - 템플릿 18개를 URP, 빌트인 파이프라인(CG), 레이 트레이싱, 컴퓨트와 include 파일로 묶어 보인다. 프로젝트가 쓰는 파이프라인의 묶음이 먼저다. 확장자는 템플릿이 정한다.
  - 목록은 엔진의 `shaderlab/shader-template-list.ts`, 내용은 `shaderlab/shader-templates.ts`다. URP 템플릿은 사이트의 워크스페이스와 같은 것(`shaderlab/file-templates.ts`)이고, 둘은 Pass마다 `.hlsl`로 나눈 판이다. 서피스 셰이더는 Unity 6000.7이 지원을 끝낸다고 경고하므로 넣지 않았다.
  - `pnpm oracle:templates`가 설치한 Unity로 모두 컴파일한다. 엔진 시험은 모두 문제 없이 분석되는지 본다.
  - 자리는 메뉴에서 고른 폴더, 편집 중인 파일의 폴더, `Assets` 순서다. Unity 프로젝트에서는 `Assets`와 `Packages` 안만 받는다. Unity가 다른 곳의 파일을 읽지 않기 때문이다.
  - 만들 파일이 하나라도 이미 있으면 입력란이 알린다. 그사이 생긴 파일도 덮어쓰지 않으며, 그때는 아무것도 만들지 않는다. 도중에 취소해도 만드는 것이 없다.
- **둘러보기**(`contributes.walkthroughs`): 셰이더 만들기, 키워드 미리 보기, 심볼·그래프·보고서, 대시보드의 네 단계다. 글은 `package.nls*.json`에 있고, 그림(`media/walkthrough-*.svg`)은 테마의 색을 쓰며 번역할 글이 없다.

## 5. 묶기와 시험

- `apps/vscode/scripts/build.mjs`는 esbuild로 확장, 서버, 색인 작업 스레드, e2e 시험을 각각 CJS 파일 하나로 묶고, 그래프 페이지의 스크립트(`webview/graph.ts`, §4.12)를 브라우저용 `dist/graph.js`로 묶는다. 앞의 것들의 대상은 node20이고 `vscode` 모듈만 밖에 둔다. 문법 생성기도 esbuild로 묶어 그 자리에서 돌린다(§4.5). 엔진의 TypeScript와 JSON을 읽기 때문이다.
- `apps/vscode/scripts/package.mjs`는 VSIX 파일 목록이 예상과 다르면 실패하고, 같으면 `out/`에 VSIX를 만든다.
  - 패키지에는 LICENSE, README, CHANGELOG, package.json, package.nls 10개, l10n 번역 9개, dist 번들 넷과 문법 둘, 마켓플레이스 아이콘, 사이드바 아이콘과 탭 아이콘, 파일 아이콘 다섯, 둘러보기 그림 넷이 들어간다.
  - 마켓플레이스 소개 페이지는 `apps/vscode/README.md`다. 그림(`images/*.webp`)은 VSIX에 넣지 않고, 상대 주소를 저장소의 `apps/vscode/` 주소로 바꿔 묶는다. 그래서 그림은 저장소의 기본 브랜치에 있어야 보인다. 제목, 설명, 태그, 배너 색은 `package.json`에 있다.
  - 소개 그림은 `pnpm shots:vscode`(`scripts/capture-images.mjs`)가 영어 화면으로 찍는다. 묶은 VSIX를 설치한 VS Code에서 오라클의 Unity 프로젝트와 `scripts/images/project`의 셰이더를 열고, 장면은 `scripts/images/scenes.ts`가 만든다. 아이콘과 배너는 `scripts/images/*.html`을 그린 것이고, 둘 다 로고 `scripts/images/mark.svg`를 쓴다. 작은 크기용 로고는 사이트의 `favicon.svg`이고, 사이드바의 `media/view-container.svg`, 확장이 여는 탭의 `media/tab.svg`, Unity 패키지의 `Editor/Icon.png`(32px)는 그 모양을 따른다. 로고를 바꾸면 이 파일들을 함께 바꾼다.
- 단위 시험은 `libs/language-server/tests/`에 있고 `pnpm test:server`로 돌린다. 시험마다 임시 폴더에 작은 Unity 프로젝트를 만든다. 진단 시험 하나는 저장소의 `Packages/`에 있는 URP를 읽는다. 렌더링 환경 시험은 `tests/fixtures/urp-settings`와 Unity가 읽은 값을 쓴다(§2.4).
- e2e 시험은 `apps/vscode/tests/e2e/`에 있다. `run.mjs`에 파일 이름을 주면 그 파일의 시험만, 필요한 창에서만 돌린다.
  - VSIX를 VS Code 1.106(최소 지원 버전)의 새 프로필에 설치한다. 모든 창에 셰이더 확장자를 `UnityShader`로 등록하는 확장을 함께 둔다. Microsoft의 Unity 확장과 같은 등록이다.
  - `fixtures/basic`의 복사본을 연다. 시험이 파일을 고칠 수 있기 때문이다. 언어 기능 시험은 Pass 둘이 include하는 `Features.shader`와 `Features.hlsl`을 쓴다.
  - 확인하는 것:
    - 문서 동기화, 프로젝트 찾기, lock이 바뀌면 다시 읽기, `unityShader.editorPath`를 바꾸면 그 에디터 폴더 쓰기
    - 저장하지 않은 헤더 수정이 그 헤더를 include하는 셰이더의 분석에 들어가고, 닫으면 디스크로 돌아가기
    - 디스크에서 헤더를 만들고 고치고 이름을 바꾸고 지우면 셰이더의 분석이 따라가기
    - 이름만 쓴 include(`UnityCG.cginc`)가 에디터의 CGIncludes에서 찾아지기
    - PackageCache와 작업 폴더 밖 에디터 폴더의 파일이 읽기 전용으로 열리고, 프로젝트 파일은 편집되기
    - 정의(호출이 고른 오버로드, 패키지 파일, 헤더에서 호스트 Pass의 `#define`)와 선언(오버로드 둘, 갈래마다의 `#define`)
    - 호버(코드 블록, 주석, 위치 링크, 다른 오버로드, 패키지 이름), 완성(멤버와 보이는 이름), 시그니처 도움말, Pass 아래로 중첩한 아웃라인
    - 시맨틱 토큰(헤더에서 호스트 Pass가 정한 매크로 포함), 분석 상태 보기
    - 꺼진 `#if` 갈래가 흐려지고 `unityShader.inactiveCode` 설정과 사이드바의 스위치를 따르기, 꺼진 키워드 이름이 갈래와 함께 흐려지기
    - 프로젝트에 URP 설정(품질 설정과 URP Asset)을 쓰고 고치면 키워드와 흐리게가 따라가기
    - 문맥 항목이 활성 편집기와 커서의 Pass를 따라가고, 프로젝트 항목이 읽지 못한 설정을 경고하기
    - 플랫폼이 `unityShader.platform`을 따르고, 설정 목록이 엔진이 잰 플랫폼과 같기
    - 진단이 헤더 편집, 호스트 셰이더 편집, 셰이더가 읽는 패키지 파일의 디스크 변경을 따라가기
    - 선언을 못 찾은 이름의 심각도가 `unityShader.diagnostics.unresolved`를 따르기
    - VS Code가 내장 문법 대신 확장의 문법으로 ShaderLab과 프로그램 블록의 HLSL을 칠하기(`_workbench.captureSyntaxTokens`로 내장 문법에 없는 스코프 셋 확인)
    - 두 레이 트레이싱 확장자가 `hlsl`로 열린다. e2e에서 백엔드 설정을 바꿔 `.urtshader`의 정의 이동을 대조하고, `.raytrace`의 DXR 호버와 정의 이동을 확인한다. 설치된 샘플은 `pnpm check:urtshader`와 `pnpm check:raytrace`로 검사한다.
    - ShaderLab에서 `{`가 저절로 닫히고, 그 사이 Enter가 들여쓰기
    - 사이드바: 키워드의 값과 원래 값, 바꾸고 한 값 또는 셰이더만 되돌리기, 고급 목록에서 한 묶음의 키워드가 하나만 켜지는지, 품질 레벨과 설정, 취소한 목록이 아무것도 바꾸지 않기, 머티리얼과 개인 프리셋, C# 편집 중 잠금, 접으면 자원 조회가 멈추기
    - 폴더의 이름을 바꾸고 지우면 그 안의 헤더를 include하는 셰이더의 분석과 색인이 따라가기
    - 파일 뷰: 트리의 파일이 색인의 파일과 같기, PackageCache의 패키지와 버전, 파일·폴더의 생성·이름 변경·삭제 따라가기, 편집 중인 파일 선택과 `explorer.autoReveal`, 이름과 `#include` 경로로 파일 찾기
    - include 그래프: 편집하는 파일과 Pass 따라가기, 고정과 바뀜 알림, 두 Pass를 떼어 비교하기, 원문에 갔다 와도 같은 자리, 없는 파일. include 계층의 줄과 상태
    - 심볼 탐색기: 셰이더 없이 검색하기, 설명으로 찾기, 필터와 지우기, 종류별 묶기, 지금 Pass의 정의, 원문과 그래프로 가기, 떼어 낸 탭과 사라진 이름. 심볼 찾기의 취소와 다시 열기, 호버의 링크
    - 새 셰이더: 만든 파일과 이름, 오류 없는 분석, 도중에 생긴 파일과 취소, 기본 폴더. 시작하기를 접어 두기, 둘러보기의 명령이 모두 있기
    - 창을 다시 열면 대시보드의 페이지와 떼어 낸 그래프와 심볼 탭, 미리보기가 돌아오고 그사이 지운 머티리얼은 빠지기. VS Code는 시험 경로로 켜면 저장소를 메모리에만 두므로, `run.mjs`가 이 시험만 일반 창 둘에서 작은 확장으로 돌린다
    - 프로젝트와 프로젝트 밖의 폴더를 함께 연 창(`folders.test.ts`): 버전·프리셋 고르기와 미리보기가 서로 섞이지 않기, 색인을 꺼도 파일 뷰가 프로젝트를 나열하고 밖의 폴더는 이름만 보이기, 작업 공간 밖의 파일과 다른 확장에 맡긴 파일(§2.7). 자기 폴더와 프로필을 쓰므로 다른 창과 동시에 돈다
  - 시험마다 확장을 직접 켜므로 앞 시험에 기대지 않는다.
- 문법 검사(`apps/vscode/scripts/check-grammars.mjs`): build가 쓴 문법 JSON을 VS Code가 쓰는 토큰화기(`vscode-textmate` 9.0.0, `vscode-oniguruma` 1.7.0, 개발 의존성)로 읽는다.
  - 표본 `.shader`의 스코프 13개: 속성 선언과 attribute, 렌더 상태와 Stencil 값, Unity pragma, 프로그램 블록 안의 HLSL 타입과 semantic
  - `Packages/`와 fixture의 셰이더·헤더 602개(약 12만 줄)가 모두 바깥 상태로 끝나는지(열린 규칙이 남지 않는지). 1.5초쯤 걸린다.
  - e2e는 VS Code가 이 문법을 쓰는지만 본다. 내부 명령이라 VS Code를 올릴 때 깨질 수 있는 부분을 줄였다.
- `pnpm verify:vscode`는 test:server → build → 문법 검사 → package → e2e 순서로 돌고, `pnpm verify`의 마지막 단계다.
- 렌더링 환경 대조(`pnpm check:server-environment`): Unity가 전처리한 렌더링 환경 사례를 서버 경로로 재생한다. 시험 fixture의 URP 설정을 읽고, 사례의 플랫폼·설정·키워드를 미리보기로 적용한 뒤, Pass가 읽는 파일마다 뷰의 활성 줄을 비교한다. 한 줄이라도 다르면 실패한다. 프래그먼트 단계를 따로 잰 플랫폼(d3d11, metal-ios, metal-macos)의 164개 사례를 본다. XR 키워드 사례는 뺀다. 오라클 프로젝트의 `Library/PackageCache`가 있어야 한다. `pnpm verify`에는 들지 않는다.
- 완성 지연(`tools/checks/check-server-latency.mjs`, `pnpm check:server-latency`): 오라클 프로젝트에서 셰이더의 주석을 고치고 재색인하는 동안 완성을 요청한다. 편집 직후(`typed`), 재색인 중(`indexing`), 준비된 뒤(`ready`), 다른 키워드로 검사하는 중(`checking`)의 p50과 p95를 셰이더의 이름, 자동 include, 고른 이름의 include(`picked`)로 나눠 적는다. 원문 확인 시간, 분석 시간과 작업 스레드의 대기 시간도 따로 적는다. p95가 셰이더의 이름은 50ms, 자동 include는 100ms를 넘거나 찾는 이름이 빠지면 실패한다. `pnpm verify`에는 들지 않는다. 첫 실행은 색인을 만들어 20초쯤 더 걸리고, 다음부터는 임시 폴더에 남긴 색인을 쓴다.
- 표본과 측정(`tools/checks/build-server-review-sample.mjs`, `pnpm review:server-sample`): 서버의 `ProjectAnalyses`와 기능 함수를 LSP 전송 없이 불러 디스크의 Unity 프로젝트에서 잰다. `pnpm verify`에는 들지 않는다. 오라클 프로젝트의 `Library/PackageCache`에 URP가 있어야 한다. 해당 버전 에디터의 `CGIncludes/UnityCG.cginc`를 찾지 못하면 내장 타입을 잘못 진단하므로 측정을 시작하지 않는다.
  - 정의 이동 표본: 오라클 프로젝트에서 연 URP 셰이더 다섯(Lit, SimpleLit, Unlit, ComplexLit, TerrainLit)과 fixture의 셰이더를 각자 새 서버 상태에서 열고, 그 분석이 읽는 파일도 모두 문서로 연다. 시맨틱 토큰이 붙은 이름과 선언을 못 찾은 이름에서 seed로 200곳을 골라 정의 이동, 호버, 완성을 부르고 판정 열이 빈 검토 표(`docs/reviews/server-definition-sample-<날짜>.md`)를 쓴다.
  - 시간: Lit.shader의 첫 뷰, 첫 정의 이동, 편집 뒤 뷰, 표본 위치의 정의 이동·호버·완성
  - render pipeline과 Shader Graph 패키지의 `.shader`를 하나씩 열어 error 진단을 센다.
  - Unity가 넣는 이름(`SHADER_API_*`, `*_KEYWORD_DECLARED`, 동적 분기 키워드의 uniform)은 정의 이동 결과가 없다. 서버가 `<unity>/` 파일을 가리키는 답을 버리기 때문이다(§4.1).

## 6. Unity 패키지

`unity-bridge/`는 사용자가 Unity 프로젝트에 설치하는 에디터 전용 패키지(C#)다. 없어도 확장은 그대로 동작한다. 에셋, 장면, 프로젝트 설정은 바꾸지 않고 네트워크를 쓰지 않는다. 설정은 개인의 것이라 `EditorPrefs`에 둔다.

### 6.1 셰이더 열기

`ShaderOpener.cs`가 `[OnOpenAsset(-1)]`로 Unity의 코드 편집기보다 먼저 받아, 서버의 `SOURCE_EXTENSIONS`와 같은 확장자만 VS Code로 연다. C#은 External Script Editor가 그대로 연다. External Script Editor가 이미 VS Code면 Unity가 열게 두고, 연 파일만 적는다.

- 파일은 `FileUtil.GetPhysicalPath`로 찾는다. `PackageCache`의 패키지는 에셋 경로에 파일이 없다. 이 경로는 확장이 읽는 경로와 같아서 같은 문서로 열린다.
- VS Code에는 프로젝트 폴더와 `-g 파일:줄:열`을 넘긴다. 프로젝트에 `.code-workspace`가 하나면 폴더 대신 그것을 넘긴다. 프로젝트를 연 창이 있으면 그 창에서 열린다.
- VS Code는 `VsCode.cs`가 사용자가 고른 경로, 기본 설치 폴더, Windows 레지스트리의 등록 순으로 찾는다. 고른 경로가 없어졌으면 다른 것을 찾지 않고 알린다.
- 열지 못하면 Unity의 기본 동작으로 넘기고, 같은 이유는 콘솔에 한 번만 남긴다. `Preferences > Shader IntelliSense`의 진단 보고서에 마지막 실패가 있다.
- 에셋의 우클릭 메뉴 `Open Shader in VS Code`는 셰이더 파일이나 Shader Graph, 또는 머티리얼이 쓰는 것을 연다. 자동으로 열기를 꺼도 쓸 수 있다. 그래프의 더블클릭은 그대로 Shader Graph 창을 연다.
- 그래프의 코드는 파일이 아니므로 VS Code에는 프로젝트 폴더만 넘긴다. 확장이 `opened.json`의 에셋과 연 시각을 보고 문서를 연다(`graph-shaders.ts`). 마지막으로 연 시각을 `workspaceState`에 두어 창을 다시 켜도 한 번만 연다.
- **처음 열 때**(`unity-welcome.ts`): 프로젝트마다 한 번, Unity에서 연 셰이더와 함께 셰이더 뷰와 대시보드 탭을 연다. 다시 열지 않으므로 사용자가 닫으면 그대로다. 연 프로젝트는 `workspaceState`에 둔다. 연 파일은 `OpenedShader.cs`가 `opened.json`에 에셋 경로로 적고, 서버가 `unityShader/unityConnection` 알림에 `opened`로 싣는다. 이 파일이 VS Code가 셰이더를 열기 전에 올 수 있어서, 그 셰이더가 앞에 나온 뒤에 연다. VS Code는 웹뷰를 앞에만 열 수 있어서 대시보드를 연 다음 셰이더를 다시 앞으로 가져온다. 대시보드 탭이 이미 있으면 셰이더 뷰만 연다. `Send state to VS Code`를 끄면 열지 않는다.

### 6.2 에디터의 상태

패키지는 에디터만 아는 것을 `Library/ShaderIntelliSense/`에 JSON 파일로 쓰고, 서버가 읽는다. 반대로 VS Code가 Unity에 시키는 일은 §6.7에 있다.

- **쓰기**(`EditorSession.cs`, `StateFile.cs`): 0.1초마다 파일별로 값이 바뀌었는지 값싼 수(`Stamp`)로 확인하고, 한 번 더 확인할 때까지 그대로면 쓴다. Unity가 뒤로 갈 때는 기다리지 않는다. 내용이 같으면 쓰지 않는다. 임시 파일에 다 쓴 뒤 바꿔 넣는다. 값을 읽다가 실패하면 그 파일을 지운다. 서버가 옛 값 대신 프로젝트의 파일을 쓰게 하기 위해서다. 이유는 진단 보고서에 남는다.
- **세션**: 모든 파일에 형식 버전(`format`)과 세션 ID(`session`)가 있다. 형식 버전은 `BridgeFolder.cs`와 서버의 `unity-bridge.ts`에 있고, 있던 것의 뜻이 바뀔 때만 올린다. 필드나 작업을 더할 때는 올리지 않는다. ID는 Unity를 켤 때마다 새로 만들고, 스크립트를 다시 컴파일해도 그대로다. 정상 종료하거나 설정 `Send state to VS Code`를 끄면 파일을 지운다.
- **읽기**(서버의 `project/unity-bridge.ts`): 연결된 동안 0.1초, 아니면 2초마다 파일의 시각과 크기를 묻는다. Windows에서는 감시하는 폴더를 지울 수 없어서 `Library`를 감시하지 않는다. 바꿔 넣는 순간의 없거나 잘린 파일은 앞의 값을 유지하고 다시 읽는다. `editor.json`의 프로세스가 끝났거나, 파일이 컴퓨터를 켜기 전의 것이거나, 다른 파일의 세션이 `editor.json`과 다르면 쓰지 않는다.
- **연결 상태**: `unityShader/unityConnection` 알림이 프로젝트마다 설치 안 됨, 연결 안 됨, 연결됨, 버전 다름을 전한다. 사이드바의 프로젝트 칸이 보인다. 설치하지 않았거나 버전이 다르면 확장의 버전에 맞는 Git URL을 복사하게 한다(`unity-package.ts`). 프로젝트의 `manifest.json`은 고치지 않는다.
- Unity가 전한 것이 바뀌면 미리보기의 변경과 같은 길(`PreviewStore`)로 열린 문서를 다시 분석한다. 프로젝트를 다시 읽지 않는다.

### 6.3 컴파일 오류

`compile-messages.json`은 Unity의 셰이더 컴파일러가 한 말이다. Unity는 변형을 처음 그릴 때 컴파일하므로, 메시지가 없다고 컴파일되는 셰이더는 아니다.

- **모으기**(`CompileMessages.cs`): 오류 로그, 에셋 임포트, 메시지가 있던 셰이더의 메시지 수가 바뀌면 메모리에 있는 셰이더 전체에서 모은다. 방금 저장한 셰이더는 메모리에 없을 수 있어 불러온다(한 번에 100개까지. 그보다 많으면 저장이 아니라 프로젝트 임포트다). 변형과 플랫폼마다 반복되는 같은 메시지는 하나로 합치고, 그 변형을 20개까지 함께 적는다. Unity 자신의 오류 목록에서 나온 것이라 프로젝트를 새로 열었을 때는 불러온 셰이더의 것만 있다.
- **파일 찾기**(`CompiledFiles.cs`): 컴파일러는 패키지의 파일을 디스크 경로로 적고, 경로에 공백이 있으면 마지막 공백 뒤만 남기고, ASCII가 아닌 글자가 있으면 이름을 깨뜨리거나 버린다. 등록된 패키지의 폴더와, 셰이더가 include하는 파일에서 원래 에셋을 찾는다. 하나로 정해지지 않으면 이름만 보낸다.
- **자리**(서버의 `unity-messages.ts`): 메시지의 줄은 Unity가 컴파일한 글의 것이다. 파일마다 그 바이트의 SHA-256을 함께 받아, 그 파일과 컴파일한 셰이더가 디스크에 있는 것과 같을 때만 보인다. 헤더의 오류는 셰이더를 고쳐 풀리는 때가 많아서, 헤더만 비교하면 고친 뒤에도 남는다. 저장하면 사라지고 Unity가 다시 컴파일하면 돌아온다. 저장하지 않은 편집 중에는 앞뒤에서 같은 줄을 맞춰 옮기고, 고친 줄의 것은 뺀다. 다른 줄을 고쳐 풀린 것(모르던 이름의 include를 더함)도 뺀다: Unity가 컴파일한 글에서 분석기도 같은 말을 했는데 편집한 글에서는 하지 않으면, 고쳐진 것으로 본다. 분석기가 하지 않던 말은 Unity가 다시 컴파일할 때까지 남는다.
- **고칠 수 없는 헤더의 오류**: 헤더는 `#include`한 자리에 붙여 넣은 글이라, 같은 패키지 헤더가 셰이더에 따라 맞기도 하고 틀리기도 한다(`Core.hlsl` 없이 `Lighting.hlsl`을 include하면 `ShaderVariablesFunctions.hlsl`에서 멈춘다). 그래서 헤더가 아니라, 메시지가 이름 댄 Pass에서 그 헤더를 들여온 셰이더의 `#include` 줄에 보이고 헤더의 자리는 글로 적는다(`ProjectAnalyses.lineBringing`). 분석기가 같은 줄에 `HLSL_HEADER_NEEDS`를 냈으면 하나로 합친다. 셰이더 자신도 고칠 수 없는 패키지의 것이거나 그 줄을 찾지 못하면 헤더에 보인다.
- **보이기**: 출처가 `unity`인 진단이다. 열지 않은 파일에도 보인다. 분석기가 같은 줄에서 같은 이름이 선언되지 않았다고 했으면(`features/diagnostic-codes.ts`의 `NAME_NOT_DECLARED`: 모르는 이름, include가 빠진 이름, 변수가 없는 속성) 분석기의 진단(빠른 수정이 있다)만 Unity의 심각도로 남긴다. 고칠 수 없는 패키지의 경고는 뺀다. 자리를 알 수 없는 메시지는 출력 채널에 한 번 적는다.

### 6.4 선택한 머티리얼 따라가기

`selection.json`은 Unity에서 선택한 머티리얼과, 선택한 오브젝트의 Renderer가 쓰는 머티리얼이다(32개까지). 머티리얼마다 메모리에 있는 키워드를 담는다. 저장하지 않은 변경을 되돌려도 Unity는 머티리얼을 바뀐 것으로 두므로, 저장된 상태에서 본 키워드와 비교해 `unsaved`를 정한다.

- **켜기**: 셰이더마다 켠다(`ShaderPreview.follow`, 머티리얼 탭의 스위치와 `Unity Shader: Choose Material` 목록). 상태는 다른 미리보기처럼 작업 영역에 남는다. 다른 머티리얼을 고르면 꺼진다.
- **적용**: 선택한 머티리얼 중 정확히 하나가 그 셰이더를 쓰면 고른 머티리얼 대신 쓴다. 없거나, 여럿이거나, 연결이 끊기면 앞서 고른 머티리얼로 돌아가고 이유를 보인다(`MaterialContext.follow`). 그 위에 미리보는 키워드는 그대로 앞선다.
- **갱신**: 선택이 바뀔 때마다 다시 분석하지 않는다. 따라가는 셰이더의 머티리얼이나 키워드가 달라졌을 때만 그 셰이더와 헤더를 다시 분석한다(`ShaderProfiles.selectionChanged`).

### 6.5 환경

`editor.json`은 에디터가 그리는 그래픽 API와 지금 품질 레벨, 그리고 저장하지 않은 변경이 있는 설정 파일의 객체 전부를 담는다. 대상은 품질 설정, 그래픽스 설정, 지금 쓰는 URP Asset과 그 Renderer(Feature 포함), URP 전역 설정이다. Player 설정은 보내지 않으므로 저장한 뒤에 반영된다. 객체는 `EditorJsonUtility.ToJson`의 글이고, 서버가 파일에서 읽은 것과 같은 모양으로 바꾼다(`parseUnityJson`). 저장한 파일은 보내지 않는다. 서버가 원래대로 디스크에서 읽는다.

- **적용**: `readProjectRendering`이 Unity가 준 객체를 파일보다 먼저 쓴다. 키워드를 정하는 규칙은 같다. 항목마다 미리보기 → `unityShader.platform` → Unity → 파일 순으로 정한다. 색인은 저장된 환경을 그대로 쓴다.
- **저장하지 않은 값**: 되돌리기를 해도 Unity는 파일을 바뀐 것으로 두므로, 값마다 파일의 값과 비교한다. 다를 때만 환경 탭의 그 줄에 파일의 값을 보인다(`EnvironmentValue.saved`).
- **연결이 끊기면** 파일의 값으로 돌아간다. 미리보기는 그대로 남는다.

설정에서 키워드로 가는 규칙은 확인한 버전의 것이다(URP는 `URP_VERSIONS`, 에디터는 `UNITY_MEASURED_VERSIONS`). 에디터나 URP의 마이너가 다르면 가장 가까운 버전의 규칙을 쓰고, 환경 탭과 분석 상태 보고에 적는다. 이때와, 패키지가 프로젝트 안의 고칠 수 있는 사본일 때는 설정의 필드와 키워드 이름을 설치된 URP의 C#에서 찾는다(`project/urp-source.ts`, 약 0.15초). 없는 이름이 있는 설정은 환경 탭에 표시한다.

### 6.6 셰이더 이름

`shaders.json`은 `.shader` 파일에 이름이 없는 셰이더의 이름이다. Unity의 내장 셰이더와 Shader Graph가 만드는 셰이더다. `ShaderUtil.GetAllShaderInfo`는 모든 이름을 알지만 프로젝트의 셰이더를 모두 메모리에 불러오므로 쓰지 않는다(`ShaderNames.cs`).

- **내장 셰이더**: `Resources/unity_builtin_extra`와 `Library/unity default resources`에서 읽는다. 에디터를 켤 때마다 한 번 읽고 `SessionState`에 둔다.
- **Shader Graph**: 그래프 파일의 `m_Path`와 파일 이름으로 만든다. 템플릿으로만 쓰는 그래프는 `.meta`를 보고 `Hidden/`을 붙인다. 지형용 그래프는 URP가 함께 만드는 `Hidden/<이름>_AddPass`와 `Hidden/<이름>_BaseMapGen`도 넣는다. 파일의 시각이 그대로면 다시 읽지 않는다.
- **갱신**: 에셋을 임포트할 때 다시 모은다. 이름을 바꾸거나 지운 셰이더도 임포트 직후에 보인다.
- **쓰는 곳**: 셰이더 이름의 완성과 누락 진단(§3의 `shader-name-query.ts`).
- **그래프의 해시**(`graphs`): 그래프마다 `AssetDatabase.GetAssetDependencyHash`를 함께 적는다. 서버는 이것이 달라진 그래프의 코드만 다시 받는다(§3.7).

### 6.7 Unity에 시키기

서버가 `requests/<id>.json`에 작업 이름(`operation`)과 그 입력을 쓰면, Unity가 같은 이름의 `results/<id>.json`에 답한다. `error`가 비어 있으면 성공이다. ID는 시각과 무작위 값이라 이름 순서대로 하고, 창을 여럿 열어도 섞이지 않는다.

- **Unity 쪽**(`Requests.cs`): 상태와 같은 0.1초 확인에서 요청을 하나 하고, 더 있으면 다음 갱신에 이어서 한다. 세션이 다른 요청과 요청이 아닌 파일은 버린다. 작업은 `Operations` 표에 이름으로 둔다. 표에 없는 이름에는 `unknown`이라고 답한다. 임의의 코드나 메뉴를 실행하는 작업은 두지 않는다.
- **서버 쪽**(`UnityBridge.ask`): 시간 제한이 없다. Unity가 임포트하거나 컴파일하는 동안 요청은 파일로 남아 있다가 끝나면 답을 받는다. 취소하면 요청 파일을 지운다. 연결이 끊기거나 세션이 바뀌면 `closed`로 끝난다. 읽은 결과는 서버가 지우고, 남은 것은 Unity가 켜지고 꺼질 때 지운다.
- **확장 쪽**(`unity-requests.ts`): 1초가 지나도 답이 없으면 "Unity의 답을 기다리는 중"과 취소를 알림으로 보인다.
- `Send state to VS Code`를 끄면 요청도 받지 않는다.

| 작업 | 하는 일 |
|---|---|
| `select` | 머티리얼을 Unity에서 선택하고 자리를 보인다. 머티리얼 탭에서 고른 프로젝트 머티리얼의 `Select in Unity`가 쓴다 |
| `source` | 셰이더의 `Properties`와 Pass마다의 태그와 HLSL을 준다. `ShaderUtil.GetShaderData`의 공개 API만 쓴다. 셰이더가 아니면 `missing`이다 |
| `compile` | Pass의 스테이지 하나를 받은 키워드와 플랫폼으로 컴파일해 성공 여부, 크기, 상수 버퍼, 바인딩, 메시지를 준다(`ShaderData.Pass.CompileVariant`). 메시지는 `compile-messages.json`(§6.3)에도 나가 문제 목록에 보인다 |
| `preprocess` | 같은 입력을 전처리한 글을 준다(`PreprocessVariant`) |

`compile`과 `preprocess`는 할 수 없는 이유를 구별한다(`Variant.cs`).

- `unread`: 셰이더나 그것이 include하는 파일의 수정 시각이 Unity가 마지막으로 읽은 때와 다르다. Unity는 임포트할 때 읽은 글을 컴파일하므로, 그대로 하면 옛 글의 결과를 새 글의 것처럼 보이게 된다. 임포트를 대신 시키지는 않는다.
- `pass`: 그 번호의 Pass 이름이 파일과 다르다.
- `platform`: 에디터에 그 플랫폼의 모듈이 없다. 플랫폼 이름은 서버의 `unity-platforms.ts`가 Unity의 이름으로 바꾼다.

### 6.8 Unity 안의 창과 단추 (`ShaderWindow.cs`, `MaterialCheck.cs`)

- `Window > Shader IntelliSense`는 Unity에서 머티리얼을 만지는 사람이 볼 것만 보인다. 위에서부터 상태를 보내는지와 설정 단추, 선택한 머티리얼(미리보기, 셰이더, 켜진 키워드), 컴파일러의 메시지, 맨 아래 줄에 환경(품질 레벨, 파이프라인, 그래픽 API, 색 공간)이다. 글은 영어만 쓴다. 모양은 `ShaderWindow.uss`에 있고, 색은 두 테마에 맞도록 Unity의 스타일 변수를 쓴다.
- 창이 보이는 것은 §6.3의 파일로 이미 보내는 내용이다(`StateFile.Latest`). 창이 따로 모으지 않는다. 그래서 보내기를 끄면 머티리얼과 메시지 대신 그렇게 알린다.
- 파일의 내용을 새로 읽은 횟수(`StateFile.Reads`)가 바뀔 때만 다시 그린다. 이 비교는 창의 일정(`schedule`)이 하므로, 창을 닫거나 다른 탭 뒤로 보내면 돌지 않는다.
- 메시지는 고른 셰이더의 것, 오류, 나머지 차례이고 100개까지다. 오류, 경고, 고른 셰이더로 거를 수 있다. 누르면 VS Code의 그 줄을 연다. Unity가 관리하는 패키지 파일의 경고는 사용자가 고칠 수 없어 보이지 않는다(§3.4와 같은 기준, `CompiledFiles.IsEditable`). 그런 파일의 오류는 그것을 쓰는 셰이더 때문일 수 있어 보인다.
- `Compile Test`는 지금 쓰는 SubShader의 Pass마다 버텍스와 프래그먼트 스테이지를 머티리얼의 키워드와 지금 켜진 전역 키워드로, 에디터의 그래픽 API용으로 컴파일한다. §6.7의 `compile`과 같은 함수(`CompiledVariant.Compile`)를 스테이지 하나씩 부르므로 그 사이에 에디터가 움직인다. 진행과 Pass마다의 결과를 보인다. 머티리얼, 품질 레벨, 에셋이 바뀌면 결과를 버린다. 변형 보고서가 없는 읽기 전용 셰이더와 그래프도 여기서 컴파일할 수 있다.
- 머티리얼, 셰이더 파일(§6.1의 확장자), Shader Graph의 인스펙터 머리 오른쪽에 작은 `Open in VS Code` 단추가 있다(`Editor.finishedDefaultHeaderGUI`). Unity의 단추는 그래프를 Shader Graph로 열고, `.hlsl` 같은 include 파일에는 없다. 우클릭 메뉴와 같은 일을 한다. 내장 셰이더처럼 파일이 없으면 나오지 않는다.

### 6.9 시험

`pnpm check:unity-bridge --unity <Unity.exe>`가 임시 프로젝트에 패키지를 설치하고 Unity를 띄워 확인한다. 시험 코드는 파일로 요청을 받는 `tools/unity-bridge/BridgeDriver.cs`로 에디터 안에서 돌고, VS Code 대신 받은 인자를 적는 대역을 쓴다. 상태는 서버의 `UnityBridge`로 읽어 재컴파일, 강제 종료와 재시작, 패키지 제거와 재설치까지 확인한다. Unity가 있어야 하므로 `pnpm verify`에는 들지 않는다. `--project <폴더>`를 주면 프로젝트를 남겨 다시 쓴다.
