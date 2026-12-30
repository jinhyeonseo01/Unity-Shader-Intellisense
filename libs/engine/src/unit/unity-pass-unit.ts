// Builds and preprocesses the translation unit Unity compiles for one
// ShaderLab pass, following Unity's rules:
//   - HLSLINCLUDE blocks of the enclosing Shader / SubShader / Pass come first,
//     then the pass program (HLSLPROGRAM / CGPROGRAM)
//   - platform, stage, shader target and setting macros are predefined as
//     Unity's preprocessor emits them (measured: unity-defines.generated.ts)
//   - SHADER_TARGET comes from `#pragma target X.Y` (default 2.5 -> 25); enabling
//     INSTANCING_ON or a stereo keyword raises it to 3.5 as Unity does
//   - a requested keyword is defined (as 1) only when the unit declares it with
//     multi_compile* / shader_feature*, or when Unity declares it on every pass
//     (the XR keywords); dynamic_branch* keywords are runtime branches (Unity
//     emits `static const int`), so they are never #defined
//   - a keyword group none of whose keywords is requested gets its first
//     option, as Unity picks a variant (`multi_compile A B` -> A,
//     `multi_compile A` -> A, `shader_feature A` = `_ A` -> off): the default
//     variant is one Unity builds
//   - every pragma-declared keyword gets <KEYWORD>_KEYWORD_DECLARED, whose
//     value tells dynamic_branch from the others; `use_dxc`, `enable_cbuffer`,
//     `require` and `instancing_options` add the defines Unity adds for them

import { fileTokens } from "../lexer/lexer";
import { SourceFile } from "../text/source-file";
import { UNITY_MEASURED_DEFINES } from "./unity-defines.generated";

// Unity emits `static const int KEYWORD = 0|1;` in front of the program for
// every declared keyword that is not enabled as a #define (verified against
// PreprocessVariant output: 77 constants in the default Lit ForwardLit
// variant, 76 when one keyword is enabled). dynamic_branch keywords always use
// the constant (1 when enabled). Built-in defines that are off on the platform
// (BuiltinShaderDefine, e.g. UNITY_NO_DXT5nm on desktop) come first as `= 0`
// constants (measured, 2026-12-01). This synthetic file plays that role.
export const UNITY_GENERATED_FILE_ID = "<unity>/DynamicBranchKeywords.hlsl";
function dynamicBranchSegment(builtinConstants: readonly string[], dynamicKeywords: Iterable<string>, enabled: ReadonlySet<string>): Segment | null {
  const lines = [
    ...builtinConstants.map((k) => `static const int ${k} = 0;`),
    ...[...dynamicKeywords].sort().map((k) => `static const int ${k} = ${enabled.has(k) ? 1 : 0};`),
  ];
  return lines.length > 0 ? { file: new SourceFile(UNITY_GENERATED_FILE_ID, lines.map((l) => `${l}\n`).join("")) } : null;
}
import { preprocessSteps, type PreprocessInput, type PreprocessResult, type Segment } from "../preprocess/preprocessor";
import { finishSteps } from "./analysis-steps";
import { kernelPragma, uniqueKernels, type Kernel } from "./kernels";
import { parseShaderLab, type ProgramBlock, type ShaderDocument } from "../shaderlab/shaderlab-parser";

// Defines Unity injects, from tools/oracle (DefineProbe.cs, DefineProbeExtra.cs
// -> summarize-define-probe.mjs). Nothing below is
// hand-written per platform: change the probe or the summarizer and regenerate.
// A platform's `source` says how its defines were obtained:
//   preprocess  Unity's preprocessor output (PreprocessVariant)
//   compile     read back from compiled programs (WebGPU)
//   inferred    no module or console license: the editor's BuiltinShaderDefine
//               set for the target, identity names from Unity's manual and the
//               package sources, the rest from the closest measured platform
type DefineMap = Readonly<Record<string, string>>;
type ChangedDefines = Readonly<Record<string, string | null>>;
export type UnityPlatformSource = "preprocess" | "compile" | "inferred";
type MeasuredPlatform = {
  source: UnityPlatformSource;
  base: DefineMap;
  builtinConstants: readonly string[];
  targets: Readonly<Record<string, DefineMap | null>>;
  settings: Readonly<Record<string, Readonly<Record<string, DefineMap | null>>>>;
  pragmas: Readonly<Record<string, Readonly<Record<string, string | null>> | null>>;
};
type MeasuredData = {
  unityVersion: string;
  previousPlatformDefines: Readonly<Record<string, Readonly<Record<string, DefineMap>>>>;
  stageDefines: Readonly<Record<string, readonly string[]>>;
  implicitKeywords: readonly string[];
  keywordTargetMinimum: Readonly<Record<string, number>>;
  keywordDeclaredValue: string | null;
  shortcuts: Readonly<Record<string, readonly string[]>>;
  instancingOptions: Readonly<Record<string, Readonly<Record<string, string | null>> | null>>;
  settingDefaults: Readonly<Record<string, string>>;
  platforms: Readonly<Record<string, MeasuredPlatform>>;
  /** What a program without passes has other than a pass of target 4.5; null: what it lacks. */
  wholeFilePrograms: Readonly<Record<WholeFileStage, { defines: ChangedDefines; platforms: Readonly<Record<string, ChangedDefines>> }>>;
};
const MEASURED = UNITY_MEASURED_DEFINES as unknown as MeasuredData;

