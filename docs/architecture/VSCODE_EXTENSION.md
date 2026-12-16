# VS Code 확장과 언어 서버

VS Code 확장 "Shader IntelliSense for Unity"가 지금 하는 일을 적은 문서다. 아직 내지 않았고, 앞으로 할 일의 계획은 `apps/vscode/docs/`(한국어)에 있다. 코드는 `apps/vscode/`(클라이언트)와 `libs/language-server/`(서버)에 있다. 코드와 다르면 코드가 맞고, 이 문서를 고친다.

## 1. 프로세스와 메시지

- 확장(`apps/vscode/src/extension.ts`)은 `hlsl`이나 `shaderlab` 파일이 열리면 켜진다. 번들한 서버 `dist/server.js`를 Node 프로세스로 띄우고 IPC로 잇는다.
- 언어는 VS Code에 원래 있는 것을 쓰고 새로 등록하지 않는다. `.hlsl`, `.hlsli`, `.cginc`, `.compute`는 `hlsl`, `.shader`는 `shaderlab`이다.
- 서버(`libs/language-server/src/server.ts`)는 열린 문서를 증분 동기화로 받아, 문서가 든 Unity 프로젝트의 분석 엔진 언어 서비스(`LanguageService`)에 넘긴다(§3). 정의 이동, 호버 같은 LSP 기능은 아직 내지 않는다.
- LSP 밖 메시지는 `src/protocol.ts`에 있다. 이름과 타입만 있고, 확장도 이 모듈을 가져다 쓴다.

| 메시지 | 내용 |
|---|---|
| `unityShader/serverStatus` | 서버가 가진 열린 문서와 각 문서의 마지막 버전 |
| `unityShader/projects` | 찾은 Unity 프로젝트(§2): 루트, 에디터 버전, 에디터 설치 폴더, 패키지(이름, lock 버전, source, 폴더, 읽기 전용 여부) |
| `unityShader/documentAnalysis` | 열린 문서 하나(`uri`)의 분석이 읽은 것(§3): 파일 ID, 읽은 파일 ID들(문서가 처음), 찾지 못한 include 문자열. 프로젝트 밖 파일이면 파일 ID가 `null`이다 |

- 확장은 세 요청을 명령 팔레트에 없는 명령 `unityShader.serverStatus`, `unityShader.projects`, `unityShader.documentAnalysis`로 내놓는다. e2e 시험이 이 명령을 쓴다.
- 확장은 `contributes.configurationDefaults`로 Unity가 관리하는 파일을 읽기 전용으로 연다(§3.4).
- 설정은 `unityShader.editorPath` 하나다. Unity 에디터 설치 폴더를 정하고, 비워 두면 자동으로 찾는다. 범위는 `machine-overridable`이다. 설명 문구는 `apps/vscode/package.nls*.json`에 사이트와 같은 10개 언어로 있다.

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
- 에디터 버전은 `ProjectVersion.txt`의 `m_EditorVersion`이다(예: `6000.7.0f1`).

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

- Unity는 PackageCache에 패키지마다 폴더를 하나만 두고, 버전이 바뀌면 옛 폴더를 지운다. 폴더가 여럿 남아 있으면 마지막에 풀린 것, 곧 폴더 수정 시각이 가장 늦은 것을 쓴다.
- `Library/`가 없으면(클론 직후):
  - `builtin` 패키지는 찾은 에디터의 `Resources/PackageManager/BuiltInPackages/<이름>`을 쓴다. 그 폴더의 버전이 lock과 같을 때만 쓴다.
  - 나머지 패키지는 `path: null`이다. Unity로 프로젝트를 한 번 열어야 생긴다.
- lock이 없거나 읽을 수 없으면 `packages: null`이다.
- 2026-12-16에 Unity 6000.7.0f1로 확인했다. 서버가 고른 폴더는 Unity의 `PackageInfo.resolvedPath`와 모두 같았다.
  - 오라클 프로젝트: 29개 패키지
  - 임시 프로젝트: 8개 패키지. embedded, local, local-tarball이 있고, embedded 패키지가 같은 이름의 레지스트리 패키지와 local 패키지를 대신하는 경우가 들어 있다.
  - 단위 시험은 Unity가 그때 쓴 lock을 그대로 쓴다.

### 2.4 다시 읽기

