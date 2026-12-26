---
title: Unity 셰이더 패키지 갱신 절차
status: active
updated: 2026-12-19
current: Unity 6000.7.1f1 / URP·Core 17.7.0
---

# Unity 셰이더 패키지 갱신 절차

IDE가 보여주고 색인하는 셰이더 원본(`Packages/`)을 새 Unity 버전으로 교체하는 절차다. 새 Unity 버전이 나오면 이 순서대로 진행한다.

## 1. 원칙

- **원본은 Unity 에디터에 내장된 패키지다.** Unity 6부터 URP와 Core는 에디터 설치본에 같이 들어 있다(`Editor/Data/Resources/PackageManager/BuiltInPackages/`). 패키지 레지스트리나 GitHub에서 따로 받지 않는다.
- **셰이더 소스만 가져온다.** 가져오는 경로는 `ShaderLibrary/`, `Shaders/`, `package.json`, 라이선스, CHANGELOG이다. C# 런타임·에디터 코드, 테스트, 샘플, `.meta` 파일은 가져오지 않는다.
- **버전은 하나만 둔다.** 사이트는 최신 Unity 버전 하나의 소스만 보이고 색인한다. LTS를 기다리지 않고 새 버전이 나오면 이 절차로 갈아타며, 이전 버전 페이지를 따로 남기지 않는다. 버전마다 거의 같은 페이지가 생기면 Cloudflare Pages 무료 플랜의 파일 수 한도(2만 개)와 검색엔진 중복 콘텐츠 문제가 함께 생긴다(2026-12-02 결정)
- **VS Code 확장의 측정 데이터는 버전마다 남긴다.** 측정 뒤 `git diff -- libs/engine/src/unit/unity-defines.generated.ts`로 버전 외의 차이를 확인한다. 동일한 값은 공유한다. 이전 패치에만 있는 플랫폼 기본 define은 `summarize-define-probe.mjs`의 `previousPlatformDefines`에 보존하고 두 버전의 분석을 시험한다. 새로 생긴 define을 이전 패치에서 빼거나 다른 표도 구분해야 하면 해당 규칙까지 확장한 뒤 갱신한다(원칙: [VSCODE_DECISIONS.md](../architecture/VSCODE_DECISIONS.md) §3 "Unity 버전").
- **덮어쓰지 않고 교체한다.** 패키지 폴더를 지우고 다시 복사한다. 삭제된 파일이 남지 않게 하기 위해서다.
- **출처를 기록한다.** 에디터 버전, 패키지 버전, sha1, 파일 수를 `Packages/UNITY_PACKAGE_SOURCE.json`에 남긴다.
- **생성 데이터는 원본에서만 만든다.** 패키지를 교체한 뒤에는 이전 생성 결과를 입력으로 쓰지 않고 `Packages/`에서 처음부터 다시 생성한다.

## 2. 대상 패키지

| 패키지 | 파일 ID 루트 | 가져오는 경로 |
|---|---|---|
| `com.unity.render-pipelines.core` | `Packages/com.unity.render-pipelines.core` | `ShaderLibrary/`, `Shaders/`, `Runtime/`의 셰이더 파일만(`Blit.hlsl` 등), 메타 문서 |
| `com.unity.render-pipelines.universal` | `Packages/com.unity.render-pipelines.universal` | `ShaderLibrary/`, `Shaders/`, `Runtime/`의 셰이더 파일만, 메타 문서 |
| `com.unity.render-pipelines.universal-config` | `Packages/com.unity.render-pipelines.universal-config` | `Runtime/ShaderConfig.cs.hlsl`(URP가 include하는 셰이더 옵션), 메타 문서 |
| 에디터 내장 CGIncludes (패키지 아님) | `<BUILTIN>` | `Editor/Data/Resources/CGIncludes/`의 `.cginc`·`.hlsl`(`.glslinc` 제외) → `Packages/unity-builtin-cgincludes/` |

