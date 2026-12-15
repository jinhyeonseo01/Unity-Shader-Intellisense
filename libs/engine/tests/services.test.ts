import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { SourceFile } from "../../src/analysis-core/text/source-file";
import { createIncludeResolver, PACKAGE_SOURCE_DIRS } from "../../src/analysis-core/preprocess/include-resolver";
import { preprocessUnityPass } from "../../src/analysis-core/unit/unity-pass-unit";
import { UnitServices } from "../../src/analysis-core/services/services";
import { preprocess } from "../../src/analysis-core/preprocess/preprocessor";
import { fileViewFromUnits } from "../../src/analysis-core/services/file-view";
import { packageLineWith as lineWith } from "../../src/lib/package-lines";

const DIRS = PACKAGE_SOURCE_DIRS;
const cache = new Map<string, SourceFile | null>();
const load = (id: string): SourceFile | null => {
  if (cache.has(id)) return cache.get(id)!;
  const root = Object.keys(DIRS).find((a) => id.startsWith(`${a}/`));
  const abs = root ? path.join(process.cwd(), DIRS[root], id.slice(root.length + 1)) : "";
  const file = root && fs.existsSync(abs) ? new SourceFile(id, fs.readFileSync(abs, "utf8")) : null;
  cache.set(id, file);
  return file;
};

const unit = preprocessUnityPass({
  file: load("Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader")!, subShaderIndex: 0, passIndex: 0, platform: "d3d", stage: "fragment", keywords: [],
  resolveInclude: createIncludeResolver({ exists: (id) => load(id) !== null }), loadFile: load,
})!;
const services = UnitServices.analyze(unit.result);

// Offset of the n-th occurrence of `word` on `line` of `fileId`.
const at = (fileId: string, line: number, word: string) => {
  const file = load(fileId)!;
  const col = file.lineText(line).indexOf(word);
  assert.ok(col >= 0, `${word} not on ${fileId}:${line}`);
  return file.lineStartOffset(line) + col + 1;
};
const where = (loc: { fileId: string; start: number }) => `${loc.fileId}:${load(loc.fileId)!.lineOf(loc.start)}`;

test("services: definition at a source position (function, macro-declared texture, macro name)", () => {
  const lit = "Packages/com.unity.render-pipelines.universal/Shaders/LitInput.hlsl";
  const sample = lineWith(lit, "SAMPLE_TEXTURE2D(_BaseMap");
  const declaration = lineWith(lit, "TEXTURE2D(_BaseMap);");
  assert.deepEqual(services.definition(lit, at(lit, sample, "_BaseMap")).map(where), [`${lit}:${declaration}`]);
  assert.deepEqual(services.definition(lit, at(lit, lineWith(lit, "= SampleBaseMap("), "SampleBaseMap")).map(where), [`${lit}:${sample}`]);
  const def = services.definition(lit, at(lit, declaration, "TEXTURE2D")).map(where)[0];
  assert.match(def, /Packages\/com\.unity\.render-pipelines\.core\/ShaderLibrary\/API\/D3D11\.hlsl:\d+/);
});

test("services: references collect declaration and uses across files", () => {
  const lit = "Packages/com.unity.render-pipelines.universal/Shaders/LitInput.hlsl";
  const declaration = lineWith(lit, "TEXTURE2D(_BaseMap);");
  const refs = services.references(lit, at(lit, declaration, "_BaseMap")).map(where);
  assert.ok(refs.includes(`${lit}:${declaration}`));
  assert.ok(refs.includes(`${lit}:${lineWith(lit, "SAMPLE_TEXTURE2D(_BaseMap")}`));
});

test("services: hover shows the resolved overload signature and value types", () => {
  const lighting = "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl";
  const call = lineWith(lighting, "Light mainLight = GetMainLight(inputData, shadowMask, aoFactor,");
  const main = services.hover(lighting, at(lighting, call, "GetMainLight"));
  assert.equal(main?.title, "Light GetMainLight(InputData inputData, half4 shadowMask, AmbientOcclusionFactor aoFactor, bool receiveShadows, bool isSurfaceTypeTransparent)");
  // Every overload in the unit, the hovered one marked; a prototype in
  // RealtimeLights.deprecated.hlsl and its definition are one, named as defined.
  assert.equal(main?.overloads?.length, 7);
  assert.equal(main?.overloads?.[main.overloadIndex!]?.title, main?.title);
  // The types in the title, struct names included, which hover colors as types.
  const typesOf = (h: { title: string; titleTypes: Array<[number, number]> } | null | undefined) => h?.titleTypes.map(([start, length]) => h.title.slice(start, start + length));
  assert.deepEqual(typesOf(main), ["Light", "InputData", "half4", "AmbientOcclusionFactor", "bool", "bool"]);
  assert.deepEqual(typesOf(main?.overloads?.[main.overloadIndex!]), typesOf(main));
  assert.deepEqual(typesOf(services.hover(lighting, at(lighting, call, "mainLight"))), ["Light"]);
  // A banner comment set off by a blank line is not the declaration's doc.
  assert.equal(main?.doc, undefined);
  assert.equal(services.hover(lighting, at(lighting, call, "mainLight"))?.title, "Light mainLight");
});

