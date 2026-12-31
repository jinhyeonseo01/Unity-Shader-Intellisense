// What `check` says to each mistake of mistakes/cases.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Problem } from "../src/answers/problems";
import { checkFiles } from "../src/checking";
import { MISTAKES } from "./mistakes/cases.mjs";
import { testSession, urpProject } from "./urp-project";

type Said = [severity: string, code: string, at: string, ...fix: string[]];
type Mistake = { text: string; says: Said[]; variants?: Said[] };

const cases = Object.entries(MISTAKES as unknown as Record<string, Mistake>);

test("a check says to each mistake what is expected, and nothing to a correct file", async (t) => {
  const root = urpProject(t, Object.fromEntries(cases.map(([name, { text }]) => [`Assets/${name}`, text])));
  const project = await testSession(t, root).indexed(root);
  assert.equal(project.state().index.state, "ready");
  for (const [name, { text, says, variants }] of cases) {
    await t.test(name, async () => {
      const { answer: { problems, status } } = await checkFiles(project, { files: [`Assets/${name}`], variants: variants !== undefined });
      const lines = text.split("\n");
      // The members of a set are told in no order that matters.
      const told = problems.map(({ severity, code, line, column, message }: Problem) => `${severity} ${code} ${lines[line - 1].slice(column - 1)} | ${message}`);
      const expected = [...says, ...variants ?? []];
      assert.equal(problems.length, expected.length, told.join("\n"));
      for (const [severity, code, at, ...fix] of expected) {
        const found = problems.find((problem) => problem.severity === severity && problem.code === code && lines[problem.line - 1].includes(at));
        assert.ok(found, `${severity} ${code} at ${at}: ${told.join("\n")}`);
        assert.equal(found.when !== undefined, !says.some((said) => said[1] === code && said[2] === at), "with other keywords");
        const texts = (fix[0] === "maybe" ? found.candidates ?? [] : found.fix ? [found.fix] : []).map(({ title, edits }) => `${title} insert at line ${edits[0].line}: ${edits[0].text.trim()}`);
        const wanted = fix[0] === "maybe" ? fix.slice(1) : fix;
        assert.equal(texts.length > 0, wanted.length > 0, `${code}: ${texts.join("; ")}`);
        for (const part of wanted) assert.ok(texts.some((shown) => shown.includes(part)), `${part}: ${texts.join("; ")}`);
      }
      assert.equal(status, expected.some(([severity]) => severity !== "info") ? "problems" : "clean");
    });
  }
});
