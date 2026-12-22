#!/usr/bin/env node
// Measures the language server of the VS Code extension on Unity projects on
// disk, through the code its requests run (ProjectAnalyses and the features)
// without the LSP transport, and writes a review sheet:
//   - go to definition at identifier uses sampled with a fixed seed: in URP's
//     shaders as a Unity project has them (the oracle project's
//     Library/PackageCache) and in the shaders of the extension's e2e fixture,
//     each opened with the headers it reads, as a user opens them. A
//     reviewer fills the verdict column (정확 / 오답 / 모호 / 미해석).
//     Names Unity injects when it compiles (SHADER_API_*, *_KEYWORD_DECLARED,
//     the uniforms of dynamic branch keywords) have no file to go to: the
//     server drops answers in <unity>/ files, so those rows show none.
//   - timings: the first view of Lit.shader, its view after an edit, and
//     definition, hover and completion at the sampled uses
//   - error diagnostics of every .shader in the render pipeline packages
//
//   node --import ./tools/_lib/ts-register.mjs tools/checks/build-server-review-sample.mjs [--count 200] [--seed 1] [--out <path>] [--project <oracle project>]

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { formatMessage } from "../../libs/engine/src/text/message.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const server = (rel) => import(pathToFileURL(path.join(repoRoot, "libs", "language-server", "src", rel)).href);
const { ProjectAnalyses } = await server("project/project-analyses.ts");
const { readUnityProject } = await server("project/unity-project.ts");
const { builtInIncludesFolder } = await server("project/unity-editor.ts");
const { definition } = await server("features/navigation.ts");
const { hover } = await server("features/hover.ts");
const { completion } = await server("features/completion.ts");
const { URP_PACKAGE: URP } = await server("project/rendering-settings.ts");
const { SEMANTIC_TOKEN_MODIFIERS } = await import(pathToFileURL(path.join(repoRoot, "libs", "engine", "src", "services", "semantic-tokens.ts")).href);

const args = { count: 200, seed: 1, out: null, project: path.join(repoRoot, "tools", "oracle", "unity-project") };
for (let i = 2; i < process.argv.length; i += 1) {
  const t = process.argv[i];
  if (t === "--count") args.count = Number(process.argv[++i]);
  else if (t === "--seed") args.seed = Number(process.argv[++i]);
  else if (t === "--out") args.out = process.argv[++i];
  else if (t === "--project") args.project = path.resolve(process.argv[++i]);
}

// mulberry32, as build-review-sample.mjs: the same seed picks the same rows.
let seed = args.seed >>> 0;
const random = () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const percentiles = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
  return { p50: at(0.5), p95: at(0.95), n: values.length };
};
const timed = async (work) => {
  const t0 = performance.now();
  const value = await work();
  return { value, ms: Math.round((performance.now() - t0) * 10) / 10 };
};

const host = { platform: process.platform, env: process.env, home: os.homedir() };
const oracle = readUnityProject(args.project, { editorPath: null, platform: "auto" }, host);
if (!oracle.editorPath || !fs.existsSync(path.join(builtInIncludesFolder(oracle.editorPath, host.platform), "UnityCG.cginc"))) {
  console.error(`[server-review-sample] Missing CGIncludes for Unity ${oracle.editorVersion ?? "(unknown version)"} in ${args.project}. Open the oracle project with the installed editor matching the package sources before measuring.`);
  process.exit(1);
}
const urpFolder = oracle.packages?.find((p) => p.name === URP)?.path;
if (!urpFolder) {
  console.error(`[server-review-sample] ${args.project} has no ${URP} on disk: open it in Unity once so that Library/PackageCache holds it.`);
  process.exit(1);
}
const fixture = readUnityProject(path.join(repoRoot, "apps", "vscode", "fixtures", "basic"), { editorPath: null, platform: "auto" }, host);

const uriOf = (file) => pathToFileURL(file).href;
const textOf = (file) => fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
const DECLARATION = 1 << SEMANTIC_TOKEN_MODIFIERS.indexOf("declaration");
const SKIPPED = DECLARATION | ["inactive", "disabled", "defaultLibrary"].reduce((bits, name) => bits | (1 << SEMANTIC_TOKEN_MODIFIERS.indexOf(name)), 0);
// Short file ids for the sheet.
const shortId = (fileId) => fileId
  .replace(`Packages/${URP}/`, "<URP>/")
  .replace("Packages/com.unity.render-pipelines.core/", "<CORE>/");

/**
 * A shader opened in a fresh server state with every file its analysis
 * reads, as a user opens the files they look at: the uses of names in
 * each (resolved ones the semantic tokens type, and names with no
 * declaration), with the state that answers for them.
 */
