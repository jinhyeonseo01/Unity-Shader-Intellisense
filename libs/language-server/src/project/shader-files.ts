// The shader files of a project as the sidebar lists them: the files the index
// reads, by the folder Unity takes them from. It reads the folders itself, so
// that the list is there while the index is built and when it is off.
import path from "node:path";
import { BUILTIN_INCLUDE_ROOT } from "@clerin/shader-engine/preprocess/include-resolver";
import type { ShaderFileList, ShaderFileRoot, UnityPackage, UnityProject } from "../protocol";
import { isRecord, readJson } from "./files";
import { isSourceFile, ProjectFiles } from "./project-files";

/** Null for a folder outside a project: any repository can be one, so none is read as a whole. */
export async function shaderFiles(project: UnityProject, platform: NodeJS.Platform): Promise<ShaderFileList> {
  const { root: projectRoot, standalone, packages } = project;
  if (standalone) return { projectRoot, roots: null };
  const files = new ProjectFiles(project, platform);
  const unreadable: string[] = [];
  const found = await files.sourceFileIds(() => true, true, isSourceFile, unreadable);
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

function packagePlace(projectRoot: string, { readOnly }: UnityPackage, folder: string): Pick<ShaderFileRoot, "kind" | "version" | "elsewhere"> {
  const kind = readOnly ? "packageCache" : "packages";
  const usual = path.join(projectRoot, ...(readOnly ? ["Library", "PackageCache"] : ["Packages"]));
  const manifest = readJson(path.join(folder, "package.json"));
  return {
    kind,
    // The lock has a path or a URL in place of the version of some packages.
    version: isRecord(manifest) && typeof manifest.version === "string" ? manifest.version : null,
    elsewhere: path.relative(usual, path.dirname(folder)) !== "",
  };
}
