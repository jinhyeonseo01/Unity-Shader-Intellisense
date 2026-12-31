// Messages of this server beyond LSP. Only names, types and small rules both
// sides apply: the VS Code client imports this module too, and must not bundle
// the server's code with it.
import type { KeywordGroupKind } from "@clerin/shader-engine/profile/build-profile";
import type { KeywordOwner, KeywordSectionId } from "@clerin/shader-engine/profile/keyword-catalog";
import type { KeywordGroupValue, KeywordSelection } from "@clerin/shader-engine/profile/keyword-layers";
import type { UrpPresetId } from "@clerin/shader-engine/profile/urp-presets";
import type { EnvironmentBrief, EnvironmentScope, SettingValue, SomeEnvironmentValues } from "@clerin/shader-engine/profile/environment-fields";
import type { KeywordReason } from "@clerin/shader-engine/profile/environment-reasons";
import type { RenderingEnvironment } from "@clerin/shader-engine/profile/rendering-environment";
import type { UnitySettings } from "@clerin/shader-engine/unit/unity-pass-unit";
import { SHADER_TEMPLATES, type ShaderTemplateId } from "@clerin/shader-engine/shaderlab/shader-template-list";
export type { EnvironmentBrief, SettingValue } from "@clerin/shader-engine/profile/environment-fields";
export { briefText, reasonsText } from "@clerin/shader-engine/profile/environment-text";
export type { KeywordOwner, KeywordSectionId } from "@clerin/shader-engine/profile/keyword-catalog";
export type { KeywordGroupValue, KeywordSelection, KeywordValue } from "@clerin/shader-engine/profile/keyword-layers";
export type { UrpPresetId } from "@clerin/shader-engine/profile/urp-presets";

/** Request: the open documents the server holds, each with the version it last received. */
export const SERVER_STATUS_REQUEST = "unityShader/serverStatus";

export type ServerStatus = { documents: { uri: string; version: number }[] };

/** Request: what the analysis of an open document read, for the e2e tests; the analysis state dump shows it too. */
export const DOCUMENT_ANALYSIS_REQUEST = "unityShader/documentAnalysis";

export type DocumentAnalysisParams = { uri: string };

export type DocumentAnalysis = {
  /** The document's file id (Unity's logical path), or null when it is in no Unity project. */
  fileId: string | null;
  /** The file ids its analysis read, the document first. */
  files: string[];
  /** Include literals that found no file. */
  unresolved: string[];
};

/**
 * Request: the analysis state of a document as text, for a bug report. The
 * extension's command "Show Analysis State" opens it in an untitled editor.
 */
export const DEBUG_DUMP_REQUEST = "unityShader/debugDump";

export type DebugDumpParams = { uri: string };

/**
 * Client capability `experimental.unityShaderFileView`: the client draws the
 * inactive code of `FILE_VIEW_NOTIFICATION` itself. A client without it gets
 * the same code as Hint diagnostics tagged Unnecessary.
 */
export const FILE_VIEW_CAPABILITY = "unityShaderFileView";

/** Notification, server to client: the inactive code of an open document's version, after each analysis of it. */
export const FILE_VIEW_NOTIFICATION = "unityShader/fileView";

/** An LSP range, written out: the client and the server each have their own LSP types. */
export type Range = { start: { line: number; character: number }; end: { line: number; character: number } };

export type FileViewParams = {
  uri: string;
  version: number;
  /** `#if` branches the preprocessor skips, as their first and last line (0-based). */
  inactiveLines: [number, number][];
  /** Macro arguments an expansion drops, inside active lines. */
  inactiveSpans: Range[];
  /** Macro names a directive tests (`#if defined(_NORMALMAP)`) that the current keywords leave undefined. */
  disabledNames: Range[];
  /** Null for a document in no Unity project. */
  keywords: DocumentKeywords | null;
  /** The passes with a program, when the document is a .shader. */
  passes: PassSummary[];
};

export type PassSummary = {
  line: number;
  label: string;
  /** How many variants the pragmas allow, as `VariantStage.declared` of the report. `partial`: Unity makes more that are not counted. Null without stages. */
  variants: { stages: { stage: string; count: string }[]; partial: boolean } | null;
};

/** The shader keywords a document names in its `#pragma` lines and conditions, by the pass each line shows. */
export type DocumentKeywords = {
  projectRoot: string;
  /** The .shader whose preview the document is shown with; null when it has none. */
  shader: string | null;
  material: MaterialContext | null;
  /** Whether Unity keeps the file, which its user does not edit. */
  readOnly: boolean;
  groups: KeywordGroupContext[];
  /** Those of `groups` that a line of the document declares. */
  pragmas: number[];
  /** `group`: in `groups`. */
  names: { name: string; range: Range; group: number }[];
  /** The document's file id, for a change of `conditions`. */
  file: string;
  /** One for each pass whose lines test the name. */
  conditions: ConditionContext[];
};

/**
 * A name the conditions of a file test that is no keyword of its pass, and
 * that Unity does not set. The user can give it a value, which only counts
 * while that file is shown.
 */
export type ConditionContext = {
  name: string;
  /** Where the file tests it. */
  ranges: Range[];
  /** Every test only asks whether it is defined or not zero. */
  toggle: boolean;
  /** Values that change what the tests decide; none for tests that are too complex to tell. */
  values: string[];
  /** The value the user previews. */
  given: string | null;
  /** The value the code gives it when nothing defined it before. */
  fallback: string | null;
  /** The #define that decides it, over which a previewed value would not count. `uri` is null for a line Unity generates. */
  defined: { value: string; uri: string | null; fileId: string; line: number } | null;
};
/** `label`: as the pass list has it. */
export type ShaderPass = HostPass & { label: string };

/**
 * Requests: the branches of a document that its keywords skip, with what
 * turns each on. `SKIPPED_BRANCHES_REQUEST` answers for those that start in
 * the lines, but for the ones inside another; `SKIPPED_BRANCH_REQUEST` for
 * the innermost that the line starts or is in, or null.
 */