패키지를 추가하려면 `tools/sync-unity-packages.mjs`의 `PACKAGES`에 이름을 넣는다. 기본으로 가져오는 경로는 `SYNC_ENTRIES`이고, 패키지별로 `entries`를 지정할 수 있다. 새 패키지를 넣으면 저장소 폴더를 `libs/engine/src/preprocess/include-resolver.ts`(`PACKAGE_SOURCE_DIRS`)에 추가한다. 생성기·검사 도구·테스트는 `PACKAGE_SOURCE_DIRS`를 읽는다. 디스크의 패키지 파일을 여는 코드는 `tools/_lib/package-source-files.mjs`(`createPackageSourceFiles`) 하나다. Unity 실측 도구는 Unity가 출력에 적는 패키지 이름으로 파일을 찾으므로 목록이 따로 있다. `tools/oracle/build-preprocess-oracle.mjs`의 `PACKAGE_ALIASES` 하나이고 `check-oracle.mjs`도 이것을 읽는다.

**`<BUILTIN>`도 패키지 파일처럼 분석하고 페이지를 만든다**(2026-11-26. 그전에는 연결 전용이었다). 일부 패키지 셰이더(Core·URP 폴백 셰이더, SpeedTree 입력)가 `UnityCG.cginc`, `SpeedTreeWind.cginc` 등을 include하고, CGPROGRAM 패스는 Unity가 `HLSLSupport.cginc`·`UnityShaderVariables.cginc`·`UnityShaderUtilities.cginc`를 자동으로 include하므로 가져온다.
- include 해석: 패키지·상대 경로에서 못 찾은 이름을 `<BUILTIN>`에서 찾는다(Unity의 CGIncludes 검색 경로와 같음)
- 전처리기는 패키지 파일처럼 내용을 펼친다. 그래서 이를 include하는 unit의 이름이 `<BUILTIN>` 정의로 해석된다
- 색인 생성기는 패키지 파일과 같은 규칙으로 분석 문맥을 정한다. 패스가 include하면 그 패스(host), 아니면 단독. 단독 `.cginc`는 Unity가 CGPROGRAM 안에서만 컴파일하므로 CG 패스와 같은 자동 include 3개를 앞에 붙인다(`standaloneSegments`)
- 파일 페이지 `/builtin/<경로>/`, 폴더 목록, 심볼 페이지, sitemap에 들어간다. 버전 표기는 패키지 버전이 아니라 에디터 버전(`manifest.editorVersion`)이다

## 3. 절차