async function openShader(project, shaderFile) {
  const analyses = new ProjectAnalyses([project], process.platform);
  analyses.setDocument(uriOf(shaderFile), textOf(shaderFile), 1);
  const { files: fileIds } = await analyses.documentAnalysis(uriOf(shaderFile));
  const context = await analyses.documentContext(uriOf(shaderFile));
  const files = fileIds.map((id) => context.files.pathOf(id)).filter((file) => file && fs.existsSync(file));
  for (const file of files.slice(1)) analyses.setDocument(uriOf(file), textOf(file), 1);
  const uses = [];
  for (const file of files) {
    const { context: fileContext, view } = await analyses.documentView(uriOf(file));
    const lines = textOf(file).split(/\r?\n/);
    const use = (line, col, length) => ({ analyses, file, fileId: fileContext.fileId, line: line - 1, character: col - 1, name: lines[line - 1].slice(col - 1, col - 1 + length), lines });
    for (const token of view?.tokens ?? []) if ((token.modifiers & SKIPPED) === 0) uses.push(use(token.line, token.col, token.length));
    for (const d of view?.diagnostics ?? []) if (d.code === "HLSL_UNRESOLVED" && d.line === d.endLine) uses.push(use(d.line, d.col, d.endCol - d.col));
  }
  return { analyses, uses };
}

async function pool(project, shaders) {
  const seen = new Set();
  const all = [];
  for (const shader of shaders) {
    for (const use of (await openShader(project, shader)).uses) {
      const key = `${use.file}:${use.line}:${use.character}`;
      if (!seen.has(key)) all.push(use);
      seen.add(key);
    }
  }
  return all;
}

function pick(uses, count) {
  const picked = [];
  const used = new Set();
  while (picked.length < Math.min(count, uses.length)) {
    const index = Math.floor(random() * uses.length);
    if (!used.has(index)) picked.push(uses[index]);
    used.add(index);
  }
  return picked;
}

const SAMPLE_SHADERS = ["Lit.shader", "SimpleLit.shader", "Unlit.shader", "ComplexLit.shader", "Terrain/TerrainLit.shader"];
const shadersIn = (folder) => fs.readdirSync(folder, { recursive: true }).filter((f) => f.endsWith(".shader")).map((f) => path.join(folder, f)).sort();
const oracleUses = await pool(oracle, SAMPLE_SHADERS.map((name) => path.join(urpFolder, "Shaders", name)));
const fixtureUses = await pool(fixture, shadersIn(path.join(fixture.root, "Assets")));
// A quarter from the fixture, whose few shaders have fewer uses than that; the rest from URP.
const fixtureCount = Math.min(Math.round(args.count / 4), fixtureUses.length);
const samples = [...pick(oracleUses, args.count - fixtureCount), ...pick(fixtureUses, fixtureCount)];

// The server's answers at each use, timed.
const times = { definition: [], hover: [], completion: [] };
const cell = (text) => text.trim().replace(/\|/g, "\\|").replace(/`/g, "'").slice(0, 90);
const rows = [];
for (const [n, use] of samples.entries()) {
  const context = await use.analyses.documentContext(uriOf(use.file));
  const position = { line: use.line, character: use.character };
  const found = await timed(() => definition(context, position));
  const shown = await timed(() => hover(context, position));
  const offered = await timed(() => completion(context, position));
  times.definition.push(found.ms);
  times.hover.push(shown.ms);
  times.completion.push(offered.ms);
  const targets = found.value.map((location) => {
    const file = fileURLToPath(location.uri);
    const fileId = context.files.fileIdOf(file) ?? file;
    return `\`${shortId(fileId)}:${location.range.start.line + 1}\` — \`${cell(textOf(file).split(/\r?\n/)[location.range.start.line])}\``;
  });
  const signature = /```hlsl\n([^\n]*)/.exec(shown.value?.contents?.value ?? "")?.[1];
  rows.push(`| ${n + 1} | \`${shortId(use.fileId)}:${use.line + 1}:${use.character + 1}\` — \`${cell(use.lines[use.line])}\` | \`${use.name}\` | ${targets.join("<br>") || "**없음**"} | ${signature ? `\`${cell(signature)}\`` : ""} |  |`);
}

// The first view of Lit.shader, as when it is opened, and its view after an edit.
const litFile = path.join(urpFolder, "Shaders", "Lit.shader");
const lit = textOf(litFile);
const firstViews = [];
for (let run = 0; run < 5; run += 1) {
  const analyses = new ProjectAnalyses([oracle], process.platform);
  analyses.setDocument(uriOf(litFile), lit, 1);
  firstViews.push((await timed(() => analyses.documentView(uriOf(litFile)))).ms);
}
const firstAnswers = [];
const forward = { line: lit.split(/\r?\n/).findIndex((line) => line.includes("#pragma vertex LitPassVertex")), character: 28 };
for (let run = 0; run < 5; run += 1) {
  const analyses = new ProjectAnalyses([oracle], process.platform);
  analyses.setDocument(uriOf(litFile), lit, 1);
  firstAnswers.push((await timed(async () => definition(await analyses.documentContext(uriOf(litFile)), forward))).ms);
}
const editViews = [];
const editing = new ProjectAnalyses([oracle], process.platform);
editing.setDocument(uriOf(litFile), lit, 1);
await editing.documentView(uriOf(litFile));
for (let run = 0; run < 10; run += 1) {
  editing.setDocument(uriOf(litFile), `${lit}\n// edit ${run}\n`, run + 2);
  editViews.push((await timed(() => editing.documentView(uriOf(litFile)))).ms);
}

