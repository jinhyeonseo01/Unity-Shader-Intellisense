// The problems of one or more files: the same one in many places once, the
// worst first, with a fix only where it is known to be one.
import type { CompileAnswer, Edit, FileCheck, Finding, Gap, ProjectState, Read } from "@clerin/shader-language-server/offline";
import { base, shortPlace, type Answer, type ShortPlace, type Status, type Told } from "./answer";
import { at, fitting, gapLines, lines, plural } from "./text";

export type Fix = { title: string; edits: Edit[] };
export type Problem = ShortPlace & {
  /** The same problem in other places. */
  alsoAt: ShortPlace[];
  by: Finding["by"];
  severity: Finding["severity"];
  code: string;
  message: string;
  /** The keywords that bring it out, for one that is not there as the file is shown. */
  when?: string[];
  /** Where it was found, for one of a header, or of other keywords. */
  in?: { shader: string; pass: string | null };
  related?: (ShortPlace & { message: string })[];
  members?: string[];
  /** The problem was gone with it, and there was no new one. */
  fix?: Fix;
  /** What may be meant. None of them is known to be right. */
  candidates?: Fix[];
};
export type ProblemsAnswer = Answer & { analyzed: Read[]; compiled?: CompileAnswer["compiled"]; problems: Problem[] };

const RANK = { error: 0, warning: 1, info: 2 };

function problemOf(finding: Finding): Problem {
  const { by, severity, code, message, related, members, fixes, under, file } = finding;
  // A member that is missing can also be one to declare: the most similar other one is a guess.
  const [fix] = code === "HLSL_UNKNOWN_MEMBER" ? [] : fixes.filter(({ verified }) => verified);
  const plain = ({ title, edits }: Finding["fixes"][number]): Fix => ({ title, edits });
  return {
    ...shortPlace(finding), alsoAt: [], by, severity, code, message,
    ...(under?.changed.length ? { when: under.changed } : under && by === "unity" ? { when: under.keywords } : {}),
    ...(under && (under.shader !== file || under.changed.length || by === "unity") ? { in: { shader: under.shader, pass: under.pass } } : {}),
    ...(related.length ? { related: related.map((place) => ({ ...shortPlace(place), message: place.message })) } : {}),
    ...(members.length ? { members } : {}),
    ...(fix ? { fix: plain(fix) } : fixes.length ? { candidates: fixes.map(plain) } : {}),
  };
}

/** `findings`: a file's own before those of its other combinations, which can have the same ones. */
function problemsOf(findings: readonly Finding[]): Problem[] {
  const problems = new Map<string, Problem>();
  const places = new Set<string>();
  for (const finding of findings) {
    const place = JSON.stringify([finding.file, finding.line, finding.column]);
    // Unity names no column. What it said at the import has the variant in the lines below, and can come again from `compile`.
    const same = finding.by === "unity" ? JSON.stringify([finding.file, finding.line, finding.message.split("\n")[0]])
      : JSON.stringify([place, finding.code, finding.message]);
    if (places.has(same) || (finding.under && !finding.under.changed.length && finding.by === "analyzer" && places.has(place))) continue;
    places.add(place).add(same);
    const problem = problemOf(finding);
    const cause = JSON.stringify([problem.by, problem.severity, problem.code, problem.message, problem.when]);
    const first = problems.get(cause);
    if (first) first.alsoAt.push(shortPlace(finding));
    else problems.set(cause, problem);
  }
  return [...problems.values()].sort((a, b) => RANK[a.severity] - RANK[b.severity]);
}

const statusOf = (problems: readonly Problem[], notChecked: readonly Gap[]): Status =>
  problems.some(({ severity }) => severity !== "info") ? "problems" : notChecked.length ? "incomplete" : "clean";

function fixText({ title, edits }: Fix): string {
  const [edit] = edits;
  const inserted = edits.length === 1 && edit.line === edit.endLine && edit.column === edit.endColumn;
  return inserted ? `insert at line ${edit.line}: ${edit.text.trim()}` : title;
}

function alsoText(problem: Problem): string {
  if (!problem.alsoAt.length) return "";
  const named = problem.alsoAt.map((place) => (place.file === problem.file ? String(place.line) : at(place)));
  const unique = [...new Set(named)];
  const rest = unique.length - 8;
  return ` (also at ${unique.slice(0, 8).join(", ")}${rest > 0 ? ` and ${rest} more` : ""})`;
}

