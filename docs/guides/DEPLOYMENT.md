# 브랜치와 배포

## 1. 브랜치

| 브랜치 | 쓰임 |
|---|---|
| `dev` | 기능을 만드는 중인 작업. 커밋은 여기에 한다. 외부에 열지 않는다 |
| `main` | 통합 브랜치이자 기본 브랜치. 빌드가 되는 작업 단위가 끝날 때마다 `dev`를 머지한다(`--no-ff`). **외부 기여 PR도 여기로 받는다**(Squash merge). 항상 빌드되는 상태를 지킨다 |
| `production` | 배포 전용. 배포할 때만 `main`을 머지하고 push한다. 직접 커밋하지 않는다 |

`production`에 push하면 실제로 배포된다. 2026-12-09에 배포 브랜치를 `main`에서 `production`으로 옮기고 `preview`를 없앴다(외부 PR이 기본 브랜치 `main`으로 자연스럽게 오도록).

외부 기여는 `main`에서 갈라져 `main`으로 PR을 보낸다(`CONTRIBUTING.md`). `dev`에는 아직 머지할 수 없는 작업이 있을 수 있어서 외부에 열지 않는다. 외부 PR을 머지한 뒤에는 `git checkout dev && git merge main`으로 `dev`에 되돌려 둔다. 미루면 다음 `dev` → `main` 머지에서 충돌이 커진다. 외부 PR이 색인 입력(분석 코어, 생성기)을 바꿨다면 배포 순서의 `pnpm release:index`가 지문을 갱신한다.

## 2. 방식

Cloudflare Pages의 git 연동이 `production` push마다 **사이트만** 빌드해서 배포한다. 셰이더 색인(Index v6)은 개발 PC에서 만들어 `release/index-v6/`에 커밋한다.

- Cloudflare 빌드(`CF_PAGES`)의 `prebuild`(`tools/ensure-index.mjs`)는 `release/index-v6`를 `apps/site/public/generated/v6/`로 복사한다. 지문(`release/index-v6/stamp.json`)이 체크아웃의 색인 입력과 다르면 만들지 않고 실패한다. 빌드가 실패하면 직전 배포가 계속 서비스된다(`tools/_lib/index-release.mjs`).
- 색인 입력(`INDEX_INPUTS`, `tools/_lib/index-build.mjs`: `Packages/`, 분석 코어, 생성기)이 바뀌지 않았으면 `pnpm release:index`는 아무것도 바꾸지 않는다. 화면 기능만 바꾼 배포에는 필요 없다. 개발 중에는 `release/index-v6`가 낡아 있어도 된다.
- Cloudflare 빌드는 검사를 돌리지 않는다. push 전에 `pnpm verify`를 통과시킨다.

## 3. 순서

```bash
git checkout main
pnpm verify                 # 전체 검증(약 6분)
pnpm release:index          # 색인 입력이 바뀌었을 때만 무언가 바뀐다
# package.json의 version을 새 버전으로(§7.1)
git add release/index-v6 package.json && git commit   # "Release vX.Y.Z"
git checkout production && git merge --no-ff main
git tag -a vX.Y.Z -F <노트 파일>                       # §7.2
git tag -a unity-<에디터 버전> -F <패키지 노트 파일>    # 셰이더 소스를 바꾼 배포만(§7.3)
git push origin production main vX.Y.Z [unity-<에디터 버전>]
gh release create vX.Y.Z --latest=false --title "vX.Y.Z: <요약>" --notes-file <노트 파일>
git checkout dev && git merge main   # main의 릴리스 커밋을 dev에 되돌린다
```

노트 파일은 저장소에 두지 않는다. 태그 메시지와 GitHub Release가 기록이다.

## 4. 주의

- 지문에는 파일 경로가 들어간다. `release:index`는 git이 같은 이름(대소문자 포함)으로 갖고 있지 않은 입력 파일이 있으면 거부한다. Windows에서 대소문자만 바뀐 파일은 Linux 체크아웃에서 지문이 달라진다.
- 배포용 색인의 파일 이름이 길다(저장소 기준 최대 157자). Windows에서 저장소를 깊은 경로에 복제하려면 `git config core.longpaths true`.
- 색인 폴더 이름은 내용 digest라 배포 응답에서 `max-age=31536000, immutable`, `current.json`은 `no-cache`다(`apps/site/public/_headers`).
- 저장소 크기: 색인 약 1,000개 파일 26MB(git 압축 약 4MB). Unity 패키지 갱신이나 색인 형식 변경 때 4MB 가까이 늘 수 있다.

