#!/usr/bin/env node
// Turns the Unity define probe (DefineProbe.cs) into committed data:
//   tools/checks/oracle/unity-defines.json          measured facts (fixture for check:unity-defines)
//   libs/engine/src/unit/unity-defines.generated.ts    the same facts for the analysis core
// and classifies the scan candidates (scan-injected-defines.mjs) by what the probe saw.
//
//   node tools/oracle/summarize-define-probe.mjs
//
// Input : tools/oracle/unity-project/OracleOutput/{define-probe.json, injected-scan.json}
//         libs/engine/tests/programs.unity.json (programs-oracle.mjs), for compute and ray tracing shaders

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const outDir = path.join(repoRoot, "tools", "oracle", "unity-project", "OracleOutput");
const fixturePath = path.join(repoRoot, "tools", "checks", "oracle", "unity-defines.json");
const programsPath = path.join(repoRoot, "libs", "engine", "tests", "programs.unity.json");
const generatedPath = path.join(repoRoot, "libs", "engine", "src", "unit", "unity-defines.generated.ts");

// Defines a project or player setting switches (one change at a time in the probe).
export const SETTING_GROUPS = {
  colorSpace: { names: ["UNITY_COLORSPACE_GAMMA"], options: { linear: "colorspace-linear", gamma: "colorspace-gamma" }, default: "linear" },
  lightmapEncoding: {
    names: ["UNITY_LIGHTMAP_DLDR_ENCODING", "UNITY_LIGHTMAP_RGBM_ENCODING", "UNITY_LIGHTMAP_FULL_HDR"],
    options: { low: "lightmap-encoding-low", normal: "lightmap-encoding-normal", high: "lightmap-encoding-high" },
    default: "normal",
  },
  normalMapEncoding: { names: ["UNITY_NO_DXT5nm", "UNITY_ASTC_NORMALMAP_ENCODING"], options: { xyz: "normalmap-xyz", dxt5nm: "normalmap-dxt5nm" }, default: "xyz" },
  shaderPrecision: { names: ["UNITY_UNIFIED_SHADER_PRECISION_MODEL"], options: { platformDefault: "precision-platformdefault", unified: "precision-unified" }, default: "platformDefault" },
};
const SETTING_NAMES = new Set(Object.values(SETTING_GROUPS).flatMap((g) => g.names));
const isTargetName = (n) => n === "SHADER_TARGET" || /^SHADER_(AVAILABLE|REQUIRE)_/.test(n);
const isStageName = (n) => /^SHADER_STAGE_/.test(n);
const TARGET_PASSES = { 25: "Default", 35: "Target35", 45: "Target45", 50: "Tess" };
const PRAGMA_PASSES = { "use_dxc": "UseDxc", "enable_cbuffer": "EnableCbuffer", "require Native16Bit": "RequireNative16Bit", "require WaveBasic": "RequireWave" };
const INSTANCING_OPTION_PASSES = {
  assumeuniformscaling: "InstOptAssumeUniformScaling",
  nomatrices: "InstOptNoMatrices",
  nolightprobe: "InstOptNoLightProbe",
  nolightmap: "InstOptNoLightmap",
  lodfade: "InstOptLodFade",
  renderinglayer: "InstOptRenderingLayer",
  "maxcount:50": "InstOptMaxCount",
  "procedural:ProbeSetup": "InstOptProcedural",
};

