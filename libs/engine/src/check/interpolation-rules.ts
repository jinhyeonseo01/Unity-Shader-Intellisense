// How the position that a fragment stage reads is interpolated.
import type { StructDecl } from "../hlsl/ast";
import { message } from "../text/message";
import type { DataFlow } from "./data-flow";
import type { Entry } from "./entries";
import { tokenSpan, type Unit } from "./finding";
import type { Frame, LiveReport } from "./live-code";
import type { Value } from "./semantic-rules";

/** How URP and HDRP write it. `linear` and `noperspective` go without saying for a position. */
const INTERPOLATED = ["linear", "noperspective", "centroid"];

/** The first token of the field or parameter that is declared at the token. */
function declarationWith({ decls }: Unit["ast"], name: number): number | null {
  const inStruct = ({ fields, nested }: StructDecl): number | null => fields.find(({ declarators }) => declarators.some(({ nameToken }) => nameToken === name))?.first
    ?? nested.map(inStruct).find((first) => first !== null) ?? null;
  for (const decl of decls) {
    if (name < decl.first || name > decl.last) continue;
    if (decl.kind === "StructDecl") return inStruct(decl);
    if (decl.kind === "TypedefDecl" && decl.type.kind === "StructDecl") return inStruct(decl.type);
    if (decl.kind === "FunctionDecl") return decl.params.find(({ nameToken }) => nameToken === name)?.first ?? null;
  }
  return null;
}

/**
 * How the position is interpolated. DXC looks at its declaration alone; FXC
 * drops a position that no output depends on, and takes the shader.
 */
export function interpolationRules({ ast }: Unit, flow: DataFlow, at: LiveReport): (entry: Entry, frame: Frame, inputs: readonly Value[], outputs: readonly Value[]) => void {
  return (entry, frame, inputs, outputs) => {
    const position = inputs.find(({ semantic, index }) => semantic === "SV_POSITION" && index === 0);
    if (!position) return;
    const { token, name, field, within: { parameter, path, words } } = position;
    const flat = words.includes("nointerpolation");
    const depth = outputs.find(({ semantic }) => /^SV_DEPTH(?:LESS|GREATER)EQUAL$/.test(semantic));
    // An input for each sample runs the stage for each sample, where every position is that of one.
    const each = inputs.some(({ semantic, within }) => semantic === "SV_SAMPLEINDEX" || within.words.includes("sample"));
    if (!flat && (!depth || each || words.includes("centroid"))) return;
    const reaches = parameter !== undefined && flow.inputReachesOutput(parameter, path, frame);
    // Where the struct is in another file, the token is that of the parameter: the words there would change every other field too.
    const declared = flat || (field && field.declToken !== token) ? null : declarationWith(ast, token);
    const added = INTERPOLATED.filter((word) => !words.includes(word)).join(" ");
    at(entry, "HLSL_INTERPOLATION", tokenSpan(token), flat ? message(reaches ? "hlsl.positionFlat" : "hlsl.positionFlatUnread", { name }) : message(reaches ? "hlsl.depthSide" : "hlsl.depthSideUnread", { name, semantic: depth!.written }), field, {
      ...(!reaches && { severity: "warning" as const }),
      ...(declared !== null && { fixes: [{ title: message("fix.addWords", { words: added, name }), edits: [{ token: declared, at: "before" as const, text: `${added} ` }] }] }),
    });
  };
}
