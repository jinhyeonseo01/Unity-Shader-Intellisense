# 2f·2g·2h 컴퓨트 분석 검증

Unity 6000.7.1f1 오라클 프로젝트와 VS Code 1.91.0의 패키징된 확장으로 확인했다.

## 공통 검증

- `pnpm typecheck`와 `pnpm verify`의 9개 검증 단계가 통과했다. 엔진 시험 194개, 서버 시험 47개와 VS Code e2e 31개를 포함한다.
- 598개 파일의 정적 색인을 다시 생성해 결정성을 확인했다. 파일 뷰와 색인의 프로필 대조 10,322건에서 불일치가 없었다. 웹 빌드와 배포용 사이트 검사도 통과했다.

## 작업별 확인

| 작업 | 확인 결과 |
|---|---|
| 2f ShaderLab | `UnknownState On`과 `ZWrite Maybe`는 Unity와 엔진 모두 4번째 줄, Float 속성의 문자열 기본값은 모두 3번째 줄에서 오류를 보고했다. 패키지 셰이더에 쓰인 `ZTest Off`도 회귀 시험에 반영했다. 확장 e2e에서 컴파일할 Pass가 없는 셰이더의 진단, 호버 및 블록 접기를 확인했다. |
| 2g 편집 | 엔진에서 지역 변수 이름 가림, 오버로드, 진입점 pragma와 비활성 분기의 미확정 참조를 확인했다. 확장 e2e로 버퍼 내 이름 변경, 함수 접기, 들어오는 호출 목록을 확인했다. |
| 2h 컴퓨트 | `pnpm check:urtshader`로 설치된 Core의 `.urtshader` 19개를 분석했다. 오류 진단은 0개였고, `TraceVirtualOffset.urtshader`의 `TraceRayClosestHit`가 Core의 `TraceRayProbeVolume.hlsl`에 있는 정의로 이동했다. 확장 e2e에서 컴퓨트 분기의 원본 줄로 이동하는 것도 확인했다. |

ShaderLab 예제는 Unity CLI의 배치 실행으로 기존 `ShaderLabOracle.Run`을 호출한 뒤 Unity가 반환한 진단 줄과 엔진의 진단 줄을 비교했다. [ZWrite 매뉴얼](https://docs.unity3d.com/6000.7/Documentation/Manual/SL-ZWrite.html)