// Platforms no probe could compile for: no player module (Embedded Linux, QNX;
// tvOS, visionOS and UWP when their modules are missing) or a compiler that
// needs a console license. An entry whose platform was measured is skipped. Each is
// built from the measured platform with the closest compiler:
//   - BuiltinShaderDefine names (SHADER_API_DESKTOP/MOBILE, tier defines, wave
//     sizes ...) are the editor's own set for that target:
//     GetShaderPlatformKeywordsForBuildTarget answers without the module
//     (DefineProbeExtra.cs). These are measured, not guessed. Setting defines
//     in that set are the project's stored values and are not used
//   - lightmap and normal map encodings follow the mobile or desktop pattern
//   - identity names (SHADER_API_* / UNITY_PLATFORM_*) follow the evidence given
//   - stage, target and pragma tables are the template's (inferred)
// `template` also supplies values ("" for UNITY_INSTANCED_* ...).
export const INFERRED_PLATFORMS = {
  "metal-tvos": {
    template: "metal-ios",
    identity: ["SHADER_API_METAL", "UNITY_PLATFORM_TVOS"],
    evidence: ["Unity manual (shader-branching built-in macros): UNITY_PLATFORM_TVOS; SHADER_API_MOBILE covers tvOS", "same Metal compiler as metal-ios"],
  },
  "metal-visionos": {
    template: "metal-ios",
    identity: ["SHADER_API_METAL", "UNITY_PLATFORM_VISIONOS"],
    evidence: ["Unity manual: UNITY_PLATFORM_VISIONOS", "Core API/FoveatedRendering_Metal.hlsl tests UNITY_PLATFORM_VISIONOS on Metal"],
  },
  "vulkan-quest": {
    template: "vulkan-android",
    identity: ["SHADER_API_VULKAN", "UNITY_PLATFORM_ANDROID", "UNITY_PLATFORM_META_QUEST"],
    editorTarget: "vulkan-android",
    evidence: ["Unity manual: UNITY_PLATFORM_META_QUEST; \"If you target Meta Quest, Unity also defines UNITY_PLATFORM_ANDROID\"", "Meta Quest is an Android build profile: the editor set is Android's", "URP BRDF.hlsl etc. test UNITY_PLATFORM_META_QUEST (32 uses)"],
  },
  "d3d11-uwp": {
    template: "d3d11",
    identity: ["SHADER_API_D3D11", "SHADER_API_DX11", "UNITY_PLATFORM_UWP"],
    evidence: ["Unity manual: UNITY_PLATFORM_UWP", "same D3D compiler as d3d11", "measured 2026-12-01 with the module: UNITY_PLATFORM_WINDOWS is not defined"],
  },
  "d3d12-uwp": {
    template: "d3d12",
    identity: ["SHADER_API_D3D11", "SHADER_API_DX12", "UNITY_PLATFORM_UWP"],
    evidence: ["Unity manual: UNITY_PLATFORM_UWP", "same D3D12 compiler as d3d12"],
  },
  "vulkan-embedded-linux": {
    template: "vulkan-linux",
    identity: ["SHADER_API_VULKAN", "UNITY_PLATFORM_EMBEDDED_LINUX"],
    evidence: ["Unity manual: UNITY_PLATFORM_EMBEDDED_LINUX"],
  },
  "gles3-embedded-linux": {
    template: "gles3-windows",
    identity: ["SHADER_API_GLES3", "UNITY_PLATFORM_EMBEDDED_LINUX"],
    evidence: ["Unity manual: UNITY_PLATFORM_EMBEDDED_LINUX"],
  },
  "vulkan-qnx": {
    template: "vulkan-linux",
    identity: ["SHADER_API_VULKAN", "UNITY_PLATFORM_QNX"],
    evidence: ["Unity manual: UNITY_PLATFORM_QNX"],
  },
  "gles3-qnx": {
    template: "gles3-windows",
    identity: ["SHADER_API_GLES3", "UNITY_PLATFORM_QNX"],
    evidence: ["Unity manual: UNITY_PLATFORM_QNX"],
  },
  ps4: {
    template: "d3d11",
    identity: ["SHADER_API_PS4", "SHADER_API_PSSL", "UNITY_PLATFORM_PS4"],
    evidence: ["Unity manual (2021): \"For PlayStation 4, SHADER_API_PS4 is defined, and SHADER_API_PSSL is also defined\"", "Unity manual: UNITY_PLATFORM_PS4", "Core Common.hlsl: SHADER_API_PS4 selects UnityPlatforms/PS4/ShaderLibrary/API/PSSL.hlsl"],
  },
  ps5: {
    template: "d3d12",
    identity: ["SHADER_API_PS5", "SHADER_API_PSSL", "UNITY_PLATFORM_PS5"],
    evidence: ["Unity manual: UNITY_PLATFORM_PS5", "Core Common.hlsl: SHADER_API_PS5 selects UnityPlatforms/PS5/ShaderLibrary/API/PSSL.hlsl", "SHADER_API_PSSL by analogy with PS4: the sources treat PSSL as the PlayStation family (38 uses, none next to PS5 alone)"],
  },
  "gamecore-xboxone": {
    template: "d3d12",
    identity: ["SHADER_API_GAMECORE", "SHADER_API_D3D11", "UNITY_PLATFORM_GAMECORE_XBOXONE"],
    evidence: ["Unity manual: UNITY_PLATFORM_GAMECORE_XBOXONE", "Core TextureXR.hlsl: `defined(SHADER_API_D3D11) && !defined(SHADER_API_GAMECORE)`, a guard that only matters if GameCore also defines SHADER_API_D3D11", "Core Common.hlsl tests SHADER_API_GAMECORE before SHADER_API_D3D11 when choosing the API header"],
  },
  "gamecore-xboxseries": {
    template: "d3d12",
    identity: ["SHADER_API_GAMECORE", "SHADER_API_D3D11"],
    evidence: ["as gamecore-xboxone; the manual names no UNITY_PLATFORM_* for Xbox Series, so none is added"],
  },
  switch: {
    template: "vulkan-windows",
    identity: ["SHADER_API_SWITCH", "SHADER_API_GLCORE", "UNITY_PLATFORM_SWITCH"],
    evidence: ["Unity manual: UNITY_PLATFORM_SWITCH", "Core Common.hlsl: \"switch defines GLCORE when it shouldn't\"; 19 guards of the form `SHADER_API_GLCORE && !SHADER_API_SWITCH && !SHADER_API_SWITCH2`", "Core API/Switch.hlsl exists; Common.hlsl tests SWITCH before GLCORE"],
  },
  switch2: {
    template: "vulkan-windows",
    identity: ["SHADER_API_SWITCH2", "SHADER_API_GLCORE", "UNITY_PLATFORM_SWITCH2"],
    evidence: ["Unity manual: UNITY_PLATFORM_SWITCH2", "every GLCORE guard for Switch excludes SWITCH2 too", "Core API/Switch2.hlsl exists"],
  },
};

