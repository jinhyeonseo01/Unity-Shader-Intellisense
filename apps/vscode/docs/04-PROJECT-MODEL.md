# 04. 프로젝트 모델

확장은 "열린 폴더 = Unity 프로젝트"로 일한다. 이 문서는 프로젝트를 찾고, 버전과 에디터를 알고, 패키지 파일이 실제로 어디 있는지 정하고, 파일에 ID를 붙이는 규칙이다. 이 층은 언어 서버에 둔다(03 §1).

실제 경로 확인에는 사이트 저장소의 오라클 Unity 프로젝트 `tools/oracle/unity-project`(2026-12-11 당시 Unity 6000.6.11f1, URP 17.6.0)를 썼다.

## 1. Unity 프로젝트 찾기

**판정 기준**: `ProjectSettings/ProjectVersion.txt`, `Packages/manifest.json`, `Assets/`가 함께 있는 폴더.

`.sln`/`.csproj`는 판정 기준으로 쓰지 않는다. Unity의 IDE 패키지(`com.unity.ide.visualstudio` 등)가 만드는 파일이라 없거나 오래됐을 수 있고, 셰이더가 csproj에 들어간다는 보장도 없다. 있으면 "이 폴더를 Unity 프로젝트로 열었다"는 보조 신호로만 쓴다.

| 연 폴더 | 처리 |
|---|---|
| 프로젝트 루트 | 그대로 쓴다 |
| 저장소 루트(프로젝트가 하위 폴더) | 아래로 찾는다. `Library/`, `node_modules/`, `.git/` 등은 건너뛴다 |
| `Assets/` 안쪽 | 위로 올라가며 찾는다 |
| 여러 Unity 프로젝트, 멀티 루트 | 프로젝트마다 `ProjectContext`를 둔다. 파일은 가장 가까운 프로젝트에 속한다 |
| Unity 프로젝트가 아닌 폴더 | 단독 모드(§7) |

- **보여 줄 것**: 상태 표시줄 `Unity 6000.7.0f1 · URP 17.7.0`. 누르면 해석한 패키지 목록과 경로(10 §3).
- **다시 읽을 때**: `ProjectVersion.txt`, `Packages/manifest.json`, `Packages/packages-lock.json`, `Library/PackageCache/*/package.json`이 바뀌면 패키지 표를 다시 만들고 관련 분석과 캐시를 무효화한다.

## 2. Unity 버전과 에디터 위치

- **버전**: `ProjectSettings/ProjectVersion.txt`의 `m_EditorVersion`(예: `6000.7.0f1`).
- **에디터 설치 폴더** 찾는 순서:
  1. 설정 `unityShader.editorPath`
  2. Unity Hub 기본 경로(Windows `C:\Program Files\Unity\Hub\Editor\<버전>`, macOS `/Applications/Unity/Hub/Editor/<버전>`, Linux `~/Unity/Hub/Editor/<버전>`)
  3. Hub 설정에서 고른 설치 폴더의 `<버전>`. Hub는 이 폴더를 설정 폴더의 `secondaryInstallPath.json`에 JSON 문자열로 적는다. Windows(`%APPDATA%\UnityHub`)에서 확인했다(2026-12-16). macOS(`~/Library/Application Support/UnityHub`)와 Linux(`~/.config/UnityHub`)는 Electron 규칙을 따른 것으로 **확인 필요**
  - Hub에서 "Locate"로 더한 에디터 목록(`editors-v2.json`)은 형식을 확인하지 못해 읽지 않는다. 그런 에디터는 설정으로 지정한다.
- **에디터가 필요한 곳**은 두 군데뿐이다.
  - 내장 CGIncludes `<에디터>/Editor/Data/Resources/CGIncludes`(macOS는 앱 번들 안, **확인 필요**). Built-in 셰이더와 `UnityCG.cginc` include에 쓴다.
  - 내장 패키지 원본 `<에디터>/Editor/Data/Resources/PackageManager/BuiltInPackages/<패키지>`. §3의 예비 경로로만 쓴다.
- **에디터를 못 찾으면**: "에디터를 찾지 못해 `UnityCG.cginc` 등 내장 include를 해석할 수 없다"고 알리고 설정으로 안내한다. 이 저장소의 CGIncludes 사본(`Packages/unity-builtin-cgincludes`)은 확장에 넣지 않는다(12 §1 D5, 13 §7).

## 3. 패키지 위치: Unity가 고른 것을 그대로