/** Compile platforms (graphics API + build target), measured or inferred. */
export const UNITY_PLATFORM_IDS = Object.keys(MEASURED.platforms).sort() as readonly string[];
/** How a platform's defines were obtained (see above). */
export function unityPlatformSource(id: UnityPlatformId | undefined): UnityPlatformSource {
  return MEASURED.platforms[resolveUnityPlatform(id)].source;
}
/** Whether the platform's base set defines `name` (e.g. SHADER_API_MOBILE). */
export function unityPlatformDefines(id: UnityPlatformId | undefined, name: string): boolean {
  return name in MEASURED.platforms[resolveUnityPlatform(id)].base;
}
// Old ids: "d3d" was D3D11 on Windows, "gles3" OpenGL ES 3 on Android.
const PLATFORM_ALIASES: Record<string, string> = { d3d: "d3d11", gles3: "gles3-android" };
export type UnityPlatformId = string;
/**
 * The platform when none is given: the site's default view and the index.
 * It is what the Windows editor of the measured Unity version draws a new
 * project with (Direct3D 12 since Unity 6.1), so the Scene view compiles the
 * same branches.
 */
export const DEFAULT_UNITY_PLATFORM = "d3d12";
export function resolveUnityPlatform(id: UnityPlatformId | undefined): string {
  const resolved = PLATFORM_ALIASES[id ?? ""] ?? id ?? DEFAULT_UNITY_PLATFORM;
  return MEASURED.platforms[resolved] ? resolved : DEFAULT_UNITY_PLATFORM;
}

/** What Unity compiles without a pass: a kernel of a compute shader, or a ray tracing shader. */
export type WholeFileStage = "compute" | "raytracing";
export type UnityStage = "vertex" | "fragment" | "hull" | "domain" | "geometry" | WholeFileStage;

// The editor the defines were measured with, which is the editor the package
// sources come from (Packages/UNITY_PACKAGE_SOURCE.json; `pnpm check:unity-defines`
// keeps them in step). UNITY_VERSION layout measured:
// 6000.6.11 -> 60060011, i.e. (major + minor) * 10000 + patch.
export const UNITY_SOURCE_EDITOR_VERSION: string = MEASURED.unityVersion;
/** The minor versions of Unity the defines were measured with, newest first. What an older one has otherwise is in `previousPlatformDefines`. */
export const UNITY_MEASURED_VERSIONS: readonly string[] = ["6000.7"];
export function unityVersionDefine(editorVersion: string): string {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(editorVersion);
  return m ? String((Number(m[1]) + Number(m[2])) * 10000 + Number(m[3])) : "0";
}

/** Project/player settings that switch built-in defines (Player: color space, lightmap and normal map encoding, shader precision). */
export type UnitySettings = {
  colorSpace?: "linear" | "gamma";
  lightmapEncoding?: "low" | "normal" | "high";
  normalMapEncoding?: "xyz" | "dxt5nm";
  shaderPrecision?: "platformDefault" | "unified";
};
export const UNITY_SETTING_DEFAULTS = MEASURED.settingDefaults as Required<UnitySettings>;

// Profile tokens (the rendering environment): the viewer sends the platform,
// the settings and pass-specific keywords inside the keyword list, so every
// cache key and the index/analysis choice follow them. A default environment
// sends no tokens.
//   @platform:<id>            compile platform (UNITY_PLATFORM_IDS)
//   @setting:<name>=<value>   a UnitySettings field
//   KEYWORD@<pass kind>       the keyword only in passes of that kind
//   @define:<name>=<value>    a macro in front of the program, its value URI-encoded
/** A macro the code sees as if a #define stood in front of the program. */
export const defineToken = (name: string, value: string) => `@define:${name}=${encodeURIComponent(value)}`;
export const isDefineToken = (token: string) => token.startsWith("@define:");
/** The tokens with macros given other values, or with null none. */
export function withDefines(tokens: readonly string[], values: Readonly<Record<string, string | null>>): string[] {
  const names = Object.keys(values);
  return [...tokens.filter((token) => !names.some((name) => token.startsWith(defineToken(name, "")))),
    ...names.flatMap((name) => (values[name] === null ? [] : [defineToken(name, values[name])]))];
}
export type UnityPassKind = "forward" | "gbuffer" | "depth-normals" | "other";
const SETTING_VALUES: Readonly<Record<keyof UnitySettings, readonly string[]>> = {
  colorSpace: ["linear", "gamma"],
  lightmapEncoding: ["low", "normal", "high"],
  normalMapEncoding: ["xyz", "dxt5nm"],
  shaderPrecision: ["platformDefault", "unified"],
};
export const platformToken = (id: UnityPlatformId) => `@platform:${id}`;
/** The settings that are not the engine's own, as tokens. */
export const settingTokens = (settings: Required<UnitySettings>): string[] => (Object.keys(settings) as (keyof UnitySettings)[])
  .filter((name) => settings[name] !== UNITY_SETTING_DEFAULTS[name]).map((name) => `@setting:${name}=${settings[name]}`);
export const passKeywordToken = (keyword: string, kind: UnityPassKind) => `${keyword}@${kind}`;
export const UNITY_PASS_KINDS: readonly UnityPassKind[] = ["forward", "gbuffer", "depth-normals", "other"];

