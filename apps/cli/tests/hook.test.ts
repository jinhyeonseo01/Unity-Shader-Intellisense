// What the hooks of a conversation say, and when they are silent.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { answerHook, concerns, type HookInput } from "../src/hook";
import { fixtureTree } from "../../../libs/language-server/tests/fixture-tree";
import { BAD, GOOD, LIB, shader, smallProject } from "./small-project";
import { testSession } from "./urp-project";

function conversation(t: TestContext, root: string) {
  const session = testSession(t, root);
  const say = (input: HookInput) => answerHook(session, { session_id: "one", cwd: root, ...input }) as Promise<Record<string, any> | null>;
  return {
    start: () => say({ hook_event_name: "SessionStart" }),
    edit: (file: string) => say({ hook_event_name: "PostToolUse", tool_input: { file_path: path.join(root, file) } }),
    stop: (again = false) => say({ hook_event_name: "Stop", stop_hook_active: again }),
  };
}
const git = (root: string, ...args: string[]) => execFileSync("git", ["-C", root, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "core.autocrlf=false", ...args], { stdio: "pipe" });
function committed(root: string): void {
  fs.writeFileSync(path.join(root, ".gitignore"), "/Library/\n");
  git(root, "init", "-q");
  git(root, "add", ".");
  git(root, "commit", "-q", "-m", "First");
}

test("an edit of a shader is answered only when it has a problem", async (t) => {
  const root = smallProject(t, { "Bad.shader": BAD, "Good.shader": GOOD });
  const { start, edit } = conversation(t, root);
  assert.equal(await start(), null);
  assert.equal(await edit("Assets/Good.shader"), null);
  const { hookSpecificOutput: said } = (await edit("Assets/Bad.shader"))!;
  assert.equal(said.hookEventName, "PostToolUse");
  assert.match(said.additionalContext, /warning 15:24 HLSL_UNRESOLVED.*\n\s+fix: Write 'Scaled'/);
});

test("only what a hook can say something about has it look at a project", () => {
  const edit = (file_path: string) => concerns({ hook_event_name: "PostToolUse", tool_input: { file_path } });
  assert.deepEqual(["A.shader", "A.compute", "A.raytrace", "A.urtshader", "A.hlsl", "A.cs", "A.md"].map(edit), [true, true, true, true, false, false, false]);
  assert.deepEqual([concerns({ hook_event_name: "Stop" }), concerns({ hook_event_name: "PreToolUse" }), concerns({})], [true, false, false]);
});

test("the end of the work checks what changed since the conversation began, at most twice in a row", async (t) => {
  const root = smallProject(t, { "Good.shader": GOOD, "Old.shader": GOOD, "Under.shader": shader("#ifdef _B\nreturn missing;\n#endif\nreturn 0;", "#pragma multi_compile _ _B") });
  committed(root);
  const write = (file: string, text: string, afterMs = 0) => {
    fs.writeFileSync(path.join(root, "Assets", file), text);
    // A write is newer than the one before, however fast the test is.
    const at = new Date(Date.now() + afterMs);
    fs.utimesSync(path.join(root, "Assets", file), at, at);
  };
  // What was changed before is not of this conversation.
  write("Old.shader", BAD, -60_000);
  const { start, stop } = conversation(t, root);
  await start();
  assert.equal(await stop(), null);

  // A header is checked in the shaders that include it.
  write("Lib.hlsl", LIB.replace("Scaled", "Times"), 1000);
  const first = (await stop())!;
  assert.equal(first.decision, "block");
  assert.match(first.reason, /Good\.shader:15/);
  assert.equal(await stop(true), null, "nothing was written since");
  write("Lib.hlsl", LIB.replace("Scaled", "Twice"), 2000);
  assert.equal((await stop(true))!.decision, "block");
  write("Lib.hlsl", LIB.replace("Scaled", "Thrice"), 3000);
  assert.equal(await stop(true), null, "the third time in a row");

  // Good again, but for a shader that is wrong under a keyword only.
  git(root, "checkout", "-q", "--", ".");
  write("Under.shader", `${fs.readFileSync(path.join(root, "Assets", "Under.shader"), "utf8")}\n`, 4000);
  assert.match((await stop())!.reason, /missing[\s\S]*with _B/);
});

test("a folder without a Unity project, or without git, is let be", async (t) => {
  const none = conversation(t, fixtureTree(t, { "readme.md": "" }));
  assert.deepEqual([await none.start(), await none.edit("A.shader"), await none.stop()], [null, null, null]);
  const { start, stop } = conversation(t, smallProject(t, { "Bad.shader": BAD }));
  assert.deepEqual([await start(), await stop()], [null, null]);
});
