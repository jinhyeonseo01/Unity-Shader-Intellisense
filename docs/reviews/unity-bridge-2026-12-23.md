# Unity 브리지가 읽을 수 있는 값 (2026-12-23)

Unity 6000.7.1f1과 URP 17.7.0의 임시 프로젝트에서 쟀다. 언어 서버의 시험 fixture `urp-settings`를 복사한 프로젝트이고, 창 없이(`-batchmode`) 그래픽 장치를 켜고 돌렸다. 결과로 정한 형식은 [VSCODE_EXTENSION.md §6](../architecture/VSCODE_EXTENSION.md#6-unity-패키지)에 있다.

## 전역 키워드

`Shader.enabledGlobalKeywords`는 마지막에 그린 카메라의 값이다. 장면의 조명에 따라 달라지고, 파이프라인을 바꾼 뒤에도 앞의 값이 남는다. 어느 시점에 읽어도 같은 키워드를 가려낼 수 없어서 보내지 않는다. 설정값을 보내고 키워드는 규칙으로 계산한다.

## 저장하지 않은 값

| 방법 | 결과 |
|---|---|
| `InternalEditorUtility.SaveToSerializedFileAndForget` | 저장된 에셋에는 쓸 수 없다. `You may not pass in objects that are already persistent` 오류가 난다 |
| `EditorJsonUtility.ToJson` | 저장된 에셋에서도 메모리의 값을 준다. 필드 이름은 `.asset`의 YAML과 같다 |

`ToJson`의 결과가 YAML과 다른 점은 다음과 같다.

- 전체가 클래스 이름의 키 하나로 싸여 있다(`{"MonoBehaviour":{…}}`, `{"QualitySettings":{…}}`).
- 참조는 `{"fileID":n,"guid":"…","type":2}`이고, 비었으면 `{"instanceID":0}`이다. `fileID`는 JavaScript의 안전한 정수를 넘을 수 있다.
- 스크립트를 가리키는 `m_Script`가 없다. `MonoScript`의 GUID를 따로 보내야 한다.
- 참/거짓은 `true`/`false`, 수는 수다. YAML에서는 모두 글자다.
- 이름표가 있는 목록(`m_RenderPipelineGlobalSettingsMap`)은 `[{"first":…,"second":…}]`이다.

Renderer의 Feature는 `AssetDatabase.TryGetGUIDAndLocalFileIdentifier`가 주는 ID가 `m_RendererFeatures`의 `fileID`와 같다. `ProjectSettings/`의 `QualitySettings`와 `GraphicsSettings`도 `LoadAllAssetsAtPath`로 읽는다.

## 변경의 감지

- 스크립트로 바꾼 값은 변경 이벤트를 내지 않는다. `EditorUtility.GetDirtyCount`는 모든 경우에 늘고, 부르는 비용은 잴 수 없을 만큼 작다.
- 되돌리기를 해도 객체는 저장하지 않은 상태로 남는다. 원본과 같은지는 값을 비교해야 안다.
- 품질 레벨을 바꿔도 디스크의 `m_CurrentQuality`는 저장할 때까지 옛 값이다. `QualitySettings.GetQualityLevel()`을 보낸다.

## 컴파일 메시지

- HLSL 오류는 가져올 때가 아니라 그 변형을 처음 그릴 때 나온다. ShaderLab 문법 오류와 없는 include는 가져올 때 나온다.
- 그래픽 셰이더와 컴퓨트 셰이더의 메시지는 `Application.logMessageReceived`로 온다(`Shader error in 'Name': …`). 앞서 캐시된 오류도 온다. 컴퓨트는 조금 늦게 오고 dispatch는 필요 없다.
- 메시지의 파일과 줄은 include 안의 오류에서도 맞다. ShaderLab 오류는 파일이 비어 있고, 셰이더 자신을 뜻한다.
- 헤더를 고치고 다시 가져오면 그 헤더를 include하는 셰이더의 메시지가 사라진다.
- `ShaderUtil.GetShaderMessageCount`는 0.0002ms다. 오류가 있던 셰이더를 주기적으로 물어도 된다.
- 메시지의 상세 글 첫 줄에 SubShader, Pass, 스테이지, 키워드가 있다(`Compiling Subshader: 1, Pass: Lit pass, Fragment program with _A _B`). 번호는 쓰이지 않는 SubShader도 센다. 이름 없는 Pass는 `<Unnamed Pass 0>`, 키워드가 없으면 `<no keywords>`다. 키워드는 그 스테이지의 pragma에 있는 것만 적는다. 같은 헤더 줄의 같은 오류는 먼저 컴파일한 변형 하나의 것만 있을 때가 많고, 그 스테이지는 실행마다 다르다. 캐시에 있는 변형은 메시지를 다시 만들지 않는다. 그래서 적힌 변형은 오류가 난 변형의 전부가 아니다.
- 패키지 안의 파일은 에셋 경로가 아니라 디스크 경로로 온다. 경로에 빈칸이 있으면 마지막 빈칸 뒤만 남고, ASCII가 아닌 글자는 깨지거나 빠진다.
- 메시지는 메모리에 있는 셰이더에만 있다. 컴퓨트 셰이더는 가져온 직후 새 장면을 열면 컴파일되기 전에 내려간다.

## 시험을 쓸 때 알아 둘 것

- `Undo.PerformUndo`는 앞서 바꾼 선택까지 되돌린다. 먼저 `Undo.IncrementCurrentGroup()`을 부른다.
- URP는 머티리얼을 저장할 때 `_EMISSION`을 끈다. 저장해도 남는 키워드로 시험한다.
- 품질 레벨을 바꾸고 저장해도 `QualitySettings`는 저장하지 않은 상태로 남을 수 있다. 값은 파일과 같다.

## 부담

- 바뀐 것이 없을 때 한 번 확인하는 데 2µs가 든다. 1초에 열 번 확인한다.
- 측정하지 않은 URP에서 설정 이름을 C#과 대조하는 데 0.15초가 든다(URP 17.7.0과 Core의 `Runtime`, 748개 파일). 거짓 경고는 없었다.

## 재지 않은 것

- 빌드 대상에 따른 라이트맵 인코딩의 차이. 에디터가 그리는 플랫폼은 활성 빌드 대상과 무관해서 빌드 대상을 보내지 않는다.
- macOS와 Linux의 에디터
