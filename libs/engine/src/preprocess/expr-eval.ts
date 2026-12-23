// Integer constant-expression evaluator for #if / #elif (C11 6.10.1).
// Input tokens are already macro-expanded with `defined` resolved to 0/1.
// Identifiers that remain evaluate to 0, except `true` (1) and `false` (0).

import { message, type Message } from "../text/message";

export type ExprToken = { kind: string; text: string };

export type EvalResult = { ok: true; value: number } | { ok: false; error: Message };

export const BINARY_PRECEDENCE: Record<string, number> = {
  "*": 10, "/": 10, "%": 10,
  "+": 9, "-": 9,
  "<<": 8, ">>": 8,
  "<": 7, ">": 7, "<=": 7, ">=": 7,
  "==": 6, "!=": 6,
  "&": 5,
  "^": 4,
  "|": 3,
  "&&": 2,
  "||": 1,
};

export function parseIntegerLiteral(text: string): number | null {
  let t = text.replace(/[uUlL]+$/, "");
  if (/^0[xX][0-9a-fA-F]+$/.test(t)) return Number.parseInt(t.slice(2), 16);
  if (/^0[bB][01]+$/.test(t)) return Number.parseInt(t.slice(2), 2);
  if (/^0[0-7]*$/.test(t)) return t.length > 1 ? Number.parseInt(t.slice(1), 8) : 0;
  if (/^[1-9][0-9]*$/.test(t)) return Number.parseInt(t, 10);
  // Floating literals are not valid in #if; tolerate "1.0"-style values by truncation.
  t = t.replace(/[fFhH]$/, "");
  if (/^[0-9]*\.?[0-9]+([eE][+-]?[0-9]+)?$/.test(t) || /^[0-9]+\.$/.test(t)) return Math.trunc(Number(t));
  return null;
}

function charValue(text: string): number {
  const body = text.slice(1, -1);
  if (body.startsWith("\\")) {
    const map: Record<string, number> = { n: 10, t: 9, r: 13, "0": 0, "\\": 92, "'": 39, '"': 34 };
    return map[body[1]] ?? body.charCodeAt(1);
  }
  return body.charCodeAt(0) || 0;
}

export function evaluateExpression(tokens: ExprToken[]): EvalResult {
  let pos = 0;
  let error: Message | null = null;

  const peek = () => tokens[pos];
  const fail = (reason: Message): number => {
    error ??= reason;
    return 0;
  };

  const parsePrimary = (): number => {
    const t = tokens[pos];
    if (!t) return fail(message("expr.unexpectedEnd"));
    pos += 1;
    if (t.kind === "number") {
      const value = parseIntegerLiteral(t.text);
      return value === null ? fail(message("expr.invalidNumber", { text: t.text })) : value;
    }
    if (t.kind === "char") return charValue(t.text);
    if (t.kind === "identifier") return t.text === "true" ? 1 : 0;
    if (t.text === "(") {
      const value = parseTernary();
      if (peek()?.text !== ")") return fail(message("expr.missingParen"));
      pos += 1;
      return value;
    }
    if (t.text === "!") return parseUnaryValue() === 0 ? 1 : 0;
    if (t.text === "~") return ~parseUnaryValue();
    if (t.text === "-") return -parseUnaryValue();
    if (t.text === "+") return parseUnaryValue();
    return fail(message("expr.unexpectedToken", { text: t.text }));
  };

  const parseUnaryValue = (): number => parsePrimary();

  const parseBinary = (minPrec: number): number => {
    let left = parsePrimary();
    for (;;) {
      const op = peek();
      const prec = op ? BINARY_PRECEDENCE[op.text] : undefined;
      if (!op || op.kind !== "punct" || prec === undefined || prec < minPrec) break;
      pos += 1;
      if (op.text === "&&") {
        const right = parseBinary(prec + 1);
        left = left !== 0 && right !== 0 ? 1 : 0;
        continue;
      }
      if (op.text === "||") {
        const right = parseBinary(prec + 1);
        left = left !== 0 || right !== 0 ? 1 : 0;
        continue;
      }
      const right = parseBinary(prec + 1);
      switch (op.text) {
        case "*": left = left * right; break;
        case "/": left = right === 0 ? fail(message("expr.divisionByZero")) : Math.trunc(left / right); break;
        case "%": left = right === 0 ? fail(message("expr.divisionByZero")) : left % right; break;
        case "+": left = left + right; break;
        case "-": left = left - right; break;
        case "<<": left = left << right; break;
        case ">>": left = left >> right; break;
        case "<": left = left < right ? 1 : 0; break;
        case ">": left = left > right ? 1 : 0; break;
        case "<=": left = left <= right ? 1 : 0; break;
        case ">=": left = left >= right ? 1 : 0; break;
        case "==": left = left === right ? 1 : 0; break;
        case "!=": left = left !== right ? 1 : 0; break;
        case "&": left = left & right; break;
        case "^": left = left ^ right; break;
        case "|": left = left | right; break;
      }
    }
    return left;
  };

  const parseTernary = (): number => {
    const condition = parseBinary(1);
    if (peek()?.text === "?") {
      pos += 1;
      const whenTrue = parseTernary();
      if (peek()?.text !== ":") return fail(message("expr.missingColon"));
      pos += 1;
      const whenFalse = parseTernary();
      return condition !== 0 ? whenTrue : whenFalse;
    }
    return condition;
  };

  const parseComma = (): number => {
    let value = parseTernary();
    while (peek()?.text === ",") {
      pos += 1;
      value = parseTernary();
    }
    return value;
  };

  if (tokens.length === 0) return { ok: false, error: message("expr.empty") };
  const value = parseComma();
  if (!error && pos < tokens.length) error = message("expr.unexpectedToken", { text: tokens[pos].text });
  return error ? { ok: false, error } : { ok: true, value };
}
