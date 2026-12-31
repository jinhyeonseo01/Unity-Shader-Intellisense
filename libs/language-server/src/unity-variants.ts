// Which program a message of Unity's shader compiler is about, as its text
// names it, and the messages of one pass for the report of a variant check.
import type { PassId } from "@clerin/shader-engine/unit/unity-pass-unit";
import type { CheckedPass } from "./indexing/variant-check";
import type { UnityVariant, UnityVariantMessage } from "./protocol";
import type { CompiledMessage } from "./unity-messages";

const VARIANT = /^Compiling Subshader: (\d+), Pass: (.*), (\w+) program with (.*)$/;
/** The keywords are those that the stage tests. */
export type UnityProgram = { subShader: number; passName: string; stage: string; keywords: string[] };

export function programOf(variant: string): UnityProgram | null {
  const [, subShader, passName, stage, names] = VARIANT.exec(variant) ?? [];
  return subShader === undefined ? null : { subShader: Number(subShader), passName, stage, keywords: names === "<no keywords>" ? [] : names.split(" ").sort() };
}

/** `name`: null for a pass without one. */
export const isPassOf = ({ subShader, passName }: UnityProgram, id: PassId, name: string | null) =>
  subShader === id.subShader && passName.toLowerCase() === (name ?? `<Unnamed Pass ${id.pass}>`).toLowerCase();

/** The messages that name a checked pass, with the variants of it they name. A name that two passes have tells neither. */
export function messagesOfPass(pass: Pick<CheckedPass, "shader" | "id" | "name" | "groups" | "combinations">, told: readonly CompiledMessage[]): UnityVariantMessage[] {
  const { shader, id, name, groups, combinations } = pass;
  if (!id) return [];
  const variantOf = (text: string): UnityVariant[] => {
    const program = programOf(text);
    if (!program || !isPassOf(program, id, name)) return [];
    const { stage, keywords } = program;
    const tested = new Set(groups.filter((group) => group.stage === "all" || group.stage === stage.toLowerCase()).flatMap(({ options }) => options));
    const combination = combinations.findIndex((item) => item.keywords.filter((keyword) => tested.has(keyword)).sort().join(" ") === keywords.join(" "));
    return [{ stage, keywords, combination: combination < 0 ? null : combination }];
  };
  return told.flatMap(({ fileId, uri, range: { start }, message: { shader: compiled, severity, message, variants, platforms } }) => {
    const own = compiled === shader ? variants.flatMap(variantOf) : [];
    return own.length ? [{ fileId, uri, line: start.line, character: start.character, severity: severity === "Error" ? "error" as const : "warning" as const, message, platforms, variants: own }] : [];
  });
}