/**
 * Tokens for keywords that differ by pass kind: a keyword every kind has is
 * its plain name, any other is `KEYWORD@<pass kind>` for each kind that has it.
 */
export function passKindKeywordTokens(keywordsOf: (kind: UnityPassKind) => ReadonlySet<string>): string[] {
  const byKind = UNITY_PASS_KINDS.map((kind) => [kind, keywordsOf(kind)] as const);
  const out = new Set<string>();
  for (const name of new Set(byKind.flatMap(([, names]) => [...names]))) {
    if (byKind.every(([, names]) => names.has(name))) out.add(name);
    else for (const [kind, names] of byKind) if (names.has(name)) out.add(passKeywordToken(name, kind));
  }
  return [...out];
}

/** Pass kind from a URP pass name (ForwardLit, GBuffer, DepthNormals ...); a file analyzed alone counts as forward. */
export function unityPassKindOf(passName: string | null): UnityPassKind {
  if (passName === null) return "forward";
  const name = passName.replace(/\s+/g, "").toLowerCase();
  if (name.startsWith("forward") || name === "universalforward") return "forward";
  if (name.startsWith("gbuffer")) return "gbuffer";
  if (name.startsWith("depthnormals")) return "depth-normals";
  return "other";
}

/** Splits a profile's keyword list into platform, settings and the keywords of a pass. */
export function splitProfileKeywords(
  tokens: readonly string[],
  passName: string | null,
): { platform?: UnityPlatformId; settings: UnitySettings; keywords: string[]; defines: Record<string, string> } {
  const kind = unityPassKindOf(passName);
  const settings: Record<string, string> = {};
  const keywords: string[] = [];
  const defines: Record<string, string> = {};
  let platform: UnityPlatformId | undefined;
  for (const token of tokens) {
    if (token.startsWith("@platform:")) {
      platform = token.slice("@platform:".length);
    } else if (token.startsWith("@setting:")) {
      const [name, value] = token.slice("@setting:".length).split("=");
      if (SETTING_VALUES[name as keyof UnitySettings]?.includes(value)) settings[name] = value;
    } else if (isDefineToken(token)) {
      const [name, value] = token.slice("@define:".length).split("=");
      defines[name] = decodeURIComponent(value);
    } else if (token.includes("@")) {
      const [keyword, tokenKind] = token.split("@");
      if (tokenKind === kind) keywords.push(keyword);
    } else {
      keywords.push(token);
    }
  }
  return { platform, settings: settings as UnitySettings, keywords: [...new Set(keywords)], defines };
}

// Built-in defines a profile may still switch on by name: the setting defines
// above plus two settings the probe
// cannot switch in batch mode (virtual texturing, Vulkan pre-transform).
export const UNITY_SETTING_DEFINES: readonly string[] = [
  ...new Set([
    ...Object.values(MEASURED.platforms).flatMap((p) => Object.values(p.settings).flatMap((g) => Object.values(g).flatMap((d) => Object.keys(d ?? {})))),
    "UNITY_VIRTUAL_TEXTURING",
    "UNITY_PRETRANSFORM_TO_DISPLAY_ORIENTATION",
  ]),
].sort();
// Defines Shader Graph puts in the code it generates (Shader Graph 17.6):
// SHADERGRAPH_PREVIEW in every graph editor preview (Fields.IsPreview,
// Generator.cs), SHADERGRAPH_PREVIEW_MAIN in the main preview only. No package
// pass has them; switched on, they show how a Custom Function file reads
// inside a preview, so they are defined by name like the setting defines.
export const SHADER_GRAPH_DEFINES: readonly string[] = ["SHADERGRAPH_PREVIEW", "SHADERGRAPH_PREVIEW_MAIN"];
const NAMED_DEFINE_SET = new Set([...UNITY_SETTING_DEFINES, ...SHADER_GRAPH_DEFINES]);

/** Keywords Unity declares on every pass without a pragma (XR); enabling one defines it. */
export const UNITY_IMPLICIT_KEYWORDS: readonly string[] = MEASURED.implicitKeywords;
const IMPLICIT_KEYWORD_SET = new Set(UNITY_IMPLICIT_KEYWORDS);

/** Keywords Unity's shortcut pragmas declare (multi_compile_fog ...). */
export const UNITY_SHORTCUT_PRAGMA_KEYWORDS: Readonly<Record<string, readonly string[]>> = MEASURED.shortcuts;
/** Whether the arguments of a `#pragma` are keywords it declares. */
export const declaresKeywords = (directive: string): boolean => /^(?:multi_compile|shader_feature|dynamic_branch)(?:_|$)/.test(directive);

/** Keywords whose variants compile for a higher shader target, and the defines that follow the target. */
export const SHADER_TARGET_KEYWORDS: readonly string[] = Object.keys(MEASURED.keywordTargetMinimum);
export const SHADER_TARGET_DEFINES: ReadonlySet<string> = new Set(["SHADER_TARGET",
  ...Object.values(MEASURED.platforms).flatMap(({ targets }) => Object.values(targets).flatMap((defines) => Object.keys(defines ?? {})))]);

