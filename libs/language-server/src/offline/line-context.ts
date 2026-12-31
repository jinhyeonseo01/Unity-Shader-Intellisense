// What a line of a file is compiled as: the pass, the keywords and why they
// are on, and the declaration it is in after the preprocessor.
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { preprocessedOutput } from "../features/preprocessed";
import { shaderContext } from "../features/shader-context";
import { reasonsText } from "../protocol";
import { declarationAt } from "./declaration-text";
import type { OpenedProject } from "./opened-project";
import type { ContextAnswer, Gap } from "./types";

const MAX_CODE_LINES = 120;
/** "camera.hdr" as "camera hdr": the settings that Unity has no name for tell themselves by their keys. */
const settingOf = (key: string) => key.replace(/[._]/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

/** `line` counts from 1. Null for a file that is no shader source of the project. */
export function lineContext(opened: OpenedProject, fileId: string, line: number): Promise<ContextAnswer | null> {
  return opened.withContext(fileId, async (context): Promise<ContextAnswer> => {
    const at = await shaderContext(context, line - 1);
    const needs = at.cursorKeywords ?? [];
    const { profile } = context;
    const output = await preprocessedOutput({ ...context, profile: { ...profile, keywords: [...new Set([...profile.keywords, ...needs])] } }, line - 1, () => true);
    const found = output?.line == null ? null : declarationAt(new SourceFile("preprocessed.hlsl", output.text), output.line + 1);
    const lines = found?.text.split("\n") ?? [];
    const notChecked: Gap[] = [];
    if (!output) notChecked.push({ what: `the code of line ${line}`, why: "no pass compiles it" });
    else if (!output.exact) notChecked.push({ what: `line ${line} itself`, why: "nothing compiles it, or its keywords could not be told; the code is that of the next line that is compiled" });
    if (!at.shader) {
      const indexed = opened.analyses.indexScope(opened.project.root)?.signal !== undefined;
      notChecked.push({ what: "the shader that includes the file", why: indexed ? "no shader of the project does" : "the project index is not ready" });
    }
    if (lines.length > MAX_CODE_LINES) notChecked.push({ what: `${lines.length - MAX_CODE_LINES} more lines of the code`, why: `an answer has ${MAX_CODE_LINES} at most` });
    return {
      file: fileId, line, shader: at.shader, pass: at.pass, platform: at.platform.id, material: at.material?.path ?? null,
      keywords: at.keywords.map(({ directive, options, applied: { value, source }, reasons, declared }) => {
        const text = reasonsText(reasons, { nameOf: settingOf, off: "off" }).full;
        return { directive, options, on: value, from: source, reasons: text ? [text] : [], declared: opened.place(declared.fileId, declared.line + 1, 1) };
      }),
      needs,
      code: found && { text: lines.slice(0, MAX_CODE_LINES).join("\n"), under: needs },
      notChecked,
    };
  });
}
