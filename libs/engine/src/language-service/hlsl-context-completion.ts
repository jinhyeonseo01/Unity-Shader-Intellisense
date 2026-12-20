import catalog from "../../data/unity-language-catalog.json" with { type: "json" };
import { scopeAt } from "../bind/binder";
import { fileTokens } from "../lexer/lexer";
import type { UnitServices } from "../services/services";
import type { SourceFile } from "../text/source-file";
import { prefixItems, type CompletionItem } from "./completion";

const SEMANTICS = [...new Map([...catalog.keywords.semantics, "COLOR1",
  ...Array.from({ length: 16 }, (_, i) => "TEXCOORD" + i),
  ...Array.from({ length: 8 }, (_, i) => "SV_Target" + i),
].reverse().map((name) => [name.toLowerCase(), name])).values()];

export function semanticCompletions(services: UnitServices, file: SourceFile, line: number, col: number): CompletionItem[] | undefined {
  const text = file.lineText(line);
  const hit = /:\s*(\w*)$/.exec(text.slice(0, col - 1));
  if (!hit) return;
  const offset = file.lineStartOffset(line) + hit.index;
  const { ast, result } = services.unit;
  const site = ast.semanticSites.find(({ colon }) => {
    const token = result.tokens[colon];
    return !token.expansion && token.fileId === file.fileId && token.start === offset;
  });
  if (!site) return;
  const dxrSemantic = /^sv_(?:raypayload|intersectionattributes)$/i;
  if (services.unit.rayTracing && site.role === "parameter") {
    return prefixItems(SEMANTICS, "value", hit[1], /^\w*/.exec(text.slice(col - 1))![0], col,
      (name) => dxrSemantic.test(name) ? 0 : 1);
  }
  const stages = new Set(result.pragmas.flatMap((pragma) => {
    const [stage, entry] = pragma.text.split(/\s+/);
    return pragma.honored && entry === site.owner ? [stage] : [];
  }));
  const fragmentReturn = site.role === "return" && stages.has("fragment");
  const preferred = site.role === "return"
    ? fragmentReturn ? /^sv_(?:depth|coverage)/i : /^sv_position$/i
    : stages.has("fragment") ? /^sv_(?:position|isfrontface|sampleindex)|^texcoord/i
    : stages.has("kernel") ? /^sv_(?:dispatchthreadid|groupid|groupindex|groupthreadid)$/i
    : /^(?:position|normal|tangent|texcoord|color|sv_vertexid|sv_instanceid)/i;
  return prefixItems(SEMANTICS.filter((name) => !dxrSemantic.test(name)), "value", hit[1], /^\w*/.exec(text.slice(col - 1))![0], col,
    (name) => (fragmentReturn && /^sv_target/i.test(name)) ? 0 : preferred.test(name) ? 1 : 2);
}

export function snippet(label: string, text: string, col: number): CompletionItem {
  return { label, kind: "snippet", detail: "", sortText: "9" + label, snippet: true,
    edit: { startCol: col, endCol: col, text } };
}

export function hlslSnippets(services: UnitServices, file: SourceFile, line: number, col: number): CompletionItem[] {
  if (file.lineText(line).trim()) return [];
  const offset = file.offsetOf({ line, col });
  const before = services.tokenBefore(file.fileId, offset);
  if (scopeAt(services.unit.bound, before) !== 0) return [];
  const { result } = services.unit;
  let priorEnd = 0;
  for (const token of fileTokens(file)) {
    if (token.kind === "eof" || token.end > offset) break;
    priorEnd = token.end;
  }
  const trivia = file.text.slice(priorEnd, offset);
  if (/\/\*(?:(?!\*\/)[\s\S])*$/.test(trivia)) return [];
  const snippets: CompletionItem[] = [];
  if (result.finalMacros.has("CBUFFER_START") && result.finalMacros.has("CBUFFER_END")) {
    snippets.push(snippet("CBUFFER_START(UnityPerMaterial)", "CBUFFER_START(UnityPerMaterial)\n    $0\nCBUFFER_END", col));
  }
  if (result.finalMacros.has("TEXTURE2D") && result.finalMacros.has("SAMPLER")) {
    snippets.push(snippet("TEXTURE2D / SAMPLER", "TEXTURE2D(\${1:_BaseMap});\nSAMPLER(sampler$1);\n$0", col));
  }
  return snippets;
}
