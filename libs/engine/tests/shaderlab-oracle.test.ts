// The ShaderLab parser against what Unity reads from the same files
// (tools/checks/oracle/shaderlab/oracle.json, built by `pnpm oracle:shaderlab`):
// every package .shader and the probes beside the oracle.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { SourceFile } from "../src/text/source-file";
import { parseShaderLab, type PropertyDecl } from "../src/shaderlab/shaderlab-parser";
import { formatMessage } from "../src/text/message";

type OracleProperty = {
  name: string;
  displayName: string;
  type: string;
  flags: string[];
  attributes: string[];
  defaultFloat: number;
  defaultInt: number;
  defaultVector: number[];
  range: number[];
  textureDimension?: string;
  textureDefault?: string;
};
type OracleShader = {
  file: string;
  name: string;
  supported: boolean;
  errors: string[];
  properties: OracleProperty[];
  subShaders: Array<{ lod: number; tags: Array<{ key: string; value: string }>; passes: Array<{ name: string; lightMode: string }> }>;
};

const root = process.cwd();
const oracle: { shaders: OracleShader[] } = JSON.parse(fs.readFileSync(path.join(root, "tools/checks/oracle/shaderlab/oracle.json"), "utf8"));
const oracleByName = new Map(oracle.shaders.map((entry) => [entry.name, entry]));
const parse = (entry: OracleShader) => {
  const file = new SourceFile(entry.file, fs.readFileSync(path.join(root, entry.file), "utf8"));
  return { file, doc: parseShaderLab(file) };
};

// The SubShader tags ShaderLabOracle.cs exports.
const EXPORTED_TAGS = new Set(["RenderPipeline", "RenderType", "Queue", "UniversalMaterialType", "IgnoreProjector", "DisableBatching", "PreviewType", "ShaderModel", "TerrainCompatible", "CanUseSpriteAtlas"]);
// Attributes Unity reports as property flags instead of attributes.
const FLAG_ATTRIBUTES = new Set(["HideInInspector", "PerRendererData", "NoScaleOffset", "Normal", "HDR", "Gamma", "NonModifiableTextureData", "MainTexture", "MainColor"]);
// ShaderLab property types as Unity's ShaderPropertyType: the old `Int` is a float.
const UNITY_TYPE: Record<string, string> = { Float: "Float", Range: "Range", Int: "Float", Integer: "Int", Color: "Color", Vector: "Vector" };
const TEXTURE_DIMENSION: Record<string, string> = { "2D": "Tex2D", "2DArray": "Tex2DArray", "3D": "Tex3D", Cube: "Cube", CubeArray: "CubeArray" };
const float = (value: number) => Math.fround(value);

function propertyMismatches(decl: PropertyDecl, unity: OracleProperty): string[] {
  const out: string[] = [];
  const check = (what: string, ours: unknown, theirs: unknown) => {
    if (JSON.stringify(ours) !== JSON.stringify(theirs)) out.push(`${decl.name} ${what}: ${JSON.stringify(ours)} vs Unity ${JSON.stringify(theirs)}`);
  };
  check("name", decl.name, unity.name);
  check("display name", decl.displayName, unity.displayName);
  const dimension = TEXTURE_DIMENSION[decl.type];
  check("type", dimension ? "Texture" : UNITY_TYPE[decl.type], unity.type);
  check("flags", decl.attributes.filter((a) => FLAG_ATTRIBUTES.has(a.name)).map((a) => a.name).sort(), [...unity.flags].sort());
  check("attributes", decl.attributes.filter((a) => !FLAG_ATTRIBUTES.has(a.name)).map((a) => a.text), unity.attributes);
  const value = decl.default;
  if (dimension) {
    check("dimension", dimension, unity.textureDimension);
    check("default", value?.kind === "texture" ? value.name : null, unity.textureDefault);
  } else if (decl.type === "Integer") {
    check("default", value?.kind === "number" ? value.value : null, unity.defaultInt);
  } else if (decl.type === "Color" || decl.type === "Vector") {
    const values = value?.kind === "vector" ? value.values : [];
    check("default", values.map(float), unity.defaultVector.slice(0, values.length));
  } else {
    check("default", value?.kind === "number" ? float(value.value) : null, unity.defaultFloat);
    if (decl.type === "Range") check("range", decl.range?.map(float), unity.range);
  }
  return out;
}

