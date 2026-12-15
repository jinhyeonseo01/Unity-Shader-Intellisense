# VS Code 확장 이식 검토

작성 2026-12-11. 현재 `dev`(`3e3336bb`) 코드를 기준으로 했다. 실제 경로 확인에는 이 저장소의 오라클 Unity 프로젝트 `tools/oracle/unity-project`(Unity 6000.6.11f1, URP 17.6.0)를 썼다.

## 결론

**이식하기 쉬운 편이다.** 단, 확장은 "사이트를 옮긴 것"이 아니라 **열려 있는 Unity 프로젝트를 이해하는 셰이더 편집기**여야 한다. 그래서 일의 중심이 에디터 API에서 "프로젝트 연동"으로 옮겨 간다.

| 영역 | 이식 방식 | 난이도 |
|---|---|---|
| 분석 엔진 `src/analysis-core/`(약 10,700줄) | 그대로 재사용한다. DOM·Monaco 의존이 없고, 이미 Node에서 돈다(색인 생성기, 검사 도구). | 낮음 |
| Monaco 연결층(`monaco-provider-registry.ts` 251줄 등) | LSP 언어 서버로 다시 쓴다. 기능 7개가 LSP 메서드와 1:1이다. | 낮음 |
| 프로젝트 인식, 패키지 위치 해석 | 새로 만든다(3장). | 중간 |
| 실제 Unity 설정 기준 키워드 + 미리보기 | 사이트의 렌더링 환경 모델을 재사용하고, 입력만 실제 프로젝트에서 읽는다(5장). | 중간~높음 |
| 실제 폴더 기준 워크스페이스, 프로젝트 색인 | 사이트의 가상 워크스페이스를 버리고 새로 만든다(4장, 6장). | 중간 |

말씀하신 `@codingame/monaco-vscode-api`는 이 프로젝트에 해당하지 않는다. 이 프로젝트는 순수 `monaco-editor` 0.58을 쓰고, 기능을 `monaco.languages.register*Provider`로 등록한다. 그래서 provider 코드는 다시 써야 한다. 그 코드가 얇아서 비용은 작다.

**사이트와 확장의 차이를 한 줄로**: 사이트는 "Unity 버전 하나 + 미리 만든 색인 + 사용자가 고르는 가상 환경"이다. 확장은 "이 프로젝트의 Unity 버전 + 이 프로젝트가 실제로 쓰는 패키지 파일 + 이 프로젝트의 실제 설정(그 위에 미리보기로 덮어쓰기)"이다.

## 1. 지금 구조

```
┌ Monaco 연결층 (브라우저 전용) ──────────────────────────────────────┐
│ language/monaco-languages.ts       Monarch 문법, 테마, 호버용 언어    │
│ bootstrap/monaco-provider-registry.ts  provider 7개 등록 (251줄)    │
│ bootstrap/file-view-controller.ts  비활성 영역 흐리게(decorations), │
│                                    진단 표시(setModelMarkers)       │
│ bootstrap/monaco-editor-actions.ts 단축키(F12, Alt+←, Ctrl+P ...)   │
└──────────────────────────────┬──────────────────────────────────────┘
┌ 질의 중계층 (브라우저 전용, 엔진과 무관한 정책 포함) ─────────────┐
│ bootstrap/index-v5-bridge.ts       파일마다 "색인 or 워커" 선택,     │
│                                    프로필(키워드·호스트 패스) 결정   │
│ bootstrap/strict-navigation-controller.ts  정의·참조                │
│ worker/analysis-v5-worker.ts       Web Worker: WorkspaceAnalyzer 실행│
│ rendering-environment.ts           URP Asset/Renderer 설정 → 키워드  │
└──────────────────────────────┬──────────────────────────────────────┘
┌ 분석 엔진 (순수 TS, Node/브라우저 공용) ──────────────────────────┐
│ src/analysis-core/  lexer → preprocess → parser → bind/types →     │
│                     services(정의, 호버, 시그니처, semantic tokens, │
│                     file view) / index-client(색인 읽기)            │
└─────────────────────────────────────────────────────────────────────┘
┌ 사전 색인 (빌드 산출물) public/generated/v5/17.6.0-<digest>/  약 29MB ┐
│ units 16M · sources 5.7M · xref 5.4M · search 1.1M · manifest 등     │
└─────────────────────────────────────────────────────────────────────┘
```

