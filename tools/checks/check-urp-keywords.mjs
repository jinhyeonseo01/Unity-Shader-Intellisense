// The keywords URP's C# turns on and off for every shader, against the rules
// of the rendering environment (libs/engine/src/profile/environment-rules.ts).
// Fails on a keyword that has no rule and is not in LEFT_OUT, on a rule whose
// keyword is no longer switched, and on code that switches keywords and is not
// what it was when the rules were last read against it (urp-keywords.json).
// Of that code it tells first where the condition of a keyword is another one,
// then where only the function around it changed: a value the condition uses
// can be worked out otherwise there.
//
//   node tools/checks/check-urp-keywords.mjs [--packages <folder>] [--update]
//
// `--packages`: a folder with URP and Core and their C#: a project's
// Library/PackageCache, or BuiltInPackages of an editor. The shader sources in
// Packages/ have no C#, so `pnpm verify` does not run this; run it when the
// packages are updated, for a patch too. `--update` records the code as read.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { urpVersionOf } from "../../libs/engine/src/profile/urp-versions.ts";
import { ruleKeywords } from "../_lib/rule-keywords.ts";
import { resolveRepoRootFromTool } from "../_lib/tool-paths.mjs";

const REPO_ROOT = resolveRepoRootFromTool(import.meta.url);
const RECORD = path.join(import.meta.dirname, "urp-keywords.json");
const PACKAGES = ["com.unity.render-pipelines.universal", "com.unity.render-pipelines.core"];

/** Keywords without a rule, by the reason. */
const LEFT_OUT = {
  "only while the Rendering Debugger is used": ["DEBUG_DISPLAY", "_DEBUG_ENVIRONMENTREFLECTIONS_OFF"],
  "XR, which no setting file tells": [
    "STEREO_INSTANCING_ON", "STEREO_MULTIVIEW_ON", "XR_OCCLUSION_MESH_COMBINED", "DISABLE_TEXTURE2D_X_ARRAY", "_FOVEATED_RENDERING_NON_UNIFORM_RASTER",
    "APPLICATION_SPACE_WARP_MOTION_TRANSPARENT", "META_QUEST_LIGHTUNROLL", "META_QUEST_ORTHO_PROJ",
  ],
  "URP's Surface Cache GI, which is compiled in the editor only": ["_SCREEN_SPACE_IRRADIANCE"],
  "set for one light or one draw, not for the frame": ["_CASTING_PUNCTUAL_LIGHT_SHADOW", "_DIRECTIONAL", "_POINT", "_SPOT", "_DEFERRED_FIRST_LIGHT", "_DEFERRED_MAIN_LIGHT", "_DEFERRED_MIXED_LIGHTING"],
  "for the shaders that draw decals": ["_DECAL_LAYERS", "_DECAL_NORMAL_BLEND_LOW", "_DECAL_NORMAL_BLEND_MEDIUM", "_DECAL_NORMAL_BLEND_HIGH"],
  "for URP's own full-screen, sky, flare and 2D shaders": [
    "_DEPTH_MSAA_2", "_DEPTH_MSAA_4", "_DEPTH_MSAA_8", "_OUTPUT_DEPTH", "_LINEAR_TO_SRGB_CONVERSION", "SCREEN_COORD_OVERRIDE", "PRE_EXPOSE_SKY",
    "FLARE_COMPUTE_OCCLUSION", "FLARE_HAS_OCCLUSION", "FLARE_INVERSE_SDF", "FLARE_OPENGL3_OR_OPENGLCORE", "NOT_TRANSFORMABLE",
  ],
  "for a Render Objects pass that reads depth as an input attachment": ["_DEPTH_AS_INPUT_ATTACHMENT", "_DEPTH_AS_INPUT_ATTACHMENT_MSAA"],
};
/** Rules whose keyword the engine turns on, not URP's C#. */
const BY_THE_ENGINE = ["FOG_LINEAR", "FOG_EXP", "FOG_EXP2"];

const { values: options } = parseArgs({
  options: { packages: { type: "string", default: path.join(REPO_ROOT, "tools/oracle/unity-project/Library/PackageCache") }, update: { type: "boolean", default: false } },
});