// Unity lists the SubShaders of the shader's Fallback chain after its own:
// their count, or null when the chain leaves the packages (a built-in shader).
function subShadersWithFallbacks(entry: OracleShader, seen = new Set<string>()): number | null {
  const { doc } = parse(entry);
  const fallback = doc.fallbacks.at(-1);
  if (!fallback || fallback.name === null) return doc.subShaders.length;
  const next = oracleByName.get(fallback.name);
  if (!next || seen.has(next.name)) return null;
  const rest = subShadersWithFallbacks(next, seen.add(entry.name));
  return rest === null ? null : doc.subShaders.length + rest;
}

function shaderMismatches(entry: OracleShader): string[] {
  const { file, doc } = parse(entry);
  const out = doc.errors.map((e) => `parse error at line ${file.lineOf(e.start)}: ${formatMessage(e.message)}`);
  if (doc.name !== entry.name) out.push(`name: ${doc.name} vs Unity ${entry.name}`);
  if (doc.properties.length !== entry.properties.length) out.push(`${doc.properties.length} properties vs Unity ${entry.properties.length}`);
  else doc.properties.forEach((decl, i) => out.push(...propertyMismatches(decl, entry.properties[i])));
  // Unity shows its error shader for a shader whose SubShaders the batch-mode device does not support.
  if (!entry.supported) return out;
  const expected = subShadersWithFallbacks(entry);
  const count = entry.subShaders.length;
  if (expected === null ? count < doc.subShaders.length : count !== expected) {
    return [...out, `${doc.subShaders.length} SubShaders (${expected ?? "?"} with fallbacks) vs Unity ${count}`];
  }
  doc.subShaders.forEach((sub, s) => {
    const unity = entry.subShaders[s];
    if ((sub.lod ?? 0) !== unity.lod) out.push(`SubShader ${s} LOD ${sub.lod} vs Unity ${unity.lod}`);
    // Unity keeps tag values as names that ignore case: the first spelling it saw is the one it gives back.
    const ours = sub.tags.filter((tag) => EXPORTED_TAGS.has(tag.key)).map((tag) => `${tag.key}=${tag.value.toLowerCase()}`).sort();
    const theirs = unity.tags.map((tag) => `${tag.key}=${tag.value.toLowerCase()}`).sort();
    if (JSON.stringify(ours) !== JSON.stringify(theirs)) out.push(`SubShader ${s} tags ${ours} vs Unity ${theirs}`);
    if (sub.passes.length !== unity.passes.length) return out.push(`SubShader ${s}: ${sub.passes.length} passes vs Unity ${unity.passes.length}`);
    sub.passes.forEach((pass, p) => {
      const theirs = unity.passes[p];
      // A UsePass copies the named pass, whose name is the last part of the reference.
      const name = pass.usePass !== null ? pass.usePass.split("/").pop()! : (pass.name ?? `<Unnamed Pass ${p}>`);
      if (name.toLowerCase() !== theirs.name.toLowerCase()) out.push(`pass ${s}.${p} name ${name} vs Unity ${theirs.name}`);
      if (pass.usePass === null && (pass.lightMode ?? "").toLowerCase() !== theirs.lightMode.toLowerCase()) {
        out.push(`pass ${s}.${p} LightMode ${pass.lightMode} vs Unity ${theirs.lightMode}`);
      }
    });
  });
  return out;
}

test("ShaderLab oracle: every package shader and probe parses as Unity reads it", () => {
  const packageShaders = oracle.shaders.filter((s) => s.file.startsWith("Packages/"));
  assert.equal(packageShaders.length, 93);
  const failures = oracle.shaders.flatMap((entry) => {
    assert.deepEqual(entry.errors, [], `${entry.file} has import errors in Unity`);
    return shaderMismatches(entry).map((m) => `${entry.file}: ${m}`);
  });
  assert.deepEqual(failures, []);
  assert.deepEqual(oracle.shaders.filter((entry) => !entry.supported).map((entry) => path.basename(entry.file)), ["ChartRasterizerHardware.shader"]);
});

test("ShaderLab: tokens and the text between them give back every package shader", () => {
  for (const entry of oracle.shaders) {
    const { file, doc } = parse(entry);
    let rebuilt = "";
    let end = 0;
    for (const t of doc.tokens) {
      const trivia = file.text.slice(end, t.start);
      assert.match(trivia, /^(?:\s|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*$/, `${entry.file}: '${trivia}' between tokens`);
      rebuilt += trivia + t.text;
      end = t.end;
    }
    assert.equal(rebuilt, file.text, entry.file);
  }
});
