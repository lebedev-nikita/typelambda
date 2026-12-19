import type { BinOp } from "./ast";
import { LambdaSyntaxError } from "./errors";

export type OpToken =
  | BinOp
  | "|"
  | "!"
  | "?"
  | ":"
  | "("
  | ")"
  | "["
  | "]"
  | "{"
  | "}"
  | ","
  | "...";

export type Token =
  | readonly ["num", number, number]
  | readonly ["str", string, number]
  | readonly ["kw", "true" | "false" | "null" | "undefined", number]
  | readonly ["id", string, number]
  | readonly ["arg", number, number]
  | readonly ["var", string, number]
  | readonly ["dot", number, boolean]
  | readonly ["op", OpToken, number];

const KEYWORDS = new Set(["true", "false", "null", "undefined"]);

function isWhitespace(ch: string): boolean {
  return ch === " " || ch === "\t" || ch === "\n" || ch === "\r";
}

function isDigit(ch: string): boolean {
  return ch >= "0" && ch <= "9";
}

function isIdentStart(ch: string): boolean {
  return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_";
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || isDigit(ch);
}

function readString(input: string, start: number, quote: string): { value: string; next: number } {
  let i = start + 1;
  let value = "";
  while (i < input.length) {
    const ch = input[i]!;
    if (ch === quote) {
      return { value, next: i + 1 };
    }
    if (ch === "\\") {
      if (i + 1 >= input.length) {
        throw new LambdaSyntaxError("Unterminated escape sequence", i);
      }
      const esc = input[i + 1]!;
      switch (esc) {
        case "'":
          value += "'";
          break;
        case '"':
          value += '"';
          break;
        case "\\":
          value += "\\";
          break;
        case "n":
          value += "\n";
          break;
        case "t":
          value += "\t";
          break;
        default:
          throw new LambdaSyntaxError(`Unsupported escape sequence '\\${esc}'`, i);
      }
      i += 2;
      continue;
    }
    value += ch;
    i += 1;
  }
  throw new LambdaSyntaxError("Unterminated string literal", start);
}

function readNumber(input: string, start: number): { value: number; next: number } {
  let i = start;
  while (i < input.length && isDigit(input[i]!)) {
    i += 1;
  }
  if (input[i] === "." && i + 1 < input.length && isDigit(input[i + 1]!)) {
    i += 1;
    while (i < input.length && isDigit(input[i]!)) {
      i += 1;
    }
  }
  return { value: Number(input.slice(start, i)), next: i };
}

function readOp(input: string, i: number): { op: OpToken; next: number } {
  const ch = input[i]!;
  const next1 = input[i + 1];
  const next2 = input[i + 2];

  if (ch === "=") {
    if (next1 === "=" && next2 === "=") {
      throw new LambdaSyntaxError("Use '==' instead of '===' (equality is always strict)", i);
    }
    if (next1 === "=") {
      return { op: "==", next: i + 2 };
    }
    throw new LambdaSyntaxError("Unexpected character '='; use '==' for equality", i);
  }

  if (ch === "!") {
    if (next1 === "=" && next2 === "=") {
      throw new LambdaSyntaxError("Use '!=' instead of '!==' (equality is always strict)", i);
    }
    if (next1 === "=") {
      return { op: "!=", next: i + 2 };
    }
    return { op: "!", next: i + 1 };
  }

  if (ch === "?" && next1 === "?") {
    return { op: "??", next: i + 2 };
  }
  if (ch === "?" && next1 === ".") {
    throw new LambdaSyntaxError(
      "'?.' is not needed; '.', '[...]', and '.method()' are null-safe by default",
      i,
    );
  }
  if (ch === "&" && next1 === "&") {
    return { op: "&&", next: i + 2 };
  }
  if (ch === "|" && next1 === "|") {
    return { op: "||", next: i + 2 };
  }
  if (ch === "|") {
    return { op: "|", next: i + 1 };
  }
  if (ch === "<" && next1 === "=") {
    return { op: "<=", next: i + 2 };
  }
  if (ch === ">" && next1 === "=") {
    return { op: ">=", next: i + 2 };
  }

  if (
    ch === "<" ||
    ch === ">" ||
    ch === "+" ||
    ch === "-" ||
    ch === "*" ||
    ch === "/" ||
    ch === "%" ||
    ch === "?" ||
    ch === ":" ||
    ch === "(" ||
    ch === ")" ||
    ch === "[" ||
    ch === "]" ||
    ch === "{" ||
    ch === "}" ||
    ch === ","
  ) {
    return { op: ch, next: i + 1 };
  }

  throw new LambdaSyntaxError(`Unexpected character '${ch}'`, i);
}

export function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    let spaced = false;
    while (i < input.length && isWhitespace(input[i]!)) {
      spaced = true;
      i += 1;
    }
    if (i >= input.length) {
      break;
    }
    const ch = input[i]!;

    if (input.startsWith("...", i)) {
      tokens.push(["op", "...", i]);
      i += 3;
      continue;
    }

    if (ch === ".") {
      const next = input[i + 1];
      if (next !== undefined && isDigit(next)) {
        throw new LambdaSyntaxError(
          `Leading decimal point is not allowed at offset ${i}; use '0${input.slice(i)}'`,
          i,
        );
      }
      tokens.push(["dot", i, spaced]);
      i += 1;
      continue;
    }

    if (ch === "'" || ch === '"') {
      const { value, next } = readString(input, i, ch);
      tokens.push(["str", value, i]);
      i = next;
      continue;
    }

    if (isDigit(ch)) {
      const { value, next } = readNumber(input, i);
      tokens.push(["num", value, i]);
      i = next;
      continue;
    }

    if (isIdentStart(ch)) {
      const start = i;
      i += 1;
      while (i < input.length && isIdentPart(input[i]!)) {
        i += 1;
      }
      const value = input.slice(start, i);
      if (KEYWORDS.has(value)) {
        tokens.push(["kw", value as "true" | "false" | "null" | "undefined", start]);
      } else {
        tokens.push(["id", value, start]);
      }
      continue;
    }

    if (ch === "$") {
      const start = i;
      i += 1;
      const digitStart = i;
      while (i < input.length && isDigit(input[i]!)) {
        i += 1;
      }
      if (i === digitStart) {
        throw new LambdaSyntaxError("Expected integer index after '$'", start);
      }
      if (i < input.length && isIdentStart(input[i]!)) {
        throw new LambdaSyntaxError(`Invalid positional argument at offset ${start}`, start);
      }
      tokens.push(["arg", Number(input.slice(digitStart, i)), start]);
      continue;
    }

    if (ch === "@") {
      const start = i;
      i += 1;
      const nameStart = i;
      if (i < input.length && isIdentStart(input[i]!)) {
        i += 1;
        while (i < input.length && isIdentPart(input[i]!)) {
          i += 1;
        }
      }
      if (i === nameStart) {
        throw new LambdaSyntaxError("Expected identifier after '@'", start);
      }
      tokens.push(["var", input.slice(nameStart, i), start]);
      continue;
    }

    const { op, next } = readOp(input, i);
    tokens.push(["op", op, i]);
    i = next;
  }

  return tokens;
}