const MEASURED_DEFINES: ReadonlySet<string> = new Set([
  ...Object.values(MEASURED.platforms).flatMap(({ base, targets, pragmas, builtinConstants }) => [
    ...Object.keys(base), ...builtinConstants, ...[...Object.values(targets), ...Object.values(pragmas)].flatMap((defines) => Object.keys(defines ?? {}))]),
  ...Object.values(MEASURED.stageDefines).flat(), ...Object.values(MEASURED.wholeFilePrograms).flatMap(({ defines }) => Object.keys(defines)),
  ...UNITY_SETTING_DEFINES, "SHADER_TARGET", "UNITY_VERSION",
]);
/** Whether the platform, the stage, the target or a setting decides the macro, so that no code or keyword does. */
export const isUnityDefine = (name: string): boolean =>
  MEASURED_DEFINES.has(name) || /^(?:__|SHADER_API_|SHADER_STAGE_|UNITY_COMPILER_|UNITY_PLATFORM_)|_KEYWORD_DECLARED$/.test(name);

const KEYWORD_DECLARED_VALUE = MEASURED.keywordDeclaredValue ?? "1";
/** That of a dynamic_branch keyword: KEYWORD_TYPE_FLAG_RUNTIME_BRANCHING. */
const DYNAMIC_KEYWORD_DECLARED_VALUE = "(1 << 1)";

function targetDefines(platform: MeasuredPlatform, shaderTarget: number): DefineMap {
  const keys = Object.keys(platform.targets).map(Number).filter((t) => platform.targets[String(t)]).sort((a, b) => a - b);
  const key = [...keys].reverse().find((t) => t <= shaderTarget) ?? keys[0];
  const defines = { ...(platform.targets[String(key)] ?? {}) };
  delete defines.SHADER_TARGET;
  return defines;
}

function settingDefines(platform: MeasuredPlatform, settings: UnitySettings | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [group, options] of Object.entries(platform.settings)) {
    const chosen = (settings as Record<string, string | undefined> | undefined)?.[group] ?? MEASURED.settingDefaults[group];
    Object.assign(out, options[chosen] ?? {});
  }
  return out;
}

/** Whether a setting's values give a platform different defines. */
export function settingChangesDefines(platformId: UnityPlatformId, name: keyof UnitySettings): boolean {
  const options = MEASURED.platforms[resolveUnityPlatform(platformId)].settings[name] ?? {};
  return new Set(Object.values(options).map((defines) => JSON.stringify(defines))).size > 1;
}

/**
 * Everything Unity predefines for one program before any pragma-driven define:
 * platform, stage, shader target and settings (plus UNITY_VERSION).
 */
export function unityPredefines(options: { platform?: UnityPlatformId; stage?: UnityStage; shaderTarget?: number; settings?: UnitySettings; editorVersion?: string }): Record<string, string> {
  const id = resolveUnityPlatform(options.platform);
  const platform = MEASURED.platforms[id];
  const version = options.editorVersion?.match(/^\d+\.\d+\.\d+/)?.[0] ?? UNITY_SOURCE_EDITOR_VERSION;
  const shaderTarget = options.shaderTarget ?? 25;
  const stage = options.stage ?? "fragment";
  return {
    ...platform.base,
    ...MEASURED.previousPlatformDefines[version]?.[id],
    ...settingDefines(platform, options.settings),
    ...targetDefines(platform, shaderTarget),
    ...Object.fromEntries((stage === "raytracing" ? ["SHADER_STAGE_RAY_TRACING"] : MEASURED.stageDefines[stage] ?? []).map((name) => [name, "1"])),
    SHADER_TARGET: String(shaderTarget),
    UNITY_VERSION: unityVersionDefine(version),
  };
}

/** The same for a program without passes, which has no shader target. */
export function wholeFilePredefines({ platform, stage, ...options }: { platform?: UnityPlatformId; stage: WholeFileStage; settings?: UnitySettings; editorVersion?: string }): Record<string, string> {
  const { defines, platforms } = MEASURED.wholeFilePrograms[stage];
  return changeDefines(unityPredefines({ platform, stage, shaderTarget: 45, ...options }), { ...defines, ...platforms[resolveUnityPlatform(platform)] });
}

function changeDefines(defines: Record<string, string>, changes: ChangedDefines): Record<string, string> {
  for (const [name, value] of Object.entries(changes)) {
    if (value === null) delete defines[name];
    else defines[name] = value;
  }
  return defines;
}

/** Built-in defines that are off become `static const int NAME = 0;` in front of the program. */
export function unityBuiltinConstants(platformId: UnityPlatformId | undefined, defined: Readonly<Record<string, string>>): string[] {
  const platform = MEASURED.platforms[resolveUnityPlatform(platformId)];
  return platform.builtinConstants.filter((n) => !(n in defined));
}

/** Defines a pragma adds on a platform (use_dxc, enable_cbuffer, require ...); null when the platform rejects it. */
function pragmaDefines(platformId: UnityPlatformId | undefined, pragma: string): ChangedDefines | null {
  return MEASURED.platforms[resolveUnityPlatform(platformId)].pragmas[pragma] ?? null;
}

export type PassUnitInput = {
  incremental?: PreprocessInput["incremental"];
  file: SourceFile;
  structure?: ShaderDocument;
  subShaderIndex: number;
  passIndex: number;
  assumedInclude?: string; // a header to analyze as if the pass included it (assumedIncludeOffset)
  platform: UnityPlatformId;
  stage: UnityStage;
  keywords: string[];
  settings?: UnitySettings;
  editorVersion?: string;
  extraDefines?: Record<string, string>; // extra macros on top of the platform
  resolveInclude: (literal: string, fromFileId: string, angled: boolean) => string | null;
  loadFile: (fileId: string) => SourceFile | null;
};

