# 심볼 검색과 검색 노출

## 1. Index 탭(심볼 검색)

- `/ide/index/`. 행은 색인 `search.json`(`[이름, 종류, 파일 번호, 줄, 열, 설명]`, 지역 심볼 제외)에서 온다. 화면이 한가할 때 받는다(`bootstrap/project-symbol-hydration-controller.ts`, 받는 동안 바이트 진행 표시, 실패하면 다시 시도).
- 검색(`index/symbol-index-query.ts`): 이름 같음 > 이름 시작 > 이름 포함 > 종류·설명·경로 포함. 같은 순위 안에서는 원래 순서. 글자를 이어 치면 앞 결과 안에서만 다시 찾는다.
- 줄(`ui/symbol-index-page.ts`): 종류 배지, 이름, 시그니처, 위치. 누르면 코드 화면에서 그 정의를 연다.

## 2. 진입 페이지

검색 엔진이 HLSL 함수 이름이나 셰이더 파일 이름으로 이 사이트를 찾게 하는 정적 페이지다. 원칙:

- 크롤러가 보는 내용 = 사람이 보는 내용. 숨긴 텍스트는 없다. 자바스크립트 없이 읽히고, 내부 링크는 일반 `<a href>`다.
- 페이지는 IDE 셸 안에 있고 자바스크립트가 돌면 IDE가 그 파일·심볼을 연다.
- 경로는 깨끗한 정적 경로. 줄 번호와 패키지 버전은 넣지 않는다.

| 경로 | 페이지 | 만드는 곳 |
|---|---|---|
| `/urp/...`, `/core/...`, `/urp-config/...`, `/builtin/...` | 파일: 원문, 이 파일이 정의하는 심볼, include 관계. 폴더: 하위 폴더와 파일 | `apps/site/src/lib/ide-source-index.mjs`, `ide-file-routes.mjs`, `source-page-seo.ts`, `components/ShaderFilePage.astro`, `ShaderFolderPage.astro`, `IdeFileSourcePanel.astro` |
| `/ide/files/` | 전체 파일 목록 | `pages/ide/files/index.astro`, `layouts/SourceIndexLayout.astro` |
| `/symbol/<이름>/` | 이름 하나의 모든 정의(패키지·파일 무관, 대소문자 무시): 종류, 시그니처, 정의 위치, 매크로면 전개 결과, 사용처 수, 검수한 설명 | `apps/site/src/lib/symbol-pages.mjs`, `ide-symbol-seo.ts`, `macro-expansion.mjs`, `components/IdeSymbolPanel.astro` |
| `/symbols/` | 심볼 목록 | `pages/symbols/index.astro` |

