# 탐색기

파일 트리는 두 개다. 코드 화면의 **Files 패널**(패키지 파일, 읽기 위주)과 워크스페이스 화면의 **탐색기**(브라우저 안 `Assets`, 편집). 조작은 다르지만 트리 모델, 줄 모양, 키, 메뉴 항목은 한 코어(`apps/site/src/scripts/shader-ide/ui/tree/`)를 쓴다. 문서 화면의 목차(`ui/docs-sitemap.ts`)도 같은 목록 요소를 쓴다.

## 1. 트리 공통 코어 `ui/tree/`

| 파일 | 내용 |
|---|---|
| `path-tree.ts` | 경로 → 폴더 트리(`buildPathTree`), 폴더마다 하위 포함 파일 수, 숫자를 아는 이름 정렬(`comparePathNames`), 펼친 줄 목록(`flattenPathTree`: 닫힌 폴더는 건너뛰고, 검색 중에는 모든 폴더를 열고 맞는 줄과 그 조상만 남긴다) |
| `tree-item.ts` | 줄 하나(`createTreeRow`): 들여쓰기, 펼침 화살표, 아이콘, 이름, 폴더의 파일 수. 줄은 `button.shader-ide-tree-item`(`role=treeitem`, `data-tree-path`, 폴더는 `data-tree-folder`·`aria-expanded`). 아이콘 종류(`fileGlyphKind`, `folderGlyphKind`)는 Graph도 쓴다 |
| `tree-keyboard.ts` | WAI-ARIA 트리 키: ↑↓, Home/End, →(열기 또는 첫 자식), ←(닫기 또는 부모), Ctrl/Cmd+Shift+C(상대 경로 복사). 목록 요소마다 한 번 묶고 그릴 때마다 처리기를 바꾼다 |
| `tree-actions.ts` | 모든 트리가 함께 쓰는 메뉴 항목과 이름(`context.tree.*`): 열기, 그래프에서 보기, 상대 경로 복사, 모두 접기, 모두 펼치기. 아이콘과 단축키 표시 |

상대 경로 복사는 `bootstrap/tree-copy-path.ts` 한 곳이다(패키지는 파일 ID `Packages/com.unity.render-pipelines.universal/Runtime`, 워크스페이스는 `Assets` 기준 경로). 메뉴 자체는 `shared/ui/context-menu.ts` `showContextMenu`(묶음 사이 구분선, 키보드).

## 2. Files 패널 `ui/files-panel.ts`

- 패키지 → 폴더 → 파일 트리. 패키지 루트(`Packages/<패키지>`, `<BUILTIN>`)가 맨 위 폴더이고, 순서는 URP → URP 설정 → CORE → BUILTIN(`libs/engine/src/index/package-order.ts`).
- 필터 칩(패키지, 파일 종류. 이름과 종류는 Index 페이지와 함께 쓰는 `ui/source-filters.ts`), 검색어를 치면 순위를 매긴 평평한 결과 목록(이름 같음 > 이름 시작 > 이름 포함 > 경로 포함). 지금 파일을 트리에서 보여 준다.
- 파일 우클릭(`viewer/context-menu.ts`): 열기(Graph 페이지 밖에서), 그래프에서 보기, 상대 경로 복사. 폴더 우클릭: 상대 경로 복사, 모두 접기, 이 폴더 모두 펼치기.
- 펼친 폴더와 필터는 브라우저 세션 동안 저장된다(`shader-ide.files.*`).
- Graph 페이지에서는 워크스페이스 파일도 `Assets` 루트로 패키지 위에 보인다(Unity Project 창처럼). 패키지 필터는 그것을 뺀다.

## 3. 워크스페이스

브라우저 안의 가상 Unity 프로젝트 `Assets`다. 파일 ID는 그 경로 `Assets/...`(Unity의 논리 경로)이고, include는 상대 경로, `Assets/...`, `Packages/<패키지>/...`로 패키지 파일을 가리킬 수 있다(`state/workspace-include-edges.ts`, 이름만 같은 파일로 짐작하지 않는다).

**탐색기**(`ui/virtual-workspace-panel.ts`, 동작은 `bootstrap/workspace-runtime-*.ts`, 워크스페이스 전환 메뉴는 `bootstrap/workspace-switcher-controller.ts`):

