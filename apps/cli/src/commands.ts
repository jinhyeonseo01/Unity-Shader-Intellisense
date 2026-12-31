// Every command once: `--help`, the arguments of the command line and the
// tools for AI are all made of this table.
import { existsSync } from "node:fs";
import path from "node:path";
import { isShaderFile, templateKinds, type OfflineProject } from "@clerin/shader-language-server/offline";
import { notOfProject, type Told } from "./answers/answer";
import { tellContext, tellStatus, tellVariants } from "./answers/facts";
import { tellRename, tellSymbol, tellUses } from "./answers/names";
import { tellProblems } from "./answers/problems";
import { tellCreated, tellKinds, tellTemplate } from "./answers/templates";
import { changedFiles } from "./changed-files";
import { checkFiles } from "./checking";
import { UsageError } from "./session";

type Value = string | number | boolean | string[];
export type Input = Record<string, Value | undefined>;
/** `positional`: given by its place on the command line. `files`: any number of paths; `file`: a path. */
export type Parameter = { name: string; type: "file" | "files" | "text" | "number" | "flag"; about: string; positional?: true; required?: true };
/** `writes`: it can make files. The others only read. */
export type Command = { name: string; summary: string; details?: string; parameters: Parameter[]; writes?: true; run(project: OfflineProject, input: Input): Promise<Told> };

const COMPILE_SECONDS = 60;
const NO_GIT = { what: "the changed files", why: "git does not know the project's folder. Name the files, or use --all" };
const text = (input: Input, name: string) => input[name] as string;
const within = (project: OfflineProject, input: Input): string | null => {
  const file = input.in as string | undefined;
  if (file === undefined) return null;
  const id = project.fileId(file);
  if (!id) throw new UsageError(`${file}: ${notOfProject(file).why}`);
  return id;
};
/** `Assets/A.shader:12`, or with a column after the line. */
function placeIn(at: string): { file: string; line: number } | null {
  const [, file, line] = /^(.+?):(\d+)(?::\d+)?$/.exec(at) ?? [];
  return file === undefined ? null : { file, line: Number(line) };
}
const IN: Parameter = { name: "in", type: "file", about: "the file that declares it, if several do" };
const FILE: Parameter = { name: "file", type: "file", positional: true, required: true, about: "a shader file" };

