// What a rule reports: a place in the unit's tokens and what is wrong there.
// language-service/diagnostics.ts makes a diagnostic of it.

import type { BindResult } from "../bind/binder";
import type { Span, TranslationUnitAst } from "../hlsl/ast";
import type { PPToken } from "../preprocess/preprocessor";
import { message, type Message } from "../text/message";

export type Unit = { ast: TranslationUnitAst; tokens: readonly PPToken[]; bound: BindResult };

/** Text written before or after a token. */
export type Insertion = { token: number; at: "before" | "after"; text: string };
export type Finding = {
  code: string;
  /** Without one, an error: both of Unity's compilers reject the code. */
  severity?: "warning";
  first: number;
  last: number;
  message: Message;
  related?: Array<{ token: number; message: Message }>;
  fixes?: Array<{ title: Message; edits: Insertion[] }>;
};
export type Report = (finding: Finding) => void;

/** The place of one token, as of a name. */
export const tokenSpan = (token: number): Span => ({ first: token, last: token });
/** Shows the declaration that a finding is about. */
export const declaredHere = (name: string, token: number): Finding["related"] => [{ token, message: message("hlsl.declaredHere", { name }) }];