export const SKIPPED_BRANCHES_REQUEST = "unityShader/skippedBranches";
export const SKIPPED_BRANCH_REQUEST = "unityShader/skippedBranch";
/** Lines are 0-based, the last one included. */
export type SkippedBranchesParams = { uri: string; first: number; last: number };
export type SkippedBranchParams = { uri: string; line: number };
export type SkippedBranch = {
  /** Its directive's. */
  line: number;
  /** The directives that decide it. */
  condition: string;
  /** What to turn on; null when no keywords of the pass were found that do. */
  keywords: string[] | null;
  /** Without such keywords, the values of other names that do; null for a name that has to go. */
  defines: Record<string, string | null> | null;
  change: PreviewChange | null;
};

/**
 * Request: where a document is analyzed and under what: its project, the
 * shader and pass, the platform, the material and the pass's keyword groups,
 * each with the project's value, the applied one and where it comes from.
 * Null for a document in no Unity project. Asking changes nothing.
 */
export const CONTEXT_REQUEST = "unityShader/context";

export type ContextParams = {
  uri: string;
  /** The cursor's line (0-based): in a .shader, the pass whose program holds it. */
  line: number;
};

/**
 * How the pass a file is analyzed in was picked: by the server, as the place
 * the user came to the header from, by the user, or by the server because the
 * pass the user chose no longer includes the header. `assumed`: the user chose
 * one that does not include the header, which is analyzed as if it did.
 */
export type HostSource = "auto" | "entered" | "chosen" | "assumed" | "chosen-unavailable";

export type ShaderContext = {
  /** The document's file id. */
  file: string;
  /** The preview's revision this answer is for; a change sent from what it shows names it (`SetPreviewParams`). */
  revision: number;
  project: {
    root: string;
    editorVersion: string | null;
    /** Whether the install folder of that editor was found. */
    editorFound: boolean;
    /** The version of the URP package as the lock records it, or null when the project has none. */
    urpVersion: string | null;
    /** Whether it is a folder outside a Unity project (`StandaloneFolder`). */
    standalone: boolean;
    /** Whether no folder of the workspace leads to it (`UnityProject.unopened`). */
    unopened: boolean;
    /** The versions whose rules from settings to keywords were not measured. */
    unmeasured: UnmeasuredVersion[];
  };
  /**
   * The program the document is analyzed in, as a file id: the document
   * itself, the .shader or the compute or ray tracing source picked to host a
   * header, or null for a header analyzed alone.
   */
  shader: string | null;
  /** The pass of that shader, as the pass list labels it; null when it has no program pass. */
  pass: string | null;
  /** The first and last line (0-based) of that pass when the document is the shader itself. */
  passLines: [number, number] | null;
  /** Null for a file that is not hosted. */
  host: HostSource | null;
  /** The material whose keywords the shader is analyzed with; null without a shader. */
  material: MaterialContext | null;
  /** The keyword groups the pass declares, in source order. */
  keywords: PassKeywordGroup[];
  /** Everything previewed of the shader's keywords, also what the pass does not declare. */
  selections: KeywordSelection[];
  /** The names of `ConditionContext` in the lines of the pass, those without a #define first. `passes`: others the file is in that define the name. */
  conditions: (ConditionContext & { passes: ShaderPass[] })[];
  /** The previewed platform, quality and environment values that apply here. */
  environment: EnvironmentItem[];
  /** How many values the user previews here: keyword groups, environment items and names of conditions, each once. */
  changes: number;
  /** Keywords added only for cursor queries on this line. */
  cursorKeywords?: string[];
  platform: ProjectPlatform;
  rendering: {
    source: ProjectRendering["source"];
    /** The name of the applied quality level, the editor's unless previewed; null when the project has none. */
    quality: string | null;
    pipelineAsset: string | null;
    notice: RenderingNotice | null;
    /** Whether the project's Unity editor tells the values, also those that are not saved. */
    connected: boolean;
  };
};

/** `version`: the project's, `used`: the measured one whose rules it gets, both as a minor version. */
export type UnmeasuredVersion = { product: "Unity" | "URP"; version: string; used: string };

export type KeywordGroupContext = KeywordGroupValue & {
  directive: string;
  kind: KeywordGroupKind;
  /** What decides the group in Unity. */
  owner: KeywordOwner;
  /** In source order; "_" is the option with no keyword. */
  options: string[];
  /** Where the group is declared (0-based line); `uri` is null for a line Unity generates. */
  declared: { uri: string | null; fileId: string; line: number };
  /** Whether the user previews a value here. */
  previewed: boolean;
};

/** `reasons`: the settings that have a group on, or that alone would turn it on, where the rendering environment decides it. */
export type PassKeywordGroup = KeywordGroupContext & { reasons: KeywordReason[] };

/** Request: the program a line of an open document is compiled in, preprocessed as it is shown now. Null when no pass compiles the line. */
export const PREPROCESSED_REQUEST = "unityShader/preprocessed";
export type PreprocessedParams = { uri: string; line: number };
export type PreprocessedOutput = {
  /** The .shader, or the file itself when it is analyzed alone, as a file id. */
  shader: string;
  /** As the pass list labels it. */
  pass: string | null;
  text: string;
  /** The URIs of the files the text comes from; null for one that is not on disk. */
  files: (string | null)[];
  /** Per line of the text: an index in `files` and the 0-based line and character it came from, those of the call for a macro's lines. */
  sources: ([file: number, line: number, character: number] | null)[];
  /** The line of the text for the line asked for: its own when `exact`, else the next one of the file; null after the last. */
  line: number | null;
  exact: boolean;
};

/**
 * Request: the same program as Unity's preprocessor makes it too. Both texts
 * are laid out the same way, so that only what differs in them is a
 * difference. Null when no pass compiles the line. `unity` is empty where
 * Unity does not give the text for the platform.
 */
export const COMPARE_PREPROCESSED_REQUEST = "unityShader/comparePreprocessed";
export type PreprocessedComparison = { shader: string; pass: string | null; own: string; unity: string } | { refusal: UnityRefusal };

/**
 * Request: the includes the files of a project write, whatever their
 * conditions. Null while the project has no index.
 */
