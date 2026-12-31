---
title: Unity 셰이더 패키지 갱신 절차
status: active
updated: 2026-12-27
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
    - 렌더링 환경의 규칙과 설정: §4를 따른다. 패키지 버전이 그대로인 에디터 패치에서도 한다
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
  - 실수 모음: `pnpm oracle:mistakes --unity <Unity.exe>` → `pnpm test:cli`. 자주 하는 실수와 맞는 셰이더를 새 에디터가 컴파일하는지 본다. 맞는 셰이더가 실패하면 URP의 함수가 바뀐 것이니 사례를 고친다
  - ShaderLab: `pnpm oracle:shaderlab --unity <Unity.exe>` → `pnpm test:core`. 패키지 `.shader`를 새 에디터가 읽은 대로(Properties, SubShader, Pass) 다시 뽑는다. 파서와 어긋나면 새 ShaderLab 문법인지 본다
  - 머티리얼 키워드: `pnpm oracle:material-keywords --unity <Unity.exe>` → `pnpm test:server`. 머티리얼과 변형이 켜는 키워드를 새 에디터로 다시 잰다. 임시 프로젝트에서 실행하므로 되돌릴 파일이 없다.
  - 새 머티리얼과 URP 프리셋: `pnpm oracle:material-defaults --unity <Unity.exe>` → `pnpm test:core`. 드로어가 켜는 키워드, 한 그룹에서 둘 이상 켰을 때 쓰이는 키워드, URP 인스펙터 설정별 키워드를 다시 잰다. 프리셋은 `libs/engine/data/urp-material-presets.json`에 URP 버전별로 쌓인다. 임시 프로젝트에서 실행한다.
  - Properties와 HLSL: `pnpm oracle:shader-properties --unity <Unity.exe>` → `pnpm test:core`. 속성 값이 HLSL 타입마다 어떻게 읽히는지와 SRP Batcher 판정을 다시 잰다. 화면이 있는 컴퓨터에서 임시 프로젝트로 실행한다.
  - HLSL 규칙: `pnpm oracle:hlsl-rules --unity <Unity.exe>`(약 2분) → `pnpm test:core`. 어떤 코드를 두 컴파일러가 거절하는지 다시 잰다. 임시 프로젝트에서 에디터 3개로 실행한다. 사례를 더했을 때는 `--new`로 새 것만 묻는다.
  - 컴퓨트와 레이 트레이싱: `pnpm oracle:programs --unity <Unity.exe>`(약 2분) → `node tools/oracle/summarize-define-probe.mjs` → `pnpm check:unity-defines` → `pnpm test:core`. 이 셰이더들에 Unity가 정의하는 매크로와 두 컴파일러가 거절하는 코드를 다시 잰다. 임시 프로젝트에서 에디터 3개로 실행한다.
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

## 4. 렌더링 환경 규칙 검토

"이 설정이면 이 키워드가 켜진다"는 규칙은 사람이 URP C#을 읽고 적은 것이다(`libs/engine/src/profile/environment-rules.ts`). 셰이더 소스를 새 버전으로 바꿔도 규칙은 저절로 바뀌지 않으므로 따로 검토한다. 왜 이렇게 하는지는 [VSCODE_DECISIONS.md](../architecture/VSCODE_DECISIONS.md) §3 "Unity 버전"에 있다.

### 4.1 무엇이 올랐는가에 따라 할 일

| 오른 것 | 예 | 할 일 |
|---|---|---|
| 에디터 패치, URP 버전 그대로 | 6000.7.1 → 6000.7.2, URP 17.7.0 | 4.2, 4.3, 4.6의 키워드 실측. 같은 패키지 버전이라도 C#이 바뀔 수 있고, 확장은 `17.7`까지만 비교해서 알아채지 못한다. 셋 다 바뀐 것이 없으면 4.7만 하고 끝낸다 |
| URP 패치 | 17.7.0 → 17.7.1 | 위와 같다 |
| 마이너 | 6000.7 → 6000.8, URP 17.7 → 17.8 | 4.2부터 4.7까지 모두 |
| 주 버전 | URP 17 → 18 | 모두 하고, 4.5의 자리로 감당되는지부터 정한다. 설정 파일의 구조가 바뀌었으면 규칙을 고치기 전에 계획을 적는다 |