원칙: **버전이나 폴더를 추측하지 않는다.** Unity가 해석한 결과인 `Packages/packages-lock.json`의 `source`를 따른다.

| `source` | 실제 위치 | 비고 |
|---|---|---|
| `embedded` | lock의 `file:<폴더>`(`Packages/` 아래. 폴더 이름이 패키지 이름과 다를 수 있다) | 가장 우선. Package Manager에서 프로젝트로 가져와 고친 패키지. 편집 가능한 프로젝트 파일 |
| `local` | lock의 `file:` 경로(`Packages/` 기준 상대 경로, manifest와 같다) | 프로젝트 밖일 수 있다. 편집 가능 |
| `local-tarball` | `Library/PackageCache/<패키지>@<해시>/` | 풀린 사본. 읽기 전용 |
| `builtin`, `registry`, `git` | `Library/PackageCache/<패키지>@<해시>/` | 읽기 전용. Unity가 덮어쓴다 |

오라클 프로젝트로 확인한 사실(2026-12-11):
- URP, Core, URP Config, Shader Graph는 lock에서 `"source": "builtin"`이다.
- 그런데도 실제 파일은 `Library/PackageCache/com.unity.render-pipelines.universal@dd3d9560a6c5/`에 풀려 있다. 그 폴더의 `package.json` 버전은 lock과 같았다.
- 즉 프로젝트가 실제로 컴파일하는 사본은 에디터 폴더가 아니라 PackageCache다.

**폴더 찾는 법**: `Library/PackageCache/<이름>@<해시>`(엔진 모듈 `com.unity.modules.*`는 `<이름>`)를 찾는다. `builtin`·`registry`는 그 안 `package.json`의 `version`이 lock과 같아야 한다. `git`·`local-tarball`은 lock의 버전이 URL이나 파일 경로라서 이름으로만 고른다. Unity는 패키지마다 폴더를 하나만 두고 버전이 바뀌면 옛 폴더를 지운다(2026-12-16 확인). 그래도 여럿이면 마지막에 풀린 것을 쓴다.

**`Library/`가 없을 때**(클론 직후, Unity로 한 번도 안 연 상태): `builtin` 패키지는 에디터의 `BuiltInPackages`를 예비로 쓰고, 나머지는 "Unity로 프로젝트를 한 번 열어 주세요"라고 안내한다.

**모든 패키지가 대상이다.** 사이트는 URP, Core, URP Config 셋만 안다. 확장은 lock에 있는 모든 패키지 중 셰이더 파일(`.shader`, `.hlsl`, `.cginc`, `.compute`, `.raytrace` 등)이 있는 것을 같은 규칙으로 다룬다. Shader Graph 라이브러리(`com.unity.shadergraph/ShaderGraphLibrary/...`), VFX, HDRP, 서드파티가 여기에 든다. 엔진이 분석해 본 적 없는 패키지의 정확도는 따로 확인한다(12 R5).

**읽기 전용 패키지의 UX**:
- PackageCache 파일을 열면 읽기 전용으로 연다(편집기 표시와 진단 억제).
- 편집하려 하면 "Package Manager에서 이 패키지를 프로젝트로 가져오면(embedded) 편집할 수 있다"고 안내한다.
- 가져온 뒤에는 lock이 바뀌므로 §1의 재읽기로 embedded 사본으로 바뀐다.

확인한 것(Unity 6000.7.0f1, 2026-12-16). 임시 프로젝트를 Unity로 열고 각 패키지의 `PackageInfo.resolvedPath`와 대조했다(12 R1).
- `embedded`는 같은 이름의 레지스트리 패키지와 `local` 패키지(manifest의 `file:`)를 대신한다. lock에는 `"version": "file:<폴더>", "source": "embedded"`로 적힌다.
- `local`은 `"version": "file:../../LocalPkg"`, `local-tarball`은 `"version": "file:<경로>.tgz"`로 적힌다. tarball은 PackageCache의 `<이름>@<해시>`에 풀린다.
- 같은 패키지, 같은 버전의 PackageCache 해시는 프로젝트가 달라도 같았다(`com.unity.ext.nunit@f6178be85c6e`).
- `git` 패키지는 시험하지 않았다.

## 4. 파일 ID = Unity의 논리 경로

사이트의 ID(`<URP>/...`, `virtual:Assets/...`)는 사이트용이다. 확장은 **Unity가 `#include`에 쓰는 논리 경로**를 그대로 ID로 쓴다.

