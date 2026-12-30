#!/usr/bin/env node
// Builds the HLSL rules oracle: which code Unity's two shader compilers reject.
//
//   pnpm oracle:hlsl-rules --unity "<path to Unity.exe>" [--new]   (or UNITY_EXE)
//
// `--new` asks only what the file has no answer to, after cases were added.
//
// Compiles the cases and tables of hlsl-rules/cases.mjs and hlsl-rules/sweeps.mjs in a temporary project,
// with FXC for Direct3D 11 and DXC for Direct3D 12, and writes the answers to
// libs/engine/tests/hlsl-rules.unity.json. The engine's tests compare its
// diagnostics with them.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { METHOD_NAMES } from "../../libs/engine/src/types/builtin-signatures.ts";
import { intrinsicNames } from "../../libs/engine/src/types/builtins.ts";
import { createTemporaryProject, unityExecutable } from "../_lib/unity-editor.mjs";
import { intrinsicCase, METHOD_OBJECTS, methodCase, RULE_CASES, RULE_STAGES, rulePass, ruleShader, ruleTables } from "./hlsl-rules/cases.mjs";
import { ruleSweeps } from "./hlsl-rules/sweeps.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const oraclePath = path.join(repoRoot, "libs", "engine", "tests", "hlsl-rules.unity.json");
const unity = unityExecutable("oracle:hlsl-rules");
const onlyNew = process.argv.includes("--new");
const known = onlyNew ? JSON.parse(fs.readFileSync(oraclePath, "utf8")) : {};

// Many passes share a shader: Unity takes much longer to import a shader than to
// compile a pass. The shaders are dealt to a few editors, which run side by side.
const PASSES = 100;
const asked = [];
const passes = [];
const ask = (group, name, source, stages = ["Fragment"]) => {
  if (known[group]?.[name]) return;
  for (const dxc of [false, true]) {
    asked.push({ group, name, shader: Math.floor(asked.length / PASSES), pass: asked.length % PASSES, dxc, stages });
    passes.push(rulePass(source, dxc));
  }
};
for (const [name, source] of Object.entries(RULE_CASES)) ask("cases", name, source, ["Vertex", "Fragment", ...Object.keys(RULE_STAGES).filter((stage) => source[2]?.[stage]).map((stage) => stage[0].toUpperCase() + stage.slice(1))]);
for (const [name, source] of Object.entries(ruleSweeps())) ask("sweeps", name, source, ["Vertex", "Fragment"]);
for (const [name, source] of Object.entries(ruleTables())) ask("tables", name, source);
for (const name of intrinsicNames()) ask("intrinsics", name, intrinsicCase(name));
for (const type of METHOD_OBJECTS) for (const method of METHOD_NAMES) ask("methods", `${type} ${method}`, methodCase(type, method));

const EDITORS = Math.min(6, Math.ceil(asked.length / 1500));

const answers = await Promise.all(Array.from({ length: EDITORS }, async (_, editor) => {
  const project = createTemporaryProject("oracle:hlsl-rules", unity);
  const mine = asked.filter(({ shader }) => shader % EDITORS === editor);
  for (const shader of new Set(mine.map((item) => item.shader))) {
    project.write(`Assets/Cases/C${shader}.shader`, ruleShader(`C${shader}`, passes.slice(shader * PASSES, (shader + 1) * PASSES)));
  }
  project.write("Packages/manifest.json", '{ "dependencies": {} }\n');
  project.write("cases.json", JSON.stringify({ cases: mine.map(({ shader, pass, dxc, stages }) => ({ shader, pass, dxc, stages })) }));
  project.addEditorScript("tools/oracle/hlsl-rules/HlslRulesOracle.cs");
  // Without a graphics card: the editor hands it what it imports, and drivers crash on some of these shaders.
  await project.start("HlslRulesOracle.Run", ["-nographics", "-quit"]);
  const output = project.output("rules");
  project.remove();
  return output;
}));
const { unityVersion } = answers[0];
if (onlyNew && unityVersion !== known.unityVersion) throw new Error(`the answers are of Unity ${known.unityVersion}: ask everything again, without --new`);
const cases = [];
for (const { cases: answered } of answers) for (const item of answered) cases[item.shader * PASSES + item.pass] = item;

const oracle = { cases: { ...known.cases }, sweeps: { ...known.sweeps }, tables: { ...known.tables }, intrinsics: { ...known.intrinsics }, methods: { ...known.methods } };
// A message without where it was, which changes with the cases before it.
const said = ([message = ""]) => message.replace(/'Assets[^']*?\(\d+,\d+\): /, "'").trim();
// How many arguments the overloads take that FXC lists: `Possible intrinsic functions are: f(A, B) f(A)`.
const overloads = (text) => [...new Set([...text.split(/ are: /)[1].matchAll(/\(([^()]*)\)/g)].map(([, inner]) => (inner.trim() ? inner.split(",").length : 0)))].sort((a, b) => a - b);
for (let i = 0; i < asked.length; i += 2) {
  const { group, name } = asked[i];
  const [fxc, dxc] = [cases[i], cases[i + 1]];
  if (group === "cases") {
    // The first error, or the first warning of FXC (DXC's are not Unity's to show).
    oracle.cases[name] = { fxc: said(fxc.errors), dxc: said(dxc.errors), ...(!fxc.errors.length && fxc.warnings.length ? { warning: said(fxc.warnings) } : {}) };
  } else if (group === "tables" || group === "sweeps") {
    oracle[group][name] = `${fxc.errors.length ? "F" : ""}${dxc.errors.length ? "D" : ""}` || (fxc.warnings.length ? "warning" : "ok");
  } else {
    const text = fxc.errors.join("\n");
    oracle[group][name] = {
      fxc: / are: /.test(text) ? overloads(text) : /undeclared identifier|does not have method/.test(text) ? [] : text,
      dxc: !dxc.errors.some((error) => /no member named/.test(error)),
    };
  }
}

const rows = (values) => `{\n${Object.entries(values).map(([key, value]) => `    ${JSON.stringify(key)}: ${JSON.stringify(value)}`).join(",\n")}\n  }`;
fs.writeFileSync(oraclePath, `{\n  "unityVersion": ${JSON.stringify(unityVersion)},\n${Object.entries(oracle).map(([group, values]) => `  "${group}": ${rows(values)}`).join(",\n")}\n}\n`);
console.log(`[oracle:hlsl-rules] ${path.relative(repoRoot, oraclePath)}: ${asked.length / 2} questions to each compiler`);