엔진 쪽에서 이식에 유리한 점:

| 항목 | 상태 | 근거 |
|---|---|---|
| DOM·Monaco 의존 | 없음 | `src/analysis-core`에서 `monaco`, `window`, `document`를 쓰는 곳이 없다. `index-client.ts`도 `fetchJson`을 주입받는다. |
| 소스 읽기 | 주입식 | `WorkspaceAnalyzer`가 `fetchSource(fileId)`와 `exists(fileId)`를 옵션으로 받는다(`unit/workspace-analyzer.ts`). 디스크 읽기로 바꾸기만 하면 된다. |
| 편집 중 텍스트 | 지원 | `setDocument`, `removeDocument`가 overlay로 처리한다. LSP `didOpen`/`didChange`와 같은 모델이다. |
| 좌표 | 1-based 줄·열, UTF-16 오프셋 | `text/source-file.ts`. LSP는 0-based이고 기본 인코딩이 UTF-16이라, 경계에서 `-1`만 하면 된다. |
| include 해석 | 결정적, 별칭 표 주입 | `preprocess/include-resolver.ts`. 패키지 별칭이 하드코딩된 곳은 이 파일(12곳)과 `unit/builtin-hosts.ts`(2곳)뿐이다. |
| 환경 → 키워드 | 모델 있음 | `rendering-environment.ts`가 URP Asset, Renderer, Renderer Feature, 엔진 설정을 키워드로 바꾼다(근거: `docs/reviews/urp-settings-keywords-2026-12-01.md`). 확장은 이 모델에 실제 프로젝트 값을 넣으면 된다. |
| semantic token 종류 | 표준 LSP 이름 | `type, struct, parameter, variable, property, function, method, macro`. 수정자 중 `inactive`, `disabled`만 직접 정의한 것이다. |

## 2. 에디터 기능 대응

| 사이트(Monaco) | VS Code / LSP | 난이도 | 비고 |
|---|---|---|---|
| `registerDefinitionProvider` | `textDocument/definition` | 낮음 | 결과가 실제 파일 경로가 된다(3장). |
| `registerReferenceProvider` | `textDocument/references` | 낮음~중간 | 프로젝트 전체 참조는 프로젝트 색인이 필요하다(6장). |
| `registerHoverProvider` | `textDocument/hover` | 낮음 | 오버로드 펼치기(`canIncreaseVerbosity`)는 VS Code에서 아직 정식 API가 아닌 것으로 안다(**확인 필요**). 안 되면 오버로드를 처음부터 접어서 보여 준다. 호버 코드 블록의 "분석기 타입 색칠"(`setHoverCodeTypes`)은 Monaco 전용 기법이라 빠진다. |
| `registerCompletionItemProvider` | `textDocument/completion` | 낮음 | 종류 매핑 표(`kindOf`)만 LSP enum으로 다시 쓴다. |
| `registerSignatureHelpProvider` | `textDocument/signatureHelp` | 낮음 | 구조가 같다. |
| `registerDocumentSymbolProvider` | `textDocument/documentSymbol` | 낮음 | |
| `registerDocumentSemanticTokensProvider` | `textDocument/semanticTokens/full` | 낮음 | 엔진이 이미 LSP 형식(`Uint32Array`)으로 만든다. 환경이 바뀌면 `workspace/semanticTokens/refresh`로 갱신한다. `inactive`, `disabled`는 `package.json`의 `semanticTokenModifiers`, `semanticTokenScopes`에 등록한다. |
| 비활성 영역 흐리게 (`deltaDecorations` + CSS) | 사용자 정의 알림 + 클라이언트 `TextEditorDecorationType`(`opacity`) | 중간 | LSP에 "비활성 영역" 표준이 없다. C/C++ 확장과 같은 방식으로 한다. |
| `setModelMarkers` | `textDocument/publishDiagnostics` | 낮음 | |
| Monarch 문법 (카탈로그 JSON 533줄) | TextMate 문법(`.tmLanguage.json`) | 중간 | 식별자 색은 semantic token이 맡으므로 TextMate는 키워드, 주석, 문자열, 지시문, ShaderLab 블록만 칠하면 된다. 키워드 목록은 카탈로그 JSON에서 생성한다. |
| 사이트 테마, 단축키 | 사용자 테마, VS Code 기본 동작 | 없음 | 버린다. |
| 키워드·호스트 패스·렌더링 환경 선택 UI | 프로젝트 환경 + 미리보기 UI | 중간~높음 | 5장. |
| include 그래프, 심볼 색인 페이지 | Webview, `workspace/symbol` | 중간 (선택) | 그래프는 DOM/SVG와 dagre라 Webview에서 거의 그대로 돈다. |
| 가상 워크스페이스, 템플릿, zip | 버린다 | 없음 | 실제 폴더를 쓴다(4장). |

