// Reads a command line into the input of a command, and writes the help.
import { parseArgs, type ParseArgsConfig } from "node:util";
import { COMMANDS, type Command, type Input, type Parameter } from "./commands";
import { UsageError } from "./session";

export type Line = { command: Command; input: Input; json: boolean; project: string | undefined };

/** What the program does besides answering questions. */
const OTHERS = [
  { name: "hook", summary: "Answer a hook of Claude Code: reads its JSON from the standard input" },
  { name: "mcp", summary: "Serve the same commands as tools, over the Model Context Protocol on the standard input and output" },
];
const GLOBAL = [
  { flag: "--project <folder>", about: "the Unity project; else the one around the file or the current folder" },
  { flag: "--json", about: "the whole answer as JSON" },
];

const usage = ({ name, type, positional, required }: Parameter): string => {
  const shown = positional ? `<${name}${type === "files" ? "..." : ""}>` : type === "flag" ? `--${name}` : `--${name} <${type}>`;
  return positional && required ? shown : `[${shown}]`;
};
const table = (rows: readonly (readonly [string, string])[]) => {
  const width = Math.max(...rows.map(([left]) => left.length)) + 2;
  return rows.map(([left, right]) => `  ${left.padEnd(width)}${right}`).join("\n");
};

export function help(command?: Command): string {
  const options = `Options\n${table(GLOBAL.map(({ flag, about }) => [flag, about]))}`;
  if (command) {
    const { name, summary, details, parameters } = command;
    return [`shaderis ${[name, ...parameters.map(usage)].join(" ")}`, `${summary}.${details ? ` ${details}` : ""}`,
      ...(parameters.length ? [table(parameters.map((parameter) => [parameter.positional ? parameter.name : `--${parameter.name}`, parameter.about]))] : []), options].join("\n\n");
  }
  return ["shaderis <command>: what the Shader IntelliSense analyzer knows of a Unity project",
    `Commands\n${table([...COMMANDS, ...OTHERS].map(({ name, summary }) => [name, summary]))}`, options,
    "Exit code: 0 nothing wrong, 1 an error or a warning, 2 not all could be checked.\nshaderis <command> --help tells more."].join("\n\n");
}

export const commandNamed = (name: string | undefined): Command => {
  const command = COMMANDS.find((candidate) => candidate.name === name);
  if (!command) throw new UsageError(`${name === undefined ? "no command" : `no command '${name}'`}. There are: ${COMMANDS.map((candidate) => candidate.name).join(", ")}`);
  return command;
};

export function readArguments(command: Command, args: string[]): Line {
  const { parameters, name } = command;
  const named = parameters.filter(({ positional }) => !positional);
  const options: NonNullable<ParseArgsConfig["options"]> = { json: { type: "boolean" }, project: { type: "string" } };
  for (const { name: option, type } of named) options[option] = { type: type === "flag" ? "boolean" : "string" };
  let parsed;
  try {
    parsed = parseArgs({ args, options, allowPositionals: true });
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  const { json, project, ...values } = parsed.values;
  const input: Input = { ...values as Input };
  const left = [...parsed.positionals];
  for (const { name: key, type } of parameters.filter(({ positional }) => positional)) {
    const value = type === "files" ? left.splice(0) : left.shift();
    if (value !== undefined) input[key] = value;
  }
  if (left.length) throw new UsageError(`${name} does not take '${left[0]}'`);
  for (const { name: key, type } of named) if (type === "number" && input[key] !== undefined) input[key] = Number(input[key]);
  return { command, input: checked(command, input), json: json === true, project: project as string | undefined };
}

/** The input of a command line or of a tool call, if it is one of the command. */
export function checked({ name, parameters }: Command, input: Input): Input {
  for (const { name: key, type, required } of parameters) {
    const value = input[key];
    if (value === undefined) {
      if (required) throw new UsageError(`${name} needs ${key}`);
      continue;
    }
    const fits = type === "files" ? Array.isArray(value) && value.every((file) => typeof file === "string")
      : type === "flag" ? typeof value === "boolean" : type === "number" ? typeof value === "number" && value > 0 : typeof value === "string" && value !== "";
    if (!fits) throw new UsageError(`${name}: ${key} is not a ${type}`);
  }
  return input;
}
