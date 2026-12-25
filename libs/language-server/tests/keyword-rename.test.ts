import assert from "node:assert/strict";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { TextDocument } from "vscode-languageserver-textdocument";
import type { AnnotatedTextEdit, TextDocumentEdit } from "vscode-languageserver/node";
import { prepareKeyword, renameKeyword } from "../src/features/keyword-rename";
import { IndexWorker } from "../src/indexing/index-worker-client";
import { ProjectAnalyses } from "../src/project/project-analyses";
import type { UnityProject } from "../src/protocol";
import { testProject } from "./fixture-tree";

const worker = fileURLToPath(new URL("../src/indexing/index-worker.ts", import.meta.url));
const signal = new AbortController().signal;
const current = () => true;
const GUID = "0123456789abcdef0123456789abcdef";
const OTHER_GUID = "2123456789abcdef0123456789abcdef";
const meta = (guid: string) => `fileFormatVersion: 2\nguid: ${guid}\n`;
const shader = (name: string, code: string, properties = "", more = "") =>
  `Shader "Test/${name}" {\nProperties {\n${properties}\n}\nSubShader { Pass {\nHLSLPROGRAM\n${code}\nENDHLSL\n} }\n${more}\n}\n`;
const material = (guid: string, id = "2100000") => `--- !u!21 &${id}\nMaterial:\n  m_Name: M\n  m_Shader: {fileID: 4800000, guid: ${guid}, type: 3}\n` +
  "  m_ValidKeywords:\n  - _RIM\n  m_InvalidKeywords:\n  - _RIM_WIDE\n";
const yaml = "%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n";
const MAIN = "Assets/Main.shader";
const files: Record<string, string> = {
  [MAIN]: shader("Main", '#pragma shader_feature_local _RIM\n#include "Shared.hlsl"', '[Toggle(_RIM)] _Rim ("Rim", Float) = 0'),
  [`${MAIN}.meta`]: meta(GUID),
  "Assets/Shared.hlsl": "// _RIM\n#if defined(_RIM)\nfloat a;\n#endif\n",
  "Assets/Joined.shader": shader("Joined", '#define _RIM 1\n#include "Shared.hlsl"'),
  "Assets/Apart.shader": shader("Apart", "#pragma shader_feature_local _RIM"),
  "Assets/Apart.shader.meta": meta(OTHER_GUID),
  "Assets/M.mat": yaml + material(GUID),
  "Assets/M.mat.meta": meta("3123456789abcdef0123456789abcdef"),
  "Assets/Apart.mat": yaml + material(OTHER_GUID),
  "Assets/Apart.mat.meta": meta("4123456789abcdef0123456789abcdef"),
  "Assets/Scene.unity": `${yaml}--- !u!1 &5\nGameObject:\n  m_Name: _RIM\n${material(OTHER_GUID, "7")}${material(GUID, "6")}`,
  "Assets/Warm.shadervariants": [`${yaml}--- !u!200 &20000000`, "ShaderVariantCollection:", "  m_Shaders:",
    ...[OTHER_GUID, GUID].flatMap((guid) => [`  - first: {fileID: 4800000, guid: ${guid}, type: 3}`, "    second:", "      variants:",
      "      - keywords: _GLOW", "          _RIM", "        passType: 13"]), ""].join("\n"),
  "Assets/Use.cs": 'using UnityEngine;\nclass C { void F(Material g) {\nvar m = new Material(Shader.Find("Test/Main")); m.EnableKeyword("_RIM");\n' +
    'g.EnableKeyword("_RIM");\nvar o = new Material(Shader.Find("Test/Apart")); o.EnableKeyword("_RIM");\n} }\n',
};

async function editor(t: TestContext, extra: Record<string, string> = {}, packages: UnityProject["packages"] = [], change: Partial<UnityProject> = {}) {
  const texts = { ...files, ...extra };
  const project = { ...testProject(t, Object.fromEntries(Object.entries(texts).map(([id, text]) => [`Project/${id}`, text])), packages), ...change };
  for (const entry of project.packages ?? []) if (entry.path) entry.path = path.join(project.root, entry.path);
  const analyses = new ProjectAnalyses([project], process.platform, undefined, { runner: new IndexWorker(worker) });
  t.after(() => analyses.dispose());
  assert.equal(await analyses.projectIndex(project.root) !== null, project.indexEnabled !== false);
  const warnings: string[] = [];
  const at = (id: string, part: string) => {
    const uri = pathToFileURL(path.join(project.root, id)).href;
    const document = TextDocument.create(uri, "shaderlab", 1, texts[id]);
    analyses.setDocument(uri, texts[id], 1);
    const position = document.positionAt(texts[id].indexOf(part) + part.search(/_\w+\W*$/) + 1);
    return { uri, position, documents: { all: () => [document], get: (id: string) => (id === uri ? document : undefined) } };
  };
  return {
    warnings,
    prepare: (part: string, id = MAIN) => {
      const { uri, position, documents } = at(id, part);
      return prepareKeyword(analyses, uri, position, documents, true, signal, current);
    },
    async rename(part: string, name: string, id = MAIN, annotations = true) {
      const { uri, position, documents } = at(id, part);
      const edit = await renameKeyword(analyses, uri, position, name, documents, { versioned: true, annotations, warn: (text) => warnings.push(text) }, signal, current);
      if (!edit) return edit;
      const rows = (edit.documentChanges as TextDocumentEdit[]).flatMap(({ textDocument, edits }) => (edits as AnnotatedTextEdit[]).map(({ range, newText, annotationId }) =>
        `${path.basename(fileURLToPath(textDocument.uri))}:${range.start.line + 1} ${newText}${annotationId ? ` ${annotationId}` : ""}`));
      return { rows: rows.sort(), asks: Object.entries(edit.changeAnnotations ?? {}).flatMap(([id, { needsConfirmation }]) => (needsConfirmation ? [id] : [])).sort() };
    },
  };
}
const HEADERS = ["Joined.shader:7 _EDGE", "Main.shader:3 _EDGE", "Main.shader:7 _EDGE", "Shared.hlsl:2 _EDGE"];