// Error diagnostics of every shader of the render pipeline packages, each opened alone.
const sweep = new ProjectAnalyses([oracle], process.platform);
const withErrors = [];
let swept = 0;
const sweepTime = await timed(async () => {
  for (const unityPackage of oracle.packages.filter((p) => p.path && /^com\.unity\.(render-pipelines\.|shadergraph)/.test(p.name))) {
    for (const file of shadersIn(unityPackage.path)) {
      sweep.setDocument(uriOf(file), textOf(file), 1);
      const errors = ((await sweep.documentView(uriOf(file)))?.view?.diagnostics ?? []).filter((d) => d.severity === "error");
      if (errors.length > 0) withErrors.push(`\`${unityPackage.name}/${path.relative(unityPackage.path, file).replaceAll("\\", "/")}\`: ${errors.length}개, 첫째 ${errors[0].line}:${errors[0].col} ${errors[0].code} ${cell(formatMessage(errors[0].message))}`);
      sweep.closeDocument(uriOf(file));
      swept += 1;
    }
  }
});

const fmt = ({ p50, p95, n }) => `p50 ${p50}ms, p95 ${p95}ms (${n}회)`;
const date = new Date().toISOString().slice(0, 10);
const out = args.out ?? path.join(repoRoot, "docs", "reviews", `server-definition-sample-${date}.md`);
const body = `# 언어 서버 정의 이동 표본과 측정 (${date})

VS Code 확장이 띄우는 언어 서버를 디스크의 Unity 프로젝트에서 잰다. 요청이 도는 코드(\`ProjectAnalyses\`와 기능 함수)를 LSP 전송 없이 부른다.

- 프로젝트: 오라클 프로젝트(\`tools/oracle/unity-project\`, Unity ${oracle.editorVersion}, URP ${oracle.packages.find((p) => p.name === URP)?.version}, \`Library/PackageCache\`의 패키지), 확장의 e2e fixture(\`apps/vscode/fixtures/basic\`)
- 표본: 오라클 프로젝트에서 연 URP의 ${SAMPLE_SHADERS.join(", ")}와 각자 읽는 파일 ${samples.length - fixtureCount}곳(후보 ${oracleUses.length}), fixture의 셰이더와 읽는 파일 ${fixtureCount}곳(후보 ${fixtureUses.length}), seed ${args.seed}
  - 셰이더 하나를 새 서버 상태에서 열고, 그 분석이 읽는 파일을 모두 문서로 연다. 사용자가 셰이더와 헤더를 열어 보는 것과 같다. 헤더는 열린 셰이더에서 고른 호스트 Pass에서 분석한다.
  - 후보는 시맨틱 토큰이 붙은 이름(선언, 비활성, 내장 함수·타입 제외)과 선언을 못 찾은 이름(\`HLSL_UNRESOLVED\`)이다. 내장 함수와 타입은 갈 정의가 없어 뺐다.
- 판정: 마지막 열에 **정확 / 오답 / 모호 / 미해석**. 목표: 정확 ≥ 95%, 오답 ≤ 1%
  - Unity가 컴파일할 때 넣는 이름(\`SHADER_API_*\`, \`*_KEYWORD_DECLARED\`, 동적 분기 키워드의 uniform)은 디스크에 갈 파일이 없다. 서버는 \`<unity>/\` 파일을 가리키는 답을 버리므로 정의 이동 결과가 없고, 호버는 보인다.
- 재생성: \`pnpm review:server-sample\` (시간은 실행한 기계에 따라 다르다)

## 측정

| 항목 | 값 | 목표 |
|---|---|---|
| Lit.shader 첫 뷰(모든 Pass의 진단과 비활성 코드, 디스크 읽기 포함) | ${fmt(percentiles(firstViews))} | |
| Lit.shader 첫 정의 이동(ForwardLit Pass 하나) | ${fmt(percentiles(firstAnswers))} | 1초 이하 |
| 편집 뒤 Lit.shader 뷰 | ${fmt(percentiles(editViews))} | Pass 하나 p95 30ms(2단계 증분 분석) |
| 정의 이동(표본 위치) | ${fmt(percentiles(times.definition))} | |
| 호버(표본 위치) | ${fmt(percentiles(times.hover))} | |
| 완성(표본 위치) | ${fmt(percentiles(times.completion))} | p95 50ms(색인 뒤) |
| 패키지 셰이더의 error 진단 | ${swept}개 셰이더 중 ${withErrors.length}개, ${(sweepTime.ms / 1000).toFixed(1)}초 | 0 |
${withErrors.length > 0 ? `\nerror 진단이 있는 셰이더:\n\n${withErrors.map((line) => `- ${line}`).join("\n")}\n` : ""}
## 표본

| # | 사용 위치(줄:열) | 이름 | 정의 이동 결과 | 호버 | 판정 |
|---|---|---|---|---|---|
${rows.join("\n")}
`;
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, body, "utf8");
process.stdout.write(`[server-review-sample] ${rows.length} rows (pools ${oracleUses.length} + ${fixtureUses.length}), ${swept} shaders swept -> ${path.relative(repoRoot, out)}\n`);
