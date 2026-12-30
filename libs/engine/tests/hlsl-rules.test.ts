// The engine's diagnostics against Unity's two shader compilers, FXC and DXC:
// code that one of them takes has no error, and code that both reject has a
// line. The answers of Unity are in hlsl-rules.unity.json
// (tools/oracle/hlsl-rules-oracle.mjs).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LanguageService } from "../src/language-service/language-service";
import { formatMessage } from "../src/text/message";
import { RULE_CASES, rulePass, ruleShader, ruleTables } from "../../../tools/oracle/hlsl-rules/cases.mjs";

type Verdict = { fxc: string; dxc: string };
const unity: { cases: Record<string, Verdict>; tables: Record<string, string> } = JSON.parse(readFileSync(new URL("./hlsl-rules.unity.json", import.meta.url), "utf8"));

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

const cases = await Promise.all(Object.entries(RULE_CASES).map(async ([name, source]) =>
  ({ name, verdict: unity.cases[name], refused: refusals(await diagnosticsOf(name, ruleShader(name, [rulePass(source)]))) })));

test("code that one of Unity's compilers takes has no error", () => {
  const wrong = cases.map((item) => ({ ...item, refused: item.verdict.fxc || item.verdict.dxc ? item.refused.filter(({ severity }) => severity === "error") : item.refused }))
    .filter(({ verdict, refused }) => !(verdict.fxc && verdict.dxc) && refused.length);
  assert.deepEqual(wrong.map(({ name, refused }) => `${name}: ${said(refused)}`), []);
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
  assert.deepEqual(missed.filter((name) => !/^(?:out|word) /.test(name)), []);
});
