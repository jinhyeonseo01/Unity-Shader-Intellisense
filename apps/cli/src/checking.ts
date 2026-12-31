// Which files a check is about, and what is asked about each.
import { isProgram, isShaderFile, isShaderHeader, isSourceFile, type CompileAnswer, type FileCheck, type OfflineProject } from "@clerin/shader-language-server/offline";
import { notOfProject, type Told } from "./answers/answer";
import { tellProblems, type ProblemsAnswer } from "./answers/problems";

type CheckInput = {
  /** Paths, or ids of the project. */
  files: readonly string[];
  /** Also the shaders that include one of the headers, where shows what a header breaks. */
  affected?: boolean;
  /** Tries the fixes, one by one. */
  fixes?: boolean;
  /** Also reads the files under other keywords. */
  variants?: boolean;
  /** Also has Unity compile the shaders, if it is connected, for as long as this in all. */
  compileMs?: number;
};

/** A header can be in every shader of a project. */
const MAX_AFFECTED = 20;

const only = (notChecked: FileCheck["notChecked"]): FileCheck => ({ analyzed: [], findings: [], notChecked });

export async function checkFiles(project: OfflineProject, { files, affected = false, fixes = true, variants = false, compileMs }: CheckInput): Promise<Told<ProblemsAnswer>> {
  const found = files.map((file) => ({ file, id: project.fileId(file) }));
  const named = found.flatMap(({ id }) => (id ? [id] : []));
  const checks: FileCheck[] = [only(found.filter(({ id }) => !id).map(({ file }) => notOfProject(file)))];
  const including = affected ? (await project.programsWith(named.filter(isShaderHeader))).filter((id) => !named.includes(id)) : [];
  if (including.length > MAX_AFFECTED) checks.push(only([{ what: `${including.length - MAX_AFFECTED} more shaders that include a changed header`, why: `${MAX_AFFECTED} are checked at most` }]));
  const all = [...new Set([...named, ...including.slice(0, MAX_AFFECTED)])];
  let compiled: CompileAnswer["compiled"] | undefined;
  let compileLeft = compileMs ?? 0;
  for (const file of all) {
    checks.push(await project.check(file, { fixes }) ?? only([notOfProject(file)]));
    if (variants && isSourceFile(file)) checks.push(await project.checkCombinations(file));
    if (compileMs && isShaderFile(file) && project.state().bridge === "connected") {
      if (compileLeft <= 0) {
        checks.push(only([{ what: `Unity's compile of ${file}`, why: "the time for it was used up. `compile` asks for one shader" }]));
        continue;
      }
      const began = performance.now();
      const made = await project.compile(file, compileLeft);
      compileLeft -= performance.now() - began;
      compiled = [...compiled ?? [], ...made.compiled];
      checks.push({ analyzed: [], findings: made.findings, notChecked: made.notChecked });
    }
  }
  const [first] = all;
  const other = !variants && all.length === 1 && isProgram(first) && (await project.variants(first))?.passes.some(({ groups }) => groups.length);
  return tellProblems(project.state(), checks, { files: all.length ? all : files, compiled, next: other ? `check ${first} --variants also reads it under its other keywords` : null });
}