## 3. 프로젝트 인식과 패키지 위치

### 3.1 Unity 프로젝트 찾기

**판정 기준**: `ProjectSettings/ProjectVersion.txt`, `Packages/manifest.json`, `Assets/`가 함께 있는 폴더를 Unity 프로젝트로 본다.

`.sln`/`.csproj`는 판정 기준으로 쓰지 않는다.
- Unity의 IDE 패키지(`com.unity.ide.visualstudio` 등)가 만드는 파일이다. 없거나 오래됐을 수 있다.
- 셰이더 파일이 csproj에 들어간다는 보장도 없다.
- 다만 `.sln`이 있으면 "이 폴더를 Unity 프로젝트로 열었다"는 신호로 보조 판단에 쓸 수 있다.

**열 수 있는 형태**:

| 연 폴더 | 처리 |
|---|---|
| 프로젝트 루트 | 그대로 쓴다 |
| 저장소 루트(프로젝트가 하위 폴더) | 아래로 찾는다. `Library/`, `node_modules/` 등은 건너뛴다. |
| `Assets/` 안쪽 | 위로 올라가며 찾는다 |
| 여러 Unity 프로젝트가 있는 저장소, 멀티 루트 | 프로젝트마다 별도 문맥을 둔다. 파일은 가장 가까운 프로젝트에 속한다. |
| Unity 프로젝트가 아닌 폴더 | "단독 모드"(3.5) |

**보여 줄 것**: 상태 표시줄에 `Unity 6000.6.11f1 · URP 17.6.0`처럼 표시한다. 누르면 해석된 패키지 목록과 각 경로를 보여 준다.

**다시 읽을 때**: `ProjectVersion.txt`, `Packages/manifest.json`, `Packages/packages-lock.json`이 바뀌면 패키지 표를 다시 만들고, 관련 분석과 캐시를 무효화한다.

### 3.2 Unity 버전과 에디터 위치

- **버전**: `ProjectSettings/ProjectVersion.txt`의 `m_EditorVersion`(예: `6000.6.11f1`).
- **에디터 설치 폴더**: 버전에 맞는 것을 찾는다. 순서는 이렇다.
  1. 사용자 설정값
  2. Unity Hub 기본 경로(Windows `C:\Program Files\Unity\Hub\Editor\<버전>`)
  3. Hub에 등록된 추가 설치 경로(**확인 필요**: Hub가 이 경로를 기록하는 파일 위치)
- **에디터가 필요한 곳**: 두 군데뿐이다.
  - 내장 CGIncludes: `<에디터>/Editor/Data/Resources/CGIncludes`. Built-in 셰이더와 `UnityCG.cginc` include에 쓴다.
  - 내장 패키지 원본: `<에디터>/Editor/Data/Resources/PackageManager/BuiltInPackages/<패키지>`. 아래 3.3의 예비 경로로만 쓴다.
