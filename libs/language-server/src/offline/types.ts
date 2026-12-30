// What a program without an editor is told of a project. Lines and columns
// count from 1, as other tools for files do, and texts are English.
import type { IndexStatus, UnityConnection } from "../protocol";

/** `path`: the file on disk, null for one that is not. A package's file is not at the place its id says. */
export type Place = { file: string; path: string | null; line: number; column: number };
export type Severity = "error" | "warning" | "info";
export type Edit = { line: number; column: number; endLine: number; endColumn: number; text: string };
/** `verified`: with it the problem is gone, and there is no new one. */
export type Fix = { title: string; edits: Edit[]; verified: boolean };
/** The combination of keywords a problem was found with. `changed`: what tells it from the one that is shown, `!` before one that is off. */
export type Combination = { shader: string; pass: string | null; keywords: string[]; changed: string[]; material: string | null };
export type Finding = Place & {
  by: "analyzer" | "unity";
  severity: Severity;
  code: string;
  message: string;
  related: (Place & { message: string })[];
  /** The members of the type, for a member it does not have. */
  members: string[];
  fixes: Fix[];
  under: Combination | null;
};
/** What a file was read as. A header is read in a shader that includes it. */
export type Read = { file: string; shader?: string; pass?: string; kernels?: string[]; backend?: "compute" | "hardware"; keywords: string[] };
export type Gap = { what: string; why: string };
export type FileCheck = { analyzed: Read[]; findings: Finding[]; notChecked: Gap[] };

export type ProjectState = {
  root: string;
  unity: string | null;
  urp: string | null;
  /** The install folder of the project's editor, which has Unity's own includes. */
  editor: string | null;
  platform: string;
  /** Packages of the lock that are not on disk. */
  missingPackages: string[];
  index: { state: IndexStatus["state"]; error: string | null };
  /** The connection to the project's Unity editor. */
  bridge: UnityConnection["state"];
};

export type SymbolDefinition = Place & { kind: string; title: string; about: string | null; code: string | null };
export type SymbolAnswer = {
  name: string;
  definitions: SymbolDefinition[];
  /** A function of the language, with its page. */
  builtin: { titles: string[]; about: string | null; page: string | null } | null;
  /** The headers to include for it, the likeliest set first. */
  includes: string[][];
  /** What HLSL or the Core package writes for a name of another language or pipeline. */
  instead: SymbolDefinition[];
  similar: SymbolDefinition[];
};

export type NameUse = Place & { text: string; declaration: boolean; sure: boolean };
export type UsesAnswer = { name: string; kind: string | null; uses: NameUse[]; notChecked: Gap[] };
/** `sure`: whether the place is known to be the name's. */
export type RenameEdit = Place & { endColumn: number; text: string; newText: string; sure: boolean };
/** `complete`: the edits are all there are. Else `why` says what is in the way, and the edits are what is known of. */
export type RenameAnswer = { name: string; newName: string; kind: string | null; complete: boolean; why: string[]; edits: RenameEdit[] };

export type KeywordGroup = { directive: string; options: string[]; on: string | null; from: string; reasons: string[]; declared: Place };
export type ContextAnswer = {
  file: string;
  line: number;
  shader: string | null;
  pass: string | null;
  platform: string;
  material: string | null;
  keywords: KeywordGroup[];
  /** The keywords that the line needs to be compiled. */
  needs: string[];
  /** The function or declaration of the line as the pass compiles it, also with the keywords in `under` on, which the line needs. */
  code: { text: string; under: string[] } | null;
  notChecked: Gap[];
};

export type PassVariants = {
  pass: string;
  line: number;
  stages: { stage: string; variants: string }[];
  /** The groups that multiply the variants, the longest first. */
  groups: { directive: string; options: string[]; declared: Place }[];
  /** Pragmas whose variants are not in the numbers. */
  uncounted: string[];
};
export type VariantsAnswer = { file: string; passes: PassVariants[]; notChecked: Gap[] };

type CompiledCombination = { shader: string; pass: string | null; keywords: string[]; succeeded: boolean };
export type CompileAnswer = { platform: string; compiled: CompiledCombination[]; findings: Finding[]; notChecked: Gap[] };
