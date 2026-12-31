# AI에게 주는 도구

셰이더를 고치는 AI가 분석기에 묻는 길이다. 명령 `shaderis`, Claude Code의 훅, MCP 서버가 같은 답을 준다. 코드는 `apps/cli/`(`@clerin/shader-cli`)에 있고, 분석은 언어 서버의 것을 그대로 쓴다. 분석기는 빠르고 넓게 거르고, 컴파일되는지의 마지막 판정은 Unity가 한다.

## 1. 구조

```text
엔진 ← 언어 서버 ← src/offline/ ← apps/cli/src/answers/ ← 명령 · 훅 · MCP
```

| 곳 | 맡은 일 |
|---|---|
| `libs/language-server/src/offline/` | 에디터 없이 프로젝트를 열고 묻는 문. CLI는 `@clerin/shader-language-server/offline`만 가져온다. `OfflineProject`가 물을 수 있는 것 전부다 |
| `apps/cli/src/answers/` | 답의 모양(`answer.ts`)과 짧은 글. 같은 문제를 합치고, 고침과 후보를 가른다 |
| `apps/cli/src/commands.ts` | 명령의 표. 이름, 설명, 인자, 하는 일이 여기 한 번 있다. `--help`, 인자 읽기, MCP 도구가 모두 이 표에서 나온다 |
| `apps/cli/src/session.ts` | 어느 프로젝트의 질문인지 정하고 연다 |
| `apps/cli/src/hook.ts`, `mcp.ts`, `main.ts` | 세 입구. 답을 만들지 않고 감싸기만 한다 |
| `apps/cli/plugin/` | Claude Code 플러그인의 파일: `plugin.json`, 스킬, 훅, `.mcp.json`, `bin/` |

- 진단은 `document-diagnostics.ts`의 `diagnosticsOf`가 모은다. 확장이 보이는 진단과 같은 함수라 심각도와 코드가 같다. CLI는 다시 매기지 않는다.
- Unity에 컴파일을 시키는 일은 `unity-compile.ts`가 하고, 확장의 변형 보고서와 함께 쓴다.
- 분석기를 낫게 하는 것은 엔진이나 서버에 넣는다. CLI에 이름표나 확장자 목록을 따로 두지 않는다.

## 2. 명령

| 명령 | 답 |
|---|---|
| `status` | 프로젝트, Unity와 URP의 버전, 색인과 브리지의 상태, 할 수 없는 것. 디스크에 없는 패키지는 이름만 한 줄로 적는다. 대부분 셰이더와 상관이 없다 |
| `check <파일…>`, `--changed`, `--all`, `--variants` | 문제와 읽은 범위, 확인된 고침 |
| `compile <.shader>` | 켜진 Unity가 컴파일한 결과와 그 조합 |
| `symbol <이름>` | 시그니처, 설명, 넣어 본 include 줄, 디스크 위치. 없으면 비슷한 이름 |
| `template [종류] [--to 파일]` | 새 셰이더의 종류, 그 코드, 또는 만든 파일. 확장의 "New Shader"와 같은 템플릿이다 |
| `context <파일:줄>` | Pass, 켜진 키워드와 이유, 전처리한 함수 |
| `uses <이름>`, `rename <이름> <새 이름>` | 셰이더, C# 문자열, 머티리얼의 자리. 파일은 고치지 않는다 |
| `variants <.shader>` | Pass와 스테이지마다 변형의 수, 수를 키우는 키워드 |
| `hook`, `mcp` | 훅의 입력을 읽어 답한다. MCP 서버로 돈다 |

### `check`가 읽는 것

- `.shader`는 모든 Pass, `.compute`는 매크로가 서로 다른 모든 커널, `.urtshader`는 두 백엔드, `.raytrace`는 파일 전체를 읽는다.
- 헤더는 그것을 쓰는 셰이더 안에서 읽는다. 많으면 8개까지다. 쓰는 셰이더가 없으면 혼자 읽고 `incomplete`로 답한다.
- `--changed`는 git이 다르다고 하는 파일이다. 바뀐 헤더를 쓰는 셰이더도 20개까지 본다.
- `--variants`는 색인 작업 스레드의 변형 검사([VSCODE_EXTENSION.md](VSCODE_EXTENSION.md) §4.9)를 부른다.

