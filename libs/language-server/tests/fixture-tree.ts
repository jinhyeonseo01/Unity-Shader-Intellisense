// Small Unity projects for the tests, written into a temporary folder that is
// removed when the test ends. Each test lays out only the files its case needs.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { TestContext } from "node:test";

/** Writes the files (relative path → text) and returns the folder. A path ending in "/" is an empty folder. */
export function fixtureTree(t: TestContext, files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "unity-shader-server-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [relative, text] of Object.entries(files)) {
    if (relative.endsWith("/")) fs.mkdirSync(path.join(root, relative), { recursive: true });
    else writeFile(path.join(root, relative), text);
  }
  return root;
}

/** Writes a file, making its folders; for files whose text names a path of the tree. */
export function writeFile(target: string, text: string): void {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text);
}

/** The files that make `folder` ("" for the tree's root) a Unity project of that editor version. */
export function unityProject(folder: string, editorVersion = "6000.7.0f1"): Record<string, string> {
  const at = (relative: string) => (folder ? `${folder}/${relative}` : relative);
  return {
    [at("ProjectSettings/ProjectVersion.txt")]:
      `m_EditorVersion: ${editorVersion}\nm_EditorVersionWithRevision: ${editorVersion} (ea2b73bb28cf)\n`,
    [at("Packages/manifest.json")]: `{\n  "dependencies": {}\n}\n`,
    [at("Assets/")]: "",
  };
}

/** A package.json as Unity packages have it. */
export function packageJson(name: string, version: string): string {
  return JSON.stringify({ name, version, displayName: name, unity: "6000.0" }, null, 2);
}