/** A package in the folder; PackageCache writes a hash behind the name. */
function packageIn(folder, name) {
  const found = fs.existsSync(folder) ? fs.readdirSync(folder).find((entry) => entry === name || entry.startsWith(`${name}@`)) : undefined;
  if (!found || !fs.existsSync(path.join(folder, found, "Runtime"))) {
    console.error(`${name} with its C# is not in ${folder}. Give the folder with --packages.`);
    process.exit(2);
  }
  return { name: name.split(".").at(-1), root: path.join(folder, found), version: JSON.parse(fs.readFileSync(path.join(folder, found, "package.json"), "utf8")).version };
}

/** The text with its comments blanked, so that places stay the same. */
const withoutComments = (text) => text.replace(/@"(?:[^"]|"")*"|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
  (found) => (found.startsWith("/") ? found.replace(/[^\n]/g, " ") : found));

/** The member of a type that has the place: its name, its text and where that starts. */
function memberAt(text, at) {
  const open = [];
  let from = 0;
  for (const { 0: sign, index } of text.slice(0, at).matchAll(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|[{};]/g)) {
    if (sign === "{") open.push({ start: from, brace: index, header: text.slice(from, index).replace(/^\s*#.*$/gm, "").replace(/\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim() });
    else if (sign === "}") open.pop();
    if (/^[{};]$/.test(sign)) from = index + 1;
  }
  const member = open.find(({ header }) => !/\b(?:namespace|class|struct|interface|record)\b/.test(header));
  if (!member) return { name: "", text: text.slice(text.lastIndexOf("\n", at) + 1, text.indexOf("\n", at)), start: text.lastIndexOf("\n", at) + 1 };
  let depth = 0;
  let end = text.length;
  for (const { 0: sign, index } of text.slice(member.brace).matchAll(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|[{}]/g)) {
    if (sign === "{") depth++;
    else if (sign === "}" && --depth === 0) {
      end = member.brace + index + 1;
      break;
    }
  }
  return { name: /(\w+)\s*(?:<[^()]*>)?\s*\(/.exec(member.header)?.[1] ?? member.header.split(" ").at(-1), text: text.slice(member.start, end), start: member.start };
}

const oneLine = (text) => text.replace(/^\s*#.*$/gm, "").replace(/\s+/g, " ").trim();

/** The text up to the parenthesis that closes the one it is in. */
function toClosing(text) {
  let depth = 0;
  for (const { 0: sign, index } of text.matchAll(/"(?:\\.|[^"\\\n])*"|[()]/g)) {
    if (sign === "(") depth++;
    else if (sign === ")" && depth-- === 0) return text.slice(0, index);
  }
  return text;
}

/** What the statements around a place in a member test, from the outside in. An `else` also has what was tested before it. */
function testsAt(member, at) {
  const open = [];
  let from = 0;
  // Of the block that closed last at each depth, for the `else` behind it.
  const closed = [];
  const header = (text, depth) => {
    const statement = oneLine(text);
    return /^else\b/.test(statement) && closed[depth] ? `${closed[depth]} ${statement}` : statement;
  };
  for (const { 0: sign, index } of member.slice(0, at).matchAll(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\([^(){};]*\)|[{};]/g)) {
    if (!/^[{};]$/.test(sign)) continue;
    if (sign === "{") open.push(header(member.slice(from, index), open.length));
    else if (sign === "}") closed[open.length - 1] = open.pop();
    from = index + 1;
  }
  return [...open.slice(1), header(member.slice(from, at).replace(/(?:\w+\.)+$/, ""), open.length)].filter((text) => /^(?:if|else|switch|case|for|foreach|while)\b/.test(text));
}

const packages = PACKAGES.map((name) => packageIn(options.packages, name));
const sources = packages.flatMap(({ name, root }) => fs.readdirSync(path.join(root, "Runtime"), { recursive: true })
  .filter((file) => file.endsWith(".cs"))
  .map((file) => ({ file: `${name}/Runtime/${file.replaceAll("\\", "/")}`, text: withoutComments(fs.readFileSync(path.join(root, "Runtime", file), "utf8").replace(/^\uFEFF/, "")) })));

// Names of keywords: `const string X = "..."` and `GlobalKeyword X = GlobalKeyword.Create(...)`.
const strings = new Map();
for (const { text } of sources) {
  const body = /\bclass ShaderKeywordStrings\b/.exec(text);
  for (const [, name, value] of body ? text.slice(body.index).matchAll(/\bconst string (\w+) = "(\w+)"/g) : []) strings.set(name, value);
}
const globals = new Map();
for (const { text } of sources) {
  for (const [, name, keyword] of text.matchAll(/\bGlobalKeyword (\w+) = GlobalKeyword\.Create\(ShaderKeywordStrings\.(\w+)\)/g)) globals.set(name, strings.get(keyword));
}

/** The keyword an argument names, or the argument itself where only running the code would tell. */
function keywordOf(argument, text) {
  const literal = /^"(\w+)"$/.exec(argument)?.[1];
  if (literal) return literal;
  const [, holder, name] = /^(?:(\w+)\.)?(\w+)$/.exec(argument) ?? [];
  if (holder === "ShaderGlobalKeywords") return globals.get(name);
  if (holder === "ShaderKeywordStrings") return strings.get(name);
  const made = name && new RegExp(`\\b${holder ? `${holder}\\.` : ""}${name} = (?:GlobalKeyword\\.Create\\()?(?:"(\\w+)"|ShaderKeywordStrings\\.(\\w+))`);
  // A name of its own is made in the same file; one of another type can be made in any.
  const found = made && (made.exec(text) ?? (holder && sources.map((source) => made.exec(source.text)).find(Boolean)));
  return found ? found[1] ?? strings.get(found[2]) : undefined;
}

// Calls on a command buffer or on Shader with the keyword alone switch it for
// every shader; with a material or a compute shader before it, for that one.
const CALLS = [
  /\bShader\.(?:Enable|Disable|Set)Keyword\(([^,()]+)/g,
  /\b(?:Enable|Disable)ShaderKeyword\(([^,()]+)\)\s*;/g,
  /\bcmd\w*\.(?:Enable|Disable)Keyword\(([^,()]+)\)\s*;/gi,
  /\bcmd\w*\.SetKeyword\(([^,()]+),[^,;]+\)\s*;/gi,
  /\bCoreUtils\.SetKeyword\(\w*cmd\w*,\s*([^,()]+)/gi,
  /\b(?:cmd\w*)\.SetKeyword\((ShaderGlobalKeywords\.\w+)/gi,
];

/** What a call sets the keyword to: the argument behind it, or what the name of the call says. */
function valueOf(call, argument) {
  const name = /(Enable|Disable|Set)(?:Shader)?Keyword\(/.exec(call);
  if (name[1] !== "Set") return String(name[1] === "Enable");
  const given = toClosing(call.slice(name.index + name[0].length));
  return oneLine(given.slice(given.indexOf(argument) + argument.length).replace(/^\s*,/, ""));
}

const places = {};
const switched = new Set();
for (const { file, text } of sources) {
  // The wrappers of a command buffer pass on what they are given.
  if (/\/CommandBuffers\/|\/Utilities\/CoreUtils\.cs$/.test(file)) continue;
  const at = new Map(CALLS.flatMap((call) => [...text.matchAll(call)].map((found) => [found.index, found[1].trim()])));
  for (const [index, argument] of [...at].sort(([a], [b]) => a - b)) {
    const keyword = keywordOf(argument, text);
    if (keyword) switched.add(keyword);
    const member = memberAt(text, index);
    const tests = testsAt(member.text, index - member.start);
    const condition = `${valueOf(text.slice(index), argument)}${tests.length ? ` | ${tests.join(" | ")}` : ""}`;
    let place = `${file} ${member.name}`.trim();
    const hash = createHash("sha1").update(member.text.replace(/\s+/g, " ")).digest("hex").slice(0, 12);
    for (let next = 2; places[place] && places[place].hash !== hash; next++) place = `${file} ${member.name} (${next})`;
    const { conditions } = (places[place] ??= { hash, conditions: {} });
    const known = (conditions[keyword ?? `(${argument})`] ??= []);
    if (!known.includes(condition)) known.push(condition);
  }
}

const leftOut = new Set(Object.values(LEFT_OUT).flat());
/** By the rules of the version in the folder, or of the nearest one that has rules. */
const rules = ruleKeywords(urpVersionOf(packages[0].version));
const problems = [
  ...[...switched].filter((name) => !rules.has(name) && !leftOut.has(name)).sort().map((name) =>
    `${name}: no rule, and not in LEFT_OUT. ${Object.entries(places).filter(([, { conditions }]) => name in conditions).map(([place]) => place).join(", ")}`),
  ...[...rules].filter((name) => !switched.has(name) && !BY_THE_ENGINE.includes(name)).map((name) => `${name}: has a rule, but URP no longer switches it`),
  ...[...leftOut].filter((name) => !switched.has(name)).map((name) => `${name}: in LEFT_OUT, but URP does not switch it`),
  ...[...leftOut].filter((name) => rules.has(name)).map((name) => `${name}: in LEFT_OUT, but has a rule`),
];

const record = fs.existsSync(RECORD) ? JSON.parse(fs.readFileSync(RECORD, "utf8")) : { versions: [], places: {} };
const read = Object.fromEntries(Object.entries(places).sort(([a], [b]) => (a < b ? -1 : 1)));
const changed = [...new Set([...Object.keys(record.places), ...Object.keys(read)])].sort().filter((place) => record.places[place]?.hash !== read[place]?.hash);

/** The conditions of a keyword in the changed places. Code that only moved to another place has the same ones. */
const conditionsIn = (from, name) => changed.flatMap((place) => (from[place]?.conditions[name] ?? []).map((condition) => ({ place, condition })));
const withoutThose = (these, those) => these.filter(({ condition }) => !those.some((other) => other.condition === condition));
const otherwise = [...new Set(changed.flatMap((place) => [record.places, read].flatMap((from) => Object.keys(from[place]?.conditions ?? {}))))].sort().flatMap((name) => {
  const [before, now] = [conditionsIn(record.places, name), conditionsIn(read, name)];
  const [gone, added] = [withoutThose(before, now), withoutThose(now, before)];
  return gone.length || added.length ? [{ name, gone, added }] : [];
});
const told = new Set(otherwise.flatMap(({ gone, added }) => [...gone, ...added].map(({ place }) => place)));

const versions = packages.map(({ name, version }) => `${name} ${version}`).join(", ");
console.log(`${versions}: ${switched.size} keywords switched in ${Object.keys(places).length} places`);
if (problems.length) console.error(`\nKeywords to sort out:\n${problems.map((text) => `  ${text}`).join("\n")}`);
if (changed.length && !options.update) {
  const lines = (sign, found) => found.map(({ place, condition }) => `    ${sign} ${condition}    (${place})`);
  console.error("\nNot as they were read last. Compare them with the rules, then run with --update.");
  if (otherwise.length) {
    console.error(`\nOther conditions, to be read first (- before, + now; the value, then what is tested around it):\n${
      otherwise.flatMap(({ name, gone, added }) => [`  ${name}`, ...lines("-", gone), ...lines("+", added)]).join("\n")}`);
  }
  const around = changed.filter((place) => !told.has(place));
  if (around.length) {
    console.error(`\nThe same conditions in code that changed around them:\n${around.map((place) =>
      `  ${!record.places[place] ? "new" : !read[place] ? "gone" : "changed"}: ${place}: ${Object.keys((read[place] ?? record.places[place]).conditions).join(" ")}`).join("\n")}`);
  }
}
if (options.update && !problems.length) {
  const minor = packages[0].version.split(".").slice(0, 2).join(".");
  fs.writeFileSync(RECORD, `${JSON.stringify({ versions: [...new Set([...record.versions, minor])].sort(), read: versions, places: read }, null, 2)}\n`);
  console.log(`Recorded in ${path.relative(REPO_ROOT, RECORD)}`);
}
process.exitCode = problems.length || (changed.length && !options.update) ? 1 : 0;