function problemText(problem: Problem, named: boolean): string {
  const { file, line, column, by, severity, code, message, when, in: found, related = [], members, fix, candidates } = problem;
  const other = found && found.shader !== file ? ` in ${found.shader}` : "";
  return lines(
    `${severity} ${named ? `${file}:` : ""}${line}:${column}${alsoText(problem)} ${by === "unity" ? "Unity" : code}: ${message}`,
    when && `  ${when.length ? `with ${when.map((keyword) => keyword.replace(/^!(.*)/, "$1 off")).join(", ")}` : "with no keywords"}${other}${found?.pass ? `, pass ${found.pass}` : ""}`,
    related.map((place) => `  ${place.message} ${at(place)}`),
    members && `  it has: ${members.join("; ")}`,
    fix && `  fix: ${fixText(fix)}`,
    candidates && `  maybe: ${candidates.slice(0, 4).map(fixText).join(" | ")}`,
  );
}

function readText({ file, shader, pass, kernels, backend, keywords }: Read, named: boolean): string {
  const as = [pass && `pass ${pass}`, kernels?.length && `kernel ${kernels.join(", ")}`, backend && `${backend} backend`, shader && `in ${shader}`].filter(Boolean).join(" ");
  return `${named ? `${file} ` : ""}${as || "as it is"}${keywords.length ? ` with ${keywords.join(" ")}` : ""}`;
}

const MAX_READS = 6;

/** The reads, those of one file with the same keywords together. */
function readsText(reads: readonly Read[], files: number): string | null {
  if (!reads.length) return null;
  if (files > 1) return `Read: ${plural(files, "file")} as ${plural(reads.length, "program")}`;
  const texts = reads.map((read) => readText(read, false));
  return `Read: ${texts.slice(0, MAX_READS).join("; ")}${texts.length > MAX_READS ? `; and ${texts.length - MAX_READS} more` : ""}`;
}

export function tellProblems(state: ProjectState, checks: readonly FileCheck[], more: { compiled?: CompileAnswer["compiled"]; files: readonly string[]; next?: string | null }): Told<ProblemsAnswer> {
  const problems = problemsOf(checks.flatMap(({ findings }) => findings));
  const analyzed = checks.flatMap((check) => check.analyzed);
  const notChecked = checks.flatMap((check) => check.notChecked);
  const { compiled, files, next } = more;
  const answer = { ...base(state, statusOf(problems, notChecked), notChecked), analyzed, ...(compiled ? { compiled } : {}), problems };
  const count = (severity: Problem["severity"]) => problems.filter((problem) => problem.severity === severity).reduce((sum, { alsoAt }) => sum + 1 + alsoAt.length, 0);
  const counts = [["error", count("error")], ["warning", count("warning")], ["note", count("info")]] as const;
  const found = counts.filter(([, number]) => number).map(([what, number]) => plural(number, what)).join(", ");
  const named = files.length > 1 || problems.some(({ file }) => file !== files[0]);
  const { shown, omitted } = fitting(problems.map((problem) => problemText(problem, named)));
  const succeeded = compiled?.filter((each) => each.succeeded).length ?? 0;
  const outcome = analyzed.length || compiled?.length ? found || "no problems found" : "not checked";
  const text = lines(
    `${files.length === 1 ? files[0] : plural(files.length, "file")}: ${answer.status === "incomplete" && analyzed.length ? "incomplete, " : ""}${files.length ? outcome : "nothing to check"}`,
    shown, omitted > 0 && `${plural(omitted, "more problem")} (--json gives all)`,
    compiled && compiled.length > 0 && `Unity compiled ${succeeded} of ${plural(compiled.length, "combination")}${compiled.length && compiled.length <= MAX_READS ? `: ${compiled.map(({ pass, keywords, succeeded: ok }) => `${pass ?? "program"}${keywords.length ? ` with ${keywords.join(" ")}` : ""}${ok ? "" : " FAILED"}`).join("; ")}` : ""}`,
    readsText(analyzed, files.length), fitting(gapLines(notChecked), 700).shown, notChecked.length > 0 && fitting(gapLines(notChecked), 700).omitted > 0 && "Not checked: more (--json gives all)",
    next && `Next: ${next}`,
  );
  return { answer, text };
}