- **에디터를 못 찾으면**: CGIncludes는 확장에 넣은 최신 사본을 쓰고 "버전 불일치 가능"을 표시한다.

### 3.3 패키지 위치: Unity가 고른 것을 그대로 따른다

원칙: **버전이나 폴더를 추측하지 않는다.** Unity가 해석한 결과인 `Packages/packages-lock.json`의 `source`를 따른다.

| `source` | 실제 위치 | 우선순위와 비고 |
|---|---|---|
| `embedded` | `Packages/<패키지>/` | **가장 우선**이다. Package Manager에서 패키지를 프로젝트로 가져와 고친 경우(Customize, 또는 직접 `Packages/`에 복사)가 여기에 해당한다. 편집 가능한 프로젝트 파일로 다룬다. |
| `local` | `manifest.json`의 `file:` 경로(`Packages/` 기준 상대 경로) | 프로젝트 밖 폴더일 수 있다. 편집 가능으로 다룬다. |
| `local-tarball` | `Library/PackageCache/<패키지>@<해시>/` | 압축이 풀린 사본이다. 읽기 전용으로 다룬다. |
| `builtin`, `registry`, `git` | `Library/PackageCache/<패키지>@<해시>/` | 읽기 전용이다. Unity가 덮어쓰기 때문이다. |

**오라클 프로젝트로 확인한 사실**:
- URP, Core, URP Config, Shader Graph는 lock에서 `"source": "builtin"`이다.
- 그런데도 실제 파일은 `Library/PackageCache/com.unity.render-pipelines.universal@dd3d9560a6c5/`에 풀려 있다. 그 폴더의 `package.json` 버전은 `17.6.0`이다.
- 즉 프로젝트가 실제로 컴파일하는 사본은 에디터 폴더가 아니라 PackageCache다.

**폴더 찾는 법**: `Library/PackageCache/<이름>@*`를 찾고, 그 안 `package.json`의 `version`이 lock과 같은 폴더를 고른다. 후보가 여럿이면 lock과 버전이 맞는 것만 남긴다.

**`Library/`가 없을 때**: 클론 직후라 Unity로 한 번도 열지 않은 상태다. `builtin` 패키지는 에디터의 `BuiltInPackages`를 예비로 쓰고, 나머지는 "Unity로 프로젝트를 한 번 열어 주세요"라고 안내한다.

**확인 필요**:
- `embedded`가 같은 이름의 레지스트리 패키지를 대신하는지, `local`과 겹치면 어느 쪽이 이기는지(Unity 문서 기준으로는 embedded가 우선).
- 위 두 경우가 lock에 어떻게 기록되는지 실제 프로젝트로 확인한다.

**읽기 전용 패키지의 UX**:
- PackageCache 파일을 열면 읽기 전용임을 표시한다.
- 편집하려 하면 "Unity Package Manager에서 이 패키지를 프로젝트로 가져오면(embedded) 편집할 수 있다"고 안내한다.
- 가져온 뒤에는 lock이 바뀌므로 3.1에 따라 자동으로 embedded 사본으로 전환된다.

### 3.4 파일 ID를 Unity의 논리 경로로

사이트의 ID(`<URP>/...`, `virtual:Assets/...`)는 사이트용이다. 확장에서는 **Unity가 `#include`에 쓰는 논리 경로**를 그대로 ID로 쓴다.

| Unity 논리 경로(= 파일 ID) | 디스크 위치 |
|---|---|
| `Assets/Shaders/MyLit.shader` | `<프로젝트>/Assets/...` |
| `Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl` | 3.3 표가 정한 폴더 |
| 내장 CGIncludes | 3.2의 에디터 폴더 |