// Unity compiles a CGPROGRAM pass with these built-in CGIncludes in front of it
// (UnityShaderCompiler emits them; HLSLPROGRAM gets none). The defines of
// `#pragma instancing_options` are predefined (readPragmaFacts) rather than
// emitted between them.
export const CG_PROLOGUE_FILE_ID = "<unity>/CGProgramPrologue.hlsl";
export const CG_PROLOGUE = new SourceFile(CG_PROLOGUE_FILE_ID, [
  '#include "HLSLSupport.cginc"',
  '#include "UnityShaderVariables.cginc"',
  '#include "UnityShaderUtilities.cginc"',
  "",
].join("\n"));

export function passSegments(file: SourceFile, structure: ShaderDocument, subShaderIndex: number, passIndex: number, assumedInclude?: string): Segment[] | null {
  const sub = structure.subShaders[subShaderIndex];
  const pass = sub?.passes[passIndex];
  if (!pass || !pass.program) return null;
  const segments: Segment[] = passBlocks(structure, sub, pass).map((block) => ({ file, start: block.start, end: block.end }));
  if (assumedInclude !== undefined) {
    const { start, end } = pass.program;
    const at = assumedIncludeOffset(file, pass.program);
    segments.splice(-1, 1, { file, start, end: at },
      { file: new SourceFile(ASSUMED_INCLUDE_FILE_ID, `#include "${assumedInclude}"\n`) }, { file, start: at, end });
  }
  return pass.program.language === "cg" ? [{ file: CG_PROLOGUE }, ...segments] : segments;
}

/** A pass with `#pragma raytracing` has hit shaders in place of a vertex and a fragment stage. */
export function passStage(file: SourceFile, program: ProgramBlock): UnityStage {
  return /^[ \t]*#[ \t]*pragma[ \t]+raytracing\b/m.test(file.text.slice(program.start, program.end)) ? "raytracing" : "fragment";
}

// Stands for the line a pass would include an assumed header with.
const ASSUMED_INCLUDE_FILE_ID = "<unity>/AssumedInclude.hlsl";

/**
 * Where a program would include one more header: after its last include that
 * no condition holds, so that the header sees what the pass reads before its
 * own code; without one, at its start.
 */
function assumedIncludeOffset(file: SourceFile, { start, end }: ProgramBlock): number {
  const tokens = fileTokens(file, start, end);
  let offset = start;
  let depth = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i].kind !== "hash") continue;
    const directive = tokens[i + 1]?.atLineStart ? "" : tokens[i + 1]?.text ?? "";
    if (/^if(n?def)?$/.test(directive)) depth += 1;
    else if (directive === "endif") depth -= 1;
    else if (depth === 0 && /^include(_with_pragmas)?$/.test(directive)) {
      // The next line's first token: a comment after the include can span lines.
      offset = tokens.slice(i + 1).find(({ atLineStart }) => atLineStart)?.start ?? end;
    }
  }
  return offset;
}

// The program blocks a pass compiles, in order: the Shader's and its
// SubShader's include blocks, its own include blocks, then its program.
function passBlocks(structure: ShaderDocument, sub: ShaderDocument["subShaders"][number], pass: ShaderDocument["subShaders"][number]["passes"][number]): ProgramBlock[] {
  return [...structure.includes, ...sub.includes, ...pass.includes, ...(pass.program ? [pass.program] : [])];
}

/** One of the programs of a file: a pass of a .shader, by SubShader and pass index, or a kernel of a compute shader (`kernelPass`). */
export type PassId = { subShader: number; pass: number };

/** A pass or a kernel as one string, `subShader.pass`. */
export const passKey = (pass: PassId): string => `${pass.subShader}.${pass.pass}`;

/**
 * The pass a .shader's shared code shows as when none is chosen: the first
 * Forward pass (by LightMode or name), the pass a material draws with, else
 * the first pass with a program, as Unity prefers the first SubShader.
 */
export function defaultViewPass(structure: ShaderDocument): PassId | null {
  const passes = structure.subShaders.flatMap((sub) => sub.passes.filter((p) => p.program).map((p) => ({ sub, p })));
  const pick = passes.find(({ p }) => /forward/i.test(`${p.lightMode ?? ""} ${p.name ?? ""}`)) ?? passes[0];
  return pick ? { subShader: pick.sub.index, pass: pick.p.index } : null;
}

/** `view` when it is a pass of `structure` with a program, else the auto pass (`defaultViewPass`). */
export function viewPassOf(structure: ShaderDocument, view: PassId | null): PassId | null {
  const valid = view && structure.subShaders[view.subShader]?.passes[view.pass]?.program;
  return valid ? view : defaultViewPass(structure);
}

/**
 * The pass whose compile shows each line of a .shader that a pass compiles:
 * `view` where it compiles the line, else the first pass that does. Passes
 * can take different branches of one `#if` chain in code they share
 * (HLSLINCLUDE): ForwardLit the `#elif`, ShadowCaster the `#else`. Neither a
 * union nor an intersection of their results is code any one compile sees,
 * so each line shows one pass's: shared code the view pass's, a pass's own
 * program that pass's. `view` null (or not a pass with a program): the auto
 * pass (`defaultViewPass`).
 * ShaderLab lines have no owner.
 */
