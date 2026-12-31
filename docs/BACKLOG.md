# 남은 일과 알려진 한계

지금 구조는 `docs/architecture/`에 있다. 끝난 계획 문서는 남기지 않는다. 사이트의 계획은 2026-12-09에, VS Code 확장의 계획(`apps/vscode/docs/`)과 단계별 검수 기록은 2026-12-26에, 렌더링 환경 개편과 URP 버전별 규칙의 계획은 2026-12-27에 지웠고 git 기록에 있다. 확장의 결정과 이유는 [VSCODE_DECISIONS.md](architecture/VSCODE_DECISIONS.md)에 있다.

## 1. 남은 개발 작업

표는 한 줄 요약이다. 원인·할 일·검사는 아래 "작업 상세"의 같은 이름 절에 있다. "확인 필요"는 기록할 때 몰랐던 것으로, 시작하기 전에 정한다.

| 작업 | 요약 | 추가 |
|---|---|---|
| 모바일: 스크롤 뒤 자판이 열림 | 드래그로 스크롤하고 손을 떼면 자판이 열린다. 고쳤고 기기 확인만 남았다 | 2026-12-10 |
| Unity 7.0 지원 | URP 규칙은 UNITY_PACKAGE_UPDATE.md §4의 순서로 더한다. Built-in 렌더링과 표면 셰이더의 지원이 꺼진 에디터의 진단, 템플릿, 문서는 따로 계획한다([베타 릴리스 노트](https://unity.com/releases/editor/beta/7000.0.0b2)). 이 차이는 URP가 아니라 Unity 버전으로 고른다 | 2026-12-27 |
| 확장: 문법 검사의 토큰화기 버전 | 최소 VS Code 1.106에는 `vscode-textmate` 9.2.1이 들어 있는데 문법 검사는 1.91의 9.0.0으로 돈다. `apps/vscode/package.json`에서 올리고 `pnpm verify:vscode`를 돌린다. `vscode-oniguruma`는 1.7.0으로 같다 | 2026-12-26 |
| 확장: 파일 이름이 없는 Unity의 오류 | `Program 'frag', error X8000: …`처럼 컴파일 뒤에 나는 오류는 파일 이름 없이 온다(`file: ""`). 자리를 모른다고 보고 출력 채널에만 적는다. 메시지에 셰이더와 Pass가 있으니 `lineBringing`처럼 그 Pass에서 찾아(진입 함수의 이름) 셰이더에 보일 수 있다. 줄 번호가 무엇의 줄인지 먼저 Unity로 잰다 | 2026-12-31 |

### 작업 상세

#### 모바일: 스크롤 뒤 자판이 열림

편집기를 눌러 드래그로 스크롤하고 손을 떼면, 스크롤만 했는데도 매번 화면 자판이 열린다. 드래그한 터치는 커서를 놓지 않고 자판도 열지 않아야 한다. 탭만 커서를 놓고 자판을 연다.

터치 처리는 `apps/site/src/scripts/shader-ide/bootstrap/editor-touch-gestures.ts`가 맡는다(커밋 `65c0cc80`, 2026-12-10 01:44: 드래그는 스크롤, 제자리에서 뗀 탭만 커서와 포커스). 이 증상은 그 커밋 **뒤에** 기록됐으므로 그 처리로 막히지 않은 경로가 있다. 예를 들어 Monaco의 숨은 textarea가 터치 끝에 포커스를 받는지, 브라우저가 보내는 click이 막히는지를 본다.

재현(2026-12-10, 갤럭시 Android 휴대폰의 Chrome): 코드를 한 번 탭해 자판을 연 뒤 자판을 닫는다. 그 뒤로는 드래그로 스크롤하고 손을 뗄 때마다 자판이 다시 열리고, 그 상태가 계속된다. 처음부터 그런 것이 아니라, 한 번 자판을 열고 닫은 뒤에 생긴다.

**고침(2026-12-15, 기기 확인 전)**: 편집기에 포커스가 있는데 자판이 닫혀 있으면(`visualViewport`가 창보다 120px 넘게 짧지 않으면) 끌기·두 손가락이 시작될 때 포커스를 놓는다(`editor-touch-gestures.ts` `releaseFocusWithoutKeyboard`). 갤럭시 Chrome에서 위 재현 순서로 확인하고, 자판이 다시 열리지 않으면 이 항목을 지운다. 그래도 열리면 아래 확인할 것을 본다.

추정 원인(확인 안 함): 자판을 닫아도(뒤로 버튼 등) Monaco의 입력 textarea에 포커스가 남는다. 포커스가 남은 입력 요소에서는 Android Chrome이 다음 터치 끝에 자판을 다시 띄운다. 확인할 것: 자판을 닫은 뒤 `document.activeElement`가 무엇인지, 드래그가 시작될 때 그 포커스를 놓는지(blur) 또는 textarea의 `inputmode`를 잠시 바꾸는지. 탭으로 커서를 놓는 동작은 그대로 둔다.

### 보류한 기능과 후보

하기로 정한 것은 아니다. 시작할 조건이나 먼저 정할 것을 함께 적는다. 모두 VS Code 확장의 것이다.

| 후보 | 시작할 때 |
|---|---|
| **독립 언어 서버(npm)**: 서버와 작업 스레드를 저장소 없이 실행되게 묶고, Neovim에서 정의·호버·완성·심볼 검색·진단·비활성 코드를 확인한다. Zed와 Helix에는 설정 예시만 준다 | 다른 편집기 사용자의 요청이 여러 건 오거나, 플러그인을 만들겠다는 사람이 나올 때 |
| **Visual Studio 지원**: C#으로 만드는 다른 확장이다. 엔진과 서버, 패널의 HTML(`*-html.ts`)은 다시 쓸 수 있다. 문서와 코드로만 검토했다(2026-12-24) | 먼저 시험할 것: 서버가 붙는지(Node.js를 함께 넣어야 한다), 의미별 색·인레이 힌트·접기·호출 계층이 되는지, `.hlsl`에서 Visual Studio의 HLSL 기능과 겹치지 않는지 |
| **Unreal Engine 지원**: `.usf`와 `.ush`, `/Engine/...` 가상 경로, Unreal의 매크로. 지금은 Unity의 것이 아닌 `.hlsl`을 다른 확장에 맡기는 설정(`unityShader.onlyUnityFiles`)만 있다 | 지원하기로 정할 때(2026-12-29에는 하지 않기로 했다) |
| **팀 프리셋**: 키워드 프리셋을 프로젝트에 두고 함께 쓴다 | 프로젝트 파일을 써야 해서 보류했다. 개인 프리셋의 내보내기·가져오기는 있다 |
| **Built-in 셰이더의 URP 전환 점검**: 바꿀 자리를 보이고, 뜻이 같은 것만 빠른 수정을 준다 | 쓰임을 보고 정한다 |
| **아직 없는 진단**: 한 갈래에서만 값을 돌려주는 함수, 두 컴파일러가 거절하지만 드물거나 복잡한 것(우열을 가릴 수 없는 호출, 인터페이스, `enum`의 값, 한 레지스터에 둔 두 자원, 프로그램 하나의 한도 등. 이유와 함께 `hlsl-rules.test.ts`와 `programs.test.ts`의 `GAPS`), `#pragma target`보다 높은 Shader Model의 함수, 한 SubShader의 같은 `LightMode`, 한 컴파일러만 거절하는 코드(예: FXC만 거절하는 구조체와 같은 이름의 변수, `float const a`) | Unity(FXC·DXC)가 언제 오류를 내는지 먼저 잰다 |
| **앞 URP 버전의 지원 기간**: 최신과 LTS를 지키고, LTS는 Unity의 일반 지원이 끝나고 6개월 뒤까지, 중간 버전은 다음 버전을 지원하고 6개월 뒤까지 두자는 제안이 있다 | 지킬 버전이 셋이 될 때 |
| **다른 Unity 버전에서의 심볼 설명**: 정의가 크게 달라진 이름은 설명을 숨긴다 | URP의 다음 마이너 버전이 나와 정의를 비교할 수 있을 때 |
| **키워드 실측의 빈 곳**: `pnpm oracle:rendering-keywords`는 Direct3D 11만 잰다. 다른 플랫폼, XR, GPU Resident Drawer의 규칙은 C#만 읽었다 | 그 규칙이 틀렸다는 보고가 있거나 고칠 때 |
| **열린 장면에서 가져오기**: 버튼을 누르면 Unity에 열린 장면의 포그와 조명을 렌더링 환경의 미리보기 값으로 넣는다. 자세한 것은 표 아래 | 브리지를 쓰는 사람에게 필요한지 정할 때 |
| **DXC 본격 지원**: 프로젝트가 DXC로 컴파일하기로 한 것을 읽어 분석에 넣는다. 저장되는 자리와 바뀌는 define은 쟀다. 자세한 것은 표 아래 | Unity가 DXC 지원을 넓힌다고 알릴 때: DX12의 기본 컴파일러가 DXC로 바뀌거나, Windows의 DX12 밖에서도 고를 수 있거나, 새 Shader Model의 pragma가 나올 때. DXC를 켠 프로젝트에서 틀린다는 보고가 있을 때도 |
| **브리지의 OpenUPM 배포** | 쓰는 사람이 늘거나 Git URL 설치가 너무 느릴 때. 저장소 하위 폴더의 패키지를 받는지 확인 필요 |

#### 열린 장면에서 가져오기

브리지가 연결되어 있으면 환경 탭의 "장면과 카메라" 묶음에 단추를 둔다. 누르면 Unity에 열린 장면의 값을 한 번 읽어 미리보기 값으로 넣는다.

- **자동으로 따라가지 않는다.** 열린 장면이 보고 싶은 상황과 같지 않을 수 있다. 그림자 코드를 고치는 중에 조명 없는 장면을 열면 그 코드가 흐려진다. 상태는 바뀔 때 보내고 작업은 시킬 때만 한다는 브리지의 원칙과도 맞는다.
- 가져온 값은 직접 바꾼 미리보기 값과 같다. 하나씩 또는 한꺼번에 되돌린다. 가져오지 못한 항목은 가정으로 남기고 그렇게 보인다.
- 브리지는 장면의 값만 보내고 키워드는 규칙으로 계산한다.
- 처음에 가져올 것: 포그 모드, 혼합 조명 방식, 광원의 그림자·부드러운 그림자·쿠키, 추가광이 보이는지(켜진 추가광이 있으면 보이는 것으로 친다). Volume 값은 카메라 위치와 여러 Volume이 섞인 결과이고 URP의 C# 타입이 필요하므로 가져오지 않는다. SSAO, 화면 공간 반사, 볼륨 포그는 Volume Profile을 골라 볼 수 있다.
- 확인 필요: 이 값들을 Unity의 공개 API로 읽을 수 있는지(시험하지 않았다), 장면을 여러 개 열었을 때 어느 장면의 값을 쓸지.

#### DXC 본격 지원

기준을 FXC에서 DXC로 바꾸는 일이 아니다. Unity가 그 Pass에 쓰는 컴파일러를 따른다. DXC는 DX11을 지원하지 않아, DX11도 지원하는 게임은 두 컴파일러로 빌드한다.

지금 되는 것: 진단은 FXC와 DXC가 모두 거절하는 코드만 오류로 본다. `#pragma use_dxc`와 `#pragma require`가 바꾸는 define, DXC만 아는 문법과 내장 함수도 안다.

Unity의 상태(2026-12-31): 6.6부터 [DX12에서 DXC를 공식 지원한다](https://discussions.unity.com/t/directx-shader-compiler-support-for-dx12/1738167). Windows의 DX12만 되고 다른 플랫폼은 예정이다. 7000.0 베타 문서에서도 [DX12의 기본은 FXC다](https://docs.unity.com/en-us/engine/7000.0/manual/unity-editor/editor-settings-reference/comp-manager-group/class-graphics-settings). 기본을 바꾸거나 FXC를 없앤다는 일정은 찾지 못했다.

잰 것(2026-12-31, 6000.7.1f1, 빈 프로젝트의 배치 실행):

- 고른 컴파일러는 텍스트로 저장된다. `m_ShaderBuildSettings.compilerSettings`에 `graphicsAPI: 18`(Direct3D 12)과 `compilerToolchainOverride`(0 기본, 1 FXC, 2 DXC)가 있다. 활성 빌드 프로필에 Graphics Settings가 있으면 그 프로필 에셋(`BuildProfileGraphicsSettings`)에, 없으면 `ProjectSettings/GraphicsSettings.asset`에 쓴다. Unity의 화면에서는 빌드 프로필에서만 고칠 수 있다.
- DXC로 두면 `#pragma use_dxc`를 쓴 것과 같다. 비교한 define 이름 247개 가운데 Direct3D 12에서 `UNITY_COMPILER_DXC` 하나만 늘고, Direct3D 11은 그대로다. `#pragma never_use_dxc`가 있는 Pass는 FXC로 남는다. 에디터에서 하는 컴파일(`CompileVariant`)에도 적용된다.
- `##`는 바꿀 것이 없다. Unity가 전처리한 결과는 DXC로 컴파일하는 Pass에서도 인자를 먼저 펼친 뒤 붙인다. `preprocessor.ts`의 주석은 DXC가 다르다고 하는데, Unity를 거치면 차이가 없으므로 그때 고친다.

할 일:

1. `rendering-settings.ts`가 이미 읽는 `GraphicsSettings.asset`에서 고른 컴파일러를 읽어 분석 프로필에 넣는다. 엔진에서는 `#pragma never_use_dxc`가 없는 Pass에 `use_dxc`의 define을 준다. 엔진은 아직 `never_use_dxc`를 읽지 않는다.
2. 활성 빌드 프로필을 알아낸다. 그 GUID는 바이너리 파일 `Library/EditorUserBuildSettings.asset`에 들어 있고, 브리지는 공개 API `BuildProfile.GetActiveBuildProfile()`로 알 수 있다. 확인 필요: 바이너리 파일을 믿고 읽을 수 있는지. 어려우면 브리지가 없을 때 사용자가 고르는 설정을 둔다.
3. Unity가 기본을 바꾼 버전부터 분석의 기본도 바꾼다. Unity 버전으로 고른다.
4. DXC가 되는 플랫폼이 늘면 플랫폼마다 define을 다시 잰다. 이번에는 Vulkan의 전처리 결과를 얻지 못했다.

같은 `m_ShaderBuildSettings`에는 모든 셰이더에 넣는 상수(`defines`)와 키워드 선언을 바꾸는 설정(`keywordDeclarationOverrides`)도 있고, 분석은 이것도 읽지 않는다. 무엇이 바뀌는지는 재지 않았다. DXC와 상관없이 먼저 할 수 있다.

## 2. 사람 작업

- 검색엔진에 `sitemap-index.xml` 다시 제출. Google Search Console·Bing·네이버에는 2026-12-09에 제출했다. 2026-12-10 배포에서 영어가 루트로, 한국어가 `/ko/`로 옮겨졌으므로 세 곳 모두 다시 제출한다.
- VS Code 확장: macOS·Linux에서 확장과 브리지를 확인한다. 볼 것: 에디터 찾기(Hub의 `secondaryInstallPath.json` 위치, 에디터 폴더 구조), 내장 CGIncludes의 경로, include 경로, 브리지의 연결과 응답.
- VS Code 확장: 최신 VS Code와 화면 낭독기에서 확인한다. 자동 시험은 지원하는 가장 오래된 버전에서만 돈다.
- 브리지: Git URL로 처음 설치하는 데 걸리는 시간을 잰다. 저장소가 커서 느릴 수 있다.
- VS Code 확장: Unity의 External Script Editor가 VS Code인 프로젝트에서 셰이더를 처음 열 때 셰이더 뷰와 대시보드가 열리는지 확인한다. 다른 편집기로 둔 경우만 확인했다(2026-12-23).
- `docs/reviews/definition-sample-2026-11-21.md`의 판정 열 채우기(정의 이동 정확도 표본: 목표 정확 ≥ 95%, 오답 ≤ 1%).

## 3. 알려진 한계

- 키워드를 여러 개 함께 켰을 때 **파일 밖 참조**는 색인의 키워드 하나짜리 마스크를 합친 근사다(패키지 전체를 그 조합으로 다시 분석하지 않는다). 화면에 칠하는 파일 뷰는 근사가 아니다.
- 매크로 본문 안에 쓰인 호출의 인자는 원본 위치가 호출 파일에 없어 버려진 인자로 따로 표시하지 않는다. 다른 매크로를 거쳐 버려진 인자의 hover는 원본에 쓰인 바깥 매크로를 말한다.
- `Lit.shader`를 키워드와 함께 처음 볼 때 약 750ms(워커가 패키지 파일을 처음 적재하는 비용). 허용했다(2026-11-26). 1초를 넘으면 다시 본다.
- 워크스페이스 충돌 사본(두 탭이 같은 파일을 동시에 고침)은 fixture로만 확인했다. 브라우저에서는 번갈아 고치는 경우만 봤다.
- `navigator.storage.persist()`는 쓰지 않는다(Firefox가 권한 창을 띄운다). 넣는다면 사용자가 처음 저장할 때 한 번.
- 사이트가 보이는 Unity 버전은 최신 하나(지금 6000.7.1f1, URP·Core 17.7.0)다. 새 버전이 나오면 `docs/guides/UNITY_PACKAGE_UPDATE.md`로 갈아탄다. VS Code 확장은 6000.7과 그 뒤 버전을 지원한다([VSCODE_DECISIONS.md](architecture/VSCODE_DECISIONS.md) §1).
- VS Code 확장: 아주 많은 곳에 쓰인 이름(`inputData`, `SAMPLE_TEXTURE2D`)의 참조 검색은 분석 512번의 한도에 걸려 일부만 나오고 25~45초가 걸린다(2026-12-22, URP 17.7 프로젝트). 확인한 범위는 결과에 적는다.
- VS Code 확장: 한글처럼 ASCII가 아닌 이름으로 여러 파일 템플릿을 두 번 만들면 함께 만드는 `.hlsl`의 이름이 겹친다. 덮어쓰지 않고 이미 있다고 알린다.
- VS Code 확장: 떼어 낸 심볼 탭의 화면이 한 번도 뜨기 전에 창을 닫으면 다음 창에서 빈 검색으로 돌아온다.
- VS Code 확장: `PackageRequirements`는 읽기만 하고 판정하지 않는다. 조건이 맞지 않아 Unity가 쓰지 않는 SubShader와 Pass도 분석한다. Unity가 정확히 어떻게 빼는지는 재지 않았다.
- VS Code 확장: 표면 셰이더(`#pragma surface`)는 Unity가 임포트할 때 만드는 Pass를 분석하지 않는다. Unity로 컴파일 검사도 할 수 없다.
- 브리지: 팀에서 확장의 버전이 서로 다르면 한 프로젝트의 브리지가 누군가에게는 맞지 않을 수 있다. 형식을 자주 바꾸지 않는 것 말고는 대응이 없다.
- 브리지: HDRP 그래프의 생성 코드는 확인하지 않았다.