이렇게 하면 이점이 셋이다.
- include 문자열과 ID가 같아져서 해석이 단순해진다.
- 어떤 패키지든(Shader Graph, VFX, 서드파티) 같은 규칙으로 다룬다. 사이트는 URP, Core, URP Config 셋만 안다.
- 사용자가 보는 경로와 Unity 콘솔 오류의 경로가 같다.

**엔진 변경 범위**: include 해석기의 별칭 표를 "패키지 이름 → 자기 논리 경로"로 넣고, 별칭이 하드코딩된 14곳을 정리한다. 사이트는 기존 별칭을 계속 쓰면 된다. 별칭 표가 주입식이라 두 방식이 한 엔진에서 공존한다.

**주의**: 엔진이 분석해 본 적 없는 패키지(Shader Graph 라이브러리, HDRP, 서드파티)에서 정확도가 어떤지는 따로 확인해야 한다.

### 3.5 단독 모드 (Unity 프로젝트가 아닌 폴더)

`.hlsl`만 모아 둔 폴더를 열었을 때 쓴다.
- 사용자가 고른 Unity 버전의 패키지를 쓴다. 설치된 에디터의 `BuiltInPackages`나, 내려받은 기준 사본에서 가져온다.
- 정의와 호버는 그대로 동작한다.
- 환경 기준 키워드는 사이트처럼 프리셋으로 고른다.

## 4. 워크스페이스: 실제 폴더 기준

사이트의 가상 워크스페이스(`virtual:Assets/...`, 브라우저 저장소, 템플릿, zip)는 버린다. 워크스페이스는 **VS Code에서 연 폴더 = Unity 프로젝트**다.

| 대상 | 다루는 법 |
|---|---|
| `Assets/**`의 `.shader`, `.hlsl`, `.cginc`, `.compute` 등 | 프로젝트 파일. 편집 가능. 파일 감시(`FileSystemWatcher`)로 생성, 삭제, 이름 변경을 반영한다. |
| embedded, local 패키지 | 프로젝트 파일과 같이 다룬다 |
| PackageCache, 에디터 폴더 | 읽기 전용 라이브러리. 검색과 탐색기에서는 기본으로 숨기고, 정의 이동과 참조에서만 연다. |
| `Library/`, `Temp/`, `obj/`, `Logs/` | 무시한다. 단 PackageCache는 위처럼 해석에만 쓴다. |
| 열린 편집 중 버퍼 | 디스크 대신 overlay(`setDocument`)를 쓴다. 저장 안 한 내용도 다른 파일 분석에 반영된다. |

**함께 볼 것**:
- Shader Graph가 만든 셰이더는 디스크에 없다(`.shadergraph`만 있다). 대상에서 뺀다. Unity의 "View Generated Shader"가 `Temp/`에 쓴 파일을 열었을 때만 분석한다.
- `.meta`는 무시한다. 단, GUID → 경로 표를 만들 때(5장)는 읽는다.

## 5. 키워드: 실제 Unity 설정 기준 + 미리보기

사이트는 사용자가 프리셋과 키워드를 직접 고른다. 확장은 **기본값을 프로젝트의 실제 설정에서 읽고**, 사용자는 그 위에 **미리보기로 임시로 켜고 끈다.** 미리보기는 프로젝트 파일에 쓰지 않는다.

### 5.1 키워드가 정해지는 층

| 층 | 예 | 출처 |
|---|---|---|
| 플랫폼 | `SHADER_API_D3D11`, `SHADER_API_MOBILE` | 활성 빌드 타깃 |
| URP 설정 | `_MAIN_LIGHT_SHADOWS`, `_ADDITIONAL_LIGHTS`, `_FORWARD_PLUS`, 디퍼드 | 현재 품질 레벨의 URP Asset, Renderer, Renderer Feature |
| 장면 | 포그 모드, 혼합 조명(`LIGHTMAP_SHADOW_MIXING`, `SHADOWS_SHADOWMASK`) | 장면 조명 설정. 장면마다 다르다. |
| 머티리얼, 오브젝트 | `_NORMALMAP`, `_ALPHATEST_ON`, `LIGHTMAP_ON`, `INSTANCING_ON` | 머티리얼의 키워드, 렌더러 상태 |