- 얇은 페이지는 만들지 않는다: 함수·구조체·매크로만, include guard 제외, 어딘가에서 쓰이는 이름만. 단 검수한 설명이 있는 이름은 쓰는 곳이 없어도 페이지를 만들고, 전역 변수는 설명이 있는 것만 페이지를 만든다. `TransformViewToWorld`처럼 패키지 셰이더는 부르지 않지만 사용자가 자기 셰이더에서 부르는 API이기 때문이다. `check-seo-indexability`는 설명마다 페이지가 있는지 확인한다(이름 오타도 여기서 걸린다).
- 심볼 페이지 중 검색 엔진에 색인하는 것은 검수한 설명이 있거나, 소스에 문서 주석이 있거나, 3개 이상의 파일에서 쓰이는 이름이다(`symbol-pages.mjs` `indexable`). 나머지는 링크와 IDE를 위해 만들되 `noindex,follow`로 두고 sitemap에서 뺀다(`apps/site/astro.config.mjs`). 코드만 있는 페이지 수천 개가 얇은 콘텐츠로 읽히지 않게 하기 위해서다. 설명을 더하면 그 페이지는 색인 대상이 된다.
- 심볼 설명: 핵심 심볼 2,984개의 영어 1~3문장(`libs/engine/data/symbol-descriptions.json`). 정의 코드와 대조해 맞는 것만 넣었다. 검수 기록 `docs/reviews/symbol-descriptions-2026-12-09.md`(483개), `symbol-descriptions-2026-12-10.md`(시작하기 주변, 자주 쓰는 심볼, SpaceTransforms.hlsl 168개), `symbol-descriptions-2026-12-23.md`(시작하기 파일이 정의하거나 쓰는 심볼, 전역 변수 포함 942개), `symbol-descriptions-2026-12-24.md`(셰이더에서 직접 부르는 라이브러리 함수·매크로·변수 647개), `symbol-descriptions-2027-01-01.md`(시간·행렬·라이트 변수, 패스 함수, 색 변환과 샘플링 748개). 번역은 `symbol-descriptions.<언어>.json`에 영어 파일과 같은 모양(이름 → 문장)으로 둔다. 일부만 있어도 된다. 번역할 때의 영어 원문은 짧은 해시로 `libs/engine/tests/symbol-descriptions.originals.json`에 따로 적는다. 원문이 바뀌거나 이름이 없어지면 `descriptions.test.ts`가 실패하고, 번역을 확인한 뒤 붙여 넣을 줄을 알려 준다. 지금은 한국어만 있고 2,984개를 모두 옮겼다. 한국어 설명은 문장만 한국어로 쓰고 `world space`, `normal`, `roughness` 같은 그래픽스 용어는 영어로 둔다. 텍스처, 셰이더, 픽셀처럼 굳은 외래어만 한글로 적는다. 설명은 심볼 페이지, 확장, IDE의 호버가 쓴다. 확장과 IDE의 호버는 화면 언어의 번역을 보이고 번역이 없으면 영어를 보인다. 심볼 페이지는 영어로 하나씩만 둔다. 어느 선언에 설명을 붙일지(Unity의 파일에 있고, 지역 변수가 아닌 것)는 `services/described-symbols.ts`가 정한다. 한 페이지에 묶인 여러 철자 중에는 페이지 이름이 된 철자의 설명이 보인다.
- 매크로 전개: 매크로를 자기 매개변수 이름으로 불러 정의 파일을 혼자 분석할 때처럼(d3d, fragment, 키워드 없음) 전처리한 결과. 본문 말고 바뀌는 게 없으면 뺀다.

## 3. 메타데이터

