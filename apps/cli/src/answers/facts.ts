// The answers that tell what is, not what is wrong: the project, a line of a
// file, the variants of a shader.
import type { ContextAnswer, KeywordGroup, ProjectState, VariantsAnswer } from "@clerin/shader-language-server/offline";
import { base, notOfProject, shortPlace, unanswered, type Answer, type ShortPlace, type Told } from "./answer";
import { at, fitting, gapLines, indent, lines, plural } from "./text";

type StatusTold = Answer & Omit<ProjectState, "unity" | "urp">;
type Declared<T extends { declared: unknown }> = Omit<T, "declared"> & { declared: ShortPlace };
type ContextTold = Answer & Partial<Omit<ContextAnswer, "keywords" | "notChecked"> & { keywords: Declared<KeywordGroup>[] }>;
type Pass = VariantsAnswer["passes"][number];
type VariantsTold = Answer & { file: string; passes: (Omit<Pass, "groups"> & { groups: Declared<Pass["groups"][number]>[] })[] };

const BRIDGE: Record<ProjectState["bridge"], string> = {
  connected: "connected: `compile` can ask Unity",
  closed: "installed, but Unity does not have the project open: `compile` cannot ask it",
  absent: "not installed: `compile` cannot ask Unity",
  update: "too old for this version: `compile` cannot ask Unity",
};

export function tellStatus(state: ProjectState): Told<StatusTold> {
  const { unity: _, urp: __, ...rest } = state;
  const { root, unity, urp, editor, platform, missingPackages, index, bridge } = state;
  const notChecked = [
    ...(editor ? [] : [{ what: "Unity's own includes, such as UnityCG.cginc", why: `Unity ${unity ?? ""} was not found on this computer` }]),
    ...(index.state === "ready" ? [] : [{ what: "names, includes and other keywords", why: index.error ?? `the project index is ${index.state}` }]),
  ];
  return { answer: { ...base(state, unanswered(true, notChecked), notChecked), ...rest }, text: lines(
    `${root}: Unity ${unity ?? "unknown"}, URP ${urp ?? "not installed"}, compiled for ${platform}`,
    `Index: ${index.state}`, `Bridge to Unity: ${BRIDGE[bridge]}`,
    // Most have no shader code. A check says it of a file that includes one of them.
    missingPackages.length > 0 && `Not on disk: ${missingPackages.join(", ")}`, gapLines(notChecked),
  ) };
}

/** Where a group's value comes from, in words that say what would change it. */
const SOURCES: Record<string, string> = { environment: "the project's settings", material: "the material", default: "nothing sets it", preview: "a preview" };

function groupText({ directive, options, on, from, reasons, declared }: ContextTold["keywords"] extends (infer T)[] | undefined ? T : never): string {
  const why = reasons.length ? reasons.join(", ") : SOURCES[from] ?? from;
  return `  ${on ?? "off"}: ${directive} ${options.join(" ")} (${why}; ${at(declared)})`;
}

export function tellContext(state: ProjectState, file: string, line: number, found: ContextAnswer | null): Told<ContextTold> {
  if (!found) return { answer: base(state, "incomplete", [notOfProject(file)]), text: gapLines([notOfProject(file)])[0] };
  const { shader, pass, platform, material, needs, code, notChecked } = found;
  const keywords = found.keywords.map((group) => ({ ...group, declared: shortPlace(group.declared) }));
  const answer = { ...base(state, unanswered(true, notChecked), notChecked), file, line, shader, pass, platform, material, keywords, needs, code };
  // Those that are on say what the code is; the others can be many.
  const [on, off] = [keywords.filter((group) => group.on), keywords.filter((group) => !group.on)];
  const { shown, omitted } = fitting([...on, ...off].map(groupText), 1200);
  return { answer, text: lines(
    `${file}:${line} is read in ${shader ?? "no shader"}${pass ? `, pass ${pass}` : ""}, for ${platform}${material ? `, with ${material}` : ""}`,
    needs.length > 0 && `The line is compiled only with: ${needs.join(" ")}`,
    keywords.length > 0 && "Keywords:", shown, omitted > 0 && `  and ${plural(omitted, "more group")}`,
    code && lines(`The code after the preprocessor${code.under.length ? `, with ${code.under.join(" ")} on` : ""}:`, indent(code.text)), gapLines(notChecked),
  ) };
}

export function tellVariants(state: ProjectState, file: string, found: VariantsAnswer | null): Told<VariantsTold> {
  const notChecked = found ? found.notChecked : [notOfProject(file)];
  const passes = (found?.passes ?? []).map((pass) => ({ ...pass, groups: pass.groups.map((group) => ({ ...group, declared: shortPlace(group.declared) })) }));
  const answer = { ...base(state, unanswered(true, notChecked), notChecked), file, passes };
  const { shown, omitted } = fitting(passes.map(({ pass, line, stages, groups, uncounted }) => lines(
    `${pass} (line ${line}): ${stages.map(({ stage, variants }) => `${stage} ${variants}`).join(", ") || "not counted"}`,
    groups.map(({ directive, options, declared }) => `  ×${options.length} ${directive} ${options.join(" ")} (${at(declared)})`),
    uncounted.map((directive) => `  not in the numbers: ${directive}`),
  )));
  return { answer, text: lines(
    passes.length > 0 && `${file}: the variants of each stage before stripping`, shown, omitted > 0 && `${plural(omitted, "more pass", "more passes")} (--json gives all)`, gapLines(notChecked),
  ) };
}