- 서버는 프로젝트 목록을 처음 물을 때 읽는다. 아래 일이 생기면 그 결과를 버리고, 다음에 물을 때 다시 읽는다.
  - 감시하는 파일 가운데 셰이더 소스(§3.3)가 아닌 것이 바뀔 때: `**/ProjectSettings/ProjectVersion.txt`, `**/Packages/manifest.json`, `**/Packages/packages-lock.json`, `**/Library/PackageCache/*/package.json`
  - `unityShader` 설정이 바뀔 때
  - 워크스페이스 폴더가 바뀔 때
- 프로젝트를 다시 읽으면 §3의 분석도 새로 만든다.
- Unity가 패키지를 풀면서 파일을 한꺼번에 바꿔도 다시 읽기는 한 번이다.
- 읽다가 실패하면 다음 요청에서 다시 읽는다.
- 파일 감시는 클라이언트가 동적 등록을 지원할 때만 한다(VS Code는 지원한다). 워크스페이스 폴더 밖의 파일은 감시하지 않는다. 열린 폴더보다 위에 있는 프로젝트나 프로젝트 밖의 local 패키지가 그렇다.

## 3. 파일과 분석

코드는 `libs/language-server/src/project/project-files.ts`와 `project-analyses.ts`에 있다.

### 3.1 파일 ID와 디스크 위치

엔진의 파일 ID는 Unity가 `#include`에 쓰는 논리 경로다. 서버는 프로젝트마다 ID의 뿌리를 디스크 폴더에 잇는다.

| 파일 ID | 디스크 폴더 |
|---|---|
| `Assets/...` | `<프로젝트>/Assets` |
| `Packages/<이름>/...` | Unity가 고른 패키지 폴더(§2.3). 폴더가 없는 패키지의 파일은 없는 것으로 본다 |
| `<BUILTIN>/...` | 에디터의 `Resources/CGIncludes`(Windows·Linux `Editor/Data/Resources/CGIncludes`, macOS `Unity.app/Contents/Resources/CGIncludes`). 에디터를 못 찾으면 없다 |

- 디스크 경로를 ID로 바꿀 때는 가장 깊은 폴더부터 본다. `Library/PackageCache`의 패키지는 프로젝트 폴더 안에 있지만 `Packages/<이름>`이다.
- 어느 폴더에도 없는 파일(프로젝트 밖, `Library/`의 다른 파일)은 ID가 없고 분석하지 않는다.
- Windows에서는 대소문자를 가리지 않고 폴더를 맞춘다. ID의 나머지 부분은 디스크 경로의 대소문자를 따른다.
- Windows의 CGIncludes 위치는 Unity 6000.7.0f1 설치본으로 확인했다. macOS는 확인하지 못했다.

### 3.2 프로젝트마다 언어 서비스 하나

- 프로젝트마다 엔진의 `LanguageService`를 하나 둔다. 두 프로젝트의 `Assets/...`는 ID가 같아도 다른 파일이기 때문이다.
- 호스트(`diskProjectHost`)는 부를 때마다 디스크를 읽는다. 읽은 내용은 언어 서비스가 들고 있다가, 서버가 그 파일이 바뀌었다고 알리면 버린다.
  - 파일 앞의 BOM은 뗀다. 편집기는 BOM 없이 보이므로 위치가 맞아야 한다.
  - 프로젝트 색인이 아직 없으므로 매크로 선언 위치가 없고, 패키지 파일의 색인 문맥도 없다. 연 패키지 파일은 혼자 분석한다.
- 두 프로젝트가 함께 쓰는 파일(프로젝트 밖 local 패키지)은 두 서비스 모두에 문서와 변경으로 넘긴다. 질문은 앞 프로젝트가 답한다.
- 분석은 키워드 없이, 호스트 Pass를 고르지 않고 한다. 렌더링 환경과 미리보기가 생기면 그것을 쓴다.
- 프로젝트를 아직 읽지 않았으면 문서 이벤트는 버린다. 처음 분석이 필요할 때 프로젝트를 읽고, 그때 열린 문서를 모두 넘긴다.

### 3.3 열린 문서와 디스크 변경