| 파일 ID | 디스크 위치 |
|---|---|
| `Assets/Shaders/MyLit.shader` | `<프로젝트>/Assets/...` |
| `Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl` | §3 표가 정한 폴더 |
| `Packages/com.unity.shadergraph/ShaderGraphLibrary/Functions.hlsl` | 같은 규칙 |
| 내장 CGIncludes(`UnityCG.cginc`) | §2의 에디터 폴더. ID 접두어는 엔진이 정한다(예: `<builtin>/UnityCG.cginc`) |

이점:
- include 문자열과 ID가 같아져 해석이 단순해진다.
- 어떤 패키지든 같은 규칙으로 다룬다.
- 사용자가 보는 경로와 Unity 콘솔 오류의 경로가 같다. 에디터 브리지가 넘기는 컴파일 오류(05 §5)를 그대로 파일에 붙일 수 있다.

LSP 경계에서는 파일 ID ↔ `file://` URI를 서버가 바꾼다. 같은 파일 ID가 두 디스크 위치를 가리키는 일은 없다(§3이 하나를 고른다).

**엔진 변경**: include 해석기의 별칭 표를 없애고 "패키지 이름 → 그 패키지의 루트"를 `ProjectHost`가 주게 한다. 사이트도 같은 논리 경로 ID로 옮기고, 사이트 주소(`/urp/...`)는 사이트 쪽 경로 규칙(`apps/site/src/lib/`)에서 바꾼다. 두 ID 체계를 함께 두지 않는다(06 §6).

## 5. 워크스페이스: 실제 폴더

사이트의 가상 워크스페이스(브라우저 저장소, 템플릿, zip)는 버린다.

| 대상 | 다루는 법 |
|---|---|
| `Assets/**`의 셰이더 파일 | 프로젝트 파일. 편집 가능. `FileSystemWatcher`로 생성·삭제·이름 변경 반영 |
| embedded, local 패키지 | 프로젝트 파일과 같다 |
| PackageCache, 에디터 폴더 | 읽기 전용 라이브러리. 탐색기·검색에서는 기본으로 숨기고, 정의 이동·참조·"셰이더 라이브러리" 뷰(10)에서 연다 |
| `Library/`, `Temp/`, `obj/`, `Logs/`, `UserSettings/` | 무시. PackageCache는 해석에만 쓴다 |
| 열린 편집 중 버퍼 | 디스크 대신 overlay. 저장 안 한 내용도 그 파일을 include하는 다른 파일 분석에 반영된다 |
| `.meta` | 무시. GUID → 경로 표(05 §2, 머티리얼 찾기)를 만들 때만 읽는다 |
| Shader Graph 셰이더 | 디스크에 HLSL이 없다. `Temp/`의 "View Generated Shader" 파일을 열었을 때만 분석한다 |

## 6. Unity 버전별 데이터

엔진에는 Unity 한 버전에서 만든 데이터가 있다. 확장은 여러 버전의 프로젝트를 다루므로 버전 축을 둔다.

| 데이터 | 지금 | 확장 |
|---|---|---|
| 주입 define 표 `unit/unity-defines.generated.ts` | 6000.7.0f1 실측 하나 | 지원 범위(01 §5)의 버전마다 실측 표. 고르는 규칙은 "같은 버전 > 같은 마이너의 가장 가까운 버전 > 가장 가까운 실측". 에디터 브리지가 있으면 그 에디터에서 받은 값을 쓴다 |
| 렌더링 환경 모델 `rendering-environment.ts` | URP 17.7 필드 | URP 버전별 필드 대응표. 모르는 버전은 아는 필드만 읽고 나머지는 "모름" |
| intrinsic·메서드 표 `types/builtins.ts`, `builtin-signatures.ts` | HLSL 언어 기준 | 버전 축 없음. Shader Model별 사용 가능 여부를 더한다(08 §4) |
| 심볼 설명 `libs/engine/data/symbol-descriptions.json` | URP 17.x 기준 651개 | 이름이 같으면 그대로 쓴다. 정의가 크게 다른 버전은 표시하지 않는 규칙을 둔다(**확인 필요**) |

## 7. 단독 모드 (Unity 프로젝트가 아닌 폴더)

`.hlsl`만 모은 폴더를 열었을 때.
- 사용자가 고른 Unity 버전의 패키지를 쓴다. 설치된 에디터의 `BuiltInPackages`에서 읽는다. 에디터가 없으면 include 해석 없이 파일 하나만 분석하고 그렇게 표시한다.
- 정의·호버·완성은 파일 안과 해석된 include 안에서 동작한다.
- 환경은 사이트처럼 프리셋으로 고른다.