## 5. Cloudflare 설정 (2026-12-09 확인)

- 운영 브랜치 `production`(2026-12-09에 `main`에서 바꿈), 자동 배포 켜짐, 미리보기 배포 꺼짐, 빌드 명령 `pnpm run build`, 출력 `dist`, 빌드 이미지 v3, 환경 변수 없음.
- 루트 디렉터리는 저장소 루트 그대로다. 사이트는 pnpm 워크스페이스의 `apps/site`이지만 루트 `pnpm run build`가 그 빌드를 부르고, 결과는 루트 `dist/`에 나온다(`apps/site/astro.config.mjs` `outDir`). Pages Functions(`functions/`)도 루트에 있어서 모노레포로 옮길 때(2026-12-16) Cloudflare 설정은 바꾸지 않았다.
- Node는 `.node-version`·`.nvmrc`의 22.23.5, pnpm은 `packageManager`의 11.7.0. 색인 생성기에는 Node 22.18 이상이 필요하다(`package.json` `engines`).
- 첫 빌드: 빌드 2분 47초(의존성 설치 포함), 배포 37초.

**Cloudflare가 색인까지 만들게 바꾸려면**: `tools/ensure-index.mjs`의 `CF_PAGES` 분기를 없애고 `release/`, `release:index`, `tools/_lib/index-release.mjs`를 지운다. 그 전에 작업 프로세스 수를 메모리에 맞게 제한한다(`TASK_THREADS`). 색인 생성의 최대 메모리는 작업 프로세스 1개 3.95GB, 4개 5.18GB, 16개 10.97GB였고(2026-12-09), Pages 빌드의 메모리 한도는 확인하지 못했다. 그래서 지금 방식을 골랐다.

## 6. 배포 뒤

- 운영 사이트에서 IDE가 새 색인을 읽는지(`current.json`의 `root`).
- 검색엔진 등록은 사람 작업이다(`docs/BACKLOG.md`).

## 7. 태그와 릴리스 노트

사이트의 태그는 두 축이다(VS Code 확장의 태그는 §8). 사이트 버전은 사용자가 보는 기능이 바뀔 때, 셰이더 소스는 Unity 패키지를 갈아탈 때 바뀐다. 둘 다 production에 배포한 머지 커밋에 메시지가 있는 태그(`git tag -a`)로 단다. 그래서 태그는 언제나 실제로 배포된 상태를 가리킨다.

| 태그 | 무엇 | 언제 | GitHub Release |
|---|---|---|---|
| `vX.Y.Z` | 사이트 버전 | production 배포마다 하나. 태그 없는 배포는 없다 | 만든다 |
| `unity-<에디터 버전>` (예: `unity-6000.6.11f1`) | 사이트가 보여주는 셰이더 소스의 판(`Packages/UNITY_PACKAGE_SOURCE.json`의 `editorVersion`). URP·Core 버전과 Built-in CGIncludes가 모두 이 에디터 판에서 나온다 | 그 소스를 처음 배포할 때 | 만들지 않는다. Release 목록에는 사이트와 확장의 버전만 둔다 |

지금 배포본의 소스는 `git describe --tags --match "unity-*" --abbrev=0 production`으로 알 수 있다. `v1.0.0`은 이 규칙 전에 단 가벼운 태그라 그대로 둔다.

### 7.1 사이트 버전을 올리는 기준

| 자리 | 언제 | 예 |
|---|---|---|
| MAJOR | 사용자가 가진 것이 더는 안 될 때: 공유 링크·임베드 URL, 워크스페이스 파일 | 옛 주소가 다른 페이지나 404로 가는 경로 변경 |
| MINOR | 새 도구·페이지처럼 사이트가 할 수 있는 일이 늘어날 때, Unity 패키지 갱신 | include 그래프, 워크스페이스 같은 새 기능, 새 Unity 버전의 소스 |
| PATCH | 그 밖의 모든 배포: 기존 도구 안의 새 설정, 패널 재구성, 동작 개선, 버그와 번역 수정 | v1.0.1(흐림 강도 설정, 분석기·설정 패널 재구성, 여러 Pass 흐림 수정) |

