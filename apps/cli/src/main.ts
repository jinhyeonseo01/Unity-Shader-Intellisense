// The program `shaderis`: a command, a hook or a server, by its first word.
import path from "node:path";
import { text } from "node:stream/consumers";
import manifest from "../plugin/.claude-plugin/plugin.json";
import { EXIT_CODES } from "./answers/answer";
import { commandNamed, help, readArguments } from "./arguments";
import { COMMANDS, pathIn } from "./commands";
import { answerHook, concerns, type HookInput } from "./hook";
import { serve } from "./mcp";
import { Session, UsageError, type SessionOptions } from "./session";

// Bundled next to it (scripts/build.mjs).
const worker = path.join(__dirname, "index-worker.cjs");
const { version } = manifest;
const log = (message: string) => process.stderr.write(`${message}\n`);

/** An edit waits for its hook. The index of a project that has none is then made by the hook that starts the conversation. */
const HOOK_INDEX_MS = 10_000;
const IDLE_MS = 5 * 60_000;
/** The index takes this long only when there is none. */
const SLOW_MS = 3000;

async function within<T>(options: Omit<SessionOptions, "worker">, work: (session: Session) => Promise<T>): Promise<T> {
  const session = new Session({ worker, log, ...options });
  try {
    return await work(session);
  } finally {
    session.close();
  }
}

async function run([name, ...args]: string[]): Promise<number> {
  if (name === "hook") {
    const input = JSON.parse(await text(process.stdin)) as HookInput;
    if (!concerns(input)) return 0;
    const answer = await within({ indexLimitMs: HOOK_INDEX_MS }, (session) => answerHook(session, input));
    if (answer) process.stdout.write(JSON.stringify(answer));
    return 0;
  }
  if (name === "mcp") {
    await within({ idleMs: IDLE_MS }, (session) => serve(session, version, process.stdin, process.stdout));
    return 0;
  }
  if (name === "--version") {
    process.stdout.write(`${version}\n`);
    return 0;
  }
  if (name === undefined || name === "help" || name === "--help" || name === "-h") {
    process.stdout.write(`${help(COMMANDS.find((command) => command.name === args[0]))}\n`);
    return 0;
  }
  const command = commandNamed(name);
  if (args.includes("--help") || args.includes("-h")) {
    process.stdout.write(`${help(command)}\n`);
    return 0;
  }
  const { input, json, project } = readArguments(command, args);
  let told = false;
  const began = performance.now();
  const progress = () => {
    if (told || performance.now() - began < SLOW_MS) return;
    told = true;
    log("Reading the project for the first time. This takes a while once.");
  };
  const { answer, text: short } = await within({ progress }, async (session) => command.run(await session.indexed(project ?? pathIn(command, input)), input));
  process.stdout.write(`${json ? JSON.stringify(answer, null, 2) : short}\n`);
  return EXIT_CODES[answer.status];
}

run(process.argv.slice(2)).then((code) => {
  process.exitCode = code;
}, (error: unknown) => {
  log(error instanceof UsageError ? error.message : String(error instanceof Error ? error.stack : error));
  process.exitCode = 2;
});
