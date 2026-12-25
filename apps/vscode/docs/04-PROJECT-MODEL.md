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

- **보여 줄 것**: 언어 상태 항목(`{}`) `Unity 6000.7.0f1 · URP 17.7.0`, 설정을 못 읽었거나 에디터를 못 찾으면 경고(10 §1). 누르면 해석한 패키지 목록과 경로(10 §3).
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

**버전**: `builtin`·`registry`는 lock의 버전이다. `embedded`·`local`·`local-tarball`·`git`은 찾은 폴더의 `package.json`에서 읽는다. 프로젝트 안에 복사한 URP도 이 버전으로 측정한 규칙과 맞춰 본다.

**`Library/`가 없을 때**(클론 직후, Unity로 한 번도 안 연 상태): `builtin` 패키지는 에디터의 `BuiltInPackages`를 예비로 쓰고, 나머지는 "Unity로 프로젝트를 한 번 열어 주세요"라고 안내한다.

**모든 패키지가 대상이다.** 사이트는 URP, Core, URP Config 셋만 안다. 확장은 lock에 있는 모든 패키지 중 셰이더 파일(`.shader`, `.hlsl`, `.cginc`, `.compute`, `.raytrace` 등)이 있는 것을 같은 규칙으로 다룬다. Shader Graph 라이브러리(`com.unity.shadergraph/ShaderGraphLibrary/...`), VFX, HDRP, 서드파티가 여기에 든다. 엔진이 분석해 본 적 없는 패키지의 정확도는 따로 확인한다(12 R5).

