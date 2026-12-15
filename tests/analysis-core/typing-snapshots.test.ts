import { test } from "node:test";
import assert from "node:assert/strict";
import { SourceFile } from "../../src/analysis-core/text/source-file";
import { preprocess } from "../../src/analysis-core/preprocess/preprocessor";
import { UnitServices } from "../../src/analysis-core/services/services";

// Code being typed is broken at almost every keystroke. Each test types a
// declaration one character at a time between others and checks, at every
// prefix, that the declarations before and after it keep their symbols.

const FILE = "t.hlsl";

function globalsOf(text: string): Set<string> {
  const file = new SourceFile(FILE, text);
  const result = preprocess({ segments: [{ file }], resolveInclude: () => null, loadFile: (id) => (id === FILE ? file : null) });
  return new Set(UnitServices.analyze(result).unit.bound.globals.keys());
}

const BEFORE = `struct Surface
{
    float3 normal;
    float3 albedo;
};

float Helper(float x)
{
    return x;
}

`;
const AFTER = `

float4 frag(float4 p : SV_Position) : SV_Target
{
    return Helper(1);
}

struct Later
{
    float value;
};
static const float kAfter = 1;
`;
const KEPT = ["Surface", "Helper", "frag", "Later", "kAfter"];

function typeAndCheck(typed: string) {
  for (let k = 0; k <= typed.length; k += 1) {
    const globals = globalsOf(BEFORE + typed.slice(0, k) + AFTER);
    const lost = KEPT.filter((name) => !globals.has(name));
    assert.deepEqual(lost, [], `after typing ${JSON.stringify(typed.slice(0, k))}`);
  }
}

test("typing a function keeps the declarations around it", () => {
  typeAndCheck(`float3 Shade(Surface s, float3 l)
{
    float ndl = saturate(dot(s.normal, l));
    if (ndl > 0)
    {
        return s.albedo * ndl;
    }
    for (int i = 0; i < 2; i++)
        ndl *= 0.5;
    return float3(ndl, ndl, ndl);
}`);
});

test("typing a struct and a buffer keeps the declarations around them", () => {
  typeAndCheck(`struct Light2
{
    float3 color;
    float range;
};

cbuffer Params
{
    float4 _Tint;
};`);
});

test("typing a call statement inside an existing function keeps the rest", () => {
  const body = "    float3 c = lerp(float3(0, 0, 0), float3(1, 1, 1), 0.5);\n";
  const head = `${BEFORE}float4 Shade2()\n{\n`;
  const tail = `    return 1;\n}${AFTER}`;
  for (let k = 0; k <= body.length; k += 1) {
    const globals = globalsOf(head + body.slice(0, k) + tail);
    const lost = [...KEPT, "Shade2"].filter((name) => !globals.has(name));
    assert.deepEqual(lost, [], `after typing ${JSON.stringify(body.slice(0, k))}`);
  }
});
