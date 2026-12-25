import assert from "node:assert/strict";
import { test } from "node:test";
import { inCSharpString } from "../src/indexing/csharp-lexer";
import { runIndexJob } from "../src/indexing/index-job";
import { searchIndex } from "../src/indexing/index-search";
import { testProject } from "./fixture-tree";

const guid = "0123456789abcdef0123456789abcdef";
const shader = (name: string, properties: string, body: string) =>
  `Shader "${name}" {\nProperties {\n${properties}\n}\nSubShader { Pass {\nHLSLPROGRAM\n${body}\nENDHLSL\n} }\n}`;
const MAIN = "Assets/Main.shader";
const mainText = shader("Test/Main", '_Rim ("Rim", Float) = 0\n[Toggle(_GLOW)] _Glow ("Glow", Float) = 0\n[Toggle] _Fade ("Fade", Float) = 0',
  "#pragma shader_feature_local _RIM\n#pragma multi_compile_local _ _FADE_ON\n#include \"Shared.hlsl\"");
const SCRIPT = "Assets/Use.cs";
const script = [
  "using UnityEngine;",
  "class C {",
  '  const string Saved = "_RIM";',
  "  void F(Material given) {",
  '    var m = new Material(Shader.Find("Test/Main"));',
  '    m.SetFloat("_Rim", 1); m.EnableKeyword("_RIM"); m.EnableKeyword("_GLOW"); m.EnableKeyword("_FADE_ON");',
  '    var o = new Material(Shader.Find("Test/Other")); o.SetFloat("_Rim", 1); o.EnableKeyword("_RIM");',
  '    given.SetFloat("_Rim", 1); given.EnableKeyword("_RIM");',
  "  }",
  "}",
].join("\n");
const material = `%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n--- !u!21 &2100000\nMaterial:\n  m_Name: M\n  m_Shader: {fileID: 4800000, guid: ${guid}, type: 3}\n` +
  "  m_ValidKeywords:\n  - _GLOW\n  - _RIM\n  m_InvalidKeywords: []\n";
const files = {
  [MAIN]: mainText,
  [`${MAIN}.meta`]: `fileFormatVersion: 2\nguid: ${guid}\n`,
  "Assets/Other.shader": shader("Test/Other", '_Rim ("Another", Float) = 0', "#pragma shader_feature_local _RIM"),
  "Assets/Shared.hlsl": "float _Rim;\n#if defined(_RIM)\nfloat a() { return _Rim; }\n#endif\n// _RIM\n",
  "Assets/M.mat": material,
  "Assets/M.mat.meta": "fileFormatVersion: 2\nguid: 1123456789abcdef0123456789abcdef\n",
  "Packages/embedded/Use.cs": "",
  [SCRIPT]: script,
};

test("a name in a C# string leads to the shaders that declare it, and both lead to every use", async (t) => {
  const project = testProject(t, Object.fromEntries(Object.entries(files).map(([id, text]) => [`Project/${id}`, text])));
  const index = await runIndexJob({ project, platform: process.platform, openDocuments: new Map() }, null, () => true);
  assert.ok(index);
  const ask = async (action: "definition" | "references" | "hover", fileId: string, text: string, part: string) => {
    const before = text.slice(0, text.indexOf(part) + part.search(/_\w+\W*$/) + 1).split("\n");
    const found = await searchIndex(index, project, process.platform, { kind: "nameUses", action, fileId, line: before.length, col: before.at(-1)!.length + 1 }, () => true);
    assert.equal(found.kind, "nameUses");
    return found.kind === "nameUses" ? found : null;
  };
  const place = ({ fileId, line }: { fileId: string; line: number }) => `${fileId.split("/").at(-1)}:${line}`;
  const definition = async (part: string) => (await ask("definition", SCRIPT, script, part))!.declarations?.map(({ at, text }) => [place(at), text]);
  assert.deepEqual(await definition('m.SetFloat("_Rim'), [["Main.shader:3", '_Rim ("Rim", Float) = 0']]);
  assert.deepEqual(await definition('m.EnableKeyword("_RIM'), [["Main.shader:9", "#pragma shader_feature_local _RIM"]]);
  assert.deepEqual(await definition('m.EnableKeyword("_GLOW'), [["Main.shader:4", '[Toggle(_GLOW)] _Glow ("Glow", Float) = 0']]);
  assert.deepEqual((await definition('m.EnableKeyword("_FADE_ON'))?.map(([at]) => at), ["Main.shader:10", "Main.shader:5"]);
  // Any shader's, when the file does not show whose material it is.
  assert.deepEqual((await definition('given.SetFloat("_Rim'))?.map(([at]) => at), ["Main.shader:3", "Other.shader:3"]);
  assert.equal(await definition("const string Saved = \"_RIM"), undefined);

  const uses = async (fileId: string, text: string, part: string) => (await ask("references", fileId, text, part))!.places?.map(place).sort();
  const outside = ["M.mat:9", "Use.cs:3", "Use.cs:6", "Use.cs:8"];
  assert.deepEqual(await uses(SCRIPT, script, 'm.EnableKeyword("_RIM'), [...outside.slice(0, 1), "Main.shader:9", "Shared.hlsl:2", ...outside.slice(1)]);
  assert.deepEqual(await uses(MAIN, mainText, "shader_feature_local _RIM"), [...outside.slice(0, 1), "Main.shader:9", ...outside.slice(1)]);
  assert.deepEqual(await uses(MAIN, mainText, "_Rim"), ["Use.cs:6", "Use.cs:8"]);
  assert.deepEqual(await uses(SCRIPT, script, 'm.SetFloat("_Rim'), ["Main.shader:3", "Shared.hlsl:1", "Shared.hlsl:3", "Use.cs:6", "Use.cs:8"]);
});

test("only the text of a string can name something of a shader", () => {
  assert.deepEqual([4, 15, 17, 19, 20].map((offset) => inCSharpString('material.Get("_Rim");', offset)), [false, true, true, false, false]);
});