export function shaderLineOwners(structure: ShaderDocument, view: PassId | null): Map<number, string> {
  const owners = new Map<number, string>();
  const viewKey = passKey(viewPassOf(structure, view) ?? { subShader: -1, pass: -1 });
  for (const sub of structure.subShaders) {
    for (const pass of sub.passes) {
      if (!pass.program) continue;
      const key = passKey({ subShader: sub.index, pass: pass.index });
      for (const block of passBlocks(structure, sub, pass)) {
        for (let line = block.startLine; line <= block.endLine; line += 1) {
          if (key === viewKey || !owners.has(line)) owners.set(line, key);
        }
      }
    }
  }
  return owners;
}

export type PragmaFacts = {
  shaderTarget: number;
  declaredKeywords: Set<string>;
  dynamicKeywords: Set<string>;
  /**
   * Keywords declared only by stage-specific pragmas (`multi_compile_vertex`,
   * `shader_feature_local_fragment` ...): keyword -> those stages. Unity
   * defines `<KEYWORD>_KEYWORD_DECLARED` only in those stages (measured with
   * Unity); the keyword itself is defined in every stage.
   */
  stageKeywords: Map<string, Set<UnityStage>>;
  /** multi_compile* / shader_feature* groups (not shortcuts): options in order, "_" for "no keyword". */
  keywordGroups: Array<{ options: string[] }>;
  /** Defines added (value) or removed (null) by use_dxc, enable_cbuffer, require and instancing_options. */
  pragmaDefines: Record<string, string | null>;
  /** The kernels of a compute shader. */
  kernels: Kernel[];
};

// Unity collects a pass's pragmas once for every platform: a pragma in a
// branch that any measured platform takes counts (measured, DotsTargetProbe:
// a keyword declared under `#if defined(UNITY_PLATFORM_ANDROID)` is declared
// on d3d11; URP DOTS.hlsl's `#pragma target 3.5 DOTS_INSTANCING_ON` on
// Android still gives 4.5 from the other branch). SHADER_API_MOBILE is not
// visible to that scan (a pragma under it is never declared). Inferred
// platforms are left out: their platform macros are not measured.
const PLATFORM_MACRO = /^(SHADER_API_|UNITY_PLATFORM_)/;
const PRAGMA_SCAN_PLATFORMS = {
  isPlatformMacro: (name: string) => PLATFORM_MACRO.test(name),
  defineSets: Object.values(MEASURED.platforms)
    .filter((p) => p.source !== "inferred")
    .map((p) => Object.fromEntries(Object.entries(p.base).filter(([name]) => PLATFORM_MACRO.test(name) && name !== "SHADER_API_MOBILE"))),
};

/** Whether a program without passes takes the pragma: it ignores most of those that declare keywords (measured, tests/programs.unity.json). */
function wholeFilePragma(text: string): boolean {
  const [directive] = text.split(/\s+/, 1);
  return /^(?:multi_compile|dynamic_branch)(?:_local)?$/.test(directive) || !(declaresKeywords(directive) || UNITY_SHORTCUT_PRAGMA_KEYWORDS[directive]);
}

// Stage-specific keyword pragmas: `multi_compile_vertex`, `shader_feature_local_fragment` ...
const STAGE_PRAGMA_SUFFIX = /_(vertex|fragment|hull|domain|geometry|raytracing)$/;

// `#pragma require` capabilities measured by the probe (other capabilities add nothing measured).
const REQUIRE_PRAGMAS: Record<string, string> = { native16bit: "require Native16Bit", wavebasic: "require WaveBasic" };

function instancingOptionDefines(option: string, facts: PragmaFacts): void {
  const [name, value] = option.split(":");
  if (name === "procedural" && value) {
    facts.declaredKeywords.add("PROCEDURAL_INSTANCING_ON");
    facts.pragmaDefines.UNITY_INSTANCING_PROCEDURAL_FUNC = value;
    return;
  }
  if (name === "maxcount" && value) {
    facts.pragmaDefines.UNITY_MAX_INSTANCE_COUNT = value;
    return;
  }
  const measured = MEASURED.instancingOptions[name];
  if (!measured) return;
  for (const [define, v] of Object.entries(measured)) {
    if (!define.endsWith("_KEYWORD_DECLARED")) facts.pragmaDefines[define] = v;
  }
}

