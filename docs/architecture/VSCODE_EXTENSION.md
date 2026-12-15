# VS Code 확장과 언어 서버

VS Code 확장 "Shader IntelliSense for Unity"가 지금 하는 일을 적은 문서다. 아직 내지 않았고, 앞으로 할 일의 계획은 `apps/vscode/docs/`(한국어)에 있다. 코드는 `apps/vscode/`(클라이언트)와 `libs/language-server/`(서버)에 있다. 코드와 다르면 코드가 맞고, 이 문서를 고친다.

## 1. 프로세스와 메시지

- 확장(`apps/vscode/src/extension.ts`)은 `hlsl`이나 `shaderlab` 파일이 열리면 켜진다. 번들한 서버 `dist/server.js`를 Node 프로세스로 띄우고 IPC로 잇는다.
- 언어는 VS Code에 원래 있는 것을 쓰고 새로 등록하지 않는다. `.hlsl`, `.hlsli`, `.cginc`, `.compute`는 `hlsl`, `.shader`는 `shaderlab`이다.
- 서버(`libs/language-server/src/server.ts`)는 열린 문서를 증분 동기화로 받는다. 분석 엔진은 아직 쓰지 않는다.
- LSP 밖 메시지는 `src/protocol.ts`에 있다. 이름과 타입만 있고, 확장도 이 모듈을 가져다 쓴다.

| 메시지 | 내용 |
|---|---|
| `unityShader/serverStatus` | 서버가 가진 열린 문서와 각 문서의 마지막 버전 |
| `unityShader/projects` | 찾은 Unity 프로젝트(§2): 루트, 에디터 버전, 에디터 설치 폴더, 패키지(이름, lock 버전, source, 폴더, 읽기 전용 여부) |

- 확장은 두 요청을 명령 팔레트에 없는 명령 `unityShader.serverStatus`와 `unityShader.projects`로 내놓는다. e2e 시험이 이 명령을 쓴다.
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
  - 감시하는 파일이 바뀔 때: `**/ProjectSettings/ProjectVersion.txt`, `**/Packages/manifest.json`, `**/Packages/packages-lock.json`, `**/Library/PackageCache/*/package.json`
  - `unityShader` 설정이 바뀔 때
  - 워크스페이스 폴더가 바뀔 때
- Unity가 패키지를 풀면서 파일을 한꺼번에 바꿔도 다시 읽기는 한 번이다.
- 읽다가 실패하면 다음 요청에서 다시 읽는다.
- 파일 감시는 클라이언트가 동적 등록을 지원할 때만 한다(VS Code는 지원한다). 워크스페이스 폴더 밖의 파일은 감시하지 않는다. 열린 폴더보다 위에 있는 프로젝트나 프로젝트 밖의 local 패키지가 그렇다.

## 3. 묶기와 시험

- `apps/vscode/scripts/build.mjs`는 esbuild로 확장, 서버, e2e 시험을 각각 CJS 파일 하나로 묶는다. 대상은 node20이고 `vscode` 모듈만 밖에 둔다.
- `apps/vscode/scripts/package.mjs`는 VSIX 파일 목록이 예상과 다르면 실패하고, 같으면 `out/`에 VSIX를 만든다.
  - 예상 목록은 17개 파일이다: LICENSE, README, package.json, package.nls 10개, dist 2개. `node_modules`는 들어가지 않는다.
  - 크기는 약 219KB다. 압축 전 크기는 `dist/extension.js` 980KB, `dist/server.js` 447KB이고, 축소하지 않는다.
- 단위 시험은 `libs/language-server/tests/`에 있고 `pnpm test:server`로 돌린다. 시험마다 임시 폴더에 작은 Unity 프로젝트를 만든다.
- e2e 시험은 `apps/vscode/tests/e2e/`에 있다.
  - VSIX를 VS Code 1.91의 새 프로필에 설치한다.
  - `fixtures/basic`의 복사본을 연다. 시험이 파일을 고칠 수 있기 때문이다.
  - 확인하는 것: 문서 동기화, 프로젝트 찾기, lock이 바뀌면 다시 읽기, `unityShader.editorPath`를 바꾸면 그 에디터 폴더 쓰기.
  - 시험마다 확장을 직접 켜므로 앞 시험에 기대지 않는다.
- `pnpm verify:vscode`는 test:server → build → package → e2e 순서로 돌고, `pnpm verify`의 마지막 단계다.
