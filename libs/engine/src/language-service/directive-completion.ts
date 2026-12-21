import catalog from "../../data/unity-language-catalog.json" with { type: "json" };
import { fileTokens } from "../lexer/lexer";
import { parseKeywordGroups } from "../profile/build-profile";
import type { UnitServices } from "../services/services";
import type { SourceFile } from "../text/source-file";
import { prefixItems, type CompletionItem } from "./completion";

const directives = ["define", "undef", "if", "ifdef", "ifndef", "elif", "else", "endif",
  "include", "include_with_pragmas", "pragma", "line", "error", "warning"];

const ENTRY_POINTS = ["vertex", "fragment", "geometry", "hull", "domain", "kernel"];
const TARGETS = ["2.0", "2.5", "3.0", "3.5", "4.0", "4.5", "4.6", "5.0"];
const REQUIREMENTS = ["interpolators10", "interpolators15", "interpolators32", "mrt4", "mrt8", "derivatives",
  "samplelod", "fragcoord", "integers", "2darray", "cubearray", "instancing", "geometry", "compute",
  "randomwrite", "tesshw", "tessellation", "msaatex", "sparsetex", "framebufferfetch", "setrtarrayindexfromanyshader",
  "inlineraytracing"];
const RENDERERS = ["d3d11", "glcore", "gles3", "metal", "vulkan", "webgpu", "playstation", "ps5", "xboxone", "xboxseries", "switch", "switch2"];
const INSTANCING = ["assumeuniformscaling", "nolodfade", "nolightprobe", "nolightmap", "renderinglayer",
  "maxcount:", "forcemaxcount:", "procedural:"];

export function directiveAt(file: SourceFile, line: number, col: number) {
  const before = file.lineText(line).slice(0, col - 1);
  const match = /^(\s*)#\s*([A-Za-z_][A-Za-z_0-9]*)?(.*)$/.exec(before);
  if (!match) return;
  const hash = file.offsetOf({ line, col: match[1].length + 1 });
  const tokens = fileTokens(file);
  // A # at the start of a line can still be inside a block comment.
  if (!tokens.some((token) => token.start === hash && token.kind === "hash")) return;
  return { name: match[2] ?? "", rest: match[3] };
}

export function directiveCompletions(file: SourceFile, line: number, col: number, directive: string, rest: string,
  services?: UnitServices | null): CompletionItem[] {
  const after = file.lineText(line).slice(col - 1);
  const candidates = (names: Iterable<string>, word: string, kind: string, suffix = /^\w*/.exec(after)![0]) =>
    prefixItems(names, kind, word, suffix, col);
  if (!rest) return candidates(directives, directive, "keyword");
  if (/\/\/|\/\*/.test(rest)) return [];
  const result = services?.unit.result;
  const groups = result ? parseKeywordGroups(result.pragmas.filter((pragma) => pragma.honored
    && (pragma.fileId !== file.fileId || pragma.line !== line))) : [];
  const keywords = groups.filter((group) => group.kind !== "dynamic_branch")
    .flatMap((group) => group.options).filter((name) => name !== "_");
  if (directive === "pragma") {
    const pragma = /^\s+(\w*)(?:\s+(.*))?$/.exec(rest);
    if (!pragma) return [];
    if (pragma[2] === undefined) return candidates(catalog.keywords.pragmaDirectives, pragma[1], "keyword");
    const name = pragma[1];
    const args = pragma[2];
    const word = /[\w.]*$/.exec(args)![0];
    const earlier = args.slice(0, args.length - word.length).trim();
    const used = new Set(earlier.split(/[\s:]+/));
    const unused = (names: string[]) => names.filter((item) => !used.has(item.replace(/:$/, "")));
    const functions = services?.unit.ast.decls.flatMap((decl) => decl.kind === "FunctionDecl" && decl.body ? [decl.name] : []) ?? [];
    if (ENTRY_POINTS.includes(name)) return !earlier ? candidates(functions, word, "function") : [];
    if (name === "target") return !earlier ? candidates(TARGETS, word, "value", /^[\w.]*/.exec(after)![0])
      : candidates(unused(keywords), word, "macro");
    if (name === "require") return earlier.includes(":") ? candidates(unused(keywords), word, "macro")
      : candidates(unused(REQUIREMENTS), word, "value");
    if (name === "only_renderers" || name === "exclude_renderers") return candidates(unused(RENDERERS), word, "value");
    if (name === "instancing_options") {
      if (/\bprocedural:\s*$/.test(earlier)) return candidates(functions, word, "function");
      if (/\b(?:maxcount|forcemaxcount):\s*$/.test(earlier)) return [];
      return candidates(unused(INSTANCING), word, "value", /^[\w]*:?/.exec(after)![0]);
    }
    if (/^(?:multi_compile|shader_feature)(?:_(?:local|vertex|fragment|hull|domain|geometry|raytracing))*$/.test(name)) {
      return candidates(unused(["_", ...keywords]), word, "macro");
    }
    if (name === "skip_variants" || name === "dynamic_branch" || name === "dynamic_branch_local") {
      return candidates(unused(name.startsWith("dynamic_branch") ? groups.flatMap((group) => group.options)
        .filter((item) => item !== "_") : keywords), word, "macro");
    }
    return [];
  }
  if (["if", "elif", "ifdef", "ifndef"].includes(directive)) {
    const word = /[A-Za-z_][A-Za-z_0-9]*$/.exec(rest)?.[0] ?? "";
    const predefined = [...(result?.finalMacros ?? [])].filter(([, macro]) => macro.predefined).map(([name]) => name);
    return candidates([...keywords, ...predefined], word, "macro");
  }
  return [];
}