// `enabled`: keywords enabled in this unit, for conditional targets such as
// `#pragma target 4.5 DOTS_INSTANCING_ON` (applies only when the keyword is on).
// The highest applicable target wins; no target pragma means 2.5. Pragmas from
// other platforms' branches add targets and keyword declarations only.
export function readPragmaFacts(result: PreprocessResult, enabled: ReadonlySet<string> = new Set(), platform?: UnityPlatformId): PragmaFacts {
  let shaderTarget = 0;
  const declaredKeywords = new Set<string>();
  const dynamicKeywords = new Set<string>();
  const stageKeywords = new Map<string, Set<UnityStage>>();
  const allStageKeywords = new Set<string>();
  const facts: PragmaFacts = { shaderTarget: 0, declaredKeywords, dynamicKeywords, stageKeywords, keywordGroups: [], pragmaDefines: {}, kernels: [] };
  const applyPragma = (key: string) => Object.assign(facts.pragmaDefines, pragmaDefines(platform, key) ?? {});
  for (const pragma of result.pragmas) {
    if (!pragma.honored) continue;
    const words = pragma.text.split(/\s+/).filter(Boolean);
    const directive = words[0] ?? "";
    if (pragma.otherPlatform && directive !== "target" && !UNITY_SHORTCUT_PRAGMA_KEYWORDS[directive] && !declaresKeywords(directive)) continue;
    if (directive === "target" && words[1]) {
      const m = /^(\d+)\.(\d+)$/.exec(words[1]);
      const required = words.slice(2);
      if (m && required.every((k) => enabled.has(k))) shaderTarget = Math.max(shaderTarget, Number(m[1]) * 10 + Number(m[2]));
      continue;
    }
    if (directive === "use_dxc" || directive === "enable_cbuffer") {
      applyPragma(directive);
      continue;
    }
    if (directive === "require") {
      for (const cap of words.slice(1)) {
        const key = REQUIRE_PRAGMAS[cap.toLowerCase()] ?? (/^wave/i.test(cap) ? REQUIRE_PRAGMAS.wavebasic : undefined);
        if (key) applyPragma(key);
      }
      continue;
    }
    if (directive === "kernel") {
      const kernel = kernelPragma(pragma.text);
      if (kernel) facts.kernels.push({ ...kernel, line: pragma.line });
      continue;
    }
    if (directive === "instancing_options") {
      for (const option of words.slice(1)) instancingOptionDefines(option, facts);
      continue;
    }
    const shortcut = UNITY_SHORTCUT_PRAGMA_KEYWORDS[directive];
    if (shortcut) {
      for (const keyword of shortcut) declaredKeywords.add(keyword);
      continue;
    }
    if (!declaresKeywords(directive)) continue;
    const target = directive.startsWith("dynamic_branch") ? dynamicKeywords : declaredKeywords;
    const stage = STAGE_PRAGMA_SUFFIX.exec(directive)?.[1] as UnityStage | undefined;
    if (target === declaredKeywords) {
      const options = words.slice(1).map((w) => (/^_+$/.test(w) ? "_" : w)).filter((w) => w === "_" || /^[A-Za-z_][A-Za-z0-9_]*$/.test(w));
      // `shader_feature X` is `shader_feature _ X`; `multi_compile X` has no off variant.
      if (directive.startsWith("shader_feature") && options.length === 1 && options[0] !== "_") options.unshift("_");
      if (options.length > 0) facts.keywordGroups.push({ options });
    }
    for (const word of words.slice(1)) {
      if (/^_+$/.test(word)) continue;
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(word)) continue;
      target.add(word);
      if (!stage) allStageKeywords.add(word);
      else if (!stageKeywords.has(word)) stageKeywords.set(word, new Set([stage]));
      else stageKeywords.get(word)!.add(stage);
    }
  }
  for (const keyword of allStageKeywords) stageKeywords.delete(keyword);
  // Enabling INSTANCING_ON or a stereo keyword raises the target (measured: 2.5 -> 3.5).
  for (const keyword of enabled) {
    const minimum = MEASURED.keywordTargetMinimum[keyword];
    if (minimum && (declaredKeywords.has(keyword) || IMPLICIT_KEYWORD_SET.has(keyword))) shaderTarget = Math.max(shaderTarget || 25, minimum);
  }
  facts.shaderTarget = shaderTarget || 25;
  facts.kernels = uniqueKernels(facts.kernels);
  return facts;
}

/**
 * Keywords enabled in the unit, as Unity picks a variant (measured,
 * tests/material-defaults.unity.json): of the requested keywords of a group
 * the first one it lists, whatever layer or order they were turned on in, and
 * without any the first option of a group that has no "_".
 */
export function effectiveKeywords(facts: Pick<PragmaFacts, "keywordGroups">, requested: readonly string[]): Set<string> {
  const asked = new Set(requested);
  const used = new Set<string>();
  const displaced = new Set<string>();
  for (const { options } of facts.keywordGroups) {
    const [first, ...others] = options.filter((option) => asked.has(option));
    if (first !== undefined) used.add(first);
    else if (!options.includes("_")) used.add(options[0]);
    // Another group can still use it.
    for (const other of others) displaced.add(other);
  }
  return new Set([...requested.filter((keyword) => used.has(keyword) || !displaced.has(keyword)), ...used]);
}

// The LightModes Unity names in a macro, `UNITY_PASS_META` for "Meta", in any
// case and in every stage (measured with Unity 6000.7.1); URP's own, such as
// UniversalForward, give none.
const PASS_MACRO_LIGHT_MODE = /^(?:ForwardBase|ForwardAdd|Deferred|ShadowCaster|Meta|MotionVectors)$/i;

function lightModeDefines(lightMode: string | null): Record<string, string> {
  return lightMode && PASS_MACRO_LIGHT_MODE.test(lightMode) ? { [`UNITY_PASS_${lightMode.toUpperCase()}`]: "1" } : {};
}

export function preprocessUnityPass(input: PassUnitInput): { result: PreprocessResult; facts: PragmaFacts } | null {
  return finishSteps(preprocessUnityPassSteps(input, false));
}

