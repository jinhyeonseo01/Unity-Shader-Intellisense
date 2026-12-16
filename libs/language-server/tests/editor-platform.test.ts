import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { projectPlatform } from "../src/project/editor-platform";
import { ProjectAnalyses } from "../src/project/project-analyses";
import { parseUnityYaml } from "../src/project/unity-yaml";
import { testProject } from "./fixture-tree";

// ProjectSettings.asset with these graphics API lists, as Unity writes them:
// the APIs as 32-bit little-endian hex, which newer editors end with "i".
const playerSettings = (lists: [target: string, apis: string, automatic: 0 | 1][]) => [
  "%YAML 1.1", "%TAG !u! tag:unity3d.com,2011:", "--- !u!129 &1", "PlayerSettings:", "  m_ObjectHideFlags: 0",
  "  m_BuildTargetGraphicsAPIs:",
  ...lists.flatMap(([target, apis, automatic]) => [
    `  - m_BuildTarget: ${target}`, `    m_APIs: ${apis}`, "    m_UGKFlags: 0000000000000000i", `    m_Automatic: ${automatic}`,
  ]),
  "  m_BuildTargetVRSettings: []", "",
].join("\n");
const read = (lists: Parameters<typeof playerSettings>[0]) => () => parseUnityYaml(playerSettings(lists))?.[0]?.fields;
const noFile = () => undefined;

test("the setting names the platform, without reading Player settings", () => {
  const unread = () => assert.fail("Player settings were read");
  assert.deepEqual(projectPlatform("metal-ios", "6000.7.0f1", "win32", unread), { id: "metal-ios", source: "setting" });
  assert.deepEqual(projectPlatform("not-a-platform", "6000.7.0f1", "win32", noFile), { id: "d3d12", source: "editor-default" });
});

test("with Auto Graphics API off, the editor draws with the first API of its OS's list that it can", () => {
  const listed = (os: NodeJS.Platform, lists: Parameters<typeof playerSettings>[0]) => projectPlatform("auto", "6000.7.0f1", os, read(lists));
  assert.deepEqual(listed("win32", [["WindowsStandaloneSupport", "0200000012000000", 0]]), { id: "d3d11", source: "player-settings" });
  assert.deepEqual(listed("win32", [["WindowsStandaloneSupport", "1200000002000000i", 0]]).id, "d3d12");
  assert.deepEqual(listed("win32", [["WindowsStandaloneSupport", "1500000002000000", 0]]).id, "vulkan-windows");
  // An API the Windows editor cannot draw with is passed over.
  assert.deepEqual(listed("win32", [["WindowsStandaloneSupport", "1000000002000000", 0]]).id, "d3d11");
  assert.deepEqual(listed("darwin", [["MacStandaloneSupport", "10000000", 0]]), { id: "metal-macos", source: "player-settings" });
  assert.deepEqual(listed("linux", [["LinuxStandaloneSupport", "1500000011000000", 0]]).id, "vulkan-linux");
  // Only the list of the editor's own OS counts, not the build target's.
  assert.deepEqual(listed("win32", [["AndroidPlayer", "0b000000", 0], ["LinuxStandaloneSupport", "15000000", 0]]), { id: "d3d12", source: "editor-default" });
});

test("with Auto Graphics API on, or no list, the editor picks by its version and OS", () => {
  const auto = [["WindowsStandaloneSupport", "0200000012000000", 1]] satisfies Parameters<typeof playerSettings>[0];
  assert.deepEqual(projectPlatform("auto", "6000.7.0f1", "win32", read(auto)), { id: "d3d12", source: "editor-default" });
  assert.equal(projectPlatform("auto", "6000.1.0f1", "win32", noFile).id, "d3d12");
  assert.equal(projectPlatform("auto", "6000.0.64f1", "win32", noFile).id, "d3d11");
  assert.equal(projectPlatform("auto", "2022.3.62f1", "win32", noFile).id, "d3d11");
  assert.equal(projectPlatform("auto", null, "win32", noFile).id, "d3d12");
  assert.equal(projectPlatform("auto", "2022.3.62f1", "darwin", noFile).id, "metal-macos");
  assert.equal(projectPlatform("auto", "6000.7.0f1", "linux", noFile).id, "glcore-linux");
});

test("shaders are analyzed for the project's platform, and Player settings are read again when they change", async (t) => {
  const shader = [
    'Shader "Test/Platform"', "{", "    SubShader", "    {", "        Pass", "        {", "            HLSLPROGRAM",
    "            #if defined(SHADER_API_MOBILE)", "            float mobile;", "            #endif",
    "            #if defined(SHADER_API_DX12)", "            float dx12;", "            #endif",
    "            ENDHLSL", "        }", "    }", "}",
  ].join("\n");
  // The declarations whose line the preprocessor keeps.
  const active = async (project: ReturnType<typeof testProject>) => {
    const analyses = new ProjectAnalyses([project], process.platform);
    const uri = pathToFileURL(path.join(project.root, "Assets", "Platform.shader")).href;
    analyses.setDocument(uri, shader, 1);
    const { inactive } = (await analyses.documentView(uri))!.view!;
    return ["mobile", "dx12"].filter((name) => {
      const line = shader.split("\n").findIndex((text) => text.includes(`float ${name};`)) + 1;
      return !inactive.some((range) => range.startLine <= line && line <= range.endLine);
    });
  };
  const files = { "Project/Assets/Platform.shader": shader };
  const auto = testProject(t, files);
  assert.deepEqual(await active(auto), ["dx12"]);
  assert.ok(auto.rendering.files.includes(path.join(auto.root, "ProjectSettings", "ProjectSettings.asset")));
  assert.deepEqual(await active(testProject(t, files, [], "vulkan-android")), ["mobile"]);
  const listed = testProject(t, { ...files, "Project/ProjectSettings/ProjectSettings.asset": playerSettings([["WindowsStandaloneSupport", "02000000", 0]]) });
  assert.deepEqual([listed.rendering.platform, await active(listed)], [{ id: "d3d11", source: "player-settings" }, []]);
});
