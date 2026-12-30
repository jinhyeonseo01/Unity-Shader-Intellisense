#!/usr/bin/env node
// Builds the programs oracle: how Unity compiles a file that is a program as a
// whole, a compute or a ray tracing shader.
//
//   pnpm oracle:programs --unity "<path to Unity.exe>"   (or UNITY_EXE)
//
// Asks an editor on Direct3D 11, one on Direct3D 12 and one on Vulkan, each in
// a temporary project, and writes to libs/engine/tests/programs.unity.json
//   macros       what is defined in a kernel or a ray tracing shader, with its value
//   kernelLines  what a kernel's code has for X after `#pragma kernel K <text>`
//   compute      what FXC and DXC say to each compute shader of programs/cases.mjs
//   raytracing   what DXC says to each ray tracing shader
//
// A macro is read back from the error of `asked_<value>`, one kernel or file for
// each name. A value that is not one word reads as "".
// tools/oracle/summarize-define-probe.mjs makes the engine's data of the macros.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTemporaryProject, unityExecutable } from "../_lib/unity-editor.mjs";
import { COMPUTE_CASES, KERNEL_LINES, RAY_CASES } from "./programs/cases.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const oraclePath = path.join(repoRoot, "libs", "engine", "tests", "programs.unity.json");
const unity = unityExecutable("oracle:programs");
const measured = JSON.parse(fs.readFileSync(path.join(repoRoot, "tools", "checks", "oracle", "unity-defines.json"), "utf8"));

// Every name that a pass has on some platform, and every name that the package sources test.
const EDITORS = { d3d11: "Direct3D11", d3d12: "Direct3D12", vulkan: "Vulkan" };
const projects = Object.fromEntries(Object.keys(EDITORS).map((api) => [api, createTemporaryProject("oracle:programs", unity)]));
const namesPath = projects.d3d11.at("names.txt");
spawnSync(process.execPath, [path.join(repoRoot, "tools", "oracle", "scan-injected-defines.mjs"), "--names", namesPath], { cwd: repoRoot });
const names = new Set(fs.readFileSync(namesPath, "utf8").split(/\s+/).filter(Boolean));
JSON.stringify(measured, (key, value) => { if (/^[A-Z][A-Z0-9_]+$/i.test(key) && key.includes("_")) names.add(key); return value; });
for (const name of ["SHADER_STAGE_COMPUTE", "SHADER_STAGE_RAY_TRACING", "SHADER_STAGE_RAYTRACING", "HLSL_SUPPORT_INCLUDED", "FOG_LINEAR_KEYWORD_DECLARED"]) names.add(name);
const KEYWORD_PRAGMAS = ["multi_compile", "multi_compile_local", "multi_compile_fragment", "multi_compile_compute", "multi_compile_raytracing", "shader_feature", "shader_feature_local", "dynamic_branch", "dynamic_branch_local"];
for (const pragma of KEYWORD_PRAGMAS) for (const name of [pragma.toUpperCase(), `${pragma.toUpperCase()}_KEYWORD_DECLARED`]) names.add(name);
const asked = [...names].sort();

/** The pragmas of the programs whose macros are read. */
const PROGRAMS = {
  default: "", dxc: "#pragma use_dxc", target45: "#pragma target 4.5", wave: "#pragma use_dxc\n#pragma require WaveBasic", native16: "#pragma use_dxc\n#pragma require Native16Bit",
  keywords: ["multi_compile_fog", ...KEYWORD_PRAGMAS.map((pragma) => `${pragma} _ ${pragma.toUpperCase()}`)].map((pragma) => `#pragma ${pragma}`).join("\n"),
};
const RAY_PROGRAMS = { default: PROGRAMS.default, keywords: PROGRAMS.keywords };
// Many kernels in a file: each reads the whole file again. Few names in a ray tracing shader: DXC stops after some errors.
const KERNELS = 60;
const RAY_NAMES = 10;
const PASTE = "#define PASTE2(a, b) a##b\n#define PASTE(a, b) PASTE2(a, b)\n";
const ask = (index) => `#ifdef ${asked[index]}\nPASTE(asked${index}_, ${asked[index]});\n#endif\n`;
const chunks = (size) => Array.from({ length: Math.ceil(asked.length / size) }, (_, chunk) => asked.map((_, index) => index).slice(chunk * size, (chunk + 1) * size));