**읽기 전용 패키지의 UX**:
- PackageCache와 에디터 `BuiltInPackages`의 파일은 실제 파일 그대로 연다. 가상 문서(`unity-package:` 같은 스킴)로 열면 git·검색·다른 확장이 보는 경로와 달라진다.
- 확장이 `contributes.configurationDefaults`로 `files.readonlyInclude`에 두 위치의 glob을 넣어, VS Code가 읽기 전용으로 표시하고 편집을 막는다. 객체 설정이라 사용자가 적은 값과 합쳐진다. `**/`로 시작하는 glob이 작업 폴더 밖의 에디터 폴더에도 맞는다(VS Code 1.91, Windows, e2e 시험으로 확인). 서버는 이 파일들의 진단을 억제한다.
- 1.91에는 읽기 전용 안내 문구를 바꾸는 API가 없다. "Package Manager에서 이 패키지를 프로젝트로 가져오면(embedded) 편집할 수 있다"는 안내를 어디에 보일지는 10에서 정한다.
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
| PackageCache, 에디터 폴더 | 읽기 전용 라이브러리. VS Code 탐색기·검색에서는 기본으로 숨기고, 정의 이동·참조·사이드바의 파일 탐색기(10 §2.3)에서 연다 |
| `Library/`, `Temp/`, `obj/`, `Logs/`, `UserSettings/` | 무시. PackageCache는 해석에만 쓴다. 브리지의 `Library/ShaderIntelliSense/`와 빌드 결과 `Temp/shader-stripping.json`은 서버가 따로 읽는다(05 §4.2, §5) |
| 열린 편집 중 버퍼 | 디스크 대신 overlay. 저장 안 한 내용도 그 파일을 include하는 다른 파일 분석에 반영된다 |
| `.meta` | 무시. GUID → 경로 표(05 §2, 머티리얼 찾기)를 만들 때만 읽는다 |
| Shader Graph 셰이더 | 디스크에 HLSL이 없다. `Temp/`의 "View Generated Shader" 파일을 열었을 때만 분석한다. [16 §6](16-UNITY-BRIDGE-NEXT.md#6-shader-graph8c)에서 바꾼다 |

**파일 역할.** 서버는 파일을 셋으로 나눈다. 한 파일이 둘을 겸할 수 있다(열린 헤더는 열린 파일이면서 호스트의 의존 파일이다). shader-validator의 언어 서버(`server_file_cache.rs`)와 같은 구분이다.

| 역할 | 무엇 | 서버가 하는 일 |
|---|---|---|
| 열린 파일 | 편집기가 연 파일(`didOpen`) | 내용은 overlay. 진단, 흐리게, 시맨틱 토큰을 보낸다 |
| 호스트 | 열린 헤더를 분석할 문맥이 되는 `.shader`의 Pass(05 §3.2) | 열려 있지 않아도 분석한다. 그 결과로 헤더의 진단과 흐리게를 만든다 |
| 의존 파일 | include로만 들어온 파일 | 디스크에서 읽고 감시한다. 진단은 보내지 않는다 |

**바뀐 파일의 전파.**
- include 방향은 두 이름으로 부른다. **included**는 이 파일이 include하는 파일(아래), **includer**는 이 파일을 include하는 파일(위)이다. 코드의 함수 이름도 이 방향을 따라 짓는다.
- 파일이 바뀌면(편집, 디스크 변경, 생성·삭제·이름 변경) 그 파일이 include 닫힘에 든 열린 파일과 호스트를 다시 분석한다. 프로젝트 색인(09) 전에는 열린 파일과 호스트의 include 닫힘에서 찾고, 색인 뒤에는 역 include 그래프(09 §4)와 열린 버퍼의 최신 의존 경로를 함께 쓴다.
- include가 확인한 경로에 파일이 생기면 다시 분석한다. 찾지 못한 헤더가 생기거나 내장 헤더보다 먼저 찾는 경로에 파일이 생기는 경우를 포함한다.
- 재사용할 수 있는 전처리 상태는 06 §3.2, 색인에 반영할 수 있는 입력과 무효화 범위는 09 §6을 따른다.
- 어느 열린 파일이나 호스트에서도 닿지 않게 된 의존 파일은 캐시에서 뺀다.

## 6. Unity 버전별 데이터

Unity 6000.7.0f1과 6000.7.1f1(URP·Core 17.7.0)을 측정했다. 새 버전의 데이터를 더할 때 기존 프로젝트가 사용하던 값은 보존한다. 6000.7보다 오래된 버전의 데이터는 만들지 않는다.

| 데이터 | 지금 | 새 버전이 나오면 |
|---|---|---|
| 주입 define 표 `unit/unity-defines.generated.ts` | 공통 표와 6000.7.0의 PS5 기본 define 차이. 측정하지 않은 새 패치는 최신 표를 쓴다 | 새 측정에서 달라진 항목을 보존한다. 여러 마이너를 지원할 때는 같은 버전, 같은 마이너의 가장 가까운 버전, 가장 가까운 실측 순으로 고른다 |
| `UNITY_VERSION` 값 | 프로젝트의 에디터 버전(`ProjectVersion.txt`)으로 계산 | 에디터가 내는 값과 대조한다 |
| 렌더링 환경 모델 `profile/rendering-environment.ts` | URP 17.7 필드 | URP 버전별 필드 대응표. 모르는 버전은 아는 필드만 읽고 나머지는 "모름" |
| intrinsic·메서드 표 `types/builtins.ts`, `builtin-signatures.ts` | HLSL 언어 기준 | 버전 축 없음. Shader Model별 사용 가능 여부를 더한다(08 §4) |
| 심볼 설명 `libs/engine/data/symbol-descriptions.json` | URP 17.x 기준 1,589개 | 이름이 같으면 그대로 쓴다. 정의가 크게 다른 버전은 표시하지 않는 규칙을 둔다(**확인 필요**) |

**버전에 묶이는 것을 줄인다(12 D37).** 표의 규칙은 아래 순서로 다룬다.

1. **프로젝트에서 읽는다.** Pass의 키워드와 선택지, include, 함수, 매크로는 셰이더와 설치된 패키지에서 읽는다. 버전별 키워드 목록은 만들지 않는다. 고급 목록의 분류(`profile/keyword-catalog.ts`)에 없는 새 키워드는 분류 없이 보인다.
2. **규칙은 차이만 더한다.** 설정 → 키워드 규칙은 URP의 C#에 있어 파일로 읽을 수 없다. 새 마이너가 나오면 오라클을 다시 돌려 달라진 항목만 그 버전에 묶는다. 달라진 것이 없으면 측정한 버전 목록에만 더한다.
3. **모르는 버전을 표시한다.** 에디터나 URP의 마이너가 측정한 목록에 없으면 가장 가까운 버전의 규칙으로 계산하고, 사이드바의 렌더링 환경 탭과 분석 상태 보고에 "URP 17.8은 아직 측정하지 않아 17.7 규칙으로 계산했다"는 뜻을 보인다. 같은 마이너의 새 패치는 표시하지 않는다.
4. **설치된 URP의 C#과 대조한다.** 환경 모델이 읽는 필드 이름과 켜는 키워드 이름이 프로젝트의 URP 소스에 없으면 그 항목을 "모름"으로 표시한다. 이름이 바뀐 필드를 기본값으로 읽고도 조용히 넘어가는 일을 막는다. 17.7.0의 C#은 748개 파일을 0.15초에 읽었고 거짓 경고가 없었다. 측정한 버전을 Unity가 받은 그대로 쓰면 읽지 않는다. 측정하지 않은 마이너와, 프로젝트 안의 고칠 수 있는 사본에서만 대조한다.
5. **브리지가 있으면 설정값은 Unity의 것을 쓴다.** 키워드는 그 값에 규칙을 적용해 계산한다. Unity의 전역 키워드는 카메라와 장면을 타서 규칙과 대조할 수 없다([15 §5](15-STAGE-5-UNITY-BRIDGE.md#5-5a의-결과)).

규칙은 브리지가 있어도 필요하다. 브리지는 에디터의 지금 상태만 알고, 다른 품질 레벨이나 플랫폼의 미리보기는 규칙으로 계산한다.

사이트가 다음 버전으로 갈아타기 전에 주입 define의 차이가 플랫폼 기본값 이외에도 있는지 확인한다. 타깃·스테이지·pragma나 URP 필드가 달라지면 해당 표도 프로젝트 버전으로 고르게 한다.

## 7. 단독 모드 (Unity 프로젝트가 아닌 폴더)

`.hlsl`만 모은 폴더를 열었을 때(4k).
- 설치된 에디터의 `BuiltInPackages`를 쓴다. 버전은 폴더 설정 `unityShader.standalone.unityVersion`으로 고르고, 고르지 않으면 가장 새 에디터를 쓴다고 표시한다(12 D36).
- 에디터가 없거나 쓰지 않기로 하면 파일을 하나씩 분석하고 그렇게 표시한다. 패키지에 있어야 할 이름을 오류로 알리지 않는다.
- 정의·호버·완성은 파일 안과 해석된 include 안에서 동작한다. 폴더 전체를 색인하지 않는다.
- 환경은 품질 레벨 자리에서 URP 템플릿 프리셋(PC, Mobile)이나 URP 없음으로 고른다.
- 폴더가 Unity 패키지면(`package.json`의 이름) 자기 파일을 `Packages/<이름>/...`으로도 include한다.
