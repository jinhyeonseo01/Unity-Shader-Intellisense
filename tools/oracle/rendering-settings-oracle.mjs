#!/usr/bin/env node
// Builds the rendering settings oracle: what Unity reads from the quality
// levels, URP Assets, renderers, graphics and Player settings of the language
// server's fixture project libs/language-server/tests/fixtures/urp-settings.
//
//   pnpm oracle:rendering-settings --unity "<path to Unity.exe>"   (or UNITY_EXE)
//
// Runs RenderingSettingsOracle.Run in batch mode on a copy of the fixture,
// since Unity upgrades and rewrites the assets it opens, and writes Unity's
// values to libs/language-server/tests/fixtures/urp-settings.unity.json, which
// the server's tests compare its static reading with. Run it after a Unity
// update and after changing the fixture.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTemporaryProject, unityExecutable } from "../_lib/unity-editor.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const fixture = path.join(repoRoot, "libs", "language-server", "tests", "fixtures", "urp-settings");
const oraclePath = `${fixture}.unity.json`;

const unity = unityExecutable("oracle:rendering-settings");

const project = createTemporaryProject("oracle:rendering-settings", unity);
fs.cpSync(fixture, project.at(), { recursive: true });
project.addEditorScript("tools/oracle/rendering-settings/RenderingSettingsOracle.cs");
project.run("RenderingSettingsOracle.Run", ["-nographics", "-quit"]);

const settings = project.output("rendering-settings");
fs.writeFileSync(oraclePath, `${JSON.stringify(settings, null, 2)}\n`);
project.remove();
console.log(`[oracle:rendering-settings] ${settings.levels.length} quality levels -> ${path.relative(repoRoot, oraclePath)}`);