export const INCLUDE_GRAPH_REQUEST = "unityShader/includeGraph";
export type IncludeGraphParams = { projectRoot: string };
export type IncludeGraph = { files: IncludeFile[]; includes: IncludeLine[] };
/** `uri`: null for a file that is not on disk. */
export type IncludeFile = { id: string; uri: string | null; readOnly: boolean };
/** `from` and `to`: indexes in the files; `to` is null for a path that finds none. Lines are 0-based. */
export type IncludeLine = { from: number; line: number; path: string; to: number | null };

/**
 * Request: what one pass includes under the keywords it is shown with: the
 * one a place in a document is shown in, or a pass of the project. A header
 * that is analyzed alone is its own program. Null for a place in no project
 * or no pass, and for a pass that is gone.
 */
export const INCLUDE_TRACE_REQUEST = "unityShader/includeTrace";
export type IncludeTraceParams = { place: DocumentPlace } | { projectRoot: string; program: IncludeProgram };
/** `pass`: null for a program without passes. */
export type IncludeProgram = { shader: string; pass: ShaderPass | null };
export type IncludeTrace = {
  projectRoot: string;
  /** The file asked about, as a file id. */
  file: string;
  program: IncludeProgram;
  /** The preview's revision it was made with. */
  revision: number;
  /** Those the pass reads, and those only its other includes name. */
  files: (IncludeFile & { read: boolean })[];
  /**
   * `again`: an earlier include brought the file in. `skipped`: the code is
   * not compiled, by the directives of `condition`.
   */
  includes: (IncludeLine & { state: "read" | "again" | "skipped"; condition?: string })[];
};

/** What a declaration can be, in the order lists have. */
export const SYMBOL_KINDS = ["function", "struct", "macro", "variable", "cbuffer", "typedef", "keyword"] as const;
export type SymbolKind = (typeof SYMBOL_KINDS)[number];

/**
 * Request: the declarations of a project's shader files whose name, kind,
 * path, signature or description has every word of the query, a row for each
 * name of a kind. While the index reads a change, its last state answers. Null
 * for a project that is not open.
 */
export const SYMBOL_SEARCH_REQUEST = "unityShader/symbolSearch";
/** `places`: `Assets`, `Packages/<name>` or the editor's own includes, any without one. `byKind`: the kinds after each other, the first rows of each unless one is asked for. */
export type SymbolSearchParams = { projectRoot: string; query: string; places: string[]; kinds: SymbolKind[]; byKind: boolean; limit: number };
export type SymbolSearch = {
  /** What the answer covers. Other than `ready` and `partial`, there can be more, and without an earlier index there is nothing. */
  state: SearchScope["state"];
  /** The rows that match, and those that would without `places` and `kinds`. */
  total: number;
  unfiltered: number;
  /** The rows each value would leave with the other filter as it is. */
  places: { id: string; count: number }[];
  kinds: { id: SymbolKind; count: number }[];
  symbols: FoundSymbol[];
};
/** `count`: its definitions, of which `definitions` has the first. `about`: what the first of them with a description or a comment says. */
export type FoundSymbol = { name: string; kind: SymbolKind; count: number; about: string | null; definitions: SymbolDefinition[] };
export type SymbolDefinition = {
  kind: SymbolKind;
  file: string;
  /** Null for a file that is not on disk. */
  uri: string | null;
  /** 0-based. */
  line: number;
  character: number;
  length: number;
  /** The declaration in one line. */
  title: string;
  /** The reviewed description, in the language of the editor. */
  about: string | null;
  /** The comment above it. */
  comment: string | null;
  /** A macro's directive as it is written. Only in `SymbolDetail`. */
  code: string | null;
};

/** Request: every definition of a name. `place`: tell which the pass there has. */
export const SYMBOL_REQUEST = "unityShader/symbol";
export type SymbolParams = { projectRoot: string; name: string; place: DocumentPlace | null };
export type SymbolDetail = {
  state: SearchScope["state"];
  definitions: (SymbolDefinition & { inPass: boolean })[];
  /** The pass of the place; null when it is in none, or in another project. */
  program: IncludeProgram | null;
};

/** Request: the files of a new shader, named `fileName`: the shader or the program, and the headers it includes from beside it. */
export const TEMPLATE_FILES_REQUEST = "unityShader/templateFiles";
export { SHADER_TEMPLATES };
/** Unity's shader files that are read most, for a list of those a project has. */
export { startTopics, type StartTopicKind } from "@clerin/shader-engine/data/start-files";
export type { ShaderTemplateId };
export type TemplateFilesParams = { template: ShaderTemplateId; fileName: string };
export type TemplateFile = { fileName: string; source: string };

/** Request: Unity's own keywords in sections, for a list that sets any of them. They are the same for every project. */
export const KEYWORD_CATALOG_REQUEST = "unityShader/keywordCatalog";
export type KeywordCatalog = {
  sections: { id: KeywordSectionId; names: readonly string[] }[];
  /** The names that apply in a pass that does not declare them. */
  undeclared: readonly string[];
  /** The names of which a pass uses one at a time. */
  choices: readonly (readonly string[])[];
};

/** The material a shader is analyzed with. A new one, unless the user picks another. */
export type MaterialSlot =
  | { kind: "new" }
  /** A usual setting of a URP shader's inspector. */
  | { kind: "preset"; id: UrpPresetId }
  /**
   * Choices the user saved under a name, which the client keeps: the keywords
   * of the material they were made over and the groups previewed on it.
   */
  | { kind: "saved"; id: string; name: string; keywords: string[]; selections: KeywordSelection[] }
  /** A material of the project. `name` tells the user which one is gone. */
  | { kind: "project"; guid: string; fileId: string; name: string };