순서는 **더하고, 재고, 고친다**이다. 마이너면 새 버전을 먼저 더하고(4.5의 1·2), 규칙을 고치기 전에 새 에디터로 키워드를 잰다(4.6). 어긋난 자리가 고칠 규칙의 목록이다. C#만 읽고 고치면 놓친다. 17.7의 규칙을 처음 쟀을 때 C#을 읽어 적은 규칙에서 틀린 조건이 여럿 나왔다([기록](../reviews/urp-settings-keywords-2026-12-01.md)).

앞 버전의 에디터는 검토가 끝날 때까지 지우지 않는다. C#을 비교할 때 쓴다.

### 4.2 키워드 검사

Unity를 실행하지 않고 C#을 글자로 읽는다. 플랫폼 모듈은 필요 없다. 새 에디터에 든 패키지를 준다.

```powershell
pnpm check:urp-keywords --packages "D:/Files/Unity/Unity Editor/<버전>/Editor/Data/Resources/PackageManager/BuiltInPackages"
```

| 나온 말 | 뜻 | 할 일 |
|---|---|---|
| `no rule, and not in LEFT_OUT` | URP가 켜는 새 키워드다 | 설정, 플랫폼, 장면에 따라 켜지면 규칙을 더한다(4.4). 디버그, XR, 광원이나 그리기 하나에만 쓰이면 `check-urp-keywords.mjs`의 `LEFT_OUT`에 이유와 함께 적는다 |
| `has a rule, but URP no longer switches it` | 키워드가 없어졌거나 켜는 방법이 바뀌었다 | 이름을 URP 전체에서 찾는다. 이름만 바뀌었으면 새 이름의 규칙을 더한다. 앞 버전에는 아직 있으므로 규칙을 지우지 않고 버전을 나눈다(4.5) |
| `in LEFT_OUT, but URP does not switch it` | 뺀 키워드가 없어졌다 | `LEFT_OUT`에서 지운다 |
| `Other conditions` | 키워드에 주는 값이나 그것을 둘러싼 `if`가 다르다. `-`가 전, `+`가 지금이다 | 먼저 읽는다. 규칙의 조건과 비교한다. 변수나 함수의 이름만 바뀐 것도 나온다 |
| `The same conditions in code that changed around them` | 조건의 글자는 같고 함수의 다른 곳이 바뀌었다 | 조건에 쓰인 변수의 계산이 바뀌었는지 본다(4.3). 여백과 주석만 바뀐 것은 나오지 않는다 |

`--update`는 바뀐 자리를 모두 읽고 규칙과 맞춘 뒤에만 준다. 먼저 주면 무엇이 바뀌었는지 볼 수 없다.

### 4.3 C# 비교

```powershell
git diff --no-index --ignore-cr-at-eol -- "<앞 버전>/com.unity.render-pipelines.universal/Runtime" "<새 버전>/com.unity.render-pipelines.universal/Runtime"
```

검사가 알린 자리에서 조건이 무엇에 달렸는지 정한다: 설정(어느 에셋의 어느 필드), 플랫폼, 다른 설정, 장면, Pass 종류.

**검사는 키워드를 켜는 함수만 본다.** 조건을 다른 곳에서 계산하면 놓친다. 예를 들어 `DrawObjectsPass.cs`의 `useSSR`은 텍스처가 있는지만 보고, 그 텍스처를 만들지는 화면 공간 반사의 Feature와 Pass가 정한다. 그래서 마이너 버전부터는 검사가 통과해도 아래 파일의 차이를 읽는다.

| 볼 파일(`Runtime/`) | 볼 것 |
|---|---|
| `Data/UniversalRenderPipelineAsset.cs`, `UniversalRendererData.cs` | 새 필드, 없어진 필드, 바뀐 초기값과 이름(`FormerlySerializedAs`). 파일에 없는 필드는 초기값으로 읽으므로 초기값도 규칙이다 |
| `Settings/` | Graphics 설정(노출, 광원 감쇠 등)의 새 항목과 기본값, 에셋에서 옮겨 온 설정 |
| `RendererFeatures/` | 새 Feature, 설정 필드, `After Opaque` 같은 조건. `#if`로 막혀 있던 실험 기능이 풀렸는지 |
| `UniversalRenderPipeline.cs`, `ForwardLights.cs`, `DeferredLights.cs`, `RenderingLayerUtils.cs` | 광원, 그림자, 렌더링 레이어의 조건 |
| `Overrides/`, Feature 폴더의 `*VolumeSettings.cs` | 키워드에 영향을 주는 Volume의 필드와 기본값, 켜지는 조건(`IsActive`). 예: 화면 공간 반사의 `mode`, SSAO의 세기와 After Opaque |

