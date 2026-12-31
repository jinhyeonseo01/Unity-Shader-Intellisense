// The one door for programs that ask about a project without an editor: a
// command, a hook, a server for AI tools. They ask questions of a project and
// get plain data, and never touch the analyses behind it.
import path from "node:path";
import { isShaderFile } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { isProgram } from "@clerin/shader-engine/unit/file-kind";
import { isSourceFile } from "../project/project-files";
import { URP_PACKAGE } from "../project/rendering-settings";
import { BRIDGE_PACKAGE } from "../project/unity-bridge";
import { packageOf, packagesNotOnDisk } from "../project/unity-packages";
import { findUnityProjects } from "../project/unity-project";
import { isShaderHeader } from "../protocol";
import { checkFile, isCheckedFile, programsWith } from "./checks";
import { checkCombinations, compileFile, countVariants } from "./combinations";
import { lineContext } from "./line-context";
import { describeSymbol, findUses, planRename } from "./names";
import { OpenedProject, type OpenOptions } from "./opened-project";
import { createFromTemplate, templateFiles, templateKinds } from "./templates";
import type { CompileAnswer, ContextAnswer, CreatedFiles, FileCheck, ProjectState, RenameAnswer, SymbolAnswer, TemplateKind, UsesAnswer, VariantsAnswer } from "./types";

export type * from "./types";
export type { OpenOptions };
export { BRIDGE_PACKAGE, isCheckedFile, isProgram, isShaderFile, isShaderHeader, isSourceFile, templateFiles, templateKinds };

/** The Unity project a file or folder is in, or else those in the folder. */
export const projectsAt = (at: string): string[] => findUnityProjects([path.resolve(at)]);

/** Null as an answer: the file is not one of the project's, or, for a question about names, there is no index. */
export class OfflineProject {
  private readonly opened: OpenedProject;

  private constructor(opened: OpenedProject) {
    this.opened = opened;
  }

  /** `root`: as `projectsAt` tells it. Nothing is read of the project's shaders yet. */
  static async open(root: string, options: OpenOptions): Promise<OfflineProject> {
    return new OfflineProject(await OpenedProject.open(root, options));
  }

  get root(): string {
    return this.opened.project.root;
  }

  state(): ProjectState {
    const { project, index, unity } = this.opened;
    return {
      root: project.root, unity: project.editorVersion, urp: packageOf(project, URP_PACKAGE)?.version ?? null, editor: project.editorPath,
      platform: project.rendering.platform.id, missingPackages: packagesNotOnDisk(project),
      index, bridge: unity.state(project.root),
    };
  }

  /** Has the index ready, which most answers need. False: it is not after `limitMs`, and goes on being built. */
  indexed(limitMs?: number): Promise<boolean> {
    return this.opened.indexed(limitMs);
  }

  /** Reads what changed on disk since the last call, for a program that stays. False: the project has to be opened again. */
  refresh(): Promise<boolean> {
    return this.opened.refresh();
  }

  /** A path on disk as an id of the project (`Assets/…`, `Packages/…`); an id stays what it is. */
  fileId(file: string): string | null {
    const id = this.opened.fileIdOf(this.opened.locate(file));
    return id !== null && this.opened.text(id) !== null ? id : this.opened.fileIdOf(path.resolve(file));
  }

  /** The shader files that the project's user can change. */
  async ownFiles(): Promise<string[]> {
    return (await this.opened.files.sourceFileIds(() => true)).filter((id) => !this.opened.files.readOnly(id));
  }

  /** The project's own programs that include one of the headers. */
  programsWith(headers: readonly string[]): Promise<string[]> {
    return programsWith(this.opened, headers);
  }

  check(fileId: string, options?: { fixes?: boolean }): Promise<FileCheck | null> {
    return checkFile(this.opened, fileId, options);
  }

  checkCombinations(fileId: string): Promise<FileCheck> {
    return checkCombinations(this.opened, fileId);
  }

  compile(fileId: string, limitMs: number): Promise<CompileAnswer> {
    return compileFile(this.opened, fileId, limitMs);
  }

  variants(fileId: string): Promise<VariantsAnswer | null> {
    return countVariants(this.opened, fileId);
  }

  context(fileId: string, line: number): Promise<ContextAnswer | null> {
    return lineContext(this.opened, fileId, line);
  }

  symbol(name: string): Promise<SymbolAnswer | null> {
    return describeSymbol(this.opened, name);
  }

  /** The one question that writes: new files, never over others. */
  create(kind: TemplateKind, file: string): CreatedFiles {
    return createFromTemplate(this.opened, kind, file);
  }

  uses(name: string, within: string | null = null): Promise<UsesAnswer | null> {
    return findUses(this.opened, name, within);
  }

  rename(name: string, newName: string, within: string | null = null): Promise<RenameAnswer | null> {
    return planRename(this.opened, name, newName, within);
  }

  dispose(): void {
    this.opened.dispose();
  }
}