export type MaterialContext = {
  slot: MaterialSlot;
  /** `pending`: the index that knows the material is not ready. Only `resolved` has a known keyword set. */
  status: ProjectMaterialResult["status"] | "pending";
  /** The material's file, once found. */
  path: string | null;
  keywords: string[];
  /** Where the keywords of a material that is no file come from. */
  origin: MaterialOrigin | null;
  /** The presets the shader has. */
  presets: UrpPresetId[];
  /**
   * How the shader follows Unity's selection; null when it does not. Only
   * `applied` is a material of the selection. With the others it is the one
   * chosen before, since the selection has none or several with the shader, or
   * no editor is connected.
   */
  follow: "applied" | "none" | "many" | "disconnected" | null;
  /** Its file has other keywords than it has in Unity. */
  unsaved: boolean;
};
/**
 * drawers: the default values and keyword drawers of the shader's Properties;
 * the C# class of `customEditor` can set others, which are not known. urp:
 * measured in Unity with that URP version, `exact` when it is the project's.
 */
export type MaterialOrigin = { kind: "drawers"; customEditor: string | null } | { kind: "urp"; version: string; exact: boolean };

/** Values to preview over a project's environment; an absent one follows the project. */
export type EnvironmentChange = SomeEnvironmentValues & {
  platform?: string;
  /** A quality level, by name. */
  quality?: string;
  /** A Volume Profile that a volume of the scene has, by file id. */
  volumeProfile?: string;
};
/** `key`: `platform`, `quality`, `volumeProfile`, `settings.<name>`, `scene.<name>` or `engine.<name>`. */
export type EnvironmentItem = {
  key: string;
  base: SettingValue | null;
  applied: SettingValue | null;
};

/**
 * A pass of a shader. The name finds it again after an edit moved it.
 * `assumed`: it hosts the header also while it does not include it.
 */
export type HostPass = { shader: string; subShader: number; pass: number; name: string | null; assumed?: true };

/**
 * What the user previews, by file id in each project. It never changes a
 * project's index. The client keeps the state of `PREVIEW_NOTIFICATION` and
 * hands it back at initialization.
 */
export type PreviewState = { projects: ProjectPreview[] };
export type ProjectPreview = {
  root: string;
  environment?: EnvironmentChange;
  shaders: Record<string, ShaderPreview>;
  /** The host pass chosen for a header; for a .shader, the pass its shared code shows as; for a compute shader, the kernel it is read as. */
  hosts: Record<string, HostPass>;
  /** The values given to names that a file's conditions test. They count only while that file is shown. */
  defines: Record<string, Record<string, string>>;
};
/** `follow`: the material selected in Unity goes before `material`. */
export type ShaderPreview = { material?: MaterialSlot; follow?: true; keywords?: KeywordSelection[] };

/**
 * Notification from the client: the user moved to the document from the last
 * shader file they looked at, at that line (0-based). A header is then
 * analyzed in the shader and pass of that place, while they include it.
 */
export const ENTERED_NOTIFICATION = "unityShader/entered";
export type DocumentPlace = { uri: string; line: number };
export type EnteredParams = { uri: string; from: DocumentPlace };

export const SET_PREVIEW_REQUEST = "unityShader/setPreview";

/** The environment is the whole project's; materials and keywords are one shader's. */
export type PreviewChange =
  /** `follow`: keywords whose groups go back to their base. */
  | { kind: "keywords"; projectRoot: string; shader: string; selections: KeywordSelection[]; follow: string[] }
  /** It ends following Unity's selection. */
  | { kind: "material"; projectRoot: string; shader: string; material: MaterialSlot }
  | { kind: "follow"; projectRoot: string; shader: string; on: boolean }
  | { kind: "environment"; projectRoot: string; set: EnvironmentChange }
  | { kind: "host"; projectRoot: string; file: string; host: HostPass | null }
  /** Null takes the value of the name away. */
  | { kind: "defines"; projectRoot: string; file: string; set: Record<string, string | null> }
  /** Back to the base, by `EnvironmentItem.key`. */
  | { kind: "revert"; projectRoot: string; environment: string[] }
  /** The shader's keywords; its material stays. */
  | { kind: "resetShader"; projectRoot: string; shader: string }
  /** Every keyword, environment and condition value of the workspace; materials stay. */
  | { kind: "resetAll" };

export { hasPassChoice, isComputeShader } from "@clerin/shader-engine/unit/file-kind";
/** Whether shaders include the file, which is not compiled alone. */
export const isShaderHeader = (fileId: string): boolean => /\.(?:hlsl|hlsli|hlslinc|cginc)$/i.test(fileId);

/** A group's keywords, without the option for none. */
export const keywordsOf = ({ options }: Pick<KeywordGroupContext, "options">): string[] => options.filter((option) => option !== "_");

/** The change that gives keyword groups these values. One that is the group's base is no preview: the group follows it again. */
export function keywordChange(projectRoot: string, shader: string, picks: (KeywordSelection & { base: string | null })[]): PreviewChange {
  const follows = ({ value, base }: (typeof picks)[number]) => value === base;
  return {
    kind: "keywords", projectRoot, shader,
    selections: picks.filter((pick) => !follows(pick)).map(({ options, value }) => ({ options, value })),
    follow: picks.filter(follows).flatMap(({ options }) => options),
  };
}

/** A change that no longer fits what the user saw (another revision or document version) is refused. */
export type SetPreviewParams = { change: PreviewChange; revision: number; document?: { uri: string; version: number } };
export type SetPreviewResult = { revision: number; applied: true } | { revision: number; applied: false; reason: "stale" | "invalid" };

/** Notification, server to client: the preview after each change of it, whoever made it. */
export const PREVIEW_NOTIFICATION = "unityShader/previewChanged";
export type PreviewNotification = { revision: number; state: PreviewState; dropped: DroppedMaterial[] };
/** A chosen material that went away or now uses another shader; the shader is back to a new material. */
export type DroppedMaterial = { projectRoot: string; shader: string; name: string; reason: "missing" | "otherShader" };

/**
 * Request: the environment of a project as a form shows it: every value it can
 * preview, with the choices. Null for a project the server does not have.
 */