사이트의 `rendering-environment.ts`가 두 번째 층(URP 설정 → 키워드)을 이미 갖고 있다. 확장은 입력만 실제 값으로 바꾼다.

### 5.2 실제 설정을 읽는 두 방법

**A. 정적 읽기 (Unity 실행 불필요, MVP)**

Unity 에셋은 텍스트 YAML이다(기본 직렬화 설정 기준).
- `ProjectSettings/GraphicsSettings.asset`과 `QualitySettings.asset`에서 품질 레벨별 Render Pipeline Asset의 GUID를 읽는다.
- `.meta`로 GUID를 경로로 바꾸고, URP Asset과 Renderer Data의 필드를 읽어 `RenderingEnvironmentSettings`에 넣는다.
- 머티리얼 키워드는 `.mat`의 `m_ValidKeywords`에서 읽는다. 셰이더 GUID로 그 셰이더를 쓰는 머티리얼을 찾는다.

한계도 있다.
- 필드 이름이 URP 버전마다 바뀔 수 있다.
- 활성 빌드 타깃은 `Library/`의 파일에 있는데, 텍스트인지 **확인 필요**하다.
- 런타임에 스크립트가 켜는 전역 키워드는 알 수 없다.

**B. 에디터 브리지 (정확, 2단계)**

