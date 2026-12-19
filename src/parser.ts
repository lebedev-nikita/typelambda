import {
  BUILTIN_ARITY,
  BUILTIN_SET,
  FORBIDDEN_PROPS,
  MUTATING_METHODS,
  type ArrayItem,
  type AstNode,
  type BinOp,
  type BuiltinName,
  type ObjectEntry,
} from "./ast";
import { LambdaSecurityError, LambdaSyntaxError } from "./errors";
import { tokenize, type OpToken, type Token } from "./lexer";

const KEYWORD_VALUES = {
  true: true,
  false: false,
  null: null,
  undefined: undefined,
} as const;

class Parser {
  private readonly tokens: Token[];
  private readonly sourceLength: number;
  private pos = 0;

  constructor(tokens: Token[], sourceLength: number) {
    this.tokens = tokens;
    this.sourceLength = sourceLength;
  }

  parse(): AstNode {
    if (this.tokens.length === 0) {
      throw new LambdaSyntaxError("Empty expression", 0);
    }
    const node = this.parsePipe();
    const trailing = this.peek();
    if (trailing !== undefined) {
      throw new LambdaSyntaxError("Unexpected trailing token", this.tokenOffset(trailing));
    }
    return node;
  }

  private tokenOffset(tok: Token): number {
    return tok[0] === "dot" ? tok[1] : tok[2];
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private peekBinOp(): BinOp | undefined {
    const tok = this.tokens[this.pos];
    if (tok === undefined) return undefined;
    if (tok[0] === "op") return tok[1] as BinOp;
    if (tok[0] === "id" && tok[1] === "in") return "in";
    return undefined;
  }

  private consume(): Token {
    const tok = this.tokens[this.pos];
    if (tok === undefined) {
      throw new LambdaSyntaxError("Unexpected end of expression", this.sourceLength);
    }
    this.pos += 1;
    return tok;
  }

  private matchOp(op: OpToken): boolean {
    const tok = this.tokens[this.pos];
    if (tok !== undefined && tok[0] === "op" && tok[1] === op) {
      this.pos += 1;
      return true;
    }
    return false;
  }

  private parsePipe(): AstNode {
    let left = this.parseTernary();
    while (this.matchOp("|")) {
      const right = this.parseTernary();
      left = ["pipe", left, right];
    }
    return left;
  }

  private parseTernary(): AstNode {
    const cond = this.parseBinary(0);
    if (!this.matchOp("?")) {
      return cond;
    }
    const consequent = this.parseTernary();
    const colon = this.peek();
    if (!this.matchOp(":")) {
      throw new LambdaSyntaxError(
        "Expected ':' in conditional expression",
        colon !== undefined ? this.tokenOffset(colon) : this.sourceLength,
      );
    }
    const alternate = this.parseTernary();
    return ["cond", cond, consequent, alternate];
  }

  private parseBinary(level: number): AstNode {
    if (level === BINARY_LEVELS.length) {
      return this.parseUnary();
    }
    const ops = BINARY_LEVELS[level]!;
    let left = this.parseBinary(level + 1);
    while (true) {
      const op = this.peekBinOp();
      if (op === undefined || !ops.includes(op)) {
        break;
      }
      this.pos += 1;
      const right = this.parseBinary(level + 1);
      left = ["bin", op, left, right];
    }
    return left;
  }

  private parseUnary(): AstNode {
    const tok = this.tokens[this.pos];
    if (
      tok !== undefined &&
      tok[0] === "op" &&
      (tok[1] === "!" || tok[1] === "-" || tok[1] === "+")
    ) {
      this.pos += 1;
      return ["unary", tok[1], this.parseUnary()];
    }
    return this.parsePostfix();
  }

  private readPropertyName(dotOffset: number): string {
    const tok = this.peek();
    if (tok !== undefined && (tok[0] === "id" || tok[0] === "kw")) {
      this.pos += 1;
      return tok[1];
    }
    throw new LambdaSyntaxError(
      "Expected property name after '.'",
      tok !== undefined ? this.tokenOffset(tok) : dotOffset + 1,
    );
  }

  private assertSafeProp(name: string): void {
    if (FORBIDDEN_PROPS.has(name)) {
      throw new LambdaSecurityError(`Access to forbidden property '${name}' is blocked`);
    }
  }

  private assertSafeMethod(name: string): void {
    this.assertSafeProp(name);
    if (MUTATING_METHODS.has(name)) {
      throw new LambdaSecurityError(`Mutating method '.${name}()' is blocked`);
    }
  }

  private parseArgList(): AstNode[] {
    const args: AstNode[] = [];
    while (!this.matchOp(")")) {
      args.push(this.parsePipe());
      if (this.matchOp(",")) {
        continue;
      }
      const close = this.peek();
      if (!this.matchOp(")")) {
        throw new LambdaSyntaxError(
          "Expected ',' or ')' in argument list",
          close !== undefined ? this.tokenOffset(close) : this.sourceLength,
        );
      }
      break;
    }
    return args;
  }

  private parseIndex(base: AstNode): AstNode {
    const idx = this.parsePipe();
    if (idx[0] === "lit" && typeof idx[1] === "string") {
      this.assertSafeProp(idx[1]);
    }
    const close = this.peek();
    if (!this.matchOp("]")) {
      throw new LambdaSyntaxError(
        "Expected closing ']'",
        close !== undefined ? this.tokenOffset(close) : this.sourceLength,
      );
    }
    return ["idx", base, idx];
  }

  private parsePostfix(): AstNode {
    let node = this.parsePrimary();
    while (true) {
      const tok = this.peek();
      if (tok === undefined) {
        break;
      }
      if (tok[0] === "dot") {
        if (tok[2]) {
          throw new LambdaSyntaxError("Unexpected whitespace before postfix '.'", tok[1]);
        }
        this.pos += 1;
        const key = this.readPropertyName(tok[1]);
        if (this.matchOp("(")) {
          this.assertSafeMethod(key);
          node = ["call", node, key, this.parseArgList()];
          continue;
        }
        this.assertSafeProp(key);
        node = ["get", node, key];
        continue;
      }
      if (tok[0] === "op" && tok[1] === "[") {
        this.pos += 1;
        node = this.parseIndex(node);
        continue;
      }
      break;
    }
    return node;
  }

  private parseArrayLiteral(): AstNode {
    const items: ArrayItem[] = [];
    while (!this.matchOp("]")) {
      if (this.matchOp("...")) {
        const next = this.peek();
        const isBareSpread =
          next !== undefined && next[0] === "op" && (next[1] === "," || next[1] === "]");
        items.push(["spread", isBareSpread ? ["cur"] : this.parsePipe()]);
      } else {
        items.push(this.parsePipe());
      }
      if (this.matchOp(",")) {
        continue;
      }
      const close = this.peek();
      if (!this.matchOp("]")) {
        throw new LambdaSyntaxError(
          "Expected ',' or ']' in array literal",
          close !== undefined ? this.tokenOffset(close) : this.sourceLength,
        );
      }
      break;
    }
    return ["arr", items];
  }

  private parseObjectLiteral(): AstNode {
    const entries: ObjectEntry[] = [];
    while (!this.matchOp("}")) {
      if (this.matchOp("...")) {
        const next = this.peek();
        const isBareSpread =
          next !== undefined && next[0] === "op" && (next[1] === "," || next[1] === "}");
        entries.push(["spread", isBareSpread ? ["cur"] : this.parsePipe()]);
      } else {
        const keyTok = this.consume();
        let key: string;
        let isShorthand = false;
        if (keyTok[0] === "id") {
          key = keyTok[1];
          isShorthand = true;
        } else if (keyTok[0] === "str" || keyTok[0] === "kw") {
          key = keyTok[1];
        } else {
          throw new LambdaSyntaxError(
            "Expected property key in object literal",
            this.tokenOffset(keyTok),
          );
        }
        if (this.matchOp(":")) {
          entries.push(["prop", key, this.parsePipe()]);
        } else if (isShorthand) {
          this.assertSafeProp(key);
          entries.push(["prop", key, ["get", ["cur"], key]]);
        } else {
          const next = this.peek();
          throw new LambdaSyntaxError(
            "Expected ':' after property key in object literal",
            next !== undefined ? this.tokenOffset(next) : this.sourceLength,
          );
        }
      }
      if (this.matchOp(",")) {
        continue;
      }
      const close = this.peek();
      if (!this.matchOp("}")) {
        throw new LambdaSyntaxError(
          "Expected ',' or '}' in object literal",
          close !== undefined ? this.tokenOffset(close) : this.sourceLength,
        );
      }
      break;
    }
    return ["obj", entries];
  }

  private parsePrimary(): AstNode {
    const tok = this.consume();
    switch (tok[0]) {
      case "num":
      case "str":
        return ["lit", tok[1]];
      case "kw":
        return ["lit", KEYWORD_VALUES[tok[1]]];
      case "id": {
        const name = tok[1];
        if (this.matchOp("(")) {
          if (!BUILTIN_SET.has(name)) {
            throw new LambdaSyntaxError(`Unknown builtin function '${name}()'`, tok[2]);
          }
          const callArgs = this.parseArgList();
          const builtinName = name as BuiltinName;
          const [minArgs, maxArgs] = BUILTIN_ARITY[builtinName];
          if (callArgs.length < minArgs || callArgs.length > maxArgs) {
            const expected = minArgs === maxArgs ? `${minArgs}` : `${minArgs} or ${maxArgs}`;
            throw new LambdaSyntaxError(
              `Builtin '${name}()' expects ${expected} argument${maxArgs === 1 && minArgs === 1 ? "" : "s"}, got ${callArgs.length}`,
              tok[2],
            );
          }
          if (builtinName === "sortBy" && callArgs.length === 2) {
            const dir = callArgs[1]!;
            if (dir[0] !== "lit" || (dir[1] !== "asc" && dir[1] !== "desc")) {
              throw new LambdaSyntaxError(
                "Builtin 'sortBy()' direction must be 'asc' or 'desc'",
                tok[2],
              );
            }
          }
          return ["builtin", builtinName, callArgs];
        }
        if (BUILTIN_SET.has(name)) {
          const builtinName = name as BuiltinName;
          const [minArgs, maxArgs] = BUILTIN_ARITY[builtinName];
          if (minArgs === 0) {
            return ["builtin", builtinName, []];
          }
          const expected = minArgs === maxArgs ? `${minArgs}` : `${minArgs} or ${maxArgs}`;
          throw new LambdaSyntaxError(
            `Builtin '${name}()' expects ${expected} argument${maxArgs === 1 && minArgs === 1 ? "" : "s"}, got 0`,
            tok[2],
          );
        }
        throw new LambdaSyntaxError(
          `Unexpected identifier '${name}'; use '.${name}' to access a property on the current value`,
          tok[2],
        );
      }
      case "arg":
        return ["arg", tok[1]];
      case "var":
        return ["var", tok[1]];
      case "dot": {
        const next = this.peek();
        if (next !== undefined && (next[0] === "id" || next[0] === "kw")) {
          this.pos += 1;
          if (this.matchOp("(")) {
            this.assertSafeMethod(next[1]);
            return ["call", ["cur"], next[1], this.parseArgList()];
          }
          this.assertSafeProp(next[1]);
          return ["get", ["cur"], next[1]];
        }
        return ["cur"];
      }
      case "op": {
        if (tok[1] === "(") {
          const inner = this.parsePipe();
          const close = this.peek();
          if (!this.matchOp(")")) {
            throw new LambdaSyntaxError(
              "Expected closing ')'",
              close !== undefined ? this.tokenOffset(close) : this.sourceLength,
            );
          }
          return inner;
        }
        if (tok[1] === "[") {
          return this.parseArrayLiteral();
        }
        if (tok[1] === "{") {
          return this.parseObjectLiteral();
        }
        throw new LambdaSyntaxError(`Unexpected operator '${tok[1]}'`, tok[2]);
      }
    }
  }
}

const BINARY_LEVELS: readonly (readonly BinOp[])[] = [
  ["??"],
  ["||"],
  ["&&"],
  ["==", "!="],
  ["<", "<=", ">", ">=", "in"],
  ["+", "-"],
  ["*", "/", "%"],
];

export function parse(expr: string): AstNode {
  const tokens = tokenize(expr);
  return new Parser(tokens, expr.length).parse();
}
