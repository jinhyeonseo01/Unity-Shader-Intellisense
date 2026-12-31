// The commands as tools of a Model Context Protocol server on the standard
// input and output: a JSON-RPC message on each line. It keeps the project
// open between the calls, and before each reads what changed on disk.
import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import { checked } from "./arguments";
import { COMMANDS, pathIn, type Command, type Input, type Parameter } from "./commands";
import { UsageError, type Session } from "./session";

/** The versions of the protocol whose part used here is the same, the newest first. */
const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const PARSE_ERROR = -32700;

type Id = string | number;
type Request = { id?: Id; method?: string; params?: Record<string, unknown> };
class RpcError extends Error {
  readonly code: number;

  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

const TYPES: Record<Parameter["type"], object> = {
  file: { type: "string" }, files: { type: "array", items: { type: "string" } }, text: { type: "string" }, number: { type: "number" }, flag: { type: "boolean" },
};

function toolOf({ name, summary, details, parameters, writes }: Command): object {
  const project = { type: "string", description: "the folder of the Unity project; else the one around the file or the server's folder" };
  return {
    name, description: `${summary}.${details ? ` ${details}` : ""}`,
    inputSchema: {
      type: "object",
      properties: { ...Object.fromEntries(parameters.map((parameter) => [parameter.name, { ...TYPES[parameter.type], description: parameter.about }])), project },
      required: parameters.filter(({ required }) => required).map((parameter) => parameter.name),
    },
    annotations: { readOnlyHint: !writes, ...(writes && { destructiveHint: false }), openWorldHint: false },
  };
}

export async function serve(session: Session, version: string, input: Readable, output: Writable): Promise<void> {
  const cancelled = new Set<Id>();
  // One project is open at a time: a call waits for the one before.
  let last: Promise<unknown> = Promise.resolve();
  const send = (message: object) => output.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);

  async function call(id: Id, name: unknown, given: Input): Promise<object | null> {
    const command = COMMANDS.find((candidate) => candidate.name === name);
    if (!command) throw new RpcError(INVALID_PARAMS, `Unknown tool: ${String(name)}`);
    if (cancelled.has(id)) return null;
    try {
      const { project, ...rest } = given;
      const wanted = checked(command, rest);
      const opened = await session.indexed(typeof project === "string" ? project : pathIn(command, wanted));
      const { text } = await command.run(opened, wanted);
      return { content: [{ type: "text", text }] };
    } catch (error) {
      // What the model did wrong it can do right in the next call.
      if (error instanceof UsageError) return { content: [{ type: "text", text: error.message }], isError: true };
      throw error;
    }
  }

  async function answer({ id, method, params = {} }: Request): Promise<object | null> {
    switch (method) {
      case "initialize": return {
        protocolVersion: VERSIONS.find((known) => known === params.protocolVersion) ?? VERSIONS[0],
        capabilities: { tools: {} }, serverInfo: { name: "shaderis", title: "Shader IntelliSense for Unity", version },
      };
      case "ping": return {};
      case "tools/list": return { tools: COMMANDS.map(toolOf) };
      case "tools/call": {
        const work = last.then(() => call(id!, params.name, (params.arguments ?? {}) as Input));
        last = work.catch(() => undefined);
        return work;
      }
      default: throw new RpcError(METHOD_NOT_FOUND, `Method not found: ${method}`);
    }
  }

  const answers = new Set<Promise<void>>();
  for await (const line of createInterface({ input })) {
    if (!line.trim()) continue;
    let request: Request;
    try {
      request = JSON.parse(line) as Request;
    } catch {
      send({ id: null, error: { code: PARSE_ERROR, message: "Parse error" } });
      continue;
    }
    const { id, method, params } = request;
    if (method === "notifications/cancelled") cancelled.add(params?.requestId as Id);
    // A notification has no answer, and nothing here is asked of the client.
    if (id === undefined || method === undefined) continue;
    const answered = answer(request).then((result) => {
      if (result && !cancelled.has(id)) send({ id, result });
    }, (error: Error) => {
      send({ id, error: { code: error instanceof RpcError ? error.code : -32603, message: error.message } });
    }).finally(() => {
      cancelled.delete(id);
      answers.delete(answered);
    });
    answers.add(answered);
  }
  await Promise.all(answers);
}
