import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { MESSAGES, message, type MessageKey } from "@clerin/shader-engine/text/message";
import { documentDiagnostics } from "../src/features/file-view";
import { quickFixes } from "../src/features/quick-fixes";
import { messageText, setLanguage } from "../src/messages";
import { KO } from "../src/messages/ko";
import { ZH_CN } from "../src/messages/zh-cn";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { testProject } from "./fixture-tree";

const holes = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(([hole]) => hole).sort();

test("each language has every text, with the values its English one names", () => {
  for (const [language, table] of Object.entries({ KO, ZH_CN })) {
    assert.deepEqual(Object.keys(table).sort(), Object.keys(MESSAGES).sort(), language);
    for (const key of Object.keys(MESSAGES) as MessageKey[]) assert.deepEqual(holes(table[key]), holes(MESSAGES[key]), `${language} ${key}`);
  }
});

test("the editor's language chooses the texts, and one without a table is English", (t) => {
  t.after(() => setLanguage(undefined));
  const text = (locale: string | undefined) => {
    setLanguage(locale);
    return messageText(message("sl.expected", { expected: message("sl.passName"), found: "'{'" }));
  };
  const english = text(undefined);
  assert.match(text("ko"), /^Pass 이름이\(가\) 필요한데 '\{'/);
  assert.equal(text("ko-KR"), text("ko"));
  assert.match(text("zh-cn"), /Pass 名称/);
  assert.equal(text("zh-Hans"), text("zh-cn"));
  for (const other of ["en", "ja", "zh-tw", "zh-Hant-HK", "pt-br"]) assert.equal(text(other), english, other);
});

test("only the words of a diagnostic and its fixes change with the language", async (t) => {
  t.after(() => setLanguage(undefined));
  const file = "Assets/Main.shader";
  const source = ['Shader "Test/Main" {', "Properties { [Toggle(_GLOW)] _Glow (\"Glow\", Float) = 0 }", "SubShader { Pass {", 'Name "Forward"', "HLSLPROGRAM", "#pragma vertex vert", "#pragma fragment frag",
    "float4 vert() : SV_POSITION { return Vector4(0, 0, 0, 0); }", "float4 frag() : SV_Target { float unused = 1; return missing; }", '#include "Gone.hlsl"', "ENDHLSL", "} } }"].join("\n");
  const project = testProject(t, { [`Project/${file}`]: source });
  const uri = pathToFileURL(path.join(project.root, file)).href;
  const analyses = new ProjectAnalyses([project], process.platform);
  analyses.setDocument(uri, source, 1);
  const context = (await analyses.documentContext(uri))!;
  const view = await context.service.fileView(context.fileId, context.profile);
  const seen = async (locale: string) => {
    setLanguage(locale);
    const diagnostics = documentDiagnostics(context, view, "warning");
    const fixes = await quickFixes(context, uri, 1, diagnostics, () => true);
    return {
      words: [...diagnostics.map((found) => found.message), ...fixes.map(({ title }) => title)],
      rest: [diagnostics.map(({ message: _, relatedInformation = [], ...found }) => [found, relatedInformation.map(({ location }) => location)]), fixes.map(({ edit, kind }) => [edit, kind])],
    };
  };
  const [english, korean, chinese] = [await seen("en"), await seen("ko"), await seen("zh-cn")];
  assert.ok(english.words.length >= 5, english.words.join("\n"));
  for (const other of [korean, chinese]) {
    assert.deepEqual(other.rest, english.rest);
    other.words.forEach((text, index) => assert.notEqual(text, english.words[index]));
  }
});