- 경로마다 정책(`apps/site/src/lib/seo-route-policy.mjs` `getSeoRoutePolicy`): 종류, 색인 여부, sitemap 포함, 언어. 소스 페이지(파일·폴더·심볼과 그 목록)는 언어 접두어 없이 하나씩, 영어 사실(경로, 시그니처)로 쓴다. IDE 페이지는 10개 언어와 hreflang, x-default는 기본 언어인 영어(루트)다.
- 파일·심볼 진입 페이지는 영어 IDE로 빌드한다. 방문자가 다른 언어의 IDE 페이지를 연 적이 있으면(그 언어를 `localStorage`에 기록) 진입 페이지에서 IDE 화면 언어만 그 언어로 바꾼다. 주소와 본문은 그대로이고, 저장소가 없는 크롤러는 늘 영어 페이지를 본다(`state/locale-preference.ts`). 진입 페이지에서 언어를 고르면 같은 주소를 새 언어로 다시 연다. 임베드는 언어를 기록하지도 바꾸지도 않는다.
- 제목 60자, 설명 160자 안(`apps/site/src/lib/seo.ts` `withSiteName`, `shortenSeoText`, `appendWhileFits`). 사이트 이름은 들어갈 때만 붙인다. 심볼 설명은 이름으로 시작하고 정의 위치와 패키지를 담는다.
- 홈(IDE 코드 화면)의 제목과 설명은 "최신 Unity 6 URP용 셰이더 IDE, 셰이더 IntelliSense"를 먼저 말한다(`apps/site/src/i18n/<언어>/site.ts`의 `seoTitles.code`·`seoDescriptions.code`, 10개 언어).
- 파일 진입 페이지의 제목과 설명은 `apps/site/src/lib/source-page-seo.ts` 한 곳에서 만든다. 제목은 `<파일> — <패키지> <버전> <폴더> source`. 설명은 `<파일> — latest Unity <패키지> <버전> shader source in a web IDE with shader IntelliSense.` 뒤에, 들어가는 만큼 기능 문장(긴 것부터 세 가지 중 맞는 것)과 줄·심볼 수를 붙인다. 버전은 Built-in이 에디터 버전, 나머지가 패키지 버전이다(`sourceVersionOf`). `check-seo-indexability`가 파일 이름, "Unity", "shader source", "IntelliSense"를 확인한다.
- canonical은 자기 경로(운영 도메인). 공유 링크(`?` 뒤)는 canonical이 경로를 가리킨다. `*.pages.dev` 기본 주소도 열어 두고 canonical로 정리한다.
- 구조화 데이터(`layouts/IdeLayout.astro`): `WebApplication`은 언어별 IDE 홈에만 하나 두고, 루트 홈에는 사이트 이름용 `WebSite`도 둔다. 다른 IDE 페이지는 그 앱의 일부인 `WebPage`이고, 진입 페이지는 `mainEntity`로 `SoftwareSourceCode`를 갖는다. `BreadcrumbList`는 URL을 한 번씩만 쓴다: 파일은 사이트 → Files → 패키지 → 폴더 → 파일, 심볼은 사이트 → Symbols → 이름(소스 목록 페이지와 같은 계층), 작업 화면은 그 언어의 홈 → 화면. 색인하지 않는 페이지는 구조화 데이터를 내지 않는다.
- sitemap(`apps/site/astro.config.mjs`, `@astrojs/sitemap`): 경로 종류별로 파일을 나눈다(`sitemap-index.xml` 아래). 소스 페이지의 `lastmod`는 패키지 동기화 날짜(`Packages/UNITY_PACKAGE_SOURCE.json`). `robots.txt`는 빌드 때 만든다. 배포 주소는 환경 변수 `SITE_URL`(기본 `https://uslearn.clerindev.com`).
- IDE 페이지(워크스페이스, 인덱스, 그래프, 문서)도 색인한다. 페이지마다 소개 문단(`apps/site/src/i18n/<언어>/site.ts` `pageIntros`)이 있어 홈과 본문이 겹치지 않는다. 자바스크립트가 없으면 요약(`lib/ide-noscript.ts`)을 보인다.
- 모든 IDE 페이지는 IDE 아래에 보이는 띠를 하나 둔다. 파일은 Full source(`IdeFileSourcePanel.astro`), 심볼은 정의 목록(`IdeSymbolPanel.astro`), 작업 화면은 소개(`IdePageIntroPanel.astro`: 소개 문단·요점, IDE 페이지와 소스 목록 링크)다. 페이지의 유일한 h1은 이 띠의 접힌 줄에 있다. 크롤러에게만 보이는 영역(`sr-only`, `aria-hidden`)은 두지 않는다. 임베드(iframe, `?embed=code`)에서는 소개 띠를 숨긴다.

## 4. 검사

- `check:site`의 `check:seo-indexability`: 빌드된 페이지의 canonical·title·description·hreflang·sitemap 정책, IDE 페이지의 h1이 보이는 띠 안에 있는지, WebApplication이 IDE 홈에만 있는지, 브레드크럼에 같은 URL이 두 번 나오지 않는지, 색인하지 않는 심볼 페이지가 `noindex`이고 sitemap에 없는지, 심볼 페이지마다 패키지 이름이 있는지(`source-list-format.mjs` `packageLabelOf`), `/en/` 301 규칙.
- `check:cf-pages-limits`: Cloudflare Pages 무료 플랜의 파일 수(20,000)·파일 크기 한도.
- 배포 뒤 확인 기록(2026-12-09): sitemap URL 4,149개 모두 200, Lighthouse SEO 100.
