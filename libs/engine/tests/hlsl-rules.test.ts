// The engine's diagnostics against Unity's two shader compilers, FXC and DXC:
// code that one of them takes has no error, and code that both reject has a
// line. The answers of Unity are in hlsl-rules.unity.json
// (tools/oracle/hlsl-rules-oracle.mjs).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LanguageService } from "../src/language-service/language-service";
import { formatMessage } from "../src/text/message";
import { hasMethod, intrinsicSignatures, methodSignatures } from "../src/types/builtin-signatures";
import { parseNumericTypeName, T } from "../src/types/type";
import { METHOD_OBJECTS, RULE_CASES, rulePass, ruleShader, ruleTables } from "../../../tools/oracle/hlsl-rules/cases.mjs";
import { ruleSweeps } from "../../../tools/oracle/hlsl-rules/sweeps.mjs";

type Verdict = { fxc: string; dxc: string };
type Overloads = { fxc: number[]; dxc: boolean };
const unity: { cases: Record<string, Verdict>; sweeps: Record<string, string>; tables: Record<string, string>; intrinsics: Record<string, Overloads>; methods: Record<string, Overloads> } = JSON.parse(readFileSync(new URL("./hlsl-rules.unity.json", import.meta.url), "utf8"));

const service = new LanguageService({
  fetchSource: async () => null, exists: () => false, declarations: () => null, packageContext: async () => null, ready: async () => undefined,
});
let version = 0;
async function diagnosticsOf(name: string, text: string) {
  const file = `Assets/${name}.shader`;
  service.setDocument(file, text, ++version);
  return (await service.fileView(file, { keywords: [], host: null }))!.diagnostics ?? [];
}
type Diagnostics = Awaited<ReturnType<typeof diagnosticsOf>>;

const said = (diagnostics: Diagnostics) => diagnostics.map(({ code, message }) => `${code}: ${formatMessage(message)}`).join("; ");
/** What says that the code does not compile. A name nothing declares is a warning, whose level is a setting. */
const refusals = (diagnostics: Diagnostics) => diagnostics.filter(({ code, severity }) => severity === "error" || code === "HLSL_PARSE" || code === "HLSL_UNRESOLVED");

const cases = await Promise.all(Object.entries(RULE_CASES).map(async ([name, source]) => {
  const all = await diagnosticsOf(name, ruleShader(name, [rulePass(source)]));
  return { name, verdict: unity.cases[name], all, refused: refusals(all) };
}));

test("code that one of Unity's compilers takes has no error", () => {
  const wrong = cases.map((item) => ({ ...item, refused: item.verdict.fxc || item.verdict.dxc ? item.refused.filter(({ severity }) => severity === "error") : item.refused }))
    .filter(({ verdict, refused }) => !(verdict.fxc && verdict.dxc) && refused.length);
  assert.deepEqual(wrong.map(({ name, refused }) => `${name}: ${said(refused)}`), []);
});

/** What both compilers reject and the engine does not see yet: why not. */
const GAPS: Record<string, string> = {
  ambiguous: "which overloads are equally near",
  ambiguousVec: "which overloads are equally near",
  ambiguousScalarToVec: "which overloads are equally near",
  redefineHalf: "which overloads are equally near",
  indexOutParamTrue: "constants that a call passes on",
  registerProfile: "the names that Unity takes for a sampler",
  resourceNames: "the names that Unity takes for a sampler",
  half16: "types that depend on the shader model",
  tbuffer: "what Unity itself has no support for",
  ternaryTextures: "the compiler stops instead of saying what is wrong",
  registerSharedTextures: "what is in one register, where a program uses both",
  registerSharedBuffers: "what is in one register, where a program uses both",
  packOverlap: "what is in one register, where a program uses both",
  packMatrix: "what is in one register, where a program uses both",
  bufferTooLarge: "the most that a program can have",
  tooManyFields: "the most that a program can have",
  numberHuge: "the most that a program can have",
  textureLocalUnset: "which texture a variable stands for",
  textureCompared: "which texture a variable stands for",
  textureField: "which texture a variable stands for",
  mipsAlone: "`mips` with fewer than two indices",
  mipsOneIndex: "`mips` with fewer than two indices",
  evaluateLocal: "which values a fragment can evaluate again",
  evaluateVertex: "which values a fragment can evaluate again",
  evaluateFlat: "which values a fragment can evaluate again",
  noise: "an intrinsic that no target of Unity has",
  templateOnStruct: "a name between the brackets of a type",
  staticReadsStatic: "a static field that is defined again outside its struct",
  geometryAppendOther: "what a stream and a patch take",
  hullIndex: "what a stream and a patch take",
  geometryDdx: "a value that goes through an element of an array",
  baseTexture: "what a struct can build on",
  baseFloat: "what a struct can build on",
  baseSelf: "what a struct can build on",
  interfaceField: "interfaces",
  interfaceNotImplementedUsed: "interfaces",
  interfaceOtherReturn: "interfaces",
  interfaceInherits: "interfaces",
  interfaceMember: "interfaces",
  interfaceStatic: "interfaces",
  interfaceInBuffer: "interfaces",
  enumFloat: "the values of an enum",
  enumFromInt: "the values of an enum",
  enumIncrement: "the values of an enum",
  enumUniformValue: "the values of an enum",
  dxcQuadVector: "a vector where a function takes one condition",
  usingMissing: "a namespace that is not there",
};

