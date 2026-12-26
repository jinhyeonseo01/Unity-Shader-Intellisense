// The shader files of a project as the sidebar lists them: the sources the
// index reads and the Shader Graphs, by the folder Unity takes them from. It reads the folders itself, so
// that the list is there while the index is built and when it is off.
import path from "node:path";
import { BUILTIN_INCLUDE_ROOT } from "@clerin/shader-engine/preprocess/include-resolver";
import type { ShaderFileList, ShaderFileRoot, UnityPackage, UnityProject } from "../protocol";
import { isSourceFile, ProjectFiles } from "./project-files";
import { isShaderGraph } from "./shader-graph";

/** The shader sources, and the graphs Unity makes a shader of, which it does not below a folder it leaves out. */
export const isListedFile = (uriOrPath: string) => isSourceFile(uriOrPath) || (isShaderGraph(uriOrPath) && !uriOrPath.includes("~/"));

/** Null for a folder outside a project: any repository can be one, so none is read as a whole. */
export async function shaderFiles(project: UnityProject, platform: NodeJS.Platform): Promise<ShaderFileList> {
  const { root: projectRoot, standalone, packages } = project;
  if (standalone) return { projectRoot, roots: null };
  const files = new ProjectFiles(project, platform);
  const unreadable: string[] = [];
  const found = await files.sourceFileIds(() => true, true, isListedFile, unreadable);
  const rootOf = (id: string, where: Pick<ShaderFileRoot, "kind" | "version" | "elsewhere">): ShaderFileRoot[] => {
    const inside = (ids: string[]) => ids.flatMap((file) => file.startsWith(`${id}/`) ? [file.slice(id.length + 1)] : []);
    const root = { id, ...where, path: files.pathOf(id)!, readOnly: files.readOnly(id), files: inside(found), unreadable: unreadable.includes(id) ? [""] : inside(unreadable) };
    return root.files.length || root.unreadable.length ? [root] : [];
  };
  return {
    projectRoot,
    roots: [
      ...rootOf("Assets", { kind: "assets", version: null, elsewhere: false }),
      ...(packages ?? []).flatMap((unityPackage) => unityPackage.path === null ? []
        : rootOf(`Packages/${unityPackage.name}`, packagePlace(projectRoot, unityPackage, unityPackage.path))),
      ...(project.editorPath ? rootOf(BUILTIN_INCLUDE_ROOT, { kind: "builtin", version: null, elsewhere: false }) : []),
    ],
  };
}

function packagePlace(projectRoot: string, { version, readOnly }: UnityPackage, folder: string): Pick<ShaderFileRoot, "kind" | "version" | "elsewhere"> {
  const kind = readOnly ? "packageCache" : "packages";
  const usual = path.join(projectRoot, ...(readOnly ? ["Library", "PackageCache"] : ["Packages"]));
  return {
    kind,
    version,
    elsewhere: path.relative(usual, path.dirname(folder)) !== "",
  };
}