- 이 저장소는 호환 계층을 두지 않으므로 URL이나 저장 형식을 바꾸는 변경은 MAJOR 후보다. 옛 주소가 301로 같은 페이지에 닿으면(2026-12-10 영어를 루트로 옮김) MAJOR가 아니다.
- 저장된 설정이 기본값으로 돌아가는 것은 MAJOR가 아니다. 릴리스 노트에 적는다.
- 한 배포에 여러 종류가 섞이면 가장 높은 자리를 올린다. 기존 도구를 고치는 변경은 많아도 PATCH다. MINOR는 릴리스 노트의 첫 줄에 새 도구나 새 소스를 적을 수 있을 때다.
- `package.json`의 `version`을 태그와 같게 맞춘다(main에서 색인과 함께 커밋).

### 7.2 사이트 릴리스 노트

태그 메시지와 GitHub Release 본문은 같은 글이고 영어로 쓴다.

- 제목(태그 메시지 첫 줄, Release 이름): `vX.Y.Z: <한 줄 요약>`
- 섹션 순서: `## Breaking`(MAJOR일 때만: 무엇이 안 되고 어떻게 하면 되는지), `## New`, `## Changed`, `## Fixed`. 빈 섹션은 뺀다.
- 사용자의 말로 쓴다. 내부 이름(file view, 함수 이름, 커밋 제목)은 쓰지 않는다. 화면 이름(패널, 설정, 버튼)은 영어 UI 문구 그대로 쓴다.
- 기본값으로 돌아가는 설정과 바뀐 URL은 Changed에 적는다.
- 끝에 `## Shader sources` 표(패키지와 버전, Built-in CGIncludes는 에디터 버전)를 매번 붙인다. 소스를 바꾼 배포는 New에도 한 줄 적는다.
- 초안은 직전 태그 이후 `dev` → `main` 머지 메시지에서 모은다: `git log --first-parent --format=%B <직전 태그>..main`. 그래서 `dev` → `main` 머지 메시지에는 사용자가 보는 변화를 항목으로 적는다.

### 7.3 패키지 태그 메시지

영어로 쓴다.

- 첫 줄: `Unity <에디터 버전> shader sources (URP/Core <패키지 버전>)`
- 패키지와 버전 표, 셰이더 파일 수, 색인 규모(색인한 파일 수, 검색 심볼 수)
- 직전 패키지 태그에서 추가·삭제·내용이 바뀐 셰이더 파일과 눈에 띄는 변화(`UNITY_PACKAGE_UPDATE.md` 3.4에서 메모한 것)
- 이 소스를 처음 배포한 사이트 버전

## 8. VS Code 확장 릴리스

확장, Unity 브리지, AI 도구용 플러그인은 사이트와 따로, 같은 버전과 같은 태그 `vscode-vX.Y.Z`로 낸다. 태그를 push하면 `.github/workflows/release-vscode.yml`이 VSIX와 플러그인의 zip, 플러그인 목록(`marketplace.json`)을 만들어 GitHub Release에 올리고, 같은 VSIX를 VS Code Marketplace와 Open VSX에 게시한다. Release 목록의 Latest는 언제나 확장이다. 내려받을 파일이 있는 쪽이고, 사이트의 Release는 무엇이 바뀌었는지 알리는 글이다. 그래서 사이트의 Release는 `--latest=false`로 만든다.

### 8.1 버전을 올리는 기준

확장이나 브리지에서 사용자에게 가는 것이 바뀔 때만 낸다. 첫 공개는 `1.0.0`이다. Marketplace는 `X.Y.Z`만 받으므로 `-beta.1` 같은 꼬리는 붙이지 않는다.

| 자리 | 언제 |
|---|---|
| MAJOR | 사용자가 가진 것이 더는 안 될 때: 설정, 프리셋 파일, 명령 ID |
| MINOR | 새 기능, 새 Unity 버전 지원, 최소 VS Code 상향, 브리지를 다시 설치해야 하는 형식 변경 |
| PATCH | 그 밖의 모든 릴리스: 버그, 분석 정확도, 성능, 번역 수정 |