**값의 자리가 옮겨 가기도 한다.** 필드가 남아 있어도 이제 읽지 않는 값일 수 있다. 17.7의 SSAO Feature에는 After Opaque가 남아 있지만 URP는 Volume의 것을 쓴다. 필드가 아니라 키워드를 켜는 코드에서 거꾸로 따라가 값이 어디서 오는지 본다.

Feature의 스크립트 GUID(`rendering-settings.ts` `SCRIPTS`)는 Unity가 버전이 바뀌어도 지키지만, 새 Feature면 `.cs.meta`에서 읽어 더한다. Unity 쪽 설정(Quality, Player)은 C#에 없으므로 릴리스 노트와 새 에디터의 `ProjectSettings/*.asset`에서 새 필드를 찾는다.

### 4.4 설정이나 규칙을 더할 때

| 고칠 곳 | 넣을 것 | 빠뜨리면 |
|---|---|---|
| `libs/engine/src/profile/rendering-environment.ts` | 설정의 타입, PC·Mobile 템플릿 값 | 타입 검사가 실패한다 |
| `libs/engine/src/profile/environment-rules.ts` | 그 주제의 규칙과 근거(C# 파일과 줄), `RENDERING_ENVIRONMENT_KEYWORDS` | 엔진 시험이 실패한다 |
| `libs/engine/src/profile/urp-versions.ts` | 앞 버전마다 `absent` 또는 `absentOptions` | `urp-versions.test.ts`가 실패한다(결과가 달라질 때) |
| `libs/engine/src/profile/environment-fields.ts` | 화면의 이름(인스펙터의 글자), 값, 정해지는 곳 | 엔진 시험이 실패한다 |
| `libs/language-server/src/project/rendering-settings.ts` | 프로젝트 파일의 필드. 필드가 없을 때의 값은 C#의 초기값 | 타입 검사가 실패한다 |
| `libs/language-server/src/project/volume-profiles.ts` | Volume에서 오는 값이면 컴포넌트의 스크립트 GUID와 필드, 초기값 | `urp-settings`의 대조가 실패한다(fixture에 그 값이 있을 때) |
| `tools/oracle/rendering-keywords/RenderingKeywordsOracle.cs` | 그 설정을 Unity에서 바꾸는 코드 | 실측이 그 설정을 바꾸지 않는다 |
| `libs/language-server/src/project/urp-source.ts` `NAMES` | 확인하지 않은 URP에서 찾아볼 필드와 키워드의 이름 | 타입 검사가 실패한다 |
| `libs/language-server/tests/fixtures/urp-settings` | 그 설정을 기본과 다르게 둔 품질 레벨이나 에셋 | 알려 주는 검사가 없다. 4.6의 표를 본다 |
| `tools/oracle/environment-cases.mjs` | Lit의 코드가 달라지는 설정이면 실측 사례 | 알려 주는 검사가 없다 |
| 장면 가정이면 `apps/site/src/i18n/`과 `apps/vscode/src/labels.ts` | 번역한 이름 | 타입 검사나 번역 검사가 실패한다 |
| `docs/reviews/urp-settings-keywords-2026-12-01.md` | 규칙의 근거와 확인한 버전 | — |

### 4.5 앞 버전의 결과를 지키기

확장은 저절로 갱신되지만 프로젝트의 Unity는 그렇지 않다. 새 규칙이 6000.7 프로젝트의 결과를 바꾸면 안 된다. 사이트는 늘 최신 하나만 보인다.

최신 버전이 기준이고 앞 버전은 다른 점만 적는다(`libs/engine/src/profile/urp-versions.ts`). **규칙을 고치기 전에** 새 버전을 먼저 더한다.

1. `newest`의 `version`을 새 마이너로 바꾸고, 앞 버전을 `{ ...newest, version: "17.7", absent: {}, absentOptions: {} }`로 `URP_VERSIONS`에 더한다. `absent`와 `absentOptions`는 이어받지 않고 버전마다 적는다. 최신에서 없어진 설정이 앞 버전에서도 사라지면 안 된다.
2. `libs/engine/tests/urp-keywords-17.7.json`은 그대로 두고 새 버전의 것을 만든다: `node --import ./tools/_lib/ts-register.mjs libs/engine/tests/urp-versions.test.ts --update`. 이 명령은 모든 버전의 파일을 다시 쓰므로, 앞 버전의 파일이 바뀌었으면 `git diff`로 보고 되돌린 뒤 규칙을 고친다.
3. 바뀐 것을 아래 자리에 적는다.

| 바뀐 것 | 적는 곳 |
|---|---|
| 새 설정과 키워드가 생김 | 규칙을 더하고(4.4), 앞 버전의 `absent`에 없을 때와 같은 값을 적는다 |
| 이미 있는 설정의 선택지가 늘어남 | 값을 더하고, 앞 버전의 `absentOptions`에 적는다 |
| 켜는 조건이 바뀜 | `environment-rules.ts`에서 그 주제의 함수만 나누고, 마지막으로 맞는 버전을 이름에 붙인다(`shadows_17_7`). 앞 버전의 `rules`에서 `{ ...newest.rules, shadows: shadows_17_7 }`로 고른다 |
| 규칙 대부분이 바뀜 | 새 규칙 한 벌을 쓰고, 앞 버전의 규칙은 다른 파일로 옮겨 그대로 둔다 |
| 키워드나 설정이 없어짐 | 그 규칙을 쓰는 주제를 나누고, 최신의 `absent`에 적는다. `RENDERING_ENVIRONMENT_KEYWORDS`에는 남긴다. 키워드 검사는 패키지의 버전에 맞는 규칙과 비교한다 |
| 필드 이름만 바뀜 | `rendering-settings.ts`에서 새 이름과 옛 이름을 차례로 찾는다. 버전은 묻지 않는다 |
| 필드의 초기값이나 번호의 뜻이 바뀜 | `rendering-settings.ts`에서 `urpOf`가 고른 버전으로 나눈다. 엔진에는 적지 않는다. 아직 이런 필드가 없어 처음 나올 때 버전을 `readQualityLevel`까지 넘긴다 |
| 설정의 뜻이 바뀜(켬·끔이 세 가지 중 하나로) | 뜻이 이어지면 `rendering-settings.ts`에서 옛 값을 새 값으로 바꾼다. 다르면 다른 설정으로 둔다 |
| URP 템플릿의 값이 바뀜 | `rendering-environment.ts`의 템플릿은 최신 것 하나다. 앞 버전 결과의 시작값은 템플릿이 아니라 고정한 값이어야 하므로, 바꾸기 전에 `urp-versions.test.ts`의 시작값을 버전마다 나눈다 |
| 설정 파일을 읽은 값 | `libs/language-server/tests/fixtures/urp-settings.unity.json`을 새 에디터로 다시 재기 전에 앞 버전의 것을 따로 남겨 둘 다 시험한다 |
| 주입 define | URP가 아니라 에디터의 것이다. §1의 원칙대로 남기고 `UNITY_MEASURED_VERSIONS`에 새 마이너를 더한다 |

규칙 안에 버전 조건을 쓰지 않는다. 조건이 같으면 아무것도 나누지 않는다. 지원을 끝낸 버전은 `URP_VERSIONS`의 항목, 그 버전만 쓰는 함수, 결과 파일을 지운다.

URP가 다른 패키지로 바뀌거나 렌더링 파이프라인이 새로 만들어지면 이 구조로 감당하지 못한다. 그때는 고치기 전에 계획을 적는다.

### 4.6 Unity와 대조

| 확인할 것 | 방법 |
|---|---|
| 설정 파일을 Unity와 같게 읽는가 | `pnpm oracle:rendering-settings --unity <Unity.exe>` 뒤에 `git diff -- libs/language-server/tests/fixtures/urp-settings.unity.json`. 값이 바뀌었으면 초기값이나 필드가 바뀐 것이다. 이어서 `pnpm test:server` |
| 키워드와 define으로 코드가 똑같이 갈라지는가 | 3.6의 순서로 다시 잰 뒤 `pnpm check:unity-defines`, `pnpm check:environment-oracle`, `pnpm check:server-environment`. 셋 다 100%여야 한다 |
| **설정이 정말 그 키워드를 켜는가** | `pnpm oracle:rendering-keywords --unity <Unity.exe>`(약 4분) 뒤에 `pnpm test:core`. 설정마다, 그리고 아무렇게나 섞은 환경 200개를 그려 켜진 키워드를 규칙과 비교한다. 어긋나면 설정과 키워드의 이름이 나온다 |
| 그 실측이 재지 않는 것 | 실행 중인 Unity에서 한 번 그려 본다(아래) |

앞의 둘은 "키워드가 이러면 코드가 이렇다"를 본다. 설정에서 키워드까지는 셋째가 본다. 버전이 올라갈 때마다, 규칙을 고칠 때마다 다시 잰다.

- 새 마이너면 결과가 `urp-keywords-<새 버전>.unity.json`에 새로 생긴다. 앞 버전의 파일은 그대로 두고, 시험은 버전마다 비교한다.
- Volume은 `volume-profiles.ts`에 적힌 컴포넌트만 읽는다. 새 버전의 C#에서 `VolumeComponent`를 상속한 클래스를 모두 찾아, 새로 생긴 것이 오브젝트 셰이더의 키워드를 켜는지 본다. 후처리 셰이더의 키워드만 켜는 것은 읽지 않는다.
- 새 에디터에서 컴파일되지 않으면 그 C#의 이름이 바뀐 것이다. 4.3의 비교에서 새 이름을 찾는다.
- 재지 않는 것: Direct3D 11이 아닌 플랫폼, XR, GPU Resident Drawer. 이것들의 규칙을 바꾸면 아래처럼 직접 그려 보거나, 하지 못했으면 근거를 적는 곳에 C#만 읽었다고 적는다.

직접 그려 볼 때:

- 키워드마다 다른 색을 내는 작은 셰이더를 만든다. 확인할 Pass 종류의 `LightMode`를 쓰고 키워드를 `multi_compile_fragment`로 선언한다.
- URP Asset과 Renderer를 메모리에서 복제해 설정을 바꾸고, 카메라 하나로 그려(`RenderPipeline.SubmitRenderRequest`) 픽셀을 읽는다. 켬, 끔, 조건이 어긋난 경우를 모두 본다.
- `Shader.enabledGlobalKeywords`는 쓰지 않는다. Pass 안에서 켰다가 끄는 키워드가 보이지 않고, 마지막에 그린 카메라의 값이다.
- 쓰고 있는 프로젝트가 아니라 임시 프로젝트에서 한다. 많은 설정을 이어서 그리면 에디터가 멈출 수 있다.

### 4.7 마무리

1. `pnpm check:urp-keywords --packages <폴더> --update`로 읽은 코드를 기록한다(`tools/checks/urp-keywords.json`).
2. 새 마이너면 `URP_VERSIONS`에 있는지 본다(4.5). 기록한 버전과 다르면 `pnpm test:core`가 실패하므로 번호만 올릴 수 없다.
3. `docs/reviews/urp-settings-keywords-2026-12-01.md`에 확인한 버전과 달라진 규칙을 적는다.
4. 결과가 달라지는 프로젝트가 있으면 `apps/vscode/CHANGELOG.md`에 적는다. 분석 키워드가 바뀐 프로젝트는 색인을 한 번 다시 만든다.
5. §6의 갱신 기록에 새 키워드, 없어진 키워드, 바뀐 조건을 적는다. 바뀐 것이 없으면 없다고 적는다.

끝난 것으로 보는 기준: 4.2의 검사가 `--update` 없이 통과하고, 4.6의 대조가 모두 맞고, 실측이 재지 않는 새 규칙마다 근거가 있다.

## 5. 문제 해결

| 증상 | 원인과 대처 |
|---|---|
| `BuiltInPackages 폴더가 없습니다` | `--editor`에 에디터 루트(버전 폴더)를 넘겨야 한다. `.../Editor/Data`가 아니다 |
| 줄바꿈 경고(LF→CRLF)가 많이 나온다 | 에디터 원본은 LF이고 저장소는 `* text=auto`다. 커밋 시 정규화되므로 무시해도 된다 |
| Unity 배치 실행이 패키지를 못 찾거나 컴파일 오류로 끝난다 | 오라클 프로젝트의 `Packages/manifest.json` URP 버전이 에디터 내장 버전과 다르다(3.5). 로그(`-logFile`)에서 `error CS`를 찾는다 |
| `check:oracle`이 `_KEYWORD_DECLARED`가 들어간 `#if`에서 어긋난다 | 주입 define 표가 이전 에디터 것이다. DefineProbe부터 다시 돌린다(3.6) |
| `pnpm test:core`가 "has no line with ..."로 실패한다 | 테스트가 가리킨 패키지 코드가 바뀌었다. 새 코드에서 같은 뜻의 줄을 찾아 글자를 고친다. 동작이 바뀌었으면 테스트의 기대값도 고친다 |
| 패키지 버전이 같은데 내용이 바뀌었다 | 같은 패키지 버전이라도 에디터 패치 버전마다 sha1이 다를 수 있다. `UNITY_PACKAGE_SOURCE.json`의 sha1로 구분한다 |

## 6. 갱신 기록

| 날짜 | 에디터 | URP / Core | 셰이더 파일 수 | 비고 |
|---|---|---|---|---|
| 2026-11-21 | 6000.6.8f1 | 17.6.0 / 17.6.0 | 294 (`.hlsl` 218, `.shader` 75, `.compute` 2) | 17.5.0에서 갱신. 추가 파일: URP 10개, Core 3개, 삭제 없음. C# 런타임·에디터·테스트·샘플과 `.meta`는 저장소에서 제거 |
| 2026-11-25 | 6000.6.8f1 | 17.6.0 / 17.6.0 | + `<BUILTIN>` 57 (`.cginc` 56, `.hlsl` 1) | 에디터 내장 CGIncludes를 연결 전용으로 추가. 패키지 내용 변화 없음 |
| 2026-12-02 | 6000.6.11f1 | 17.6.0 / 17.6.0 | 295 (ShaderLibrary·Shaders 기준), Core 파일 235 | 같은 패키지 버전, 내용 변경 8개: Core `ProbeVolume.hlsl`(include 한 줄, `GetIndexData`), `PathTracing.hlsl`·`TraceRayPathTracing.hlsl`·`ProbeOcclusionLightIndexMapping.compute`, URP `Clustering.hlsl`(식 두 줄), `SpeedTree7Billboard.shader`·`TerrainDetailLit.shader`·`WavingGrassBillboard.shader`(GBuffer 패스에 `RenderingLayers.hlsl`·`GBufferOutputFormat.hlsl` include). 추가: Core `Runtime/Upscaling/AlphaUpscale.compute`. 0단계 oracle(`OracleExport`)도 같은 에디터로 다시 뽑았다 |
| 2026-12-15 | 6000.7.0f1 | 17.7.0 / 17.7.0 | 353 (ShaderLibrary·Shaders 기준: `.hlsl` 277, `.shader` 73, `.compute` 3), Core 파일 237, 색인 597 | 17.6.0에서 갱신. 추가 84, 삭제 8(Core SurfaceCache 3, URP Shadow2D 셰이더 5), 내용 변경 213. URP 구조 변경: 함수 원형과 하위 호환 래퍼를 `*.deprecated.hlsl`로, 기능 스위치를 `*Features.hlsl`·`Shaders/Utils/*.hlsl`로 나눴다. 새 키워드: `_FOG_ANALYTIC`·`_FOG_VOLUMETRIC`(`_` 없는 집합), `_VOLUMETRIC_FOG`, `_EXPOSURE`, `_LIGHT_FALLOFF_QUADRATIC`, `_TRANSPARENT_RECEIVE_FOG`. 없어진 키워드: `_MIXED_LIGHTING_SUBTRACTIVE`, `_SCREENSPACEREFLECTIONSCONTRIBUTETRANSPARENT_OFF`, `LOD_FADE_PERCENTAGE`. 심볼 설명 4개 삭제(`PatchCounterSet`, `SetUpSpriteInstanceProperties`, `USE_STRUCTURED_BUFFER_FOR_LIGHT_DATA`, `_MIXED_LIGHTING_SUBTRACTIVE`). 새 주입 define `KEYWORD_TYPE_FLAG_*`. 분석기: 함수 원형과 정의를 구별(`prototype`). 오라클: 전처리 조건부 줄 100%, 렌더링 환경 100% |
| 2026-12-19 | 6000.7.1f1 | 17.7.0 / 17.7.0 | 색인 598 | `ShapeLightTextures.hlsl` 추가, 삭제 없음. Core SurfaceCache 2개와 URP 2D·피사계 심도 7개 변경. PS5 추론 표에서 `UNITY_PLATFORM_SUPPORTS_WAVE_64`가 빠져 6000.7.0에서만 보존한다. 색인 파싱 경고 30개 분석·25곳. 전처리 조건부 줄과 렌더링 환경 일치율 100%, 템플릿 724회 컴파일 성공 |
