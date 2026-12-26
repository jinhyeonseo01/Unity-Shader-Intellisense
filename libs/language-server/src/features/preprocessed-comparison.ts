// The program a line is analyzed in as the extension and as Unity preprocess
// it, for an editor that shows two texts side by side. Unity writes another
// layout, so both are laid out anew from their tokens.
import { fileURLToPath } from "node:url";
import { lex } from "@clerin/shader-engine/lexer/lexer";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { assetOfShader } from "../project/graph-shaders";
import type { DocumentContext } from "../project/project-analyses";
import type { UnityAnswer, UnityVariantRequest } from "../project/unity-bridge";
import { unityPlatform } from "../project/unity-platforms";
import type { PreprocessedComparison } from "../protocol";
import { shaderContext } from "./shader-context";

type Unity = {
  /** The open documents that are not as on the disk. */
  unsaved: readonly string[];
  ask(projectRoot: string, stage: UnityVariantRequest): Promise<UnityAnswer>;
};

export async function preprocessedComparison(
  context: DocumentContext, line: number, { unsaved, ask }: Unity, current: () => boolean,
): Promise<PreprocessedComparison | null> {
  const { service, files, fileId, profile, project } = context;
  const found = await service.preprocessed(fileId, line + 1, profile, current);
  if (!found?.pass || !current()) return null;
  const { shader, pass, platform: { id }, keywords } = await shaderContext(context, line, current);
  const platform = unityPlatform(id);
  if (!shader || !current()) return null;
  if (!platform) return { refusal: "platform" };
  if (unsaved.some((uri) => found.first.has(files.fileIdOf(fileURLToPath(uri)) ?? ""))) return { refusal: "unsaved" };
  // The analysis reads every pass as its fragment stage.
  const answer = await ask(project.root, {
    asset: assetOfShader(shader), ...found.pass, passName: "", stage: "fragment", keywords: keywords.flatMap(({ applied }) => applied.value ? [applied.value] : []), ...platform,
  });
  if (answer.error !== null) return { refusal: answer.error };
  const { text } = answer.content;
  return { shader, pass, ...sideBySide(found.text, typeof text === "string" ? text : "") };
}

/** Unity declares the keywords of `dynamic_branch` in a buffer, which the analysis reads as off: that is no difference in the code. */
export function sideBySide(own: string, unity: string): { own: string; unity: string } {
  if (!unity) return { own: laidOut(own), unity };
  const theirs = laidOut(unity);
  const [declared = ""] = /^cbuffer UnityDynamicKeywords \{\n[^}]*\};\n/m.exec(theirs) ?? [];
  const dynamic = new Set(declared.match(/\w+(?=;)/g));
  return { own: laidOut(own).split("\n").filter((line) => !dynamic.has(CONSTANT.exec(line)?.[1] ?? "")).join("\n"), unity: theirs.replace(declared, "") };
}

const CONSTANT = /^static const int (\w+) = 0;$/;
const TIGHT_BEFORE = new Set([";", ",", ")", "]", ".", "["]);
const TIGHT_AFTER = new Set(["(", "[", "."]);
const SPACED_CALLS = new Set(["if", "for", "while", "switch", "return"]);

/** One statement a line, without the directives that are left. The constants of keywords that are off come in no order that means anything. */
export function laidOut(text: string): string {
  const tokens = lex(new SourceFile("", text.replace(/^[ \t]*#[ \t]*(?:line|pragma)\b.*$/gm, ""))).filter(({ kind }) => kind !== "eof");
  const lines: string[] = [];
  let current = "";
  let braces = 0;
  let parentheses = 0;
  let previous = "";
  const end = () => {
    if (current) lines.push("    ".repeat(braces) + current);
    current = "";
  };
  for (const { text: token, kind } of tokens) {
    if (token === "}") {
      end();
      braces = Math.max(0, braces - 1);
    }
    if (token === ";" && !current && lines.at(-1)?.endsWith("}")) {
      lines[lines.length - 1] += ";";
      continue;
    }
    const call = token === "(" && /\w$/.test(previous) && !SPACED_CALLS.has(previous);
    current += (current && !TIGHT_BEFORE.has(token) && !TIGHT_AFTER.has(previous) && !call ? " " : "") + token;
    previous = token;
    if (kind !== "punct") continue;
    if (token === "(") parentheses++;
    if (token === ")") parentheses--;
    if (token === "{" || token === "}" || (token === ";" && parentheses <= 0)) end();
    if (token === "{") braces++;
  }
  end();
  return [...lines.filter((item) => CONSTANT.test(item)).sort(), ...lines.filter((item) => !CONSTANT.test(item)), ""].join("\n");
}