export const COMMANDS: Command[] = [
  {
    name: "status",
    summary: "Tell which Unity and URP the project has, and whether Unity can be asked",
    parameters: [],
    run: async (project) => tellStatus(project.state()),
  },
  {
    name: "check",
    summary: "Find the errors in shader files, without Unity",
    details: "Reads each file as Unity compiles it, in every pass and kernel, with the project's packages. Errors are what Unity's compilers reject; warnings are nearly always wrong too. "
      + "No problems found does not prove that Unity compiles it: `compile` asks Unity. Also finds shader, property and keyword names in C# files that no shader has.",
    parameters: [
      { name: "files", type: "files", positional: true, about: "shader or C# files" },
      { name: "changed", type: "flag", about: "the files that differ from the last commit, and the shaders that include a changed header" },
      { name: "all", type: "flag", about: "every shader file of the project, the same problem once" },
      { name: "variants", type: "flag", about: "also under other keywords: those of the materials, and those that the #if lines ask for" },
    ],
    async run(project, input) {
      const files = (input.files as string[] | undefined) ?? [];
      if ([files.length > 0, input.changed, input.all].filter(Boolean).length !== 1) throw new UsageError("check takes files, or --changed, or --all");
      const variants = input.variants === true;
      if (input.all) return checkFiles(project, { files: await project.ownFiles(), fixes: false, variants });
      if (!input.changed) return checkFiles(project, { files, variants });
      const changed = await changedFiles(project.root);
      return changed ? checkFiles(project, { files: changed.map(({ file }) => file), affected: true, variants })
        : tellProblems(project.state(), [{ analyzed: [], findings: [], notChecked: [NO_GIT] }], { files: [] });
    },
  },
  {
    name: "compile",
    summary: "Have the open Unity editor compile a shader, and tell what it says",
    details: "The last word on whether it compiles, for the combinations of keywords it lists. Needs the project open in Unity with the Shader IntelliSense bridge package, and Unity must have read the file as it is now.",
    parameters: [FILE, { name: "seconds", type: "number", about: `how long to wait for Unity (${COMPILE_SECONDS})` }],
    async run(project, input) {
      const file = text(input, "file");
      const id = project.fileId(file);
      if (!id) return tellProblems(project.state(), [{ analyzed: [], findings: [], notChecked: [notOfProject(file)] }], { files: [file] });
      const { compiled, findings, notChecked } = await project.compile(id, ((input.seconds as number | undefined) ?? COMPILE_SECONDS) * 1000);
      return tellProblems(project.state(), [{ analyzed: [], findings, notChecked }], { files: [id], compiled });
    },
  },
  {
    name: "symbol",
    summary: "Tell what a shader function, struct, macro or variable of this project is, and what to include for it",
    details: "Reads the packages the project really has, so the signature is that of its URP version. For a name it does not have, tells the similar ones.",
    parameters: [{ name: "name", type: "text", positional: true, required: true, about: "the exact name" }],
    run: async (project, input) => tellSymbol(project.state(), text(input, "name"), await project.symbol(text(input, "name"))),
  },
  {
    name: "template",
    summary: "Start a new shader from one that compiles and has the passes of the pipeline",
    details: "Without a kind, tells the kinds. With one, gives its code, or writes it to a new file.",
    parameters: [{ name: "kind", type: "text", positional: true, about: "one of the kinds, as shader-urp-lit" },
      { name: "to", type: "file", about: "the file to make, as Assets/Snow.shader. One that is there is never written over" }],
    writes: true,
    async run(project, input) {
      const [name, to] = [input.kind, input.to] as (string | undefined)[];
      if (name === undefined && to !== undefined) throw new UsageError("template needs a kind for the file");
      if (name === undefined) return tellKinds(project.state());
      const kind = templateKinds().find(({ id }) => id === name);
      if (!kind) throw new UsageError(`There is no kind '${name}'. They are: ${templateKinds().map(({ id }) => id).join(", ")}`);
      return to === undefined ? tellTemplate(project.state(), kind) : tellCreated(project.state(), kind, project.create(kind, to));
    },
  },
  {
    name: "context",
    summary: "Tell what a line of a shader file is compiled as",
    details: "The pass, the keywords that are on and why, those the line needs, and the function around it after the preprocessor, with its macros written out.",
    parameters: [{ name: "at", type: "text", positional: true, required: true, about: "a file and a line, as Assets/A.shader:12" }],
    async run(project, input) {
      const place = placeIn(text(input, "at"));
      if (!place) throw new UsageError("context takes a file and a line, as Assets/A.shader:12");
      const { file, line } = place;
      const id = project.fileId(file);
      return tellContext(project.state(), id ?? file, line, id ? await project.context(id, line) : null);
    },
  },
  {
    name: "uses",
    summary: "Find where a name is used: in shaders, C# strings and materials",
    details: "For a function, struct, macro, variable, material property or keyword. Follows includes and scopes, so another thing with the same name is left out.",
    parameters: [{ name: "name", type: "text", positional: true, required: true, about: "the exact name" }, IN],
    run: async (project, input) => tellUses(project.state(), text(input, "name"), await project.uses(text(input, "name"), within(project, input))),
  },
  {
    name: "rename",
    summary: "List every place to change for another name, and say if they are not all. Changes nothing",
    parameters: [{ name: "name", type: "text", positional: true, required: true, about: "the name now" },
      { name: "newName", type: "text", positional: true, required: true, about: "the new name" }, IN],
    run: async (project, input) => tellRename(project.state(), text(input, "name"), text(input, "newName"),
      await project.rename(text(input, "name"), text(input, "newName"), within(project, input))),
  },
  {
    name: "variants",
    summary: "Count the variants of a .shader, and tell which keywords multiply them",
    parameters: [{ ...FILE, about: "a .shader file" }],
    async run(project, input) {
      const file = text(input, "file");
      const id = project.fileId(file);
      if (id && !isShaderFile(id)) throw new UsageError("variants takes a .shader file");
      return tellVariants(project.state(), id ?? file, id ? await project.variants(id) : null);
    },
  },
];

/** The path that says which project a question is about: a file it names, or the current folder. */
export function pathIn({ parameters }: Command, input: Input): string {
  const paths = parameters.flatMap(({ name, type }) => (type === "file" || type === "files" ? input[name] as string | string[] | undefined ?? [] : []));
  if (typeof input.at === "string") paths.push(placeIn(input.at)?.file ?? input.at);
  // An id such as `Assets/A.shader` is a path only in the folder of the project.
  // Of a file that is yet to be made, the folder.
  return paths.flatMap((file) => [file, path.dirname(file)]).find((file) => existsSync(file)) ?? process.cwd();
}