작은 Unity 에디터 패키지(C#)가 현재 상태를 `Library/<확장 이름>/environment.json`에 쓰고, 확장이 이 파일을 감시한다. Unity의 IDE 패키지가 `.sln`을 만들어 주는 것과 같은 방식이다.

쓰는 시점:
- 에디터 로드
- 품질 레벨이나 Render Pipeline 변경
- 빌드 타깃 변경
- 머티리얼 선택(선택한 머티리얼의 키워드를 "이 머티리얼로 보기"에 쓴다)

쓸 수 있는 API의 선례가 이 저장소에 이미 있다. `tools/oracle/unity-project/Assets/Editor/`가 `ShaderUtil.GetShaderData`, `ShaderUtil.GetPassKeywords`, `GetShaderPlatformKeywordsForBuildTarget`(리플렉션)을 쓴다. 전역 키워드는 `Shader.enabledGlobalKeywords`로 얻을 수 있다.

**권장**: A로 시작하고, 브리지 파일이 있으면 B를 우선한다. 두 방법 모두 같은 "환경" 모델을 채운다.

### 5.3 미리보기 UI

- **상태 표시줄**: `환경: 프로젝트 (PC · High) · 미리보기 2개 변경`.
- 누르면 QuickPick이 열리고 다음을 고를 수 있다.
  - 품질 레벨(URP Asset)
  - 플랫폼
  - 장면 가정(포그, 혼합 조명)
  - 머티리얼(이 셰이더를 쓰는 머티리얼 목록)
- **키워드 토글**: 현재 파일의 키워드 그룹(`#pragma multi_compile`, `shader_feature`)을 다중 선택으로 켜고 끈다. 프로젝트 기본값과 다른 항목에는 표시를 붙인다.
- **"프로젝트 설정으로 되돌리기"** 명령.
- **범위**: 미리보기는 셰이더 파일 단위로 둔다. 그 셰이더가 include하는 헤더에도 같이 적용된다.
- **호스트 패스 자동 선택**: 헤더(`.hlsl`)를 열면 프로젝트에서 그 헤더를 include하는 `.shader`와 패스를 역 include 그래프로 찾아 기본 호스트로 쓴다. 사이트에서는 사용자가 설정에서 고르던 것이다. 여럿이면 상태 표시줄에서 바꾼다.
- **갱신**: 바뀌면 서버에 사용자 정의 요청(예: `unityShader/setEnvironment`)을 보낸다. 그 뒤 semantic token, 흐리게, 진단을 다시 계산한다.

## 6. 실제 파일 기준 심볼 추적과 프로젝트 색인

### 6.1 현장 분석

- 열린 파일과 그 include만 `WorkspaceAnalyzer`로 분석한다. 소스는 3.3의 실제 경로에서 디스크로 읽는다.
- 정의 이동은 실제 파일로 간다. PackageCache 파일은 읽기 전용으로 열린다.
- 정의, 호버, 완성, 시그니처, 개요, 흐리게, 진단은 이것만으로 충분하다.

### 6.2 프로젝트 색인

참조 찾기, 작업 공간 심볼 검색(`workspace/symbol`), 역 include 그래프(5.3 호스트 자동 선택)는 프로젝트 전체를 알아야 한다.

- 백그라운드에서 해석된 패키지 전체와 `Assets/`를 색인한다. `tools/build-index.mjs`를 확장 안에서 돌 수 있게 다듬는다. 이 저장소 기준 약 36초이고 작업 프로세스 여러 개를 쓴다.
- **패키지 부분**은 `packages-lock.json` 해당 항목 + 에디터 버전을 키로 `globalStorageUri`에 캐시한다. 같은 URP 버전을 쓰는 다른 프로젝트와 공유된다.
- **`Assets/` 부분**은 작업 공간 저장소(`storageUri`)에 두고, 파일이 바뀔 때마다 부분 갱신한다.
- 색인이 끝나기 전에는 참조 결과에 "색인 중"을 표시하고, 현장 분석 결과만 준다.
- 사이트용 사전 색인은 확장에 넣지 않는다. 확장이 커지지 않고, Unity 소스를 재배포하는 문제도 없다. 사용자 PC의 사본만 읽기 때문이다.

### 6.3 이 저장소의 `Packages/`는 어디에 필요한가

2026-12-15 추가. 확장은 사용자 프로젝트의 사본(3.3)을 읽으므로, **확장이 실행될 때는** 이 저장소의 `Packages/`(Unity 셰이더 소스 사본)가 필요 없다. 다만 다음이 남는다.

| 쓰는 곳 | 필요 여부 | 이유 |
|---|---|---|
| 사이트 실행·배포 | 필요 | Cloudflare 빌드가 `release/index-v5`의 지문을 색인 입력(`INDEX_INPUTS`, `Packages` 포함)과 맞춰 본다. 심볼 페이지의 매크로 펼침(`src/lib/macro-expansion.mjs`)도 `Packages/`를 직접 읽는다 |
| 확장 실행 | 기본은 불필요 | 예외 둘. 에디터를 못 찾을 때 쓰는 내장 CGIncludes 사본(3.2)과 단독 모드의 "내려받은 기준 사본"(3.5). 둘 다 `Packages/`에서 나온다. "못 찾으면 안내만 한다"로 정하면 둘 다 없앨 수 있다 |
| 분석 엔진 개발·회귀 검사 | 필요 | 확장은 `src/analysis-core/`를 그대로 쓴다. 엔진의 정확도는 `Packages/`를 입력으로 하는 golden 테스트, 오라클 검사, 전처리 전수 검사가 지킨다 |

정리하면 **확장 배포물에서는 뺄 수 있고, 엔진을 고치는 저장소에는 남아야 한다.** 확장을 별도 저장소로 떼더라도 `Packages/`는 사이트와 엔진이 있는 이 저장소에 둔다.

## 7. 실행 형태

- 워커를 **별도 Node 언어 서버**(`vscode-languageserver`)로 바꾸고, **얇은 클라이언트 확장**(`vscode-languageclient`)을 둔다.
- 서버 하나가 프로젝트 문맥 여러 개(3.1)를 가진다.
- 이렇게 하면 같은 서버를 **Rider, Neovim, Zed** 같은 LSP 지원 에디터에서도 쓸 수 있다. Unity 개발자 중 Rider 사용자가 많아서 의미가 크다.
- 프로젝트 인식과 환경 읽기(3장, 5장)는 **서버 쪽**에 둔다. 그래야 다른 에디터에서도 동작한다. VS Code 확장에는 UI(상태 표시줄, QuickPick, 흐리게)만 둔다.
- **사이트와 공유하는 방법**: `index-v5-bridge.ts`와 워커의 질의 처리를 엔진 쪽 "언어 서비스" 모듈로 옮긴다. 그러면 사이트 워커와 언어 서버가 같은 모듈을 쓰는 두 어댑터가 된다. 이 리팩터링은 사이트 변경이므로 따로 진행한다.

## 8. 단계와 규모

| 단계 | 내용 | 새 코드 규모(대략) |
|---|---|---|
| 0. 준비 | 언어 서비스 모듈 분리(사이트 리팩터링). 파일 ID를 논리 경로로도 쓸 수 있게 include 해석기 정리(3.4). 확장 저장소 위치 결정 | 기존 코드 이동 위주 |
| 1. MVP | 프로젝트 인식, 버전, 패키지 위치(3.1~3.3). 실제 폴더 워크스페이스(4). 현장 분석(6.1)으로 정의, 호버, 완성, 시그니처, 개요, semantic tokens, 진단, 흐리게. 정적 읽기로 기본 환경(5.2 A). 간단한 TextMate 문법 | 2,500~4,000줄 |
| 2. 미리보기 | 환경, 키워드 미리보기 UI(5.3). 호스트 패스 자동 선택(역 include 그래프는 우선 열린 파일 기준) | 1,000~1,500줄 |
| 3. 프로젝트 색인 | 백그라운드 색인과 캐시(6.2). 전체 참조, 작업 공간 심볼, 역 include 그래프 | `build-index` 재사용 + 800~1,500줄 |
| 4. 에디터 브리지 | Unity 에디터 패키지(C#)와 `environment.json`(5.2 B) | C# 300~600줄 + 확장 쪽 수신 |
| 5. 선택 | include 그래프 Webview, Rider/Neovim 안내, 단독 모드(3.5) | |

**전체 평가**:
- 엔진은 그대로 쓴다.
- 에디터 연결층은 작다.
- 일의 대부분은 **Unity 프로젝트를 정확히 해석하는 층**(패키지 위치, 실제 설정)과 **미리보기 UI**다.
- 기능 1:1 대응 기준 난이도는 **중하**, "Unity 프로젝트 안에서 Unity와 같은 결과" 기준은 **중~중상**이다.

## 9. 위험과 확인할 것

- **패키지 우선순위**: `embedded`, `local`, `local-tarball`이 lock에 어떻게 기록되는지, 그리고 겹칠 때 어느 쪽이 이기는지 실제 프로젝트로 확인한다(3.3). `builtin`이 PackageCache에 풀린다는 것은 오라클 프로젝트로 확인했다.
- **`Library/`가 없는 프로젝트**: 클론 직후. 예비 경로와 안내 문구(3.3).
- **에디터 위치 찾기**: Hub의 추가 설치 경로 기록 위치(3.2).
- **에셋 YAML 필드**: URP 버전별 필드 이름 차이, 바이너리 직렬화 프로젝트, 활성 빌드 타깃 읽기(5.2 A).
- **분석하지 않은 패키지의 include**: Shader Graph 라이브러리, HDRP, 서드파티. 논리 경로로 일반화한 뒤 정확도를 확인한다(3.4).
- **첫 분석 시간과 메모리**: Node에서 큰 `.shader`(Lit 등) 기준으로 측정한다(`tools/checks/check-perf-core.mjs`가 기준점). 프로젝트 색인 36초가 사용자 PC에서 어떤지도 본다.
- **호버 오버로드 펼치기 API**: VS Code에서 정식인지 확인한다(2장).
- **에디터 버전별 정의 차이**: `unit/unity-defines.generated.ts`는 6000.6.11f1에서 만든 것이다. 다른 버전 프로젝트에서 차이가 나는지 확인한다. 에디터 브리지가 생기면 그 프로젝트의 에디터에서 직접 받을 수 있다.