export function* preprocessUnityPassSteps(input: PassUnitInput, interruptible = true):
  Generator<void, { result: PreprocessResult; facts: PragmaFacts } | null> {
  const structure = input.structure ?? parseShaderLab(input.file);
  const segments = passSegments(input.file, structure, input.subShaderIndex, input.passIndex, input.assumedInclude);
  if (!segments) return null;
  const { lightMode } = structure.subShaders[input.subShaderIndex].passes[input.passIndex];
  return yield* preprocessUnityProgramSteps({ ...input, segments, extraDefines: { ...lightModeDefines(lightMode), ...input.extraDefines } }, interruptible);
}

type ProgramUnitInput = Omit<PassUnitInput, "file" | "structure" | "subShaderIndex" | "passIndex" | "assumedInclude"> & { segments: Segment[] }
  // `kernel`: the name of the one to compile, the first when there is no such kernel.
  & ({ wholeFile?: false; kernel?: undefined } | { wholeFile: true; stage: WholeFileStage; kernel?: string });

/** A Unity shader program assembled from source segments with their own coordinates. `kernel`: the one it is compiled for. */
export function* preprocessUnityProgramSteps(input: ProgramUnitInput, interruptible = true):
  Generator<void, { result: PreprocessResult; facts: PragmaFacts; kernel: Kernel | null }> {
  const { segments, platform, settings, editorVersion } = input;
  const readFacts = (enabled: ReadonlySet<string>) => readPragmaFacts(result, enabled, platform);
  const kernelIn = ({ kernels }: PragmaFacts) => (input.stage === "compute" ? kernels.find(({ name }) => name === input.kernel) ?? kernels[0] : undefined) ?? null;
  const base = (shaderTarget: number): Record<string, string> => ({
    ...(input.wholeFile ? wholeFilePredefines({ platform, stage: input.stage, settings, editorVersion })
      : unityPredefines({ platform, stage: input.stage, shaderTarget, settings, editorVersion })),
    ...Object.fromEntries(input.keywords.filter((k) => NAMED_DEFINE_SET.has(k)).map((k) => [k, "1"])),
    ...(input.extraDefines ?? {}),
  });
  let generated: Segment | null = null;
  const run = (predefined: Record<string, string>) => preprocessSteps({
    segments: generated ? [generated, ...segments] : segments,
    predefined,
    resolveInclude: input.resolveInclude,
    loadFile: input.loadFile,
    otherPlatforms: PRAGMA_SCAN_PLATFORMS,
    honorsPragma: input.wholeFile ? wholeFilePragma : undefined,
    incremental: input.incremental,
  }, interruptible);

  // Pragmas (target, keyword declarations) can sit in conditional code and in
  // includes, so iterate until the derived defines stop changing (max 4 runs).
  // vertex output keeps fragment-only `_KEYWORD_DECLARED` defines).
  const derive = (facts: PragmaFacts): Record<string, string> => {
    const predefined: Record<string, string> = base(facts.shaderTarget);
    // Only DXC compiles ray tracing (measured with Unity).
    const compiler = input.stage === "raytracing" ? pragmaDefines(platform, "use_dxc") : null;
    changeDefines(predefined, { ...compiler, ...facts.pragmaDefines, ...kernelIn(facts)?.macros });
    for (const keyword of facts.declaredKeywords) {
      const stages = facts.stageKeywords.get(keyword);
      if (stages && !stages.has(input.stage)) continue;
      predefined[`${keyword}_KEYWORD_DECLARED`] = KEYWORD_DECLARED_VALUE;
    }
    // One dynamic_branch pragma decides, whatever else declares the keyword and whichever stage it names (measured with Unity).
    for (const keyword of facts.dynamicKeywords) predefined[`${keyword}_KEYWORD_DECLARED`] = DYNAMIC_KEYWORD_DECLARED_VALUE;
    for (const keyword of effectiveKeywords(facts, input.keywords)) {
      const declared = facts.declaredKeywords.has(keyword) || IMPLICIT_KEYWORD_SET.has(keyword);
      if (declared && !facts.dynamicKeywords.has(keyword)) predefined[keyword] = "1";
    }
    return predefined;
  };
  const signature = (defines: Record<string, string>) => Object.entries(defines).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join(";");

  const enabledIn = (defines: Record<string, string>, wanted: Iterable<string>) => new Set([...wanted].filter((k) => defines[k] === "1"));
  let predefined: Record<string, string> = base(25);
  let result = yield* run(predefined);
  let facts = readFacts(enabledIn(predefined, input.keywords));
  for (let iteration = 0; iteration < 3; iteration += 1) {
    const next = derive(facts);
    const wanted = effectiveKeywords(facts, input.keywords);
    const definedKeywords = new Set(Object.keys(next).filter((k) => wanted.has(k)));
    const constantKeywords = [...facts.declaredKeywords, ...facts.dynamicKeywords].filter((k) => !definedKeywords.has(k));
    const nextGenerated = dynamicBranchSegment(unityBuiltinConstants(platform, next), new Set(constantKeywords), new Set(input.keywords));
    const generatedChanged = (nextGenerated?.file.text ?? "") !== (generated?.file.text ?? "");
    if (signature(next) === signature(predefined) && !generatedChanged) break;
    generated = nextGenerated;
    predefined = next;
    result = yield* run(predefined);
    facts = readFacts(enabledIn(predefined, effectiveKeywords(facts, input.keywords)));
  }
  return { result, facts, kernel: kernelIn(facts) };
}