// Probe ids renamed since an earlier probe run.
const PROBE_ID_ALIASES = { "gamecore-series": "gamecore-xboxseries" };

function load(name, optional = false) {
  const file = path.join(outDir, name);
  if (!fs.existsSync(file)) {
    if (optional) return null;
    throw new Error(`${file} missing; run the probe first`);
  }
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

// Compiled programs of DefineProbeExtra.cs: every probed name owns one bit of
// a constant 2^23 + (slot + 64 * isVertex) * 2^16 + mask the program writes out.
// Text outputs (GLSL, MSL, WGSL) carry it as a literal; binary ones (DXBC,
// SPIR-V) as a float32, where stray bytes can look like one too. A program's
// constants sit together, so per file and stage only a group holding most
// slots counts, and a slot found twice keeps the hit nearest the group.
// Returns "platform|target|stage" -> names.
function decodeCompiled(extra) {
  const names = extra.compileNames;
  const inRange = (v) => Number.isInteger(v) && v >= 2 ** 23 && v < 2 ** 24;
  const result = new Map();
  for (const c of extra.compile ?? []) {
    if (!c.success || !c.bytes) continue;
    const slice = Number(/_S(\d+)$/.exec(c.pass)?.[1]);
    const target = /^T(\d+)_/.exec(c.pass)?.[1];
    const buf = fs.readFileSync(path.join(outDir, "define-compile-raw", c.file));
    let hits = [...buf.toString("latin1").matchAll(/(?<![\w.])(\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g)]
      .map((m) => ({ v: Number(m[1]), at: m.index })).filter((h) => inRange(h.v));
    if (hits.length === 0) {
      for (let i = 0; i + 4 <= buf.length; i += 1) if (inRange(buf.readFloatLE(i))) hits.push({ v: buf.readFloatLE(i), at: i });
    }
    const groups = new Map(); // stage -> slot -> hits
    for (const h of hits) {
      const r = h.v - 2 ** 23;
      const slot = (r >> 16) & 63;
      if (Math.floor(slot / extra.slotsPerSlice) !== slice) continue;
      const stage = r >> 16 >= 64 ? "vertex" : "fragment";
      if (!groups.has(stage)) groups.set(stage, new Map());
      const slots = groups.get(stage);
      if (!slots.has(slot)) slots.set(slot, []);
      slots.get(slot).push({ mask: r & 0xffff, at: h.at });
    }
    for (const [stage, slots] of groups) {
      if (slots.size < extra.slotsPerSlice / 2) continue; // stray bytes, not a program
      const single = [...slots.values()].filter((list) => new Set(list.map((x) => x.mask)).size === 1).map((list) => list[0].at).sort((a, b) => a - b);
      const center = single[Math.floor(single.length / 2)] ?? 0;
      const key = `${c.platform}|${target}|${stage}`;
      if (!result.has(key)) result.set(key, new Set());
      const set = result.get(key);
      for (const [slot, list] of slots) {
        const { mask } = list.reduce((best, x) => (Math.abs(x.at - center) < Math.abs(best.at - center) ? x : best));
        for (let b = 0; b < extra.namesPerSlot; b += 1) if (mask & (1 << b)) set.add(names[slot * extra.namesPerSlot + b]);
      }
    }
  }
  return result;
}

const sorted = (obj) => Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));
function diff(a, b) {
  const out = {};
  for (const n of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[n] !== b[n]) out[n] = n in b ? b[n] : null;
  return sorted(out);
}