const files = {};
for (const [program, pragmas] of Object.entries(PROGRAMS)) {
  chunks(KERNELS).forEach((indexes, chunk) => {
    files[`macros-${program}-${chunk}.compute`] = `${indexes.map((index) => `#pragma kernel K${index} ASKED=${index}`).join("\n")}\n${pragmas}\n${PASTE}${
      indexes.map((index) => `#if ASKED == ${index}\n[numthreads(1, 1, 1)] void K${index}() {\n${ask(index)}}\n#endif`).join("\n")}\n`;
  });
}
for (const [program, pragmas] of Object.entries(RAY_PROGRAMS)) {
  chunks(RAY_NAMES).forEach((indexes, chunk) => {
    files[`macros-${program}-${chunk}.raytrace`] = `#pragma max_recursion_depth 1\n${pragmas}\n${PASTE}[shader("raygeneration")] void K() {\n${indexes.map(ask).join("")}}\n`;
  });
}
KERNEL_LINES.forEach((line, index) => {
  // The size of its thread group is the answer: 100 for no X, else four times X and 10.
  files[`line-${index}.compute`] = `#pragma kernel K ${line}\nRWStructuredBuffer<float> r;\n#ifndef X\n#define SIZE 100\n#else\n#define SIZE X * 4 + 10\n#endif\n[numthreads(SIZE, 1, 1)] void K() { r[0] = 1; }\n`;
});
for (const [name, source] of Object.entries(COMPUTE_CASES)) {
  files[`case-${name}-fxc.compute`] = source;
  files[`case-${name}-dxc.compute`] = `#pragma use_dxc\n${source}`;
}
for (const [name, source] of Object.entries(RAY_CASES)) files[`case-${name}.raytrace`] = source;

const answers = Object.fromEntries(await Promise.all(Object.entries(projects).map(async ([api, project]) => {
  project.write("Packages/manifest.json", '{ "dependencies": {} }\n');
  for (const [file, text] of Object.entries(files)) {
    // Only Direct3D 12 has DXC; ray tracing is the same in both.
    if (api === "d3d12" || (file.startsWith("macros-") && file.endsWith(".compute"))) project.write(`Assets/Programs/${file}`, text);
  }
  project.addEditorScript("tools/oracle/programs/ProgramsOracle.cs");
  await project.start("ProgramsOracle.Run", [`-force-${api}`, "-quit"]);
  const output = project.output("programs");
  project.remove();
  if (output.api !== EDITORS[api]) throw new Error(`the editor runs on ${output.api}, not on ${api}`);
  return [api, output];
})));

const said = (api, file) => answers[api].programs.find((program) => program.file === file);
const macros = {};
for (const [api, { programs }] of Object.entries(answers)) {
  for (const { file, errors } of programs) {
    const [, program, extension] = /^macros-(\w+)-\d+\.(\w+)$/.exec(file) ?? [];
    if (!program) continue;
    const found = (macros[`${extension === "compute" ? "compute" : "raytracing"} ${api} ${program}`] ??= {});
    for (const error of errors) {
      const [, index, value] = /'asked(\d+)_([^']*)'/.exec(error) ?? [];
      if (index === undefined) throw new Error(`${file}: ${error}`);
      found[asked[index]] = value;
    }
  }
}
const kernelLines = Object.fromEntries(KERNEL_LINES.map((line, index) => {
  const { threads } = said("d3d12", `line-${index}.compute`).kernels[0];
  return [line, threads === 0 ? "error" : threads === 100 ? null : (threads - 10) / 4];
}));
const message = ({ errors: [first = ""] }) => first.replace(/ at kernel K$/, "").replace(/'Assets[^']*?\(\d+,\d+\): /, "'").trim();
const oracle = {
  macros: Object.fromEntries(Object.entries(macros).map(([program, found]) => [program, Object.fromEntries(Object.entries(found).sort(([a], [b]) => (a < b ? -1 : 1)))])),
  kernelLines,
  compute: Object.fromEntries(Object.keys(COMPUTE_CASES).map((name) => [name, { fxc: message(said("d3d12", `case-${name}-fxc.compute`)), dxc: message(said("d3d12", `case-${name}-dxc.compute`)) }])),
  raytracing: Object.fromEntries(Object.keys(RAY_CASES).map((name) => [name, message(said("d3d12", `case-${name}.raytrace`))])),
};
const rows = (values) => `{\n${Object.entries(values).map(([key, value]) => `    ${JSON.stringify(key)}: ${JSON.stringify(value)}`).join(",\n")}\n  }`;
fs.writeFileSync(oraclePath, `{\n  "unityVersion": ${JSON.stringify(answers.d3d12.unityVersion)},\n${Object.entries(oracle).map(([group, values]) => `  "${group}": ${rows(values)}`).join(",\n")}\n}\n`);
console.log(`[oracle:programs] ${path.relative(repoRoot, oraclePath)}: ${asked.length} names, ${Object.keys(files).length} programs`);