test("what only DXC has is known, with the types it gives", () => {
  const known = cases.filter(({ name, verdict }) => /^dxc[A-Z]/.test(name) && !verdict.dxc);
  assert.ok(known.length > 10);
  assert.deepEqual(known.filter(({ all }) => all.length).map(({ name, all }) => `${name}: ${said(all)}`), []);
});

test("code that both compilers reject has a line, but for the known gaps", () => {
  const missed = cases.filter(({ verdict, refused }) => verdict.fxc && verdict.dxc && !refused.length).map(({ name }) => name);
  assert.deepEqual(missed.sort(), Object.keys(GAPS).sort());
});

const sweeps = await Promise.all(Object.entries(ruleSweeps()).map(async ([name, source], i) =>
  ({ name, rejected: unity.sweeps[name] === "FD", refused: refusals(await diagnosticsOf(`Sweep${i}`, ruleShader("Sweep", [rulePass(source)]))) })));

test("each type in each place that one of Unity's compilers takes has no error", () => {
  const wrong = sweeps.filter(({ rejected, refused }) => !rejected && refused.length);
  assert.deepEqual(wrong.map(({ name, refused }) => `${name}: ${said(refused)}`), []);
});

/** As above, by the start of the name. */
const SWEEP_GAPS: Record<string, string> = {
  "semantic SV_Coverage fragmentIn ": "one compiler takes every type where nothing reads the value",
  "semantic SV_InnerCoverage fragmentIn ": "one compiler takes every type where nothing reads the value",
  "semantic sv_position vertexIn ": "names that Unity compares by their case",
  "register RaytracingAccelerationStructure ": "a register that is none",
  "element ConstantBuffer Texture2D": "a constant buffer of a texture",
};

test("each type in each place that both compilers reject has a line, but for the known gaps", () => {
  const missed = sweeps.filter(({ name, rejected, refused }) => rejected && !refused.length && !Object.keys(SWEEP_GAPS).some((start) => name.startsWith(start)));
  assert.deepEqual(missed.map(({ name }) => name), []);
});

// The tables, a function each: one shader holds them all, a line for each entry.
const entries = Object.entries(ruleTables());
const lines = entries.map(([, [declarations]], i) => declarations.replace(/^struct One .*?(?=void f\()/, "").replace("void f(", `void f${i}(`).replace("void g(", `void g${i}(`).replace(" g(v)", ` g${i}(v)`));
const shader = ruleShader("Tables", [rulePass([`struct One { float a; }; struct Three { float a; float2 b; };\n${lines.join("\n")}`, "return 1;"])]);
const firstLine = shader.split("\n").indexOf(lines[0]) + 1;
const byEntry = new Map<number, Diagnostics>();
for (const diagnostic of await diagnosticsOf("Tables", shader)) byEntry.set(diagnostic.line - firstLine, [...byEntry.get(diagnostic.line - firstLine) ?? [], diagnostic]);

test("what one of Unity's compilers converts and computes has no error", () => {
  const wrong = entries.flatMap(([name], i) => (unity.tables[name] !== "FD" && refusals(byEntry.get(i) ?? []).length ? [`${name}: ${said(refusals(byEntry.get(i)!))}`] : []));
  assert.deepEqual(wrong, []);
});

test("what both compilers refuse to convert or compute has a line", () => {
  const missed = entries.flatMap(([name], i) => (unity.tables[name] === "FD" && !refusals(byEntry.get(i) ?? []).length ? [name] : []));
  assert.deepEqual(missed, []);
});

const arities = (signatures: ReadonlyArray<{ params: string[] }>) =>
  [...new Set(signatures.map(({ params }) => params.length))].sort((a, b) => a - b);

test("intrinsics and methods take as many arguments as Unity's compilers say", () => {
  // FXC does not have some; DXC does not say how many the others take.
  const intrinsics = Object.entries(unity.intrinsics).filter(([, { fxc }]) => fxc.length).map(([name, { fxc }]) => [name, fxc]);
  assert.deepEqual(intrinsics.map(([name]) => [name, arities(intrinsicSignatures(name as string))]), intrinsics);
  const methods = Object.entries(unity.methods).map(([name, { fxc }]) => [name, fxc]);
  const objects = new Map(METHOD_OBJECTS.map((name: string) => {
    const [, object, element] = /^(\w+)(?:<(\w+)>)?$/.exec(name)!;
    return [name, T.object(object, element ? [parseNumericTypeName(element)!] : [])] as const;
  }));
  assert.deepEqual(methods.map(([name]) => {
    const [object, method] = (name as string).split(" ");
    return [name, arities(methodSignatures(objects.get(object)!, method))];
  }), methods);
  // DXC alone has the methods of later shader models.
  for (const [name, { fxc, dxc }] of Object.entries(unity.methods)) {
    const [object, method] = name.split(" ");
    assert.equal(hasMethod(objects.get(object)!, method), fxc.length > 0 || dxc, name);
  }
});