export const ENVIRONMENT_REQUEST = "unityShader/environment";
export type EnvironmentParams = { projectRoot: string };
export type EnvironmentForm = {
  revision: number;
  platforms: readonly string[];
  /** Empty for a project without quality settings. */
  qualityLevels: QualityLevel[];
  platform: EnvironmentValue;
  quality: EnvironmentValue;
  /** The Volume Profile taken as the scene's; null without project settings that it could lie over. */
  volumeProfile: EnvironmentValue | null;
  /** Without URP, the Player settings alone. A field that means nothing under the applied values is left out. */
  sections: EnvironmentFormSection[];
};
/** `summary`: what tells the level from the others, without the preview; null when it has no URP asset that can be read. */
export type QualityLevel = { name: string; summary: QualitySummary | null };
/** `renderingPath`: Unity's label. `shadowCascades`: 0 when the main light casts no shadows. */
export type QualitySummary = { renderingPath: string; shadowCascades: number; softShadows: boolean; ssao: boolean };
/**
 * `previewed`: whether the value is a preview, also where it is the project's
 * own. `saved`: the one in the project's files, where Unity has another that
 * is not saved.
 */
export type EnvironmentValue = EnvironmentItem & { previewed: boolean; saved?: SettingValue };
/**
 * The settings of one place in Unity. Titles and labels are Unity's. Those of
 * the scene assumptions, which Unity has no name for, are null: the client
 * names them by `id` and `key`. `brief`: what sums the section up. `file`: the
 * project's file with the settings, as a file id with its URI; null when they
 * are not a file's.
 */
export type EnvironmentFormSection = {
  id: string; scope: EnvironmentScope; title: string | null; fields: EnvironmentFormField[]; brief: EnvironmentBrief[]; file: { id: string; uri: string } | null;
};
/** `options`: value and label of each choice; null for a switch. `unknown`: `name`, the project's URP does not have the setting or its keywords under the names that are read; `value`, its file has a value of no known meaning, and `base` is what stands in for it. */
export type EnvironmentFormField = EnvironmentValue & { label: string | null; options: [string | number, string][] | null; unknown?: "name" | "value" };

/** Request: the Volume Profiles of a project, as file ids. */
export const VOLUME_PROFILES_REQUEST = "unityShader/volumeProfiles";
export type VolumeProfilesParams = { projectRoot: string };

/** Request: the keywords that change a shader in some pass, those Unity sets without a declaration included. Null for a shader the project does not have. */
export const SHADER_KEYWORDS_REQUEST = "unityShader/shaderKeywords";
export type ShaderKeywordsParams = { projectRoot: string; shader: string };

/** Request: the passes that include a header, for the user to pick its host. Empty for a file that is not hosted. */
export const HOST_CHOICES_REQUEST = "unityShader/hostChoices";
export type HostChoicesParams = { uri: string };
export type HostChoices = {
  revision: number;
  /** In a .shader: its own passes; in a compute shader: its kernels. `label`: the pass as the pass list shows it; `line`: the first include that leads to the header, in the shader (0-based). */
  choices: (HostPass & { label: string; line: number | null })[];
  /** The pass in use, as an index of `choices`; null when the header is analyzed alone. */
  active: number | null;
  /** Whether the server picked it. */
  auto: boolean;
  /** Whether the file can be analyzed as if another pass included it (`HostPass.assumed`). */
  assumable: boolean;
};

/** Request: the passes of a .shader that have a program, as `ShaderPass[]`. Empty for a shader the project does not have. */
export const SHADER_PASSES_REQUEST = "unityShader/shaderPasses";
export type ShaderPassesParams = { projectRoot: string; shader: string };

/** Request: the Unity projects in the workspace folders, each once, then those read for open files outside of them (`UnityProject.unopened`). */
export const PROJECTS_REQUEST = "unityShader/projects";

/**
 * Request: the shader files of each project and folder of the workspace, as
 * `ShaderFileList[]`. Answering starts no index and waits for none.
 */
export const SHADER_FILES_REQUEST = "unityShader/shaderFiles";
/** Notification: a shader file was created or deleted, or the projects changed: the lists are out of date. */
export const SHADER_FILES_NOTIFICATION = "unityShader/shaderFilesChanged";
/** `roots` is null for a folder outside a project, which is not read as a whole. */
export type ShaderFileList = { projectRoot: string; roots: ShaderFileRoot[] | null };
/** A folder file ids start at. One without a shader file is left out. */
export type ShaderFileRoot = {
  /** `Assets`, `Packages/<name>` or `<BUILTIN>`. */
  id: string;
  /** packages: embedded and local ones; packageCache: those Unity keeps; builtin: the editor's CGIncludes. */
  kind: "assets" | "packages" | "packageCache" | "builtin";
  path: string;
  /** The version in the package's package.json. */
  version: string | null;
  /** A package that is not in the project's folder for its kind: a local one, or one read from the editor's own copy. */
  elsewhere: boolean;
  readOnly: boolean;
  /** Paths below the folder, with `/`. */
  files: string[];
  /** Folders that could not be read; an empty path is the folder itself. */
  unreadable: string[];
};

/** Request: inspect a fresh index of one Unity project, by absolute project root. */
export const PROJECT_INDEX_REQUEST = "unityShader/projectIndex";

export type ProjectIndexParams = { projectRoot: string };

export type ProjectIndexSummary = {
  projectRoot: string;
  fileIds: string[];
  unitCount: number;
  unreadableFiles: readonly string[];
};

/** Resolve a material and its recorded ancestry in one approved project snapshot. */
export const PROJECT_MATERIAL_REQUEST = "unityShader/projectMaterial";
export type ProjectMaterialParams = ProjectIndexParams & { guid: string; fileId?: string };
export type UnityAssetReference = { guid: string | null; fileId: string };
export type ProjectMaterial = {
  path: string;
  fileId: string;
  guid: string;
  name: string | null;
  /** `m_ValidKeywords` and `m_InvalidKeywords` as saved; null when the file does not have the list. */
  validKeywords: string[] | null;
  invalidKeywords: string[] | null;
  shader: UnityAssetReference | null;
  shaderPath: string | null;
  parent: UnityAssetReference | null;
};
/**
 * `chain`: the material, then its parents as far as they were found. Only a
 * resolved chain has `keywords`, the set the material turns on (which can be
 * empty); another status says why the set is not known.
 */