- 열린 문서는 디스크 대신 편집기의 버퍼로 분석한다. 저장하지 않은 헤더 수정도 그 헤더를 include하는 셰이더의 분석에 들어간다.
- 문서를 닫으면 다음 분석부터 디스크의 파일을 읽는다.
- 셰이더 소스 `**/*.{shader,compute,hlsl,hlsli,cginc}`를 감시한다. 디스크에서 바뀌거나 생기거나 지워지면 언어 서비스의 `hostFileChanged`를 부른다.
  - 그 파일을 다시 읽고, 찾지 못했던 include는 다시 찾는다.
  - 열린 문서면 버퍼가 우선이므로 아무것도 하지 않는다.
  - 언어 서비스는 분석 결과를 모두 버린다. 어느 단위가 그 파일을 읽었는지 따지지 않는다.
- 다른 확장자의 include 파일, 작업 폴더 밖의 파일(에디터 폴더, 프로젝트 밖 local 패키지)은 디스크 변경을 보지 못한다.
- 분석은 질문이 올 때 한다. 아직 서버가 먼저 보내는 결과(진단 등)가 없어서, 바뀐 파일이 닿는 열린 문서를 골라 다시 분석하지 않는다.
- 한 번 읽은 파일은 닿는 문서가 없어져도 캐시에 남는다.

### 3.4 읽기 전용 파일

확장의 `configurationDefaults`가 `files.readonlyInclude`에 아래 glob을 넣는다. VS Code가 이 파일들을 읽기 전용으로 열고 편집을 막는다. 객체 설정이라 사용자가 적은 값과 합쳐진다.

- `**/Library/PackageCache/**`
- `**/Editor/Data/Resources/CGIncludes/**`, `**/Editor/Data/Resources/PackageManager/BuiltInPackages/**`(Windows·Linux 에디터)
- `**/Unity.app/Contents/Resources/CGIncludes/**`, `**/Unity.app/Contents/Resources/PackageManager/BuiltInPackages/**`(macOS 에디터)

`**/`로 시작하는 glob은 작업 폴더 밖의 에디터 폴더에도 맞는다. VS Code 1.91(Windows)에서 e2e 시험으로 확인했다. embedded와 local 패키지는 편집할 수 있다.

## 4. 묶기와 시험

- `apps/vscode/scripts/build.mjs`는 esbuild로 확장, 서버, e2e 시험을 각각 CJS 파일 하나로 묶는다. 대상은 node20이고 `vscode` 모듈만 밖에 둔다.
- `apps/vscode/scripts/package.mjs`는 VSIX 파일 목록이 예상과 다르면 실패하고, 같으면 `out/`에 VSIX를 만든다.
  - 예상 목록은 17개 파일이다: LICENSE, README, package.json, package.nls 10개, dist 2개. `node_modules`는 들어가지 않는다.
  - 크기는 약 284KB다. 압축 전 크기는 `dist/extension.js` 980KB, `dist/server.js` 838KB(분석 엔진 포함)이고, 축소하지 않는다.
- 단위 시험은 `libs/language-server/tests/`에 있고 `pnpm test:server`로 돌린다. 시험마다 임시 폴더에 작은 Unity 프로젝트를 만든다.
- e2e 시험은 `apps/vscode/tests/e2e/`에 있다.
  - VSIX를 VS Code 1.91의 새 프로필에 설치한다.
  - `fixtures/basic`의 복사본을 연다. 시험이 파일을 고칠 수 있기 때문이다.
  - 확인하는 것:
    - 문서 동기화, 프로젝트 찾기, lock이 바뀌면 다시 읽기, `unityShader.editorPath`를 바꾸면 그 에디터 폴더 쓰기
    - 저장하지 않은 헤더 수정이 그 헤더를 include하는 셰이더의 분석에 들어가고, 닫으면 디스크로 돌아가기
    - 디스크에서 헤더를 만들고 고치고 이름을 바꾸고 지우면 셰이더의 분석이 따라가기
    - 이름만 쓴 include(`UnityCG.cginc`)가 에디터의 CGIncludes에서 찾아지기
    - PackageCache와 작업 폴더 밖 에디터 폴더의 파일이 읽기 전용으로 열리고, 프로젝트 파일은 편집되기
  - 시험마다 확장을 직접 켜므로 앞 시험에 기대지 않는다.
- `pnpm verify:vscode`는 test:server → build → package → e2e 순서로 돌고, `pnpm verify`의 마지막 단계다.
