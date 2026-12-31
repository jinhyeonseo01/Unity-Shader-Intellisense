// Programs without passes against Unity: compute shaders, which it compiles for
// each kernel, and ray tracing shaders. The macros it defines, which kernel has
// which macro, and the code its compilers reject. The answers of Unity are in
// programs.unity.json (tools/oracle/programs-oracle.mjs).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LanguageService } from "../src/language-service/language-service";
import { SourceFile } from "../src/text/source-file";
import { formatMessage } from "../src/text/message";
import { kernelPragma } from "../src/unit/kernels";
import { kernelPass, preprocessFile } from "../src/unit/file-unit";
import { wholeFilePredefines, type UnityPlatformId, type WholeFileStage } from "../src/unit/unity-pass-unit";
import { COMPUTE_CASES, RAY_CASES } from "../../../tools/oracle/programs/cases.mjs";

type Unity = {
  macros: Record<string, Record<string, string>>;
  kernelLines: Record<string, number | "error" | null>;
  compute: Record<string, { fxc: string; dxc: string }>;
  raytracing: Record<string, string>;
};
const unity: Unity = JSON.parse(readFileSync(new URL("./programs.unity.json", import.meta.url), "utf8"));

const service = new LanguageService({
  fetchSource: async () => null, exists: () => false, declarations: () => null, packageContext: async () => null, ready: async () => undefined,
});
let version = 0;
async function diagnosticsOf(file: string, text: string, kernel?: number) {
  service.setDocument(file, text, ++version);
  return (await service.fileView(file, { keywords: [], host: kernel === undefined ? null : { shader: file, pass: kernelPass(kernel) } }))!.diagnostics ?? [];
}
type Diagnostics = Awaited<ReturnType<typeof diagnosticsOf>>;
const said = (diagnostics: Diagnostics) => diagnostics.map(({ code, message }) => `${code}: ${formatMessage(message)}`).join("; ");
const refusals = (diagnostics: Diagnostics) => diagnostics.filter(({ code, severity }) => severity === "error" || code === "HLSL_UNRESOLVED");

const PLATFORMS: Record<string, UnityPlatformId> = { d3d11: "d3d11", d3d12: "d3d12", vulkan: "vulkan-windows" };

test("a program without passes has the macros that Unity gives it", () => {
  for (const [name, measured] of Object.entries(unity.macros)) {
    const [stage, api, variant] = name.split(" ");
    if (variant !== "default") continue;
    const settings = { colorSpace: "gamma", lightmapEncoding: "high" } as const;
    const defines = wholeFilePredefines({ platform: PLATFORMS[api], stage: stage as WholeFileStage, settings });
    assert.deepEqual(Object.keys(defines).sort(), Object.keys(measured).sort(), name);
  }
});

test("a kernel's pragma gives it the macros that Unity does", () => {
  for (const [line, value] of Object.entries(unity.kernelLines)) {
    if (value === "error") continue;
    const text = line.replace(/\/\/.*|\/\*.*?\*\//g, "").trim();
    const macros = kernelPragma(`kernel K ${text}`)?.macros ?? {};
    // The value can name another macro of the line.
    assert.equal(Number.parseInt(macros[macros.X] ?? macros.X ?? "0", 10), value ?? 0, line);
  }
});

test("each kernel is read with its own macros", async () => {
  const text = `#pragma kernel A WIDE COUNT=4
#pragma kernel B
#pragma kernel C WIDE COUNT=4
RWStructuredBuffer<float> r;
#ifdef WIDE
[numthreads(COUNT, 1, 1)] void A(uint id : SV_GroupIndex) { r[id] = 1; }
[numthreads(COUNT, 1, 1)] void C(uint id : SV_GroupIndex) { r[id] = nothere; }
#else
[numthreads(1, 1, 1)] void B(uint id : SV_GroupIndex) { r[id] = 1; discard; }
#endif
`;
  const file = "Assets/Kernels.compute";
  assert.match(said(await diagnosticsOf(file, text)), /^HLSL_UNRESOLVED: [^;]*nothere[^;]*$/);
  assert.match(said(await diagnosticsOf(file, text, 1)), /^HLSL_STAGE: [^;]*discard[^;]*$/);
  const unit = (kernel: number) => preprocessFile({ file: new SourceFile(file, text), pass: kernelPass(kernel), resolveInclude: () => null, loadFile: () => null }).program;
  assert.deepEqual(unit(0)?.kernels, ["A", "C"]);
  assert.deepEqual(unit(1)?.kernels, ["B"]);
  const at = await service.passAt(file, 1, { keywords: [], host: { shader: file, pass: kernelPass(2) } });
  assert.equal(at?.label, "C");
});

/** What the compilers reject and the engine does not see: why not. */
const GAPS: Record<string, string> = {
  staticKernel: "a kernel that is there but static",
  ddxThread: "an input that is the same for all threads of a group of one",
  otherFunctionIndex: "code that no entry runs, which DXC alone reads",
  sampleIndex: "a value that chooses which element is written",
  sampleShared: "whether anything reads groupshared memory",
  rayQuery: "the shader model a ray query takes",
  rayWrongType: "what a RayDesc and a ray tracing scene are given",
  traceTexture: "what a RayDesc and a ray tracing scene are given",
  payloadResource: "a payload that holds a texture",
  shaderTwice: "a function of two stages",
  shaderNumber: "the compiler stops instead of saying what is wrong",
  groupSharedParameter: "a groupshared parameter, where the function is called",
};

const compute = await Promise.all(Object.entries(COMPUTE_CASES).map(async ([name, text]) => {
  const { fxc, dxc } = unity.compute[name];
  return { name, rejected: Boolean(fxc && dxc), found: refusals(await diagnosticsOf(`Assets/${name}.compute`, text)) };
}));
const rays = await Promise.all(Object.entries(RAY_CASES).map(async ([name, text]) =>
  ({ name, rejected: Boolean(unity.raytracing[name]), found: refusals(await diagnosticsOf(`Assets/${name}.raytrace`, text)) })));

test("code that one of Unity's compilers takes in a program without passes has no error", () => {
  const wrong = [...compute, ...rays].filter(({ rejected, found }) => !rejected && found.some(({ severity }) => severity === "error"));
  assert.deepEqual(wrong.map(({ name, found }) => `${name}: ${said(found)}`), []);
});

test("code that they reject there has a line, but for the known gaps", () => {
  const missed = [...compute, ...rays].filter(({ rejected, found }) => rejected && !found.length).map(({ name }) => name);
  assert.deepEqual(missed.sort(), Object.keys(GAPS).sort());
});
