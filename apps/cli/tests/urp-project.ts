// A Unity project in a temporary folder that has the URP headers of Packages/, as
// Unity puts them on disk. Of the shaders there are only Lit and Unlit, whose
// includes tell which header is the usual one for a name: the index reads every
// shader, and all of them take most of its time.
import { cpSync, readFileSync } from "node:fs";
import path from "node:path";
import type { TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { fixtureTree, unityProject } from "../../../libs/language-server/tests/fixture-tree";
import { Session } from "../src/session";

const packages = fileURLToPath(new URL("../../../Packages/", import.meta.url));
const NAMES = ["com.unity.render-pipelines.core", "com.unity.render-pipelines.universal", "com.unity.render-pipelines.universal-config"];

/** The root of the project. `files`: relative path → text. */
export function urpProject(t: TestContext, files: Record<string, string>): string {
  const locked = Object.fromEntries(NAMES.map((name) => {
    const { version } = JSON.parse(readFileSync(path.join(packages, name, "package.json"), "utf8")) as { version: string };
    return [name, { version, depth: 0, source: "builtin", dependencies: {} }];
  }));
  const root = fixtureTree(t, { ...unityProject(""), "Packages/packages-lock.json": JSON.stringify({ dependencies: locked }), ...files });
  for (const name of NAMES) cpSync(path.join(packages, name), path.join(root, "Library", "PackageCache", `${name}@test`), { recursive: true, filter: (file) => !/\.(shader|compute|raytrace|urtshader)$/.test(file) || /[\\/](Lit|Unlit)\.shader$/.test(file) });
  return root;
}

export function testSession(t: TestContext, root: string): Session {
  const session = new Session({ worker: fileURLToPath(import.meta.resolve("@clerin/shader-language-server/index-worker")), cacheDirectory: path.join(root, "Library", "shaderis") });
  t.after(() => session.close());
  return session;
}
