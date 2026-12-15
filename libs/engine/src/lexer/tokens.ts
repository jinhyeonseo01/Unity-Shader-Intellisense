// Lexical tokens shared by the preprocessor and the parser.

export type TokenKind =
  | "identifier"
  | "number"
  | "string" // "..." (also used for <...> header names inside #include)
  | "char"
  | "punct"
  | "hash" // '#' at the start of a line (directive introducer)
  | "other" // stray character
  | "eof";

// Readonly: lexed tokens are cached and shared between analyses (fileTokens).
export type Token = {
  readonly kind: TokenKind;
  readonly text: string;
  readonly fileId: string;
  readonly start: number; // offset in the source file (0-based)
  readonly end: number;
  readonly atLineStart: boolean; // first token on its (logical) line
  readonly leadingSpace: boolean; // whitespace or comment precedes the token
};

// Multi-character punctuators, longest first.
export const PUNCTUATORS = [
  "<<=", ">>=", "...",
  "->", "++", "--", "<<", ">>", "<=", ">=", "==", "!=", "&&", "||",
  "*=", "/=", "%=", "+=", "-=", "&=", "^=", "|=", "##", "::",
  "{", "}", "[", "]", "(", ")", ";", ":", ",", ".", "?", "~", "!",
  "+", "-", "*", "/", "%", "<", ">", "&", "^", "|", "=", "#",
];
