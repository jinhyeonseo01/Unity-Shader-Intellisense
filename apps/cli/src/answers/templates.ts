// The answers about new shaders: the kinds there are, the code of one, and what was written.
import { templateFiles, templateKinds, type CreatedFiles, type ProjectState, type TemplateFile, type TemplateKind } from "@clerin/shader-language-server/offline";
import { base, type Answer, type Told } from "./answer";
import { lines } from "./text";

type TemplatesTold = Answer & { kinds?: TemplateKind[]; kind?: string; files?: TemplateFile[]; created?: string[] };

const passesText = ({ passes }: TemplateKind) => (passes.length ? ` [${passes.join(", ")}]` : "");

/** Those of the project's pipeline, and those that belong to none. */
export function tellKinds(state: ProjectState): Told<TemplatesTold> {
  const kinds = templateKinds().filter(({ group }) => group !== (state.urp ? "builtin" : "urp"));
  return { answer: { ...base(state, "clean", []), kinds }, text: lines(
    "Each compiles in Unity as it is. In brackets: its passes.", kinds.map((kind) => `  ${kind.id} (.${kind.extension}): ${kind.about}${passesText(kind)}`),
  ) };
}

/** The whole code: a part of it is no start. */
export function tellTemplate(state: ProjectState, { id }: TemplateKind): Told<TemplatesTold> {
  const files = templateFiles(id);
  return { answer: { ...base(state, "clean", []), kind: id, files }, text: lines(files.map(({ fileName, source }) => (files.length > 1 ? `// ===== ${fileName}\n${source}` : source))) };
}

export function tellCreated(state: ProjectState, kind: TemplateKind, { created, why }: CreatedFiles): Told<TemplatesTold> {
  const text = why === null ? lines(`Written: ${created.join(", ")}${passesText(kind)}`, "Change every pass that needs it: one that moves vertices or cuts pixels does so in all of them. Leave out what the shader does not need.") : `Nothing was written: ${why}`;
  return { answer: { ...base(state, why === null ? "clean" : "problems", []), kind: kind.id, created }, text };
}