export type ProjectMaterialResult = { chain: ProjectMaterial[] } & (
  | { status: "resolved"; keywords: string[] }
  | { status: "missing" | "ambiguous" | "cycle" | "unsupported" | "incomplete" | "shaderMismatch" }
);
export const PROJECT_SHADER_MATERIALS_REQUEST = "unityShader/projectShaderMaterials";
export type ProjectShaderMaterialsParams = ProjectIndexParams & { shader: string };
export type ProjectShaderMaterials = { materials: ProjectMaterial[]; complete: boolean };

/**
 * Notification: how far a saved shader file is checked under other keywords
 * (`unityShader.diagnostics.variants`). What it finds comes as diagnostics.
 */
export const VARIANT_CHECK_NOTIFICATION = "unityShader/variantCheck";

/** What stopped a check before its last combination. */
export type VariantLimit = "time" | "analyses" | "memory";

/** The combinations of keywords a check knows of are those shown, of the materials and of a new material, and the last with one keyword changed. */
export type VariantCount = {
  checked: number;
  /** With those the limit left out; a pass that was not reached has none. */
  total: number;
  passes: number;
  totalPasses: number;
  limit: VariantLimit | null;
  /** The materials of the shaders. `unknown`: those whose keywords the index cannot tell. `complete`: false when it could not read every asset. */
  materials: { known: number; unknown: number; complete: boolean };
};

/** A checked combination; `keywords`: those the pass declares that are on. */
export type VariantCombination = {
  source: "shown" | "material" | "initial" | "sample";
  keywords: string[];
  /** The first materials with this combination, and how many have it. */
  materials: string[];
  materialCount: number;
  /** Places in the report's `problems`. */
  problems: number[];
};

/** What Unity's compiler made of stages of a combination. More than one: the platform's compiler takes them together. */
export type CompiledStage = {
  stages: string[];
  success: boolean;
  /** Of the program, in bytes. */
  size: number;
  /** `count`: 0 for a constant that is no array. */
  constantBuffers: { name: string; size: number; constants: { type: string; name: string; offset: number; count: number }[] }[];
  /** `slot` and `sampler` are null for none, and where the platform does not number them so. */
  bindings: { kind: string; name: string; slot: number | null; sampler: number | null; writable: boolean }[];
  messages: Omit<VariantProblem, "character" | "code">[];
};

/** How many variants the pragmas allow for a stage, as decimal digits: the numbers can be larger than a number holds. */
export type VariantStage = {
  stage: string;
  declared: string;
  /** With only the `shader_feature` combinations of the materials whose keywords are known, and that of none. */
  estimate: string;
};

/** How many variants a build of a player had of a stage, for all its graphics APIs. `after`: those the render pipeline left. */
export type BuiltStage = { stage: string; before: number; after: number };

export type VariantGroup = { directive: string; options: string[]; fileId: string; uri: string | null; line: number };

/** What a check knows of a pass. One it did not reach has no groups, stages or combinations. */
export type VariantPass = {
  shader: string;
  pass: string | null;
  /** The pass in its shader. */
  uri: string | null;
  line: number | null;
  groups: VariantGroup[];
  /** Pragmas that make variants of their own, which the stages leave out. */
  uncounted: string[];
  stages: VariantStage[];
  /** The different combinations the materials have. */
  observed: number;
  /** Combinations the limit left out. */
  skipped: number;
  /** `compiled`: what Unity made of it when the user asked; null until then. */
  combinations: (VariantCombination & { compiled: CompiledStage[] | null })[];
  /** Whether Unity can be asked to compile a combination: it can not where it makes the passes itself, as of a surface shader. */
  compilable: boolean;
  /** Of the last build. None when it had no variant of the pass, or its file does not tell the pass from another. */
  built: BuiltStage[];
  /** What Unity's compiler said of the pass. It is no part of what the check did, and none is no word of Unity that the pass compiles. */
  unity: UnityVariantMessage[];
};

/** `combination`: the first checked one that gives the stage these keywords, as a place in the pass's `combinations`; null for none. */
export type UnityVariant = { stage: string; keywords: string[]; combination: number | null };

/** Positions are zero-based, as in LSP. */
export type VariantProblem = { fileId: string; uri: string | null; line: number; character: number; severity: "error" | "warning" | "info"; code: string; message: string };

export type UnityVariantMessage = Omit<VariantProblem, "code"> & { platforms: string[]; variants: UnityVariant[] };

/**
 * Request: have Unity compile the stages of a checked combination, named by
 * the `id` of its report and the places in it. Null when the report has what
 * came of it, which the state of the check tells again, or is no longer the
 * last one. Waits while Unity is busy, until it is cancelled.
 */
export const COMPILE_VARIANT_REQUEST = "unityShader/compileVariant";
export type CompileVariantParams = { uri: string; report: number; pass: number; combination: number };

/** Request: what the last check of a file found, or null. It starts no check. */
export const VARIANT_REPORT_REQUEST = "unityShader/variantReport";
export type VariantReportParams = { uri: string };
export type VariantReport = {
  uri: string;
  /** Tells a check from the others of the file. */
  id: number;
  /** When its last result came, in milliseconds since 1970. */
  checkedAt: number;
  /** False while the check goes on. */
  done: boolean;
  projectRoot: string;
  fileId: string;
  platform: string;
  count: VariantCount;
  /** The last build of which Unity tells. `readable`: false when it does so in an unknown form. `changed`: a file the check read is newer. */
  build: { builtAt: number; readable: boolean; changed: boolean } | null;
  passes: VariantPass[];
  problems: VariantProblem[];
};

/** Notification to the server: check the file under other keywords now, whatever the setting says. */
export const CHECK_VARIANTS_NOTIFICATION = "unityShader/checkVariants";

/** The `data` of a diagnostic a check found: the combination it was seen with. */
export type VariantDiagnosticData = { variantOf: string; shader: string; pass: string | null; keywords: string[] };