// What a compute or a ray tracing shader has other than a pass of target 4.5
// (null: what it lacks), on every platform it was measured on and on some.
const WHOLE_FILE_TARGET = "45";
const PROGRAM_PLATFORMS = { d3d11: "d3d11", d3d12: "d3d12", vulkan: "vulkan-windows" };
function wholeFilePrograms(platforms, { macros }) {
  return Object.fromEntries(["compute", "raytracing"].map((stage) => {
    const diffs = Object.entries(PROGRAM_PLATFORMS).flatMap(([api, id]) => {
      const found = macros[`${stage} ${api} default`];
      if (!found) return [];
      const defines = { ...found };
      delete defines.UNITY_VERSION;
      const { base, targets, settings } = platforms[id];
      const pass = { ...base, ...targets[WHOLE_FILE_TARGET] };
      const lacking = {};
      for (const [group, { names }] of Object.entries(SETTING_GROUPS)) {
        // The project's own settings are not a difference; a setting that gives nothing here is.
        const possible = Object.values(settings[group]).map((option) => Object.keys(option ?? {}));
        const seen = names.filter((name) => name in defines);
        if (!possible.some((option) => option.join() === seen.join())) for (const name of names) lacking[name] = null;
        else for (const name of seen) delete defines[name];
      }
      // Only the names: a value of more than one word cannot be read back.
      const same = (name) => name in defines && name in pass;
      const changed = diff(Object.fromEntries(Object.entries(pass).filter(([name]) => !same(name))), Object.fromEntries(Object.entries(defines).filter(([name]) => !same(name))));
      return [[id, { ...changed, ...lacking }]];
    });
    const shared = Object.fromEntries(Object.entries(diffs[0][1]).filter(([name, value]) => diffs.every(([, changed]) => changed[name] === value)));
    return [stage, {
      defines: sorted(shared),
      platforms: Object.fromEntries(diffs.map(([id, changed]) => [id, sorted(Object.fromEntries(Object.entries(changed).filter(([name]) => !(name in shared))))]).filter(([, rest]) => Object.keys(rest).length)),
    }];
  }));
}