- 파일이 디스크에 없는 패키지를 include하면 그 패키지를 `notChecked`에 적는다.

### `symbol`이 권하는 include

후보 묶음(`include-plans.ts`의 `entryPlans`)을 앞에서부터 빈 Pass에 넣어 분석한다. 이름이 선언되고, 모르는 이름과 파스 오류가 없는 첫 묶음을 답한다(`includeSetOf`). 그래서 `Lighting.hlsl`은 `Core.hlsl`과 함께 나온다. 되는 묶음이 없으면 모자란 이름이 가장 적은 것을 `needs`와 함께 준다. 묶음 하나에 0.03~0.2초가 든다.

### `template`

새 셰이더를 쓰는 AI는 URP의 `Lit.shader`와 Pass 헤더를 통째로 읽었다(시험 과제 셋에서 16만~24만 자). 답은 템플릿 하나면 되고 2만 자가 안 된다. 파일로 만들 수 있게 한 것은 AI가 그 코드를 다시 적는 데 읽는 것보다 더 많은 비용이 들기 때문이다. 이 명령만 파일을 쓴다. 새 파일만 만들고, 있는 파일이 하나라도 있으면 아무것도 쓰지 않는다. MCP에서는 `readOnlyHint`가 `false`다. `pnpm oracle:templates`가 모든 템플릿을 Unity로 컴파일해 본다.

### 고침과 후보

고친 글을 다시 분석해 그 문제가 사라지고 새 문제가 없을 때만 `fix`로 준다. 아니면 `candidates`다. 구조체에 없는 멤버는 늘 후보로 준다. 비슷한 멤버로 바꾸면 문제는 사라지지만, 멤버를 더해야 하는 때가 많기 때문이다. 시도는 파일마다 16번까지다.

## 3. 답의 모양

기본은 2,000자 안팎의 영어 글이고 `--json`이 전체다. 줄과 칸은 1부터 센다.

| 항목 | 뜻 |
|---|---|
| `format` | 1. 있는 필드의 뜻이 바뀔 때만 올린다. 필드를 더하는 것은 올리지 않는다 |
| `status` | `clean`, `problems`, `incomplete`. 확인하지 못한 것이 있으면 `incomplete`이고, 이유가 `notChecked`에 있다 |
| `problems[]` | `by`(`analyzer`, `unity`), `severity`, `code`, `message`, 자리. 같은 문제의 다른 자리는 `alsoAt`에, 다른 키워드에서만 나는 문제의 키워드는 `when`에 있다 |
| `analyzed[]` | 무엇으로 읽었나: Pass, 커널, 백엔드, 헤더를 읽은 셰이더, 켠 키워드 |
| `compiled[]` | Unity가 컴파일한 조합과 성공 여부 |
| 종료 코드 | `0` 문제 없음(정보만 있어도), `1` 오류나 경고, `2` 확인하지 못함 |

패키지의 파일에는 `Packages/…` 이름과 디스크 경로를 함께 준다.

## 4. 색인과 시간

- 명령은 프로세스 하나로 열고 닫는다. 캐시가 있으면 `symbol`이 1초쯤, 고침까지 시험하는 `check`가 2초쯤이다. 처음에는 URP 프로젝트에서 20초 남짓 걸린다. 사용자의 헤더를 고친 뒤 다시 색인하는 데는 1초쯤이다(2026-12-31, URP 17.7).
- 캐시는 확장과 다른 폴더에 둔다(`%LOCALAPPDATA%\shaderis`, `~/Library/Caches/shaderis`, `~/.cache/shaderis`). 캐시는 작업 스레드 묶음의 해시로 유효한지 정하므로, 같은 폴더를 쓰면 판이 다른 둘이 서로의 것을 지운다. `SHADERIS_CACHE`로 바꾼다.
- MCP 서버는 물은 프로젝트를 열어 둔다. 질문마다 디스크에서 바뀐 것을 먼저 읽는다(`refresh`: 시각과 크기). 5분 동안 질문이 없으면 놓는다. 색인을 든 프로세스는 1GB쯤 쓴다.

