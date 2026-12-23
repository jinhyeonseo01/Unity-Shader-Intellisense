#!/usr/bin/env node
// Compiles the templates of the site's workspaces and of the editor's "New Shader"
// with an installed Unity editor and its URP: every .shader, .compute, .raytrace and
// .urtshader template, and every .hlsl / .hlsli template through a one-pass .shader
// that includes it (the compiler checks a function even when nothing calls it).
//
//   pnpm oracle:templates --unity "<path to Unity.exe>"   (or UNITY_EXE)
//
// Writes each template's files (a split template's .hlsl files too) into the oracle
// project's Assets/TemplateCheck, runs TemplateCompile.Run in batch mode, prints the
// errors, then removes the folder and restores the settings asset Unity rewrites.
// Every HLSLPROGRAM and HLSLINCLUDE block first includes a header that defines the
// include guard of each *.deprecated.hlsl in Packages/, so those files are skipped
// and a template that still calls a deprecated function fails to compile.
// Exits with 1 when a template fails to import or compile. Run it after a Unity
// update (docs/guides/UNITY_PACKAGE_UPDATE.md) and after changing a template.

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const projectDir = path.join(repoRoot, "tools", "oracle", "unity-project");
const checkDir = path.join(projectDir, "Assets", "TemplateCheck");
const reportPath = path.join(projectDir, "OracleOutput", "template-compile.json");
const logPath = path.join(projectDir, "OracleOutput", "template-compile.log");
const settingsAsset = "tools/oracle/unity-project/Assets/UniversalRenderPipelineGlobalSettings.asset";

function argValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const unity = argValue("--unity") ?? process.env.UNITY_EXE;
if (!unity || !fs.existsSync(unity)) {
  console.error("[oracle:templates] give the Unity editor: --unity <path to Unity.exe> or UNITY_EXE");
  process.exit(2);
}

const { buildWorkspaceTemplateFiles, listWorkspaceFileTemplates } = await import(
  pathToFileURL(path.join(repoRoot, "libs", "engine", "src", "shaderlab", "file-templates.ts")).href
);
const { SHADER_TEMPLATES } = await import(
  pathToFileURL(path.join(repoRoot, "libs", "engine", "src", "shaderlab", "shader-template-list.ts")).href
);
const { buildShaderTemplateFiles } = await import(
  pathToFileURL(path.join(repoRoot, "libs", "engine", "src", "shaderlab", "shader-templates.ts")).href
);
const { PACKAGE_SOURCE_DIRS } = await import(
  pathToFileURL(path.join(repoRoot, "libs", "engine", "src", "preprocess", "include-resolver.ts")).href
);

const NO_DEPRECATED = "Assets/TemplateCheck/NoDeprecated.hlsl";

// `#define` of the guard (its first #ifndef) of every *.deprecated.hlsl in Packages/.
function deprecatedGuards() {
  const guards = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".deprecated.hlsl")) {
        const text = fs.readFileSync(full, "utf8");
        const guard = /^\s*#ifndef\s+(\w+)/m.exec(text)?.[1];
        if (guard) guards.push(guard);
        // A file of #include lines only forwards an old path to the current header: nothing to leave out.
        else if (!/^(\s*(#include\b.*|\/\/.*)?)*\s*$/.test(text)) throw new Error(`no include guard in ${path.relative(repoRoot, full)}`);
      }
    }
  };
  for (const dir of Object.values(PACKAGE_SOURCE_DIRS)) walk(path.join(repoRoot, dir));
  return [...new Set(guards)].sort();
}

function checkShaderFor(templateId, includeFile) {
  return `Shader "TemplateCheck/${templateId}"
{
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" }
        Pass
        {
            HLSLPROGRAM
            #pragma vertex CheckVertex
            #pragma fragment CheckFragment
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "${includeFile}"
            float4 CheckVertex(float4 positionOS : POSITION) : SV_POSITION { return TransformObjectToHClip(positionOS.xyz); }
            half4 CheckFragment() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
`;
}

function withoutDeprecated(source) {
  return source.replace(/^([ \t]*)(HLSLPROGRAM|HLSLINCLUDE)[ \t]*$/gm, `$1$2\n$1#include "${NO_DEPRECATED}"`);
}

function removeCheckFolder() {
  fs.rmSync(checkDir, { recursive: true, force: true });
  fs.rmSync(`${checkDir}.meta`, { force: true });
}

removeCheckFolder();
fs.mkdirSync(checkDir, { recursive: true });
const guards = deprecatedGuards();
fs.writeFileSync(path.join(projectDir, NO_DEPRECATED), `#pragma once\n${guards.map((g) => `#define ${g}\n`).join("")}`);
let written = 0;
// The wrapper of the workspaces includes a file that its user writes.
const workspaceTemplates = listWorkspaceFileTemplates().filter(({ id }) => id !== "urtshader-unified-rt")
  .map(({ id, extension, defaultFileName }) => ({ id, extension, files: () => buildWorkspaceTemplateFiles(defaultFileName, id) }));
const known = new Set(workspaceTemplates.map(({ id }) => id));
const templates = [...workspaceTemplates, ...SHADER_TEMPLATES.filter(({ id }) => !known.has(id))
  .map(({ id, extension }) => ({ id, extension, files: () => buildShaderTemplateFiles(`${id}.${extension}`, id) }))];
for (const template of templates) {
  const included = template.extension === "hlsl" || template.extension === "hlsli";
  if (!["shader", "compute", "raytrace", "urtshader"].includes(template.extension) && !included) continue;
  // One folder per template: the files of a split template include each other by name.
  const dir = path.join(checkDir, template.id);
  fs.mkdirSync(dir, { recursive: true });
  const files = template.files();
  if (included) files.push({ fileName: "Check.shader", source: checkShaderFor(template.id, files[0].fileName) });
  for (const file of files) {
    fs.writeFileSync(path.join(dir, file.fileName), file.fileName.endsWith(".shader") ? withoutDeprecated(file.source) : file.source);
  }
  written += 1;
}
console.log(`[oracle:templates] ${written} templates written, ${guards.length} deprecated headers left out; running Unity (a few minutes)`);

fs.rmSync(reportPath, { force: true });
const run = spawnSync(unity, [
  "-batchmode", "-nographics", "-projectPath", projectDir,
  "-executeMethod", "TemplateCompile.Run", "-quit", "-logFile", logPath,
], { stdio: "inherit" });
removeCheckFolder();
spawnSync("git", ["checkout", "--", settingsAsset], { cwd: repoRoot, stdio: "inherit" });

if (run.status !== 0 || !fs.existsSync(reportPath)) {
  console.error(`[oracle:templates] Unity failed (exit ${run.status}); see ${path.relative(repoRoot, logPath)}`);
  process.exit(1);
}
const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
for (const error of report.importErrors) console.error(`import: ${error}`);
const seen = new Set();
for (const failure of report.failures) {
  // The same error usually repeats for every keyword; print each message once per pass.
  const key = `${failure.shader}|${failure.pass}|${failure.messages}`;
  if (seen.has(key)) continue;
  seen.add(key);
  console.error(`${failure.shader} ${failure.pass} ${failure.stage} [${failure.keywords.join(" ")}]\n  ${failure.messages.replace(/\n/g, "\n  ")}`);
}
console.log(`[oracle:templates] Unity ${report.unityVersion}: ${report.shaders} shaders, ${report.compiled} compiles, ${report.failures.length} failed, ${report.importErrors.length} import errors`);
process.exit(report.failures.length > 0 || report.importErrors.length > 0 || report.shaders !== written ? 1 : 0);
