// What a hook of Claude Code is told. A hook answers in JSON whatever the
// exit code of a command would be: Claude Code does not show the AI a hook
// that ends with 1. It says nothing when nothing is wrong.
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { isProgram } from "@clerin/shader-language-server/offline";
import type { Told } from "./answers/answer";
import type { ProblemsAnswer } from "./answers/problems";
import { changedFiles } from "./changed-files";
import { checkFiles } from "./checking";
import { UsageError, type Session } from "./session";

export type HookInput = {
  hook_event_name?: string;
  session_id?: string;
  cwd?: string;
  /** Whether the AI goes on because of a hook, not of its user. */
  stop_hook_active?: boolean;
  tool_input?: { file_path?: string };
};
type HookOutput = object | null;

/** What is kept of a conversation: when it began, and what its last check before the end was about. */
type Kept = { startedMs: number; checked: string; inARow: number };

const COMPILE_MS = 30_000;
/** The same problem is not worth a third try: then the user has to know. */
const MAX_IN_A_ROW = 2;
const KEPT_MS = 14 * 24 * 3600 * 1000;

class Conversation {
  private readonly file: string;

  constructor(folder: string, id: string) {
    this.file = path.join(folder, `${createHash("sha256").update(id).digest("hex").slice(0, 32)}.json`);
  }

  async read(): Promise<Kept | null> {
    try {
      return JSON.parse(await readFile(this.file, "utf8")) as Kept;
    } catch {
      return null;
    }
  }

  async write(kept: Kept): Promise<void> {
    await mkdir(path.dirname(this.file), { recursive: true });
    await writeFile(this.file, JSON.stringify(kept));
  }
}

async function forgetOld(folder: string): Promise<void> {
  for (const name of await readdir(folder).catch(() => [])) {
    const file = path.join(folder, name);
    if (((await stat(file).catch(() => null))?.mtimeMs ?? Infinity) < Date.now() - KEPT_MS) await rm(file, { force: true });
  }
}

const wrong = (told: Told<ProblemsAnswer> | null): told is Told<ProblemsAnswer> => told?.answer.status === "problems";

/** Has the index made while nobody waits for it. */
async function started(session: Session, conversation: Conversation, folder: string, cwd: string): Promise<HookOutput> {
  await forgetOld(folder);
  // A conversation that is taken up again has begun before.
  if (!await conversation.read()) await conversation.write({ startedMs: Date.now(), checked: "", inARow: 0 });
  await (await session.project(cwd)).indexed();
  return null;
}

/** Headers wait for the end: checked with every shader they are in they would hold up each edit, and names can be missing in the middle of a change. */
async function edited(session: Session, file: string): Promise<HookOutput> {
  const told = await checkFiles(await session.indexed(file), { files: [file] });
  return wrong(told) ? { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: `shaderis check after this edit:\n${told.text}` } } : null;
}

async function ending(session: Session, conversation: Conversation, cwd: string, again: boolean): Promise<HookOutput> {
  const kept = await conversation.read() ?? { startedMs: 0, checked: "", inARow: 0 };
  const project = await session.project(cwd);
  const changed = (await changedFiles(project.root) ?? []).filter(({ writtenMs }) => writtenMs >= kept.startedMs);
  const checked = JSON.stringify(changed.map(({ file, writtenMs }) => [file, writtenMs]));
  const inARow = again ? kept.inARow : 0;
  if (!changed.length || checked === kept.checked || inARow >= MAX_IN_A_ROW) return null;
  await session.indexed(cwd);
  const told = await checkFiles(project, { files: changed.map(({ file }) => file), affected: true, variants: true, compileMs: COMPILE_MS });
  await conversation.write({ ...kept, checked, inARow: wrong(told) ? inARow + 1 : 0 });
  return wrong(told) ? { decision: "block",
    reason: `shaderis check --changed --variants, before you finish:\n${told.text}\nFix what your changes brought in. If a problem is not yours or stays after a fix, leave it and tell the user.` } : null;
}

/** Whether the hook has anything to do, which can be told without reading a project. */
export const concerns = ({ hook_event_name: event, tool_input }: HookInput): boolean =>
  event === "SessionStart" || event === "Stop" || (event === "PostToolUse" && isProgram(tool_input?.file_path ?? ""));

export async function answerHook(session: Session, input: HookInput): Promise<HookOutput> {
  const { hook_event_name: event, session_id = "", cwd = process.cwd(), stop_hook_active = false, tool_input } = input;
  const folder = path.join(session.cacheDirectory, "conversations");
  const conversation = new Conversation(folder, session_id);
  try {
    if (event === "SessionStart") return await started(session, conversation, folder, cwd);
    if (event === "Stop") return await ending(session, conversation, cwd, stop_hook_active);
    return await edited(session, path.resolve(cwd, tool_input!.file_path!));
  } catch (error) {
    // Most conversations are about no Unity project.
    if (error instanceof UsageError) return null;
    throw error;
  }
}