## 5. 훅

| 때 | 하는 일 |
|---|---|
| 대화 시작 | 기다리게 하지 않고 색인을 만든다. 시작 시각을 적는다 |
| 파일을 고친 뒤 | `.shader`, `.compute`, `.raytrace`, `.urtshader`면 `check`. 문제가 있을 때만 말한다. 색인을 10초까지 기다리고, 안 되면 색인 없이 본 것이라고 알린다 |
| 끝내기 전 | 대화가 시작된 뒤에 바뀐 파일을 `--changed --variants`로 본다. 브리지가 연결되어 있으면 Unity에도 모두 30초까지 묻는다. 문제가 있으면 끝내지 못하게 한다 |

- 헤더는 끝내기 전에 본다. 여러 파일을 나눠 고치는 중간에는 없는 이름이 나오는 것이 당연하다.
- 끝내기 전 훅은 잇달아 두 번까지만 막고, 그 뒤로 바뀐 파일이 없으면 다시 보지 않는다. 고칠 수 없는 문제로 AI를 붙잡아 두지 않는다.
- Claude Code는 훅의 종료 코드 `1`을 AI에게 보이지 않는다. 그래서 `hook`은 늘 `0`으로 끝나고 JSON으로 답한다.
- Unity 프로젝트가 아닌 폴더에서는 아무 말도 하지 않는다.

## 6. MCP

표준 입출력에 JSON-RPC를 한 줄씩 주고받는다(`mcp.ts`). 쓰는 부분이 작아(`initialize`, `tools/list`, `tools/call`, `ping`, 취소) SDK를 의존에 더하지 않고 직접 쓴다. 도구는 명령의 표에서 나오고 이름이 같으며, `template` 말고는 읽기만 한다. 프로젝트를 하나만 열어 두므로 부른 순서대로 하나씩 답한다. 인자가 틀리면 오류가 아니라 `isError`인 답을 준다. 그래야 모델이 읽고 고쳐 부른다.

## 7. 스킬에 적는 것

바뀌지 않는 것만 적는다: 일의 순서와 답을 읽는 법. URP의 함수나 버전은 적지 않는다. 프로젝트에서 읽는 것이 맞고, Unity가 올라가도 스킬을 고칠 일이 없어야 한다. `commands.test.ts`가 스킬에 적힌 명령이 표에 있는지, 100줄을 넘지 않는지 본다.

## 8. 묶기와 시험

- `pnpm build:cli`(`scripts/build.mjs`)가 `plugin/`을 `dist/plugin/`에 복사하고 `shaderis.cjs`와 색인 작업 스레드를 넣는다. 배포는 확장의 릴리스와 함께 한다([DEPLOYMENT.md](../guides/DEPLOYMENT.md) §8). 로컬에서는 `claude --plugin-dir apps/cli/dist/plugin`으로 불러오고 `claude plugin validate apps/cli/dist/plugin`으로 형식을 본다. Node.js가 필요하다.
- `pnpm test:cli`가 답의 모양, 인자, 훅, MCP, 실수 모음을 본다. 문 안쪽은 `libs/language-server/tests/offline.test.ts`가 본다.
- **실수 모음**(`tests/mistakes/cases.mjs`): 프로젝트가 있어야 드러나는 실수와, 문제가 나오면 안 되는 맞는 파일이다. 파일마다 `check`의 답과 Unity가 컴파일하는지를 적고, 못 잡는 것은 `misses`에 적는다. `pnpm oracle:mistakes --unity <Unity.exe>`가 Unity에 물어 기대가 사실인지 본다. HLSL 규칙은 엔진의 오라클이 지키므로 여기 넣지 않는다. AI가 실제로 틀린 사례가 나오면 더한다.