test("golden: other-variant notice (DistanceAttenuation Quest branch is inactive; condition shown)", () => {
  const file = "Packages/com.unity.render-pipelines.universal/ShaderLibrary/RealtimeLights.hlsl";
  const line = lineWith(file, "DistanceAttenuation(distanceSqr, distanceAndSpotAttenuation.xy, distRsqrt)");
  assert.deepEqual(services.definition(file, at(file, line, "DistanceAttenuation")), []);
  assert.equal(services.unit.result.inactiveRanges.get(file)?.some((r) => line >= r.startLine && line <= r.endLine), true);
  assert.match(services.inactiveCondition(file, line, load(file)!) ?? "", /UNITY_PLATFORM_META_QUEST/);
});

// URP's Input.hlsl defines UNITY_MATRIX_* before it includes UnityInput.hlsl,
// which declares the matrices. Lit's ForwardLit pass expands UNITY_MATRIX_I_VP
// but never UNITY_MATRIX_I_P: that body's name is still linked, to the
// declaration the end of the unit sees, and says so.
test("services: a name in a macro body the unit never expands links to the global it names", () => {
  const input = "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Input.hlsl";
  const decl = "Packages/com.unity.render-pipelines.universal/ShaderLibrary/UnityInput.hlsl";
  const unexpanded = lineWith(input, "#define UNITY_MATRIX_I_P ");
  const declaration = lineWith(decl, "float4x4 unity_MatrixInvP;");
  assert.deepEqual(services.definition(input, at(input, unexpanded, "unity_MatrixInvP")).map(where), [`${decl}:${declaration}`]);
  const hover = services.hover(input, at(input, unexpanded, "unity_MatrixInvP"));
  assert.equal(hover?.title, "float4x4 unity_MatrixInvP");
  assert.equal(hover?.unexpanded, true);
  // An expanded body: the expansion's link, no note.
  assert.equal(services.hover(input, at(input, lineWith(input, "#define UNITY_MATRIX_I_VP "), "unity_MatrixInvVP"))?.unexpanded, undefined);
  assert.ok(services.references(decl, at(decl, declaration, "unity_MatrixInvP")).map(where).includes(`${input}:${unexpanded}`));
});

test("services: unexpanded body names skip members, several declarations, and expanded bodies", () => {
  const text = [
    "#define LATER later_global", // 1: never expanded, declared below: linked
    "#define MEMBER(s) s.later_global", // 2: a member: not linked
    "#define TWICE twice", // 3: two overloads: not linked
    "#define LOCAL shadowed", // 4: expanded where a local shadows it: the expansion's link
    "#define PROTO proto", // 5: a prototype and its definition: one declaration
    "#define NOWHERE missing_name", // 6: no declaration
    "float later_global;",
    "float twice(float a) { return a; }",
    "float twice(int a) { return a; }",
    "float proto(float a);",
    "float proto(float a) { return a; }",
    "float shadowed;",
    "float f() { float shadowed = 1; return LOCAL; }",
  ].join("\n");
  const file = new SourceFile("u.hlsl", text);
  const result = preprocess({ segments: [{ file }], predefined: {}, resolveInclude: () => null, loadFile: () => file });
  const unit = UnitServices.analyze(result);
  const offset = (line: number, word: string) => file.lineStartOffset(line) + file.lineText(line).lastIndexOf(word) + 1;
  const definitionLine = (line: number, word: string) => unit.definition("u.hlsl", offset(line, word)).map((l) => file.lineOf(l.start));
  assert.deepEqual(definitionLine(1, "later_global"), [7]);
  assert.equal(unit.hover("u.hlsl", offset(1, "later_global"))?.unexpanded, true);
  assert.deepEqual(definitionLine(2, "later_global"), []);
  assert.deepEqual(definitionLine(3, "twice"), []);
  assert.deepEqual(definitionLine(4, "shadowed"), [13]);
  assert.equal(unit.hover("u.hlsl", offset(4, "shadowed"))?.unexpanded, undefined);
  assert.deepEqual(definitionLine(5, "proto"), [10]);
  assert.deepEqual(definitionLine(6, "missing_name"), []);
  // Colored like a read.
  const tokens = fileViewFromUnits([unit], "u.hlsl").tokens.filter((t) => t.line <= 6 && t.col > 9).map((t) => `${t.line}:${t.type}:${t.modifiers}`);
  assert.deepEqual(tokens, ["1:variable:0", "4:variable:0", "5:function:0"]);
});
