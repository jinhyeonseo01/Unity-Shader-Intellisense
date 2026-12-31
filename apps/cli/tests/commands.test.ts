// The command line, the shape of the answers, and that the files of the plugin
// speak of commands that there are.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import type { Finding, ProjectState } from "@clerin/shader-language-server/offline";
import { EXIT_CODES } from "../src/answers/answer";
import { tellProblems } from "../src/answers/problems";
import { TEXT_LIMIT } from "../src/answers/text";
import { commandNamed, help, readArguments } from "../src/arguments";
import { COMMANDS } from "../src/commands";
import { defaultCache, UsageError } from "../src/session";
import { fixtureTree, unityProject } from "../../../libs/language-server/tests/fixture-tree";
import { BAD, GOOD, LIB, smallProject } from "./small-project";
import { testSession } from "./urp-project";

const read = (name: string, ...args: string[]) => readArguments(commandNamed(name), args);
const STATE = { unity: "6000.7.1f1", urp: null } as ProjectState;
const finding = (line: number, more: Partial<Finding> = {}): Finding => ({
  file: "Assets/A.shader", path: "C:/P/Assets/A.shader", line, column: 1, by: "analyzer", severity: "error", code: "X", message: "wrong", related: [], members: [], fixes: [], under: null, ...more,
});
const tell = (findings: Finding[], notChecked: { what: string; why: string }[] = []) =>
  tellProblems(STATE, [{ analyzed: [{ file: "Assets/A.shader", keywords: [] }], findings, notChecked }], { files: ["Assets/A.shader"] });

test("the arguments are read by the table of the commands", () => {
  assert.deepEqual(read("check", "A.shader", "B.shader", "--variants", "--json").input, { files: ["A.shader", "B.shader"], variants: true });
  assert.deepEqual(read("rename", "_A", "_B", "--in", "A.shader", "--project", "P"), { command: commandNamed("rename"), input: { name: "_A", newName: "_B", in: "A.shader" }, json: false, project: "P" });
  assert.deepEqual(read("compile", "A.shader", "--seconds", "5").input, { file: "A.shader", seconds: 5 });
  for (const [name, ...args] of [["nothing"], ["symbol"], ["symbol", "a", "b"], ["check", "--none"], ["compile", "A.shader", "--seconds", "soon"]]) assert.throws(() => read(name, ...args), UsageError);
  for (const { name } of COMMANDS) assert.ok(help().includes(name) && help(commandNamed(name)).startsWith(`shaderis ${name}`));
});

test("an answer tells the same problem once, the worst first, and what was not checked", () => {
  const fix = (title: string, verified: boolean) => ({ title, verified, edits: [{ file: "Assets/A.shader", path: null, line: 1, column: 1, endLine: 1, endColumn: 2, text: "b" }] });
  const { answer, text } = tell([
    finding(9, { severity: "info", message: "slow" }), finding(3), finding(7), finding(3),
    finding(5, { message: "with fixes", fixes: [fix("Write 'a'", false), fix("Write 'b'", true)] }), finding(6, { message: "with guesses", fixes: [fix("Write 'c'", false)] }),
  ]);
  assert.deepEqual(answer.problems.map(({ line, alsoAt, fix: sure, candidates }) => [line, alsoAt.map((place) => place.line), sure?.title, candidates?.map(({ title }) => title)]),
    [[3, [7], undefined, undefined], [5, [], "Write 'b'", undefined], [6, [], undefined, ["Write 'c'"]], [9, [], undefined, undefined]]);
  assert.match(text, /4 errors, 1 note/);
  assert.match(text, /fix: Write 'b'\n[\s\S]*maybe: Write 'c'/);

  const gap = [{ what: "this", why: "that" }];
  assert.deepEqual([tell([]), tell([], gap), tell([finding(1, { severity: "info" })]), tell([finding(1)], gap)].map(({ answer: { status } }) => EXIT_CODES[status]), [0, 2, 0, 1]);
  assert.match(tell([], gap).text, /incomplete, no problems found[\s\S]*Not checked: this \(that\)/);

  // What Unity said at the import comes again when it is asked to compile.
  const unity = (more: Partial<Finding>) => finding(4, { by: "unity", code: "UNITY", ...more });
  assert.equal(tell([unity({ column: 9, message: "bad\nCompiling Pass: Main" }), unity({ message: "bad" }), unity({ message: "worse" })]).answer.problems.length, 2);

  // The text leaves out what does not fit; the answer has all.
  const many = tell(Array.from({ length: 200 }, (_, index) => finding(index + 1, { message: `problem ${index}` })));
  assert.equal(many.answer.problems.length, 200);
  assert.match(many.text, /\d+ more problems \(--json gives all\)/);
  assert.ok(many.text.length < TEXT_LIMIT * 1.5);
});

test("a package that is not on disk matters only to a file that includes it", async (t) => {
  const lock = JSON.stringify({ dependencies: Object.fromEntries(["com.test.shaders", "com.test.tools"].map((name) => [name, { version: "1.0.0", depth: 0, source: "registry", dependencies: {} }])) });
  const root = fixtureTree(t, { ...unityProject(""), "Packages/packages-lock.json": lock, "Assets/Lib.hlsl": LIB, "Assets/Good.shader": GOOD,
    "Assets/Needs.shader": GOOD.replace('#include "Lib.hlsl"', '#include "Lib.hlsl"\n            #include "Packages/com.test.shaders/A.hlsl"') });
  const project = await testSession(t, root).indexed(root);
  const status = await commandNamed("status").run(project, {});
  assert.match(status.text, /Not on disk: com\.test\.shaders, com\.test\.tools/);
  assert.ok(!status.answer.notChecked.some(({ what }) => what.includes("com.test")));
  const gaps = async (file: string) => (await commandNamed("check").run(project, { files: [file] })).answer.notChecked.map(({ what }) => what);
  assert.deepEqual([await gaps("Assets/Good.shader"), await gaps("Assets/Needs.shader")], [[], ["what Assets/Needs.shader includes from com.test.shaders"]]);
});