### 3.1 새 에디터 설치
1. Unity Hub로 대상 버전을 설치한다(예: `6000.7.0f1`). 모듈은 추가하지 않아도 된다.
2. 설치 경로를 확인한다. 현재 PC의 Hub 설치 경로는 `D:\Files\Unity\Unity Editor\`이다(`%APPDATA%\UnityHub\secondaryInstallPath.json`에 적혀 있다).
3. 내장 패키지 버전을 확인한다.
   ```powershell
   Get-Content "D:\Files\Unity\Unity Editor\<버전>\Editor\Data\Resources\PackageManager\BuiltInPackages\com.unity.render-pipelines.universal\package.json" | Select-String '"version"'
   ```

### 3.2 변경 범위 미리 보기
4. 작업 트리가 깨끗한지 확인한다(`git status`). 패키지 교체는 커밋 하나로 따로 둔다.
5. dry-run으로 가져올 파일 수를 확인한다.
   ```powershell
   node tools/sync-unity-packages.mjs --editor "D:/Files/Unity/Unity Editor/<버전>" --dry-run
   ```

### 3.3 동기화
6. 동기화를 실행한다.
   ```powershell
   node tools/sync-unity-packages.mjs --editor "D:/Files/Unity/Unity Editor/<버전>"
   ```
7. `Packages/UNITY_PACKAGE_SOURCE.json`에 새 에디터 버전과 패키지 버전이 기록되었는지 확인한다.

### 3.4 변경 내용 검토
8. 추가되거나 삭제된 셰이더 파일을 확인한다.
   ```powershell
   git status --short Packages
   ```
9. 실제 내용 변경만 본다. 줄바꿈 차이는 무시한다.
   ```powershell
   git diff --ignore-cr-at-eol --stat -- Packages
   ```
10. CHANGELOG(`Packages/com.unity.render-pipelines.universal/CHANGELOG.md`)에서 셰이더 관련 항목을 훑어본다. 새 키워드, 이름이 바뀐 함수, 새 플랫폼 분기(예: 17.6.0의 `UNITY_PLATFORM_META_QUEST`)를 메모한다. CHANGELOG에 없는 큰 구조 변경도 있다(17.7.0: `*.deprecated.hlsl`·`*Features.hlsl` 분리, `USE_*_INTERPOLATOR` 플래그, `_`가 없는 키워드 집합). `git diff --ignore-cr-at-eol --stat`에서 많이 바뀐 파일을 직접 읽는다.

### 3.5 버전에 묶인 값 갱신
11. 다음 항목을 새 버전 기준으로 고친다.
    - `tools/oracle/unity-project/Packages/manifest.json`의 `com.unity.render-pipelines.universal` 버전을 새 패키지 버전으로 바꾼다. Unity 실측(3.6)보다 먼저 한다. 에디터 내장 패키지와 버전이 다르면 Unity가 프로젝트를 열 때 패키지를 못 찾는다
    - `README.md`의 웹 버전 소개(본문, 비교표, 패키지 표)와 번역본, `apps/vscode/README.md`의 웹 버전 소개. 저장소에서 손으로 고치는 버전 표기는 이것뿐이다
    - 키워드 목록(`libs/engine/src/profile/keyword-catalog.ts`)과 프리셋(`highlight-macro-controls.ts`): 새로 생긴 키워드나 없어진 키워드를 반영한다. `pnpm check:keywords`가 어긋난 곳을 알려 준다. 없어진 키워드는 지운다(옛 이름을 남기지 않는다)
    - 심볼 설명(`libs/engine/data/symbol-descriptions.json`): 새 버전에서 페이지가 없어진 이름은 지운다. `pnpm check:site`(`check:seo-indexability`)가 "symbol description has no symbol page"로 알려 준다. 함수가 지워졌거나, 정의가 기본 프로파일에서 비활성인 분기로 옮겨진 경우다(17.7.0의 `_MIXED_LIGHTING_SUBTRACTIVE`)
    - 렌더링 환경(`rendering-environment.ts`): 새 전역 키워드가 URP 설정이나 Renderer Feature에서 켜지면 규칙과 근거(C# 파일)를 더하고 `RENDERING_ENVIRONMENT_KEYWORDS`, 설정 컨트롤(`rendering-environment-controls.ts`), 환경 실측 사례(`environment-cases.mjs`)에 넣는다. 켜는 곳은 에디터의 `BuiltInPackages/com.unity.render-pipelines.universal/Runtime`에서 `ShaderGlobalKeywords.<이름>`과 `SetKeyword`로 찾는다
12. 다음은 버전마다 고치지 않는다. 고칠 일이 생기면 그 코드를 버전에서 떼어 낸다.
    - 색인 폴더 이름(생성기가 URP `package.json`의 버전과 내용 해시로 정한다), 사이트에 보이는 에디터·패키지 버전(색인 manifest에서 읽는다), `UNITY_SOURCE_EDITOR_VERSION`(실측 define 표의 `unityVersion`)
    - 테스트와 검사 도구의 패키지 줄 번호. 줄 번호를 적지 않고 그 줄의 글자로 찾는다(`tools/_lib/package-lines.ts`의 `packageLineWith`). 코드가 옮겨지기만 했으면 그대로 통과하고, 글자가 없어졌으면 어느 글자를 못 찾았는지 알려 준다. 새 테스트도 패키지 줄은 이렇게 가리킨다
    - 테스트 이름과 주석에 패키지 버전을 적지 않는다. 버전이 적힌 것은 다음 갱신 때 틀린 말이 된다
    - 워크스페이스 템플릿 문구는 "Unity 6 / URP 17"처럼 주 버전만 적는다. 주 버전이 바뀔 때만 고친다(`apps/site/src/i18n/*/ui.ts`, `libs/engine/src/shaderlab/file-templates.ts`)
    - builtin 데이터(intrinsic, 객체 메서드)는 Unity 버전이 아니라 HLSL/DXC 버전에 묶여 있다

### 3.6 재생성과 검증

전처리 기본 표본과 렌더링 환경 표본은 각각 줄·조건부 줄·파일 일치율 100%를 유지한다. 원본 파일이 빠지거나 한 줄이라도 어긋나면 검사에 실패한다. 대조 방법을 바꿀 때는 `--write`로 저장한 두 결과에서 사례 수와 실제 비교 줄 수(`comparedLines`, `conditionalLines`)도 확인한다.

Unity는 전처리 출력의 맨 앞에서 키워드 상수에 셰이더의 줄 번호를 붙인다. 이 상수만 있는 첫 블록은 원문으로 세지 않는다. Unity 6000.7.1f1에서 URP의 대체 셰이더가 다시 Core의 `FallbackShader.shader`를 가리킨다. 이 경우 원시 출력의 첫 블록이 17행을 차지하지만, 실제 17행의 매크로는 빈 문자열로 풀린다. 대조기는 패키지 전체에서 대체 셰이더를 찾고 저장소에 동기화한 내장 CGIncludes까지 읽는다. `--sources`로 PackageCache를 지정할 때도 내장 헤더는 저장소에서 읽으므로 에디터 버전을 먼저 맞춘다.

- Unity 실측 데이터를 새 에디터로 다시 뽑는다. 모두 `tools/oracle/unity-project`를 배치 실행하고, 실행 뒤에는 `git checkout -- tools/oracle/unity-project/Assets/UniversalRenderPipelineGlobalSettings.asset`으로 Unity가 고친 설정 파일을 되돌린다. 새 에디터로 처음 열 때 Unity가 프로젝트 에셋을 올리는 변경(예: `DefaultVolumeProfile.asset`)은 커밋한다. 아래 순서대로 한다
  - 주입 define: `DefineProbe.Run`·`DefineProbe.RunExtra` → `node tools/oracle/summarize-define-probe.mjs` → `pnpm check:unity-defines`(절차와 근거: `docs/reviews/unity-injected-defines-2026-12-01.md`). 먼저 하는 까닭: Unity가 새로 넣는 define이 있으면 분석기가 그 값을 알아야 나머지 대조가 맞는다. 17.7.0은 `KEYWORD_TYPE_FLAG_SPECIALIZED_VARIANTS`·`KEYWORD_TYPE_FLAG_RUNTIME_BRANCHING`을 새로 넣었고 `<키워드>_KEYWORD_DECLARED`의 값이 플래그 비트(`(1 << 0)`)가 되었다. 이 값을 모르면 `#if (X_KEYWORD_DECLARED & KEYWORD_TYPE_FLAG_...)` 구간이 모두 비활성으로 잘못 나온다
  - 전처리 정답: `-executeMethod OracleExport.Run` → `pnpm oracle:build` → `pnpm check:oracle` → `node --import ./tools/_lib/ts-register.mjs tools/checks/check-oracle.mjs --adapter core`(다른 스테이지·플랫폼·키워드까지 모든 사례, 약 40초. `program text`가 100%인지 본다)
  - 렌더링 환경 정답: `node --import ./tools/_lib/ts-register.mjs tools/oracle/environment-cases.mjs` → `EnvironmentOracle.Run` → `pnpm oracle:build --raw environment-raw --out tools/checks/oracle/preprocess/environment-oracle.json` → `pnpm check:environment-oracle`
  - 언어 서버: 오라클 프로젝트의 `ProjectVersion.txt`와 설치된 에디터가 일치하는지 확인하고 `pnpm review:server-sample --out .cache/server-sample.md`를 실행한다. 기존 판정표는 보존한다. `CGIncludes`가 없으면 측정이 중단된다.
  - 두 정답 도구는 Unity의 `PreprocessVariant`에 넘길 키워드에 `_` 없는 키워드 집합의 첫 키워드를 더한다(`Assets/Editor/VariantKeywords.cs`). Unity는 그런 집합에 키워드가 하나도 없는 변형을 만들지 않지만 `PreprocessVariant`는 받은 목록을 그대로 쓰기 때문이다. 한 파일만 크게 어긋나면(`worst`) 먼저 그 파일의 `#pragma` 집합과 요청 키워드를 본다
  - 워크스페이스 템플릿: `pnpm oracle:templates --unity <Unity.exe>`. 템플릿을 새 에디터로 컴파일하되 `*.deprecated.hlsl`의 include guard를 미리 정의해 두므로, URP가 지원 중단으로 옮긴 함수를 템플릿이 쓰면 실패한다. 실패하면 URP 원본(`Shaders/LitForwardPass.hlsl` 등)이 같은 일을 지금 어떻게 하는지 보고 `libs/engine/src/shaderlab/file-templates.ts`를 고친다. 17.7.0에서는 `SurfaceInput.hlsl`(머티리얼이 `_BaseMap`과 `SampleBaseMap`을 직접 선언한다), 두 단계 포그 API(`ComputeFogFactor`·`MixFog` → `BlendDistanceFog`), 인자 하나짜리 `GetMainLight`·`TransformWorldToShadowCoord`·`NormalizeNormalPerPixel`이 지원 중단되었다
  - ShaderLab: `pnpm oracle:shaderlab --unity <Unity.exe>` → `pnpm test:core`. 패키지 `.shader`를 새 에디터가 읽은 대로(Properties, SubShader, Pass) 다시 뽑는다. 파서와 어긋나면 새 ShaderLab 문법인지 본다
  - 머티리얼 키워드: `pnpm oracle:material-keywords --unity <Unity.exe>` → `pnpm test:server`. 머티리얼과 변형이 켜는 키워드를 새 에디터로 다시 잰다. 임시 프로젝트에서 실행하므로 되돌릴 파일이 없다.
  - 새 머티리얼과 URP 프리셋: `pnpm oracle:material-defaults --unity <Unity.exe>` → `pnpm test:core`. 드로어가 켜는 키워드, 한 그룹에서 둘 이상 켰을 때 쓰이는 키워드, URP 인스펙터 설정별 키워드를 다시 잰다. 프리셋은 `libs/engine/data/urp-material-presets.json`에 URP 버전별로 쌓인다. 임시 프로젝트에서 실행한다.
  - Properties와 HLSL: `pnpm oracle:shader-properties --unity <Unity.exe>` → `pnpm test:core`. 속성 값이 HLSL 타입마다 어떻게 읽히는지와 SRP Batcher 판정을 다시 잰다. 화면이 있는 컴퓨터에서 임시 프로젝트로 실행한다.
  - 변형 수: `pnpm oracle:variant-counts --unity <Unity.exe>` → `pnpm test:core`. 빌드가 스테이지마다 만드는 키워드 집합을 다시 잰다. 임시 프로젝트에서 실행한다.
  - 대조가 문턱(`tools/checks/thresholds.json`)에 못 미치면 문턱을 내리지 않고 원인을 찾는다. 바뀌기 전 버전의 결과와 비교하려면 이전 커밋을 `git worktree add`로 따로 꺼내 같은 검사를 돌린다
13. 인덱스를 처음부터 다시 생성한다(`pnpm build:index`). 마지막에 찍히는 해석 오류 수(`parse errors in N analyses, M places`)를 이전 버전과 비교한다. 6000.6.11f1은 43개 분석·38곳, 6000.7.0f1은 46개 분석·38곳이었다. 곳 수가 늘면 `--parse-errors`로 새 문법을 확인한다. 언어 카탈로그(키워드 목록)는 `pnpm gen:unity-language-catalog`로 다시 모은다. `pnpm build`는 `tools/ensure-index.mjs`로 `Packages/`·분석기의 지문이 바뀌었을 때만 색인을 다시 만든다. 배포 전에는 `pnpm release:index`로 배포용 색인(`release/index-v6/`)을 갱신해 커밋한다. Cloudflare Pages는 색인을 만들지 않는다(`DEPLOYMENT.md`).
14. 생성된 manifest의 파일 수가 실제 셰이더 파일 수와 같은지 확인한다.
    ```powershell
    (Get-ChildItem Packages\*\ShaderLibrary, Packages\*\Shaders -Recurse -File -Include *.hlsl,*.shader,*.compute,*.cginc,*.hlsli).Count
    ```
15. 검증 스위트를 실행한다: `pnpm verify`(색인 확인 → `test:core` → `check:index` 결정성 → `check:file-view --profiles` → `check:runtime` → `build` → `check:site`). 무거운 단계는 CPU 코어에 나눠 돈다(`TASK_THREADS`로 조정). 해석 성공률이 이전 버전보다 떨어졌다면 새 문법이나 매크로 패턴이 생겼다는 뜻이므로 원인을 확인한다.
16. `pnpm build`로 사이트 빌드를 확인하고, Cloudflare Pages 한도를 점검한다(`pnpm check:cf-pages-limits`).

### 3.7 커밋
17. 패키지 교체와 생성 데이터를 각각 별도 커밋으로 남긴다.
    - `Update Unity shader packages to <에디터 버전> (URP/Core <패키지 버전>)`
    - `Regenerate shader index for URP/Core <패키지 버전>`
18. 배포할 때 사이트 버전의 MINOR를 올리고, 같은 production 커밋에 패키지 태그 `unity-<에디터 버전>`을 단다. 태그 메시지에는 3.4에서 메모한 변경을 적는다(`DEPLOYMENT.md` §7).

## 4. 문제 해결

| 증상 | 원인과 대처 |
|---|---|
| `BuiltInPackages 폴더가 없습니다` | `--editor`에 에디터 루트(버전 폴더)를 넘겨야 한다. `.../Editor/Data`가 아니다 |
| 줄바꿈 경고(LF→CRLF)가 많이 나온다 | 에디터 원본은 LF이고 저장소는 `* text=auto`다. 커밋 시 정규화되므로 무시해도 된다 |
| Unity 배치 실행이 패키지를 못 찾거나 컴파일 오류로 끝난다 | 오라클 프로젝트의 `Packages/manifest.json` URP 버전이 에디터 내장 버전과 다르다(3.5). 로그(`-logFile`)에서 `error CS`를 찾는다 |
| `check:oracle`이 `_KEYWORD_DECLARED`가 들어간 `#if`에서 어긋난다 | 주입 define 표가 이전 에디터 것이다. DefineProbe부터 다시 돌린다(3.6) |
| `pnpm test:core`가 "has no line with ..."로 실패한다 | 테스트가 가리킨 패키지 코드가 바뀌었다. 새 코드에서 같은 뜻의 줄을 찾아 글자를 고친다. 동작이 바뀌었으면 테스트의 기대값도 고친다 |
| 패키지 버전이 같은데 내용이 바뀌었다 | 같은 패키지 버전이라도 에디터 패치 버전마다 sha1이 다를 수 있다. `UNITY_PACKAGE_SOURCE.json`의 sha1로 구분한다 |

## 5. 갱신 기록

| 날짜 | 에디터 | URP / Core | 셰이더 파일 수 | 비고 |
|---|---|---|---|---|
| 2026-11-21 | 6000.6.8f1 | 17.6.0 / 17.6.0 | 294 (`.hlsl` 218, `.shader` 75, `.compute` 2) | 17.5.0에서 갱신. 추가 파일: URP 10개, Core 3개, 삭제 없음. C# 런타임·에디터·테스트·샘플과 `.meta`는 저장소에서 제거 |
| 2026-11-25 | 6000.6.8f1 | 17.6.0 / 17.6.0 | + `<BUILTIN>` 57 (`.cginc` 56, `.hlsl` 1) | 에디터 내장 CGIncludes를 연결 전용으로 추가. 패키지 내용 변화 없음 |
| 2026-12-02 | 6000.6.11f1 | 17.6.0 / 17.6.0 | 295 (ShaderLibrary·Shaders 기준), Core 파일 235 | 같은 패키지 버전, 내용 변경 8개: Core `ProbeVolume.hlsl`(include 한 줄, `GetIndexData`), `PathTracing.hlsl`·`TraceRayPathTracing.hlsl`·`ProbeOcclusionLightIndexMapping.compute`, URP `Clustering.hlsl`(식 두 줄), `SpeedTree7Billboard.shader`·`TerrainDetailLit.shader`·`WavingGrassBillboard.shader`(GBuffer 패스에 `RenderingLayers.hlsl`·`GBufferOutputFormat.hlsl` include). 추가: Core `Runtime/Upscaling/AlphaUpscale.compute`. 0단계 oracle(`OracleExport`)도 같은 에디터로 다시 뽑았다 |
| 2026-12-15 | 6000.7.0f1 | 17.7.0 / 17.7.0 | 353 (ShaderLibrary·Shaders 기준: `.hlsl` 277, `.shader` 73, `.compute` 3), Core 파일 237, 색인 597 | 17.6.0에서 갱신. 추가 84, 삭제 8(Core SurfaceCache 3, URP Shadow2D 셰이더 5), 내용 변경 213. URP 구조 변경: 함수 원형과 하위 호환 래퍼를 `*.deprecated.hlsl`로, 기능 스위치를 `*Features.hlsl`·`Shaders/Utils/*.hlsl`로 나눴다. 새 키워드: `_FOG_ANALYTIC`·`_FOG_VOLUMETRIC`(`_` 없는 집합), `_VOLUMETRIC_FOG`, `_EXPOSURE`, `_LIGHT_FALLOFF_QUADRATIC`, `_TRANSPARENT_RECEIVE_FOG`. 없어진 키워드: `_MIXED_LIGHTING_SUBTRACTIVE`, `_SCREENSPACEREFLECTIONSCONTRIBUTETRANSPARENT_OFF`, `LOD_FADE_PERCENTAGE`. 심볼 설명 4개 삭제(`PatchCounterSet`, `SetUpSpriteInstanceProperties`, `USE_STRUCTURED_BUFFER_FOR_LIGHT_DATA`, `_MIXED_LIGHTING_SUBTRACTIVE`). 새 주입 define `KEYWORD_TYPE_FLAG_*`. 분석기: 함수 원형과 정의를 구별(`prototype`). 오라클: 전처리 조건부 줄 100%, 렌더링 환경 100% |
| 2026-12-19 | 6000.7.1f1 | 17.7.0 / 17.7.0 | 색인 598 | `ShapeLightTextures.hlsl` 추가, 삭제 없음. Core SurfaceCache 2개와 URP 2D·피사계 심도 7개 변경. PS5 추론 표에서 `UNITY_PLATFORM_SUPPORTS_WAVE_64`가 빠져 6000.7.0에서만 보존한다. 색인 파싱 경고 30개 분석·25곳. 전처리 조건부 줄과 렌더링 환경 일치율 100%, 템플릿 724회 컴파일 성공 |