function main() {
  const probe = load("define-probe.json");
  const scan = load("injected-scan.json");
  const cases = probe.cases.filter((c) => !c.error);
  const builtinEnum = new Set(probe.builtinShaderDefines ?? []);

  // A program's defines for (variation, platform, pass, stage, keywords): taken
  // from whichever request returned that stage's program (see DefineProbe.cs).
  const program = (variation, platform, pass, stage, keywords = "") => {
    for (const c of cases) {
      if (c.variation !== variation || c.platform !== platform || c.pass !== pass || (c.keywords ?? []).join(",") !== keywords) continue;
      for (const chunk of c.chunks ?? []) if (chunk.stage === stage) return chunk.defines;
    }
    return null;
  };

  const platformIds = [...new Set(cases.filter((c) => c.variation === "baseline").map((c) => c.platform))];
  const platforms = {};
  let unmeasured = [];
  for (const id of platformIds) {
    const vertex = program("baseline", id, "Default", "vertex");
    if (!vertex) {
      unmeasured.push(id);
      continue;
    }
    const fragmentMeasured = program("baseline", id, "Default", "fragment");
    const strip = (defines) => sorted(Object.fromEntries(Object.entries(defines).filter(([n]) => !isTargetName(n) && !isStageName(n) && !SETTING_NAMES.has(n) && n !== "UNITY_VERSION")));
    const base = strip(vertex);
    // Vertex and fragment differ only in SHADER_STAGE_* wherever both were measured.
    const stageDiff = fragmentMeasured ? diff(strip(vertex), strip(fragmentMeasured)) : null;

    const targets = {};
    for (const [target, pass] of Object.entries(TARGET_PASSES)) {
      // Target names are the same in every stage; GLCore returns only some stages.
      const d = ["vertex", "fragment", "hull", "domain", "geometry"].map((stage) => program("baseline", id, pass, stage)).find(Boolean);
      targets[target] = d ? sorted(Object.fromEntries(Object.entries(d).filter(([n]) => isTargetName(n)))) : null;
    }

    const settings = {};
    for (const [group, spec] of Object.entries(SETTING_GROUPS)) {
      settings[group] = {};
      for (const [option, variation] of Object.entries(spec.options)) {
        const d = program(variation, id, "Default", "vertex");
        settings[group][option] = d ? sorted(Object.fromEntries(Object.entries(d).filter(([n]) => spec.names.includes(n)))) : null;
      }
    }

    const pragmas = {};
    for (const [pragma, pass] of Object.entries(PRAGMA_PASSES)) {
      const d = program("baseline", id, pass, "vertex") ?? program("baseline", id, pass, "fragment");
      const ref = d && (d.SHADER_STAGE_VERTEX ? vertex : fragmentMeasured);
      pragmas[pragma] = d && ref ? diff(ref, d) : null;
    }

    // Unity also emits `static const int NAME = 0;` for built-in defines that
    // are off on this platform (BuiltinShaderDefine); read them from the raw
    // output. Only enum names count: Vulkan's binary header can cut into a line
    // ("UNNO_DXT5nm"). Setting defines that are on in the probe project are
    // added too: every setting define that was off came out as a constant.
    const rawFile = path.join(outDir, "define-probe-raw", `${id}.Default.vertex.hlsl`);
    const raw = fs.existsSync(rawFile)
      ? [...fs.readFileSync(rawFile, "utf8").replace(/\0/g, "").matchAll(/^static const int ([A-Za-z_]\w*) = 0;$/gm)].map((m) => m[1])
      : [];
    const builtinConstants = [...new Set([...raw, ...SETTING_NAMES].filter((n) => builtinEnum.has(n)))].sort();

    const caseOf = cases.find((c) => c.platform === id && c.variation === "baseline");
    platforms[id] = {
      targetSupported: Boolean(caseOf?.targetSupported),
      fragmentMeasured: Boolean(fragmentMeasured),
      vertexFragmentDiff: stageDiff,
      base,
      builtinConstants,
      targets,
      settings,
      pragmas,
    };
  }

  // Compiled programs (DefineProbeExtra.cs). The decoding is checked against
  // every preprocessed program; it then supplies what PreprocessVariant does not
  // return (GLES3 / GLCore fragment, WebGPU) and the names only the compiler adds.
  const extra = load("define-probe-extra.json", true);
  const compiled = extra ? decodeCompiled(extra) : new Map();
  const compileNames = new Set(extra?.compileNames ?? []);
  const valueOf = (name) => {
    for (const p of Object.values(platforms)) if (name in p.base) return p.base[name];
    return "1";
  };
  const keepBase = (n) => !isTargetName(n) && !isStageName(n) && !SETTING_NAMES.has(n) && n !== "UNITY_VERSION";
  const namesDiff = (a, b) => (a && b ? { onlyFirst: [...a].filter((n) => !b.has(n)).sort(), onlySecond: [...b].filter((n) => !a.has(n)).sort() } : null);
  const compiledSamples = [];
  const compileMismatches = [];
  for (const [key, names] of [...compiled].sort(([a], [b]) => a.localeCompare(b))) {
    const [id, target, stage] = key.split("|");
    compiledSamples.push({ platform: PROBE_ID_ALIASES[id] ?? id, shaderTarget: Number(target), stage, names: [...names].sort() });
    const pre = platforms[id] ? program("baseline", id, TARGET_PASSES[target], stage) : null;
    const missing = pre ? Object.keys(pre).filter((n) => compileNames.has(n) && !names.has(n)) : [];
    if (missing.length > 0) compileMismatches.push(`${key}: the compiled program lacks ${missing.join(", ")}`);
  }
  for (const [id, p] of Object.entries(platforms)) {
    p.source = "preprocess";
    const compiledVertex = compiled.get(`${id}|25|vertex`);
    const pre = program("baseline", id, "Default", "vertex");
    // GLES3 on desktop and web: the compiler adds UNITY_FRAMEBUFFER_FETCH_ENABLED.
    p.compileOnly = compiledVertex && pre ? [...compiledVertex].filter((n) => keepBase(n) && !(n in pre)).sort() : [];
    if (p.compileOnly.length > 0) p.base = sorted({ ...p.base, ...Object.fromEntries(p.compileOnly.map((n) => [n, "1"])) });
    if (!p.fragmentMeasured && compiled.has(`${id}|25|fragment`)) {
      p.fragmentMeasured = "compile";
      p.vertexFragmentDiff = namesDiff(compiled.get(`${id}|25|vertex`), compiled.get(`${id}|25|fragment`));
    } else if (p.fragmentMeasured) {
      p.fragmentMeasured = "preprocess";
    }
  }

  // WebGPU: PreprocessVariant returns only a header, the compiled WGSL has every name.
  const webgpuVertex = compiled.get("webgpu-web|25|vertex");
  const web = platforms["gles3-web"];
  if (webgpuVertex && web) {
    const targets = {};
    for (const target of Object.keys(TARGET_PASSES)) {
      const s = compiled.get(`webgpu-web|${target}|vertex`);
      targets[target] = s ? sorted(Object.fromEntries([...s].filter(isTargetName).map((n) => [n, n === "SHADER_TARGET" ? target : valueOf(n)]))) : null;
    }
    platforms["webgpu-web"] = {
      source: "compile",
      targetSupported: true,
      fragmentMeasured: "compile",
      vertexFragmentDiff: namesDiff(webgpuVertex, compiled.get("webgpu-web|25|fragment")),
      base: sorted(Object.fromEntries([...webgpuVertex].filter(keepBase).map((n) => [n, valueOf(n)]))),
      // Same build target (WebGL) and the same editor set as gles3-web.
      builtinConstants: web.builtinConstants,
      targets,
      settings: web.settings,
      pragmas: Object.fromEntries(Object.keys(PRAGMA_PASSES).map((k) => [k, null])),
      compileOnly: [],
      notes: ["defined names measured from compiled WGSL; values follow the other platforms", "settings and built-in constants are gles3-web's (same build target and editor set)", "pragmas not measured"],
    };
  }

  // Platforms no probe compiles for (INFERRED_PLATFORMS above).
  const editor = extra?.platformKeywords ?? {};
  const identityName = (n) => /^SHADER_API_|^UNITY_PLATFORM_/.test(n);
  for (const [id, spec] of Object.entries(INFERRED_PLATFORMS)) {
    if (platforms[id]) continue; // measured: its module is installed
    const template = platforms[spec.template];
    const editorSet = editor[spec.editorTarget ?? id];
    const templateEditor = editor[spec.template];
    if (!template || !Array.isArray(editorSet) || editorSet.some((n) => n.startsWith("!")) || !Array.isArray(templateEditor)) continue;
    const tEditor = new Set(templateEditor);
    const ownEditor = new Set(editorSet);
    const base = {};
    for (const [n, v] of Object.entries(template.base)) {
      if (!tEditor.has(n) && !identityName(n) && !template.compileOnly.includes(n)) base[n] = v;
    }
    for (const n of ownEditor) if (!SETTING_NAMES.has(n)) base[n] = valueOf(n);
    for (const n of spec.identity) base[n] = valueOf(n);
    const constants = new Set(template.builtinConstants);
    for (const n of tEditor) if (builtinEnum.has(n) && !ownEditor.has(n)) constants.add(n);
    for (const n of ownEditor) if (!SETTING_NAMES.has(n)) constants.delete(n);
    // Encoding settings follow the mobile (vulkan-android) or desktop (d3d11)
    // pattern. The editor set's lightmap name is the encoding stored for that
    // build target in this project, not a platform constant: tvOS, visionOS and
    // UWP answered DLDR / FULL_HDR before their modules were installed and RGBM
    // once DefineProbe.Run had stored Normal for them (2026-12-01 re-measure).
    // Every measured platform but the web ones follows the pattern.
    const pattern = platforms[ownEditor.has("UNITY_NO_DXT5nm") ? "vulkan-android" : "d3d11"];
    const settings = structuredClone(template.settings);
    settings.lightmapEncoding = structuredClone(pattern.settings.lightmapEncoding);
    settings.normalMapEncoding = structuredClone(pattern.settings.normalMapEncoding);
    platforms[id] = {
      source: "inferred",
      template: spec.template,
      identity: [...spec.identity].sort(),
      editorDefines: [...editorSet].sort(),
      evidence: spec.evidence,
      targetSupported: false,
      fragmentMeasured: null,
      vertexFragmentDiff: null,
      base: sorted(base),
      builtinConstants: [...constants].sort(),
      targets: template.targets,
      settings,
      pragmas: template.pragmas,
      compileOnly: [],
    };
  }
  unmeasured = unmeasured.map((id) => PROBE_ID_ALIASES[id] ?? id).filter((id) => !platforms[id]);

  const ref = "d3d11";
  const stageDefines = {};
  for (const stage of ["vertex", "fragment", "hull", "domain", "geometry"]) {
    const d = program("baseline", ref, "Tess", stage);
    stageDefines[stage] = d ? Object.keys(d).filter(isStageName) : [];
  }

  const passKeywords = probe.passKeywords;
  const implicitKeywords = [...(passKeywords.Default ?? [])].sort();
  const shortcuts = {};
  for (const [pragma, pass] of Object.entries({
    multi_compile_instancing: "Instancing",
    multi_compile_fog: "Fog",
    multi_compile_fwdbase: "FwdBase",
    multi_compile_fwdadd: "FwdAdd",
    multi_compile_fwdadd_fullshadows: "FwdAddFullShadows",
    multi_compile_shadowcaster: "ShadowCaster",
    multi_compile_prepassfinal: "PrepassFinal",
    multi_compile_lightpass: "LightPass",
    multi_compile_particles: "Particles",
  })) {
    shortcuts[pragma] = (passKeywords[pass] ?? []).filter((k) => !implicitKeywords.includes(k));
  }

  const keywordTargetMinimum = {};
  const defaultVertex = program("baseline", ref, "Default", "vertex");
  for (const keyword of implicitKeywords) {
    const d = program("baseline", ref, "Default", "vertex", keyword);
    if (d && d.SHADER_TARGET !== defaultVertex.SHADER_TARGET) keywordTargetMinimum[keyword] = Number(d.SHADER_TARGET);
  }
  const inst = program("baseline", ref, "Instancing", "vertex", "INSTANCING_ON");
  if (inst && inst.SHADER_TARGET !== defaultVertex.SHADER_TARGET) keywordTargetMinimum.INSTANCING_ON = Number(inst.SHADER_TARGET);
  const implicitDeclared = implicitKeywords.filter((k) => program("baseline", ref, "Default", "vertex", k)?.[`${k}_KEYWORD_DECLARED`] !== undefined);

  const instancingBase = program("baseline", ref, "Instancing", "vertex");
  const instancingOptions = {};
  for (const [option, pass] of Object.entries(INSTANCING_OPTION_PASSES)) {
    const d = program("baseline", ref, pass, "vertex");
    instancingOptions[option] = d && instancingBase ? diff(instancingBase, d) : null;
  }
  const keywordDeclaredValue = instancingBase?.INSTANCING_ON_KEYWORD_DECLARED ?? null;

  // Every measured baseline program of the target passes (all stages), for
  // tools/checks/check-unity-defines.mjs: the core must rebuild each one from
  // base + settings + target + stage.
  const samples = [];
  for (const c of cases) {
    if (c.variation !== "baseline" || (c.keywords ?? []).length > 0 || !platforms[c.platform]) continue;
    const target = Object.entries(TARGET_PASSES).find(([, p]) => p === c.pass)?.[0];
    if (!target) continue;
    for (const chunk of c.chunks ?? []) {
      if (samples.some((x) => x.platform === c.platform && x.pass === c.pass && x.stage === chunk.stage)) continue;
      samples.push({ platform: c.platform, pass: c.pass, shaderTarget: Number(target), stage: chunk.stage, defines: sorted(chunk.defines) });
    }
  }

  const programs = wholeFilePrograms(platforms, JSON.parse(fs.readFileSync(programsPath, "utf8")));
  const fixture = {
    schema: 1,
    unityVersion: probe.unityVersion,
    unityVersionDefine: defaultVertex?.UNITY_VERSION ?? null,
    // Earlier probes share the current tables except for these platform base
    // defines. The PS5 entry comes from the editor's BuiltinShaderDefine set.
    previousPlatformDefines: {
      "6000.7.0": { ps5: { UNITY_PLATFORM_SUPPORTS_WAVE_64: "1" } },
    },
    exportedAt: probe.exportedAt,
    extraExportedAt: extra?.exportedAt ?? null,
    note: "Measured with tools/oracle DefineProbe.cs (PreprocessVariant; source \"preprocess\") and DefineProbeExtra.cs (compiled programs, source \"compile\"; editor BuiltinShaderDefine sets for the \"inferred\" platforms). base = Default pass, vertex program, shader target 2.5, without target, stage and setting defines.",
    stageDefines,
    implicitKeywords,
    implicitKeywordsDeclaredDefine: implicitDeclared,
    keywordTargetMinimum: sorted(keywordTargetMinimum),
    keywordDeclaredValue,
    shortcuts,
    instancingOptions,
    settingDefaults: Object.fromEntries(Object.entries(SETTING_GROUPS).map(([g, s]) => [g, s.default])),
    unmeasuredPlatforms: unmeasured.sort(),
    platforms: sorted(platforms),
    wholeFilePrograms: programs,
    samples,
    compileNames: [...compileNames].sort(),
    compiledSamples,
    compileMismatches,
  };
  fs.mkdirSync(path.dirname(fixturePath), { recursive: true });
  fs.writeFileSync(fixturePath, `${JSON.stringify(fixture, null, 2)}\n`, "utf8");

  const generated = [
    "// Generated by tools/oracle/summarize-define-probe.mjs from Unity's own",
    "// preprocessor output (tools/oracle DefineProbe.cs). Do not edit by hand.",
    `// Unity ${probe.unityVersion}, exported ${probe.exportedAt}.`,
    "",
    "/* eslint-disable */",
    `export const UNITY_MEASURED_DEFINES = ${JSON.stringify({
      unityVersion: fixture.unityVersion,
      previousPlatformDefines: fixture.previousPlatformDefines,
      stageDefines,
      implicitKeywords,
      keywordTargetMinimum: fixture.keywordTargetMinimum,
      keywordDeclaredValue,
      shortcuts,
      instancingOptions,
      settingDefaults: fixture.settingDefaults,
      platforms: Object.fromEntries(Object.entries(platforms).sort(([a], [b]) => a.localeCompare(b)).map(([id, p]) => [id, { source: p.source, base: p.base, builtinConstants: p.builtinConstants, targets: p.targets, settings: p.settings, pragmas: p.pragmas }])),
      wholeFilePrograms: programs,
    }, null, 2)} as const;`,
    "",
  ].join("\n");
  fs.writeFileSync(generatedPath, generated, "utf8");

  // Classify the scan candidates by what the probe saw.
  const seen = new Map();
  for (const c of cases) for (const chunk of c.chunks ?? []) for (const n of Object.keys(chunk.defines)) if (!seen.has(n)) seen.set(n, `${c.platform}/${c.pass}`);
  const shortcutKeywords = new Set(Object.values(shortcuts).flat());
  for (const [key, names] of compiled) for (const n of names) if (!seen.has(n)) seen.set(n, `${key} (compiled)`);
  const editorNames = new Set(Object.values(extra?.platformKeywords ?? {}).flat().filter((n) => !n.startsWith("!")));
  const inferredIdentity = new Set(Object.values(INFERRED_PLATFORMS).flatMap((p) => p.identity));
  const classify = (name, byPackage) => {
    if (implicitKeywords.includes(name)) return "engine-implicit-keyword";
    if (shortcutKeywords.has(name)) return "engine-shortcut-keyword";
    if (seen.has(name)) return "engine-define";
    if (editorNames.has(name)) return "engine-editor-define";
    if (inferredIdentity.has(name)) return "engine-platform-inferred";
    if (builtinEnum.has(name)) return "engine-setting-define-unseen";
    if (/^SHADER_API_|^SHADER_STAGE_|^UNITY_PLATFORM_|^UNITY_DEVICE_SUPPORTS_|^UNITY_COMPILER_|^SHADER_AVAILABLE_|^SHADER_TARGET/.test(name)) return "engine-unseen-platform";
    if (name.endsWith("_KEYWORD_DECLARED")) return "engine-keyword-declared";
    if (/^GL_/.test(name)) return "glsl-extension";
    if (/^(VFX_|HAVE_VFX|URP_USE_|URP_WORKFLOW_|SHADERPASS|SHADERGRAPH_|UITK_SHADERGRAPH|UNIVERSAL_SHADERPASS_INCLUDED|USE_GEOMETRY_SHADER|HAS_STRIPS|IS_OPAQUE_PARTICLE|IS_TRANSPARENT_PARTICLE|NULL_GEOMETRY_INPUT)/.test(name)) return "generated-code";
    if (/^(A_|CAS_|FSR_|STP_|SMAA_|LPM_|QRNG_|HDRP_|INTRINSIC_|PLATFORM_SUPPORTS_WAVE|HOST|BUILTIN_TARGET_API|FLARE_PREVIEW|HAMMERSLEY|PATCH_UTIL|GEOMETRY_POOL|UNIFIED_RT_|POM_NAME_ID|GET_CUBE_VERTEX_POSITION|MODIFY_MATRIX|SEED_DEBUGGING|USE_|SURFACE_GRADIENT|TERRAIN_RAY_MARCHING|EMISSIVE_SAMPLING_|UNIFORM_ENVSAMPLING|READ_EXPOSURE|HDRRANGEREDUCTION|PROCESS_FLIP|LIGHT_SAMPLING_|SSR_USE|NO_ALPHA|REQUIRE_|DECALS_4RT|SHADEROPTIONS_|TESSELLATION_ON|BLIT_SINGLE_SLICE|TEXTURESTACK_CLAMP|UNITY_OLD_PREPROCESSOR|_CONSERVATIVE_DEPTH_OFFSET|_CLEAR_STENCIL_PARTIAL|_DEPTH_AS_INPUT|UNITY_METAL_DEBUG|UNITY_RAY_TRACING_GLOBAL)/.test(name)) return "includer-option";
    if (Object.keys(byPackage).length === 1 && byPackage.BUILTIN) return "builtin-rp-keyword-or-option";
    return "other";
  };
  const classes = {};
  const rows = [];
  for (const cand of scan.candidates) {
    const cls = classify(cand.name, cand.byPackage);
    classes[cls] = (classes[cls] ?? 0) + 1;
    rows.push({ name: cand.name, class: cls, uses: cand.uses, files: cand.fileCount, byPackage: cand.byPackage, seenIn: seen.get(cand.name) ?? null, sample: cand.samples[0] });
  }
  fs.writeFileSync(path.join(outDir, "candidate-classes.json"), `${JSON.stringify({ classes, rows }, null, 2)}\n`, "utf8");

  process.stdout.write(`[summarize-define-probe] platforms=${Object.keys(platforms).length} unmeasured=${unmeasured.join(",") || "-"} candidates=${scan.candidates.length} ${JSON.stringify(classes)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