test("the commands answer about a project, and say what they cannot", async (t) => {
  const root = smallProject(t, { "Bad.shader": BAD });
  const project = await testSession(t, root).indexed(root);
  const run = async (name: string, ...args: string[]) => {
    const { command, input } = read(name, ...args);
    const { answer: { status }, text } = await command.run(project, input);
    return { status, text };
  };
  // Whether its Unity is installed depends on the computer.
  assert.match((await run("status")).text, /Unity 6000\.7\.0f1, URP not installed[\s\S]*Index: ready/);
  assert.equal((await run("symbol", "Scaled")).status, "clean");
  assert.deepEqual([(await run("symbol", "Scaeld")).status, (await run("symbol", "Scaeld")).text.includes("Scaled")], ["problems", true]);
  assert.match((await run("uses", "Scaled")).text, /Lib\.hlsl/);
  assert.match((await run("rename", "Scaled", "Times")).text, /Lib\.hlsl/);
  assert.match((await run("context", "Assets/Bad.shader:15")).text, /Scaeld/);
  assert.equal((await run("variants", "Assets/Bad.shader")).status, "clean");
  assert.equal((await run("check", "--all")).status, "problems");
  assert.equal((await run("check", "Assets/None.shader")).status, "incomplete");
  assert.deepEqual([(await run("check", "--changed")).status, (await run("compile", "Assets/Bad.shader")).status], ["incomplete", "incomplete"]);
  await assert.rejects(run("check"), UsageError);
  await assert.rejects(run("context", "Assets/Bad.shader"), UsageError);
});

test("a template is listed, shown and written, but never over a file", async (t) => {
  const root = smallProject(t, {});
  const project = await testSession(t, root).indexed(root);
  const template = (...args: string[]) => commandNamed("template").run(project, read("template", ...args).input);
  // The project has no URP.
  assert.match((await template()).text, /shader-builtin-diffuse \(\.shader\): .*\[FORWARD, FORWARD_DELTA, SHADOWCASTER\]/);
  assert.doesNotMatch((await template()).text, /shader-urp-lit/);
  assert.match((await template("compute-rwtexture-kernel")).text, /#pragma kernel/);
  const made = await template("compute-rwtexture-kernel", "--to", "Assets/New/Fill.compute");
  assert.deepEqual([made.answer.status, made.text.split("\n")[0], fs.existsSync(path.join(root, "Assets/New/Fill.compute"))], ["clean", "Written: Assets/New/Fill.compute", true]);
  assert.equal((await commandNamed("check").run(project, { files: ["Assets/New/Fill.compute"] })).answer.status, "clean");
  for (const [to, why] of [["Assets/New/Fill.compute", /there already/], ["Assets/New/Fill.shader", /ends in \.compute/], ["Library/Fill.compute", /not in a folder of the project/]] as const) {
    const refused = await template("compute-rwtexture-kernel", "--to", to === "Library/Fill.compute" ? path.join(root, to) : to);
    assert.equal(refused.answer.status, "problems");
    assert.match(refused.text, why);
  }
  await assert.rejects(template("lit"), UsageError);
});

test("the index is kept where the system keeps caches", () => {
  const slashes = (file: string) => file.replaceAll("\\", "/");
  assert.deepEqual([defaultCache({ SHADERIS_CACHE: "/c" }, "linux", "/h"), defaultCache({}, "linux", "/h"), defaultCache({}, "darwin", "/h"), defaultCache({ LOCALAPPDATA: "/l" }, "win32", "/h")].map(slashes),
    ["/c", "/h/.cache/shaderis", "/h/Library/Caches/shaderis", "/l/shaderis"]);
});

test("the plugin names only what there is", () => {
  const plugin = (file: string) => fs.readFileSync(new URL(`../plugin/${file}`, import.meta.url), "utf8");
  const skill = plugin("skills/shaders-for-unity/SKILL.md");
  const names = new Set(COMMANDS.map(({ name }) => name));
  const named = [...skill.matchAll(/`(?:shaderis )?([a-z]+)(?: (?:[^`]*))?`/g)].map(([, name]) => name).filter((name) => name !== "shaderis");
  assert.deepEqual(named.filter((name) => !names.has(name)), []);
  assert.deepEqual([...names].filter((name) => !named.includes(name) && name !== "variants"), [], "a command that the skill does not tell of");
  for (const [, option] of skill.matchAll(/ --([a-z]+)/g)) assert.ok(option === "help" || COMMANDS.some(({ parameters }) => parameters.some(({ name }) => name === option)), option);
  // It is in the context of every conversation about shaders, and holds nothing that a version of URP decides.
  assert.ok(skill.split("\n").length <= 100);
  assert.doesNotMatch(skill, /URP \d|1\d\.\d|6000\.\d/);
  const hooks = JSON.parse(plugin("hooks/hooks.json")).hooks as Record<string, { hooks: { args: string[] }[] }[]>;
  assert.deepEqual(Object.keys(hooks), ["SessionStart", "PostToolUse", "Stop"]);
  for (const entry of Object.values(hooks).flat().flatMap((group) => group.hooks)) assert.deepEqual(entry.args, ["${CLAUDE_PLUGIN_ROOT}/dist/shaderis.cjs", "hook"]);
  assert.deepEqual(JSON.parse(plugin(".mcp.json")).mcpServers.shaderis.args, ["${CLAUDE_PLUGIN_ROOT}/dist/shaderis.cjs", "mcp"]);
});