### 8.2 순서

```bash
# apps/vscode/package.json, unity-bridge/package.json, apps/cli/plugin/.claude-plugin/plugin.json의 version을 새 버전으로 고쳐 main에 커밋한 뒤
git checkout main
pnpm typecheck && pnpm verify:vscode       # 엔진이 바뀌었으면 pnpm test:core도
git push origin main
git tag -a vscode-vX.Y.Z --cleanup=whitespace -F <노트 파일>
git push origin vscode-vX.Y.Z
```

- `--cleanup=whitespace`가 없으면 git이 `#`로 시작하는 제목 줄을 주석으로 보고 지운다.
- 시험은 태그를 달기 전에 로컬에서 돌린다. 워크플로는 가볍게 두려고 시험을 돌리지 않고, 릴리스가 맞는지만 본다: 태그와 세 파일의 버전이 같은지, 커밋이 `main`에 있는지, 태그에 메시지가 있는지, VSIX의 파일 목록과 번역이 맞는지(`apps/vscode/scripts/package.mjs`).
- README의 브리지 주소는 `main`의 최신 커밋을 받는다. 그래서 브리지와 확장이 주고받는 형식(`BridgeFolder.cs`의 `Format`)을 바꾸는 변경은 그 확장을 릴리스할 때 `main`에 머지한다. 먼저 머지하면 새로 설치한 브리지가 나와 있는 확장과 맞지 않는다.
- 사용자는 플러그인 목록을 사이트의 `/plugin/marketplace.json`으로 등록하고, 사이트는 최신 Release의 `marketplace.json`으로 넘긴다(`apps/site/public/_redirects`). Claude Code가 `github.com`의 주소는 모두 git 저장소로 보고 복제하려 해서 Release의 주소를 바로 줄 수 없다. 그래서 Latest인 Release에는 언제나 이 파일이 있어야 한다. 목록은 그 Release의 zip을 주소와 SHA-256으로 가리키므로, 올린 zip을 바꾸지 않는다. Claude Code는 `localhost`의 zip을 받지 않아 설치는 릴리스 뒤에 확인한다(`CLAUDE_CONFIG_DIR`를 빈 폴더로 두면 자기 설정을 건드리지 않는다).
- 태그 없이 파일만 만들어 보려면 Actions 화면에서 직접 실행한다. VSIX와 플러그인은 그 실행에 3일 동안 남는다.
- Release가 생기기 전에 실패했으면 태그를 지우고 다시 단다. 생긴 뒤에는 태그를 옮기지 않고 PATCH를 올린다.
- Marketplace나 Open VSX 게시만 실패했으면 Actions 화면에서 **Re-run failed jobs**로 그 작업만 다시 돌린다. 저장소에 토큰은 없다. [게시자 `clerin`](https://marketplace.visualstudio.com/manage/publishers/clerin)의 Trusted Publishing 정책과 [Open VSX 확장 설정](https://open-vsx.org/user-settings/extensions/clerin/shader-intellisense-for-unity)의 Trusted Publishers가 이 저장소의 `release-vscode.yml`을 이름으로 허용하므로, 파일 이름을 바꾸면 두 곳도 고친다.
- Open VSX는 올린 파일을 검사한 뒤에 공개한다. 1.0.4는 30초쯤 걸렸다. 올라간 버전이 하나도 없으면 Trusted Publishers가 동작하지 않으므로 모든 버전을 지우지 않는다.

### 8.3 릴리스 노트

태그 메시지가 Release 본문이 된다. 영어로 쓰고, 문체는 §7.2를 따른다.

- 첫 줄: 한 줄 요약. Release 이름은 `Shader IntelliSense for Unity X.Y.Z: <한 줄 요약>`이 된다.
- 섹션 순서: `## Breaking`, `## New`, `## Changed`, `## Fixed`. 빈 섹션은 뺀다.
- 끝에 `## Unity package`: 브리지를 갱신해야 하는지 적는다. 확장은 저절로 갱신되지만 Git URL로 설치한 브리지는 사용자가 직접 바꿔야 한다.
- 설치 방법, 최소 버전, 브리지 주소(`## Install`)는 워크플로가 붙이므로 쓰지 않는다.
