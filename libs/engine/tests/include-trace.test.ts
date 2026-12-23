import { test } from "node:test";
import assert from "node:assert/strict";
import { LanguageService } from "../src/language-service/language-service";

const SHADER = "Assets/Main.shader";

test("the includes of a pass tell what it reads, what is there already, what is off and what is missing", async () => {
  const pass = (...lines: string[]) => ["Pass", "{", "HLSLPROGRAM", ...lines, "ENDHLSL", "}"];
  const files: Record<string, string> = {
    [SHADER]: ['Shader "Test/Main"', "{", "SubShader", "{",
      ...pass("#pragma multi_compile _ _FAST", '#include "Lib.hlsl"', '#include "Common.hlsl"', "#ifdef _FAST", '#include "Fast.hlsl"', "#endif", '#include "Gone.hlsl"'),
      ...pass('#include "Other.hlsl"'), "}", "}"].join("\n"),
    "Assets/Lib.hlsl": ["#ifndef LIB", "#define LIB", '#include "Common.hlsl"', "#if defined(NEVER)", '#include "Never.hlsl"', "#endif", "#endif"].join("\n"),
    "Assets/Common.hlsl": "#ifndef COMMON\n#define COMMON\nfloat common;\n#endif",
    "Assets/Fast.hlsl": '#include "Common.hlsl"',
    "Assets/Never.hlsl": "", "Assets/Other.hlsl": "",
  };
  const ls = new LanguageService({
    fetchSource: async (id) => files[id] ?? null, exists: (id) => id in files, declarations: () => null, packageContext: async () => null, ready: async () => undefined,
  });
  ls.setDocument(SHADER, files[SHADER], 1);
  const trace = async (line: number, keywords: string[] = []) => (await ls.includeTrace(SHADER, line, { keywords, host: null }))!;
  const shown = ({ includes }: Awaited<ReturnType<typeof trace>>) => includes.map(({ from, line, literal, target, state, condition }) =>
    [from.slice(7), line, target?.slice(7) ?? `? ${literal}`, state, ...(condition === undefined ? [] : [condition])]);
  const off = await trace(8);
  assert.deepEqual(off.files, [SHADER, "Assets/Lib.hlsl", "Assets/Common.hlsl"]);
  assert.deepEqual(shown(off), [
    ["Main.shader", 9, "Lib.hlsl", "read"],
    ["Lib.hlsl", 3, "Common.hlsl", "read"],
    ["Main.shader", 10, "Common.hlsl", "again"],
    ["Main.shader", 14, "? Gone.hlsl", "read"],
    ["Main.shader", 12, "Fast.hlsl", "skipped", "#ifdef _FAST"],
    // The guard around the file is no condition for what it includes.
    ["Lib.hlsl", 5, "Never.hlsl", "skipped", "#if defined(NEVER)"],
  ]);
  assert.ok(shown(await trace(8, ["_FAST"])).some((row) => row.join() === "Main.shader,12,Fast.hlsl,read"));
  // The other pass has its own.
  assert.deepEqual(shown(await trace(20)).map((row) => row[2]), ["Other.hlsl"]);
});