export type VariantCheck = {
  uri: string;
  /**
   * index: it waits for the project's index. checking: `count` is what is
   * done so far. stopped: it did not finish. noIndex: the project has no
   * index to check with. cleared: a change made the result out of date.
   */
  state: "index" | "checking" | "done" | "stopped" | "noIndex" | "cleared";
  platform: string | null;
  count: VariantCount | null;
  /** The errors and warnings found besides those the document is shown with. */
  problems: number;
  /** The `VariantReport.id` of what it found, or null. */
  report: number | null;
};

export const INDEX_STATUS_NOTIFICATION = "unityShader/indexStatus";

/** The worker reports only ongoing work. Counts include reused shader sources. */
export type IndexProgress = {
  state: "indexing" | "recovering";
  done: number;
  total: number | null;
};

/** The project owner publishes terminal states. Off also withdraws a removed root. */
export type IndexStatus = ProjectIndexParams & Omit<IndexProgress, "state"> & {
  state: IndexProgress["state"] | "off" | "ready" | "failed";
  /** Why it failed, when that is known. */
  error?: string;
};

/** Notification: whether the server hears from the Unity editor of a project, each time the projects are read and after a change of what it says. */
export const UNITY_CONNECTION_NOTIFICATION = "unityShader/unityConnection";
/**
 * absent: the project does not have the package (unity-bridge/) that tells of
 * the editor. closed: it has, and no editor runs or it sends nothing. update:
 * the package writes files this server does not read.
 * `opened`: the asset of the shader file or Shader Graph that was last opened in
 * VS Code from the editor that runs, and when; null for none. A graph is opened
 * by the client.
 */
export type UnityConnection = ProjectIndexParams & { state: "absent" | "closed" | "connected" | "update"; opened: { asset: string; time: number } | null };

/**
 * Why the Unity editor did not do what it was asked. closed: none is
 * connected, or it quit. missing: it has no such asset. unknown: the package
 * cannot do that. unread: it has not read a file as it is on the disk now.
 * unsaved: nor can it, as the file has unsaved changes. pass: it counts the
 * passes of the shader in another way. platform: it cannot compile for the
 * platform. Else what Unity said.
 */
export type UnityRefusal = "closed" | "missing" | "unknown" | "unread" | "unsaved" | "pass" | "platform" | (string & {});

/** Request: select a material in the Unity editor that has the project open. Null once it is selected. Waits while Unity is busy, until it is cancelled. */
export const SELECT_IN_UNITY_REQUEST = "unityShader/selectInUnity";
export type SelectInUnityParams = ProjectIndexParams & { guid: string; fileId: string };

/**
 * Request: the text of the document `uri`, whose scheme is `GRAPH_SCHEME`: the
 * shader Unity makes of the Shader Graph at that path without its last
 * `.shader`, or without a connected editor what the graph's file tells of it.
 * Null for a graph in no project. It waits while a connected Unity is busy.
 */
export const GRAPH_SHADER_REQUEST = "unityShader/graphShader";
export type GraphShaderParams = { uri: string };
/** The scheme of the read-only documents of `GRAPH_SHADER_REQUEST`, which the client opens in the server as it does files. */
export const GRAPH_SCHEME = "unity-shader-graph";
/** Notification: the document `uri` of `GRAPH_SHADER_REQUEST` has another text now. */
export const GRAPH_SHADER_NOTIFICATION = "unityShader/graphShaderChanged";

export const SEARCH_SCOPE_NOTIFICATION = "unityShader/searchScope";

export type SearchScope = {
  state: IndexStatus["state"] | "partial";
  checked: number;
} & ({ kind: "references"; total: number | null } | { kind: "symbols"; total: number });

export type ServerInitialization = {
  indexStoragePath?: string;
  indexStatus?: boolean;
  searchScope?: boolean;
  /** Asks for `VARIANT_CHECK_NOTIFICATION`. */
  variantChecks?: boolean;
  /** Asks for `SHADER_FILES_NOTIFICATION`. */
  shaderFiles?: boolean;
  /** Asks for `UNITY_CONNECTION_NOTIFICATION`. */
  unityConnection?: boolean;
  /** The title of a hover's link that runs the client's command `unityShader.openPreprocessed` with the URI and the 0-based line. No link without it. */
  preprocessedLink?: string;
  /** The title of a hover's link to the explorer of symbols, which runs `unityShader.showSymbol`; none without it. */
  symbolLink?: string;
  /** What a hover says above declarations of the project that only share the name; in English without it. */
  candidatesNote?: string;
  /** The preview to start with, as the last `PREVIEW_NOTIFICATION` had it. Its presence asks for that notification. */
  preview?: PreviewState;
};

/**
 * Request: what the server and its indexes use now. Answering starts no
 * analysis and waits for none, so a value can be older than the others
 * (`sampledAt`), and one that is not known is null.
 */
export const RESOURCE_USAGE_REQUEST = "unityShader/resourceUsage";
/** Bytes, with the limit where one applies to the same thing. */
export type MemoryUse = { bytes: number; limit: number | null };
export type ResourceUsage = {
  sampledAt: number;
  /** The resident memory of the whole server process, its worker thread included. */
  process: MemoryUse;
  serverHeap: MemoryUse;
  /** The heap of the index worker, as it last reported it; null while it does not run. */
  indexHeap: (MemoryUse & { sampledAt: number }) | null;
  projects: ProjectUsage[];
};
export type ProjectUsage = {
  projectRoot: string;
  /** The analyses kept for the editor, by the engine's own estimate. */
  analysisCache: MemoryUse;
  /** The last completed index; null before the first one. */
  index: IndexUsage | null;
};
export type IndexUsage = {
  sourceFiles: number;
  /** C#, materials and other assets the index reads. */
  assetFiles: number;
  unreadableFiles: number;
  /** The analyzed units (a pass, or a file analyzed alone), and how many of them the last build took over. */
  units: number;
  reusedUnits: number;
  completedAt: number;
  /** Where the index came from at the last start: its file, or the sources. */
  origin: "restored" | "rebuilt";
  /** The cache file as last written or read; null when the index is only in memory. */
  file: { bytes: number; savedAt: number } | null;
};