test("a keyword is renamed through the shaders that share it, and what is not sure is asked", async (t) => {
  const { rename, prepare, warnings } = await editor(t);
  assert.equal((await prepare("shader_feature_local _RIM"))?.placeholder, "_RIM");
  assert.equal(await prepare("_Rim"), undefined);
  const renamed = await rename("shader_feature_local _RIM", "_EDGE");
  assert.deepEqual(renamed, {
    rows: [...HEADERS.map((row) => `${row} shaders`), "M.mat:8 _EDGE materials", "Scene.unity:19 _EDGE embedded", "Use.cs:3 _EDGE scripts",
      "Use.cs:4 _EDGE otherScripts", "Warm.shadervariants:16 _EDGE variants"].sort(),
    asks: ["embedded", "materials", "otherScripts"],
  });
  // The same keyword, from a header and from a drawer.
  assert.deepEqual(await rename("defined(_RIM", "_EDGE", "Assets/Shared.hlsl"), renamed);
  assert.deepEqual(await rename("[Toggle(_RIM", "_EDGE"), renamed);
  assert.deepEqual(warnings, []);
  // A client without choices gets the sure places, and is told of the others.
  assert.deepEqual((await rename("shader_feature_local _RIM", "_EDGE", MAIN, false))?.rows, [...HEADERS, "Use.cs:3 _EDGE", "Warm.shadervariants:16 _EDGE"].sort());
  assert.match(warnings[0], /M\.mat keeps '_RIM'/);
});

test("a keyword made of a property's name is written into its drawer", async (t) => {
  const { rename } = await editor(t, { [MAIN]: shader("Main", "#pragma shader_feature_local _FADE_ON\n#pragma multi_compile_local _OVERLAY_NONE _OVERLAY_ADD_ALL",
    '[Toggle] _Fade ("Fade", Float) = 0\n[KeywordEnum(None, Add All)] _Overlay ("Overlay", Float) = 0') });
  assert.deepEqual((await rename("shader_feature_local _FADE_ON", "_SOFT"))?.rows, ["Main.shader:3 (_SOFT) shaders", "Main.shader:8 _SOFT shaders"]);
  assert.deepEqual((await rename("_OVERLAY_NONE _OVERLAY_ADD_ALL", "_OVERLAY_PLUS_MORE"))?.rows, ["Main.shader:4 Plus More shaders", "Main.shader:9 _OVERLAY_PLUS_MORE shaders"]);
  for (const name of ["_LAYER_ADD", "_OVERLAY_Add"]) await assert.rejects(rename("_OVERLAY_NONE _OVERLAY_ADD_ALL", name), /has to start with _OVERLAY_/);
  await assert.rejects(rename("_OVERLAY_NONE _OVERLAY_ADD_ALL", "_OVERLAY_NONE"), /already a name/);
});

test("a keyword that reaches a package or Unity keeps its name", async (t) => {
  const packages: UnityProject["packages"] = [{ name: "com.test.lib", version: "1.0.0", source: "registry", path: "Library/Lib", readOnly: true }];
  const library = {
    "Library/Lib/Lib.hlsl": "#ifdef _INNER\nfloat b;\n#endif\n#ifdef _HIDDEN\n#endif\n",
    "Library/Lib/Gui.cs": 'namespace Lib { public class LibGui : UnityEditor.ShaderGUI { const string A = "_NORMALMAP"; } }',
    "Assets/Gui.cs": 'class OwnGui : Lib.LibGui { void F(UnityEngine.Material m) { m.EnableKeyword("_RIM"); } }',
  };
  const code = '#pragma shader_feature_local _RIM\n#pragma shader_feature_local _INNER\n#pragma shader_feature_local _NORMALMAP\n#pragma multi_compile _ _MAIN_LIGHT_SHADOWS\n#include "Packages/com.test.lib/Lib.hlsl"\n#include "Gone.hlsl"';
  const { rename, prepare, warnings } = await editor(t, { ...library, [MAIN]: shader("Main", code, "", 'CustomEditor "OwnGui"') }, packages);
  await assert.rejects(prepare("shader_feature_local _INNER"), /Lib\.hlsl uses '_INNER' too/);
  await assert.rejects(prepare("shader_feature_local _NORMALMAP"), /OwnGui.*comes from a package/);
  await assert.rejects(prepare("multi_compile _ _MAIN_LIGHT_SHADOWS"), /render pipeline turns on/);
  await assert.rejects(rename("shader_feature_local _RIM", "_HIDDEN"), /uses '_HIDDEN' too/);
  const { rows = [] } = await rename("shader_feature_local _RIM", "_EDGE") ?? {};
  // The inspector is this shader's own.
  assert.ok(rows.includes("Gui.cs:1 _EDGE scripts"));
  assert.match(warnings[0], /Main\.shader includes a file that was not found/);
});

test("a rename waits for a whole project", async (t) => {
  const lost: UnityProject["packages"] = [{ name: "com.test.lib", version: "1.0.0", source: "registry", path: null, readOnly: true }];
  await assert.rejects((await editor(t, {}, lost)).prepare("shader_feature_local _RIM"), /Open the project in Unity once/);
  await assert.rejects((await editor(t, {}, [], { indexEnabled: false })).prepare("shader_feature_local _RIM"), /needs the project index/);
});
