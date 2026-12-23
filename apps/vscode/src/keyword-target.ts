// A keyword group as the commands, the editor and the sidebar change it.
import { keywordChange, type KeywordGroupContext, type MaterialContext, type PreviewChange, type SetPreviewParams } from "@clerin/shader-language-server/protocol";

/** `document`: the text it was chosen on, if any. */
export type KeywordTarget = {
  projectRoot: string; shader: string; material: MaterialContext | null; options: string[]; group: KeywordGroupContext; document?: SetPreviewParams["document"];
};

export const canBeOff = ({ options }: Pick<KeywordGroupContext, "options">) => options.includes("_");

/** Whether the group has a value to choose: one keyword without an option for none is always on. */
export const changeable = (group: KeywordGroupContext) => canBeOff(group) || group.options.length > 1;

/** What gives the group the value. */
export const valueChange = ({ projectRoot, shader, options, group }: KeywordTarget, value: string | null): PreviewChange =>
  keywordChange(projectRoot, shader, [{ options, base: group.base.value, value }]);