/** Request: delete the index cache of a project and index it from its sources. The bytes the file had; null for a project that is not indexed. */
export const REBUILD_INDEX_REQUEST = "unityShader/rebuildIndex";
/** Request: drop the analyses kept for the editor in every project. Their size, by the engine's estimate. */
export const CLEAR_ANALYSES_REQUEST = "unityShader/clearAnalyses";

export type UnityProject = {
  /** The folder that holds Assets/, Packages/ and ProjectSettings/. */
  root: string;
  /** `m_EditorVersion` in ProjectSettings/ProjectVersion.txt, or null when it has none. */
  editorVersion: string | null;
  /** The install folder of that editor, or null when none was found. */
  editorPath: string | null;
  /** The packages of Packages/packages-lock.json, or null when there is no readable lock. */
  packages: UnityPackage[] | null;
  /** The rendering environment the project sets, which its shaders are analyzed under. */
  rendering: ProjectRendering;
  /** The selected Unified Ray Tracing program. An absent setting uses compute. */
  unifiedRayTracingBackend?: "compute" | "hardware";
  /** Whether to build the project index in the background. Defaults to true. */
  indexEnabled?: boolean;
  /** Whether to propose validated includes for unresolved names. Defaults to true. */
  autoInclude?: boolean;
  /** Whether to complete and check the names in the strings of C# files. Defaults to true. */
  csharp?: boolean;
  /** Whether to show the preprocessed output and the code of Shader Graphs formatted. Defaults to true. */
  formatGenerated?: boolean;
  /** Set for a workspace folder that is in no Unity project; `root` is then the folder itself. */
  standalone?: StandaloneFolder;
  /** Set for one that no folder of the workspace leads to. It is read for the open files in it, has no index, and goes with the last of them. */
  unopened?: true;
};

export type StandaloneFolder = {
  /** `unityShader.standalone.unityVersion`: a version, `auto` for the first installed one, or `none`. */
  unityVersion: string;
  /** The versions found on this computer, the one `auto` takes first. */
  installed: string[];
  /** What the ids of its files start with: `Assets`, or `Packages/<name>` for a folder that is a Unity package. */
  fileRoot: string;
  /** Whether its .hlsl files that are not Unity's are left to other extensions (`unityShader.onlyUnityFiles`). */
  onlyUnityFiles?: true;
};

export type UnityPackage = {
  name: string;
  /**
   * The version the package has, or null when it is not known. The lock records
   * it for registry and built-in packages; for the others, where the lock has a
   * path or a URL, it is that of the package.json in `path`.
   */
  version: string | null;
  /** The lock's `source`: embedded, local, local-tarball, builtin, registry or git. */
  source: string;
  /**
   * The folder Unity compiles the package from, or null when it is not on disk:
   * for embedded and local packages the folder the lock names is missing; for
   * the others Unity has not put it in Library/PackageCache yet.
   */
  path: string | null;
  /** True for packages Unity keeps and overwrites: all but embedded and local ones. */
  readOnly: boolean;
};

export type ProjectRendering = {
  /** The quality levels of ProjectSettings/QualitySettings.asset, by name. */
  qualityLevels: string[];
  /** The level the editor uses (`m_CurrentQuality`), as an index of `qualityLevels`, or null when there is none. */
  quality: number | null;
  /** The render pipeline asset of that level as a path in the project, or null when it has none (the Built-in Render Pipeline). */
  pipelineAsset: string | null;
  /** The URP asset's default renderer and URP's global settings, likewise. */
  renderer: string | null;
  globalSettings: string | null;
  /** The last of the Volume Profiles that were read, likewise: the URP asset's, else the project's default one. */
  volumeProfile: string | null;
  /**
   * Where the environment comes from: the project's URP settings; URP's PC
   * template, in place of settings that could not be read (`notice`); or
   * nowhere, for a project that does not render with URP.
   */
  source: "project" | "preset" | "none";
  notice: RenderingNotice | null;
  platform: ProjectPlatform;
  /** The settings and the scene the keywords come from; null for a project without URP. */
  environment: RenderingEnvironment | null;
  /** The settings, by key (`settings.<name>`, `scene.<name>`), whose value in the files has no known meaning, and that have Unity's default in `environment` instead. */
  unknownValues: string[];
  player: PlayerSettings;
  /**
   * The analysis profile tokens of the environment: the platform
   * (`@platform:<id>`), the Player settings (`@setting:<name>=<value>`)
   * that are not the engine's own, then the keywords it turns on, `NAME`,
   * or `NAME@<pass kind>` in one kind of pass.
   */
  keywords: string[];
  /** The files read, as absolute paths: a change to one of them can change the environment. */
  files: string[];
};

type PlayerSetting<Name extends keyof UnitySettings> = Required<UnitySettings>[Name];
/**
 * The Player settings that give shaders other defines. The encodings are
 * those the settings list for a build target, by the name they have for it;
 * the others have Unity's own.
 */
export type PlayerSettings = {
  colorSpace: PlayerSetting<"colorSpace">;
  shaderPrecision: PlayerSetting<"shaderPrecision">;
  lightmapEncodings: Readonly<Record<string, PlayerSetting<"lightmapEncoding">>>;
  normalMapEncodings: Readonly<Record<string, PlayerSetting<"normalMapEncoding">>>;
};

/** The platform a project's shaders are analyzed for, and what chose it. */
export type ProjectPlatform = {
  /** The engine's platform id: a graphics API and a build target, such as d3d12 or metal-macos. */
  id: string;
  /**
   * setting: `unityShader.platform` names it. unity: the project's running
   * editor draws with it. player-settings: the first
   * graphics API of the editor's OS in the project's Player settings, with
   * Auto Graphics API off. editor-default: the API the editor picks itself,
   * by its version and OS. preview: the user previews it.
   */
  source: "setting" | "unity" | "player-settings" | "editor-default" | "preview";
};

/** Why a project's URP settings could not be read. */
export type RenderingNotice = {
  /**
   * binary: the file is not text-serialized (the project's Asset
   * Serialization Mode is not Force Text). missing: the file names an asset by
   * GUID that is not in Assets/ or Packages/.
   */
  reason: "binary" | "missing";
  /** The file, as a path in the project. */
  file: string;
};
