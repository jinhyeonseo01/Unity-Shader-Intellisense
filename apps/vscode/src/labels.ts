// The words the client has for the server's values, one place for all views.
import * as path from "node:path";
import { l10n } from "vscode";
import type {
  EnvironmentBrief, EnvironmentItem, KeywordSectionId, KeywordValue, MaterialContext, PassKeywordGroup, RenderingNotice, ShaderContext, UnityProject,
  UrpPresetId,
} from "@clerin/shader-language-server/protocol";
import type { Elsewhere } from "./shader-context";

export const fileName = (fileId: string) => fileId.slice(fileId.lastIndexOf("/") + 1);
/** A file id as a path to read: the headers that come with the editor are in its CGIncludes folder. */
export const pathText = (fileId: string) => fileId.replace(/^<BUILTIN>\//, "CGIncludes/");
export const projectName = (root: string) => path.basename(root);
export const urpVersion = (packages: UnityProject["packages"]) => packages?.find(({ name }) => name === "com.unity.render-pipelines.universal")?.version ?? null;

/** `Unity 6000.7.1f1 · URP 17.7.0`: what a project, or a folder outside one, is analyzed with. */
export function versionsText({ editorVersion, urpVersion, standalone }: Omit<ShaderContext["project"], "unmeasured">): string {
  const versions = [editorVersion && `Unity ${editorVersion}`, urpVersion && `URP ${urpVersion}`].filter(Boolean).join(" · ");
  return versions || (standalone ? l10n.t("without Unity's packages") : "Unity");
}

/** What the pages say of a file whose project is not open here. */
export const elsewhereText = ({ root, editorVersion, uri }: Elsewhere) => ({
  title: l10n.t("{0} is in a Unity project that is not open in this window", fileName(decodeURIComponent(uri))),
  about: [projectName(root), editorVersion && `Unity ${editorVersion}`].filter(Boolean).join(" · "),
});

/** What keeps the project from being read as Unity would. */
export function projectWarnings(editorVersion: string | null, editorFound: boolean, notice: RenderingNotice | null, standalone = false): string[] {
  const warnings: string[] = [];
  if (standalone) return editorFound ? [] : [l10n.t("Each file is analyzed alone: includes of Unity's packages are not found")];
  if (notice?.reason === "binary") warnings.push(l10n.t("{0} is not text: set Asset Serialization to Force Text", notice.file));
  if (notice?.reason === "missing") warnings.push(l10n.t("{0} names an asset that is not there", notice.file));
  if (editorVersion && !editorFound) warnings.push(l10n.t("Unity {0} not found: set unityShader.editorPath", editorVersion));
  return warnings;
}

export function presetName(id: UrpPresetId): string {
  switch (id) {
    case "default": return l10n.t("New material");
    case "alphaClip": return l10n.t("Alpha clipping");
    case "transparentAlpha": return l10n.t("Transparent, alpha");
    case "transparentPremultiply": return l10n.t("Transparent, premultiply");
    case "transparentAdditive": return l10n.t("Transparent, additive");
    case "transparentMultiply": return l10n.t("Transparent, multiply");
    case "specularWorkflow": return l10n.t("Specular workflow");
    case "normalMap": return l10n.t("Normal map");
    case "detailMap": return l10n.t("Detail map");
    case "emission": return l10n.t("Emission");
  }
}

export function materialName({ slot, path: file }: MaterialContext): string {
  switch (slot.kind) {
    case "new": return l10n.t("New material");
    case "preset": return presetName(slot.id);
    case "saved": return slot.name;
    case "project": return file ? fileName(file) : slot.name;
  }
}

/** Why the shader does not have the material of Unity's selection, which it follows. */
export function followNotice({ follow }: MaterialContext): string | null {
  switch (follow) {
    case "none": return l10n.t("No material selected in Unity uses this shader");
    case "many": return l10n.t("Several materials selected in Unity use this shader");
    case "disconnected": return l10n.t("Not connected to Unity");
    default: return null;
  }
}

/** Where the material's keywords come from, or why they are not known. */
export function materialOrigin({ slot, status, origin, path: file, follow, unsaved }: MaterialContext): string {
  if (follow === "applied") return unsaved ? l10n.t("{0}, not saved in Unity", file ?? "") : file ?? "";
  switch (status) {
    case "resolved": break;
    case "pending": return l10n.t("waiting for the index");
    case "missing": return l10n.t("not known: its file or a parent is missing");
    case "ambiguous": return l10n.t("not known: two assets have the same GUID");
    case "cycle": return l10n.t("not known: its parents form a cycle");
    case "unsupported": return l10n.t("not known: its file has a form that is not supported");
    case "incomplete": return l10n.t("not known: the index could not read every asset");
    case "shaderMismatch": return l10n.t("not known: a parent uses another shader");
  }
  if (slot.kind === "saved") return l10n.t("saved by you");
  if (origin?.kind === "urp") {
    return origin.exact ? l10n.t("measured in Unity, URP {0}", origin.version) : l10n.t("measured in Unity, URP {0}, the nearest version", origin.version);
  }
  if (origin?.kind === "drawers") {
    return origin.customEditor
      ? l10n.t("from the drawers in Properties; {0} may set others", origin.customEditor) : l10n.t("from the drawers in Properties");
  }
  return file ?? "";
}

export function platformSource({ platform }: ShaderContext): string {
  switch (platform.source) {
    case "setting": return l10n.t("set in unityShader.platform");
    case "unity": return l10n.t("the graphics API Unity draws with now");
    case "player-settings": return l10n.t("the editor's graphics API in the project's Player settings");
    case "editor-default": return l10n.t("the graphics API the editor picks itself (Auto Graphics API)");
    case "preview": return l10n.t("previewed");
  }
}

/** The quality level or what stands in for it. */
export function qualityText({ rendering }: ShaderContext): string {
  if (rendering.source === "preset" && rendering.notice) return l10n.t("URP template");
  return rendering.quality ?? l10n.t("None");
}

export function qualitySource({ rendering, environment, project }: ShaderContext): string {
  if (rendering.source === "preset" && rendering.notice) return l10n.t("{0} could not be read", rendering.notice.file);
  if (rendering.quality === null) return l10n.t("the project does not use URP");
  const previewed = environment.some(({ key }) => key === "quality");
  if (project.standalone) return previewed ? l10n.t("previewed") : l10n.t("a preset of URP's templates");
  const chosen = previewed ? l10n.t("previewed") : l10n.t("the editor's");
  return `${chosen}, ${rendering.pipelineAsset ?? l10n.t("without URP")}`;
}

/** What the keywords of a section are set by. */
export function keywordSection(id: KeywordSectionId): string {
  switch (id) {
    case "urp-lighting": return "URP Asset / Renderer";
    case "gi-probe": return l10n.t("GI / probes");
    case "renderer-features": return "Renderer Feature";
    case "engine-platform": return l10n.t("Object / engine state");
    case "material-surface": return l10n.t("Material");
    case "shader-graph": return "Shader Graph";
    case "unity-settings": return l10n.t("Unity Player settings");
    case "post-processing": return l10n.t("Post-processing");
    case "pipeline-utility": return l10n.t("2D / Nature / utility");
  }
}

export const keywordText = (value: string | null) => value ?? l10n.t("Off");

/** `Rock.mat: Off`: a keyword group's value with the layer that decides it. The one keyword of a group is only on or off. */
export function keywordValueText({ value, source }: KeywordValue, material: MaterialContext | null, single = false): string {
  return `${keywordSource(source, material)}: ${single && value !== null ? l10n.t("On") : keywordText(value)}`;
}

export function keywordSource(source: KeywordValue["source"], material: MaterialContext | null): string {
  switch (source) {
    case "default": return l10n.t("Default");
    case "environment": return l10n.t("Environment");
    case "material": return material ? materialName(material) : l10n.t("Material");
    case "preview": return l10n.t("Preview");
  }
}

export function environmentValueText(value: EnvironmentItem["applied"]): string {
  return value === true ? l10n.t("On") : value === false ? l10n.t("Off") : value === null ? l10n.t("None") : String(value);
}

/** The places and assumptions Unity has no name for. */
export function sceneLabel(key: string): string {
  switch (key) {
    case "platform": return l10n.t("Platform");
    case "lights": return l10n.t("Lights");
    case "volumes": return l10n.t("Fog and volumes");
    case "scene.mainLightCastsShadows": return l10n.t("Main light casts shadows");
    case "scene.mainLightSoftShadows": return l10n.t("Main light shadow type: Soft");
    case "scene.additionalLightsVisible": return l10n.t("Additional lights are visible");
    case "scene.additionalLightsCastShadows": return l10n.t("Additional lights cast shadows");
    case "scene.cookieLights": return l10n.t("A light has a cookie");
    case "scene.mixedLighting": return l10n.t("Mixed light lighting mode");
    case "scene.fog": return l10n.t("Fog");
    case "scene.fogVolume": return l10n.t("Fog volume override");
    case "scene.screenSpaceReflection": return l10n.t("Screen Space Reflection volume override");
    default: return key;
  }
}

/** The line that sums up the settings of a place, empty while all of the main ones are off. */
export const briefText = (brief: EnvironmentBrief[]) =>
  brief.map(({ key, label, value }) => [label ?? sceneLabel(key), value].filter(Boolean).join(" ")).join(", ");

/**
 * What has a group of the rendering environment on, or would turn it on; null
 * where no single setting does. `short`: the main ones and how many there are more.
 */
export function reasonText({ reasons, applied, owner }: PassKeywordGroup, context: ShaderContext, single: boolean): { short: string; full: string } | null {
  if (owner === "environment" && applied.source === "material") {
    const text = keywordValueText(applied, context.material, single);
    return { short: text, full: text };
  }
  if (!reasons.length) return null;
  const nameOf = ({ key, label, values }: PassKeywordGroup["reasons"][number]) => {
    const name = label ?? sceneLabel(key);
    if (key === "platform") return `${name}: ${context.platform.id}`;
    return values.length === 0 || values[0] === true ? name : `${name}: ${values.map((value) => (value === false ? l10n.t("Off") : value)).join(" / ")}`;
  };
  const sentence = (list: string) => (applied.value === null ? l10n.t("Off · turned on by {0}", list) : l10n.t("On · {0}", list));
  const first = reasons.filter(({ main }) => main);
  const more = reasons.length - first.length;
  return { short: sentence(first.map(nameOf).join(", ") + (more ? ` +${more}` : "")), full: sentence(reasons.map(nameOf).join(", ")) };
}
