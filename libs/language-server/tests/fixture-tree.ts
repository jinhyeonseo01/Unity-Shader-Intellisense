// Small Unity projects for the tests, written into a temporary folder that is
// removed when the test ends. Each test lays out only the files its case needs.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { TestContext } from "node:test";
import type { UnityProject } from "../src/protocol";
import { readProjectRendering } from "../src/project/rendering-settings";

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

/**
 * A Unity project at `Project/` of a new tree that also holds `files`, as the
 * server reads it on Windows, whatever the machine (the platform `auto` picks
 * depends on the editor's OS): with these packages, no editor install found
 * and `unityShader.platform` set to `platform`.
 */
export function testProject(t: TestContext, files: Record<string, string>, packages: UnityProject["packages"] = [], platform = "auto"): UnityProject {
  const root = fixtureTree(t, { ...unityProject("Project"), ...files });
  const projectRoot = path.join(root, "Project");
  const editorVersion = "6000.7.0f1";
  const rendering = readProjectRendering(projectRoot, packages, { setting: platform, editorVersion, os: "win32" });
  return { root: projectRoot, editorVersion, editorPath: null, packages, rendering };
}

/** Assets/Main.shader of the tests: one pass that defines SCALE and then includes Lib.hlsl. */
export const MAIN_SHADER = [
  'Shader "Test/Main"',
  "{",
  "    SubShader",
  "    {",
  "        Pass",
  "        {",
  "            HLSLPROGRAM",
  "            #define SCALE 2",
  '            #include "Lib.hlsl"',
  "            float4 frag() : SV_Target { return Scaled(1); }",
  "            ENDHLSL",
  "        }",
  "    }",
  "}",
].join("\n");

/** A package.json as Unity packages have it. */
export function packageJson(name: string, version: string): string {
  return JSON.stringify({ name, version, displayName: name, unity: "6000.0" }, null, 2);
}