- 루트 줄은 지금 워크스페이스 이름과 전환 버튼(만들기·이름 바꾸기·삭제 메뉴). 트리 밖에 있어 `role=tree` 안에는 treeitem만 있다.
- 새 파일·새 폴더·이름 바꾸기는 트리 안에서 바로 입력한다(모달 없음). 새 파일은 템플릿에서 고를 수 있다(엔진의 `shaderlab/file-templates.ts`. 확장의 "새 셰이더"도 URP 템플릿에 쓴다: URP Unlit, Lit(PBR), 둘의 Pass 분리 판, Simple Lit, 풀스크린 블릿, UGUI 이미지, 파티클, Shader Graph 사용자 함수, include 헤더, compute, Unified RT, `.hlsli`, `.cginc`, 빈 파일). 빈 워크스페이스 안내의 **New Template** 버튼도 같은 목록(`getWorkspaceTemplateActions`)을 버튼 아래에 열고 루트에 만든다.
- 템플릿은 파일 여러 개를 만들 수 있다(`buildWorkspaceTemplateFiles`, 첫 파일이 이름을 받은 파일). Pass 분리 판은 `.shader`와 그것이 이름으로 include하는 `<이름>Input.hlsl`·`<이름>ForwardPass.hlsl`·`<이름>GBufferPass.hlsl`(Lit은 `<이름>PassCommon.hlsl`도)을 옆에 만든다. `createVirtualFileGroup`은 묶음 전체가 비는 이름을 찾아(`_1`, `_2`, …) 한꺼번에 만들므로 include가 깨지지 않는다. 한 파일 판과 분리 판은 같은 코드 조각에서 만든다.
- URP 템플릿은 그 URP 버전의 API만 쓴다. `pnpm oracle:templates`가 설치한 Unity로 모든 템플릿을 컴파일하고, `*.deprecated.hlsl`을 빼고 컴파일해 지원 중단된 함수를 잡는다(`docs/guides/UNITY_PACKAGE_UPDATE.md` 3.6).
- 여러 개 선택, 끌어 놓기로 옮기기(Ctrl/Alt면 복사), 바깥에서 파일·폴더 끌어 오기, 탭 줄이나 편집기로 끌어 열기(`workspace/dropped-files.ts`).
- 우클릭(`workspace/context-menu.ts`): 공통 항목(`tree-actions.ts`)에 새 파일·새 폴더·템플릿, 복제, 이름 바꾸기(F2), 삭제, 복사·잘라내기·붙여넣기를 더한다.
- 실행 취소(Ctrl+Z, 삭제 뒤 "실행 취소", `workspace/explorer-undo.ts`): 옮기기·이름 바꾸기·삭제의 역연산을 기록한다. 스냅숏이 아니라서 옮긴 뒤에 고친 내용은 실행 취소해도 남는다.
- ZIP 가져오기·내보내기(`workspace/zip-transfer.ts`, `zip-paths.ts`), 공유 링크(`workspace/share-link.ts`: 내용을 zlib으로 압축해 `?svws=`에 담는다. 받은 쪽은 새 워크스페이스로 넣고 원래 워크스페이스는 그대로 둔다. 다시 로드하면 다시 넣지 않는다).

**상태와 저장**:

- 메모리 상태 `state/virtual-workspace-state.ts`(`VirtualWorkspaceState`)가 편집기와 분석기가 동기로 읽는 원본이다.
- 저장소 `state/workspace-store.ts`: IndexedDB `shader-ide.virtual-workspace:main`, 파일 하나가 레코드 하나. 바뀐 것만 쓰고 전부 쓰이거나 전부 안 쓰인다. 읽을 수 없는 데이터는 덮어쓰지 않고 백업으로 옮긴다. IndexedDB를 열 수 없으면 localStorage로 대신하고, localStorage에만 있던 워크스페이스는 처음 열 때 IndexedDB로 옮긴다.
- **저장 형식**: 저장하는 워크스페이스 데이터에는 형식 번호가 있다(`state/workspace-format.ts`, 지금 4). 저장 방식을 바꾸는 변경은 앞 형식을 다음 형식으로 바꾸는 단계를 하나 더하고, 번호는 단계 수를 따라 오른다. 저장소는 더 오래된 형식의 데이터를 열 때 단계를 차례로 한 번 돌리고 곧바로 지금 형식으로 다시 저장한다. 그래서 나머지 코드는 지금 형식만 읽는다. 바꾸지 못한 워크스페이스는 백업으로 옮긴다.
  - IndexedDB 버전은 형식을 따라 오른다(형식 3 = 버전 1). 그래서 오래된 데이터는 늘 업그레이드 트랜잭션 안에서 바뀐다. 그동안 다른 탭은 데이터베이스를 쓸 수 없고, 예전 사이트의 탭은 그 전에 연결을 닫으므로(`versionchange`) 예전 형식을 다시 써 넣지 못한다. localStorage 값은 `version`에 형식을 적는다.
  - 형식 3은 v1.1.0이 저장한 형식이고, 그보다 오래된 데이터는 옮기지 않는다. 3→4: 워크스페이스마다 마지막으로 연 파일의 ID에서 `virtual:`을 뗀다.
  - 공유 링크, 열린 탭, 최근 기록, 설정은 형식 단계 없이 바뀐다.
- 저장이 실패하면 알린다(저장 결과를 늘 보고한다).
- **여러 탭**: 워크스페이스마다 revision이 있다. 저장은 자기가 기준으로 삼은 revision을 밝히고, 그 사이 다른 탭이 저장했으면 저장소가 거부한다. 그러면 다시 읽어 3방향으로 합친다(공통 조상 = 마지막으로 함께 본 저장본, 한쪽만 바꾼 파일은 그쪽, 양쪽이 다르게 바꾼 파일은 충돌 사본). 다른 탭의 저장은 `BroadcastChannel`로 알게 된다. 선택·접힘 같은 보기 상태는 탭마다 따로다.

## 4. 검사

`check:runtime`의 `check-workspace-persistence.mjs`(저장소, revision, 합치기, 앞 형식 데이터 열기)와 `check-workspace-file-templates.mjs`(템플릿), `check:site`의 `check:ide-layout`(빌드된 레이아웃 마크업).
