import { FORBIDDEN_PROPS, MUTATING_METHODS, type AstNode, type BinOp } from "./ast";
import { LambdaRuntimeError, LambdaSecurityError } from "./errors";

const AsyncFunctionCtor = (async () => {}).constructor;
const GeneratorFunctionCtor = function* () {}.constructor;
const AsyncGeneratorFunctionCtor = async function* () {}.constructor;

function assertSafeKey(key: string): void {
  if (FORBIDDEN_PROPS.has(key)) {
    throw new LambdaSecurityError(`Access to forbidden property '${key}' is blocked`);
  }
}

function assertSafeCallable(fn: unknown): asserts fn is (...args: unknown[]) => unknown {
  if (typeof fn !== "function") {
    throw new LambdaRuntimeError(`Value of type ${typeof fn} is not callable`);
  }
  if (
    fn === Function ||
    fn === AsyncFunctionCtor ||
    fn === GeneratorFunctionCtor ||
    fn === AsyncGeneratorFunctionCtor
  ) {
    throw new LambdaSecurityError("Invoking dynamic Function constructors is blocked");
  }
}

function expectNumber(val: unknown, op: string): number {
  if (typeof val !== "number") {
    throw new LambdaRuntimeError(`Operator '${op}' requires number operand, got ${typeof val}`);
  }
  return val;
}

function evalBinary(op: BinOp, left: unknown, right: unknown): unknown {
  switch (op) {
    case "==":
      return left === right;
    case "!=":
      return left !== right;
    case "in":
      if (!Array.isArray(right)) {
        throw new LambdaRuntimeError(`Operator 'in' requires an array on the right-hand side`);
      }
      return right.includes(left);
    case "+":
      if (typeof left === "number" && typeof right === "number") {
        return left + right;
      }
      if (typeof left === "string" && typeof right === "string") {
        return left + right;
      }
      throw new LambdaRuntimeError(
        `Operator '+' requires both operands to be number or both string, got ${typeof left} and ${typeof right}`,
      );
    case "-":
      return expectNumber(left, "-") - expectNumber(right, "-");
    case "*":
      return expectNumber(left, "*") * expectNumber(right, "*");
    case "/":
      return expectNumber(left, "/") / expectNumber(right, "/");
    case "%":
      return expectNumber(left, "%") % expectNumber(right, "%");
    case "<":
    case "<=":
    case ">":
    case ">=": {
      if (
        (typeof left === "number" && typeof right === "number") ||
        (typeof left === "string" && typeof right === "string")
      ) {
        if (op === "<") return left < right;
        if (op === "<=") return left <= right;
        if (op === ">") return left > right;
        return left >= right;
      }
      throw new LambdaRuntimeError(
        `Operator '${op}' requires both operands to be number or both string, got ${typeof left} and ${typeof right}`,
      );
    }
    case "&&":
    case "||":
    case "??":
      throw new LambdaRuntimeError(`Internal error: unhandled short-circuit op '${op}'`);
  }
}

function expectArray(val: unknown, name: string): readonly unknown[] {
  if (!Array.isArray(val)) {
    throw new LambdaRuntimeError(`Builtin '${name}()' requires an array, got ${typeof val}`);
  }
  return val;
}

function compareSortKeys(a: unknown, b: unknown, desc: boolean): number {
  const aNull = a === null || a === undefined;
  const bNull = b === null || b === undefined;
  if (aNull && bNull) return 0;
  if (aNull) return 1;
  if (bNull) return -1;
  if (
    (typeof a === "number" && typeof b === "number") ||
    (typeof a === "string" && typeof b === "string") ||
    (typeof a === "boolean" && typeof b === "boolean")
  ) {
    const cmp = a < b ? -1 : a > b ? 1 : 0;
    return desc ? -cmp : cmp;
  }
  throw new LambdaRuntimeError(
    `Builtin 'sortBy()' keys must be matching number, string, or boolean, got ${typeof a} and ${typeof b}`,
  );
}

export function evaluate(
  node: AstNode,
  current: unknown,
  args: readonly unknown[],
  ctx: Record<string, unknown>,
): unknown {
  switch (node[0]) {
    case "lit":
      return node[1];
    case "cur":
      return current;
    case "arg":
      return args[node[1]];
    case "var": {
      if (!Object.hasOwn(ctx, node[1])) {
        throw new LambdaRuntimeError(`Unknown context binding '@${node[1]}'`);
      }
      return ctx[node[1]];
    }
    case "get": {
      assertSafeKey(node[2]);
      const target = evaluate(node[1], current, args, ctx);
      if (target === null || target === undefined) {
        return undefined;
      }
      return (target as Record<string, unknown>)[node[2]];
    }
    case "idx": {
      const target = evaluate(node[1], current, args, ctx);
      if (target === null || target === undefined) {
        return undefined;
      }
      const key = evaluate(node[2], current, args, ctx);
      if (typeof key === "number") {
        if (Array.isArray(target) || typeof target === "string") {
          return Number.isInteger(key) && key < 0
            ? target.at(key)
            : (target as unknown as Record<number, unknown>)[key];
        }
        return (target as Record<number, unknown>)[key];
      }
      const keyStr = String(key);
      assertSafeKey(keyStr);
      return (target as Record<string, unknown>)[keyStr];
    }
    case "call": {
      const method = node[2];
      assertSafeKey(method);
      const target = evaluate(node[1], current, args, ctx);
      if (target === null || target === undefined) {
        return undefined;
      }
      if (Array.isArray(target) && MUTATING_METHODS.has(method)) {
        throw new LambdaSecurityError(`Mutating array method '.${method}()' is blocked`);
      }
      const fn = (target as Record<string, unknown>)[method];
      if (fn === null || fn === undefined) {
        return undefined;
      }
      assertSafeCallable(fn);
      const callArgs = node[3].map((arg) => evaluate(arg, current, args, ctx));
      return Reflect.apply(fn, target, callArgs);
    }
    case "builtin": {
      const name = node[1];
      const sub = node[2][0];
      if (name === "len") {
        if (typeof current === "string" || Array.isArray(current)) {
          return current.length;
        }
        if (current !== null && typeof current === "object") {
          return Object.keys(current).length;
        }
        throw new LambdaRuntimeError(
          `Builtin 'len()' requires a string, array, or object, got ${current === null ? "null" : typeof current}`,
        );
      }
      if (name === "keys" || name === "values" || name === "entries") {
        if (current === null || typeof current !== "object") {
          throw new LambdaRuntimeError(
            `Builtin '${name}()' requires an object, got ${current === null ? "null" : typeof current}`,
          );
        }
        if (name === "keys") return Object.keys(current);
        if (name === "values") return Object.values(current);
        return Object.entries(current);
      }
      const arr = expectArray(current, name);
      switch (name) {
        case "map":
          return arr.map((item) => evaluate(sub!, item, args, ctx));
        case "filter":
          return arr.filter((item) => Boolean(evaluate(sub!, item, args, ctx)));
        case "find":
          return arr.find((item) => Boolean(evaluate(sub!, item, args, ctx)));
        case "some":
          return arr.some((item) => Boolean(evaluate(sub!, item, args, ctx)));
        case "every":
          return arr.every((item) => Boolean(evaluate(sub!, item, args, ctx)));
        case "flatMap":
          return arr.flatMap((item) => evaluate(sub!, item, args, ctx));
        case "sortBy": {
          const dirArg = node[2][1];
          const desc = dirArg !== undefined && dirArg[0] === "lit" && dirArg[1] === "desc";
          const keyed = arr.map((item) => [item, evaluate(sub!, item, args, ctx)] as const);
          return keyed.toSorted((a, b) => compareSortKeys(a[1], b[1], desc)).map((pair) => pair[0]);
        }
        case "reverse":
          return arr.toReversed();
        case "flat":
          return arr.flat(1);
        case "sum": {
          let total = 0;
          for (const item of arr) {
            const val = sub !== undefined ? evaluate(sub, item, args, ctx) : item;
            if (typeof val !== "number") {
              throw new LambdaRuntimeError(
                `Builtin 'sum()' requires number values, got ${typeof val}`,
              );
            }
            total += val;
          }
          return total;
        }
        case "count": {
          if (sub === undefined) return arr.length;
          let matched = 0;
          for (const item of arr) {
            if (evaluate(sub, item, args, ctx)) matched += 1;
          }
          return matched;
        }
        case "unique": {
          const seen = new Set<unknown>();
          const out: unknown[] = [];
          for (const item of arr) {
            const key = sub !== undefined ? evaluate(sub, item, args, ctx) : item;
            if (!seen.has(key)) {
              seen.add(key);
              out.push(item);
            }
          }
          return out;
        }
        case "first":
          return arr[0];
        case "last":
          return arr.at(-1);
        case "min":
        case "max": {
          if (arr.length === 0) return undefined;
          let best: number | string | undefined;
          let bestType: "number" | "string" | undefined;
          for (const item of arr) {
            const val = sub !== undefined ? evaluate(sub, item, args, ctx) : item;
            const valType = typeof val;
            if (valType !== "number" && valType !== "string") {
              throw new LambdaRuntimeError(
                `Builtin '${name}()' requires number or string values, got ${valType}`,
              );
            }
            if (bestType === undefined) {
              bestType = valType;
              best = val as number | string;
            } else if (valType !== bestType) {
              throw new LambdaRuntimeError(
                `Builtin '${name}()' requires matching number or string values, got ${bestType} and ${valType}`,
              );
            } else if (
              name === "min" ? (val as number | string) < best! : (val as number | string) > best!
            ) {
              best = val as number | string;
            }
          }
          return best;
        }
        case "avg": {
          if (arr.length === 0) return undefined;
          let total = 0;
          for (const item of arr) {
            const val = sub !== undefined ? evaluate(sub, item, args, ctx) : item;
            if (typeof val !== "number") {
              throw new LambdaRuntimeError(
                `Builtin 'avg()' requires number values, got ${typeof val}`,
              );
            }
            total += val;
          }
          return total / arr.length;
        }
        case "groupBy": {
          const out: Record<string, unknown[]> = {};
          for (const item of arr) {
            const key = evaluate(sub!, item, args, ctx);
            if (typeof key !== "string" && typeof key !== "number") {
              throw new LambdaRuntimeError(
                `Builtin 'groupBy()' key must be string or number, got ${typeof key}`,
              );
            }
            const keyStr = String(key);
            if (!Object.hasOwn(out, keyStr)) {
              Object.defineProperty(out, keyStr, {
                value: [],
                enumerable: true,
                writable: true,
                configurable: true,
              });
            }
            out[keyStr]!.push(item);
          }
          return out;
        }
      }
    }
    case "unary": {
      const val = evaluate(node[2], current, args, ctx);
      if (node[1] === "!") return !val;
      const num = expectNumber(val, node[1]);
      return node[1] === "-" ? -num : num;
    }
    case "bin": {
      const op = node[1];
      const left = evaluate(node[2], current, args, ctx);
      if (op === "&&") {
        return left ? evaluate(node[3], current, args, ctx) : left;
      }
      if (op === "||") {
        return left ? left : evaluate(node[3], current, args, ctx);
      }
      if (op === "??") {
        return left !== null && left !== undefined ? left : evaluate(node[3], current, args, ctx);
      }
      const right = evaluate(node[3], current, args, ctx);
      return evalBinary(op, left, right);
    }
    case "pipe": {
      const nextCurrent = evaluate(node[1], current, args, ctx);
      return evaluate(node[2], nextCurrent, args, ctx);
    }
    case "cond": {
      const test = evaluate(node[1], current, args, ctx);
      return test ? evaluate(node[2], current, args, ctx) : evaluate(node[3], current, args, ctx);
    }
    case "arr": {
      const out: unknown[] = [];
      for (const item of node[1]) {
        if (item[0] === "spread") {
          const val = evaluate(item[1], current, args, ctx);
          if (!Array.isArray(val)) {
            throw new LambdaRuntimeError(`Cannot spread non-array value in array literal`);
          }
          out.push(...val);
        } else {
          out.push(evaluate(item, current, args, ctx));
        }
      }
      return out;
    }
    case "obj": {
      const out: Record<string, unknown> = {};
      for (const entry of node[1]) {
        if (entry[0] === "spread") {
          const val = evaluate(entry[1], current, args, ctx);
          if (val === null || val === undefined) {
            continue;
          }
          if (typeof val !== "object" || Array.isArray(val)) {
            throw new LambdaRuntimeError(`Cannot spread non-object value in object literal`);
          }
          for (const [k, v] of Object.entries(val)) {
            if (FORBIDDEN_PROPS.has(k)) {
              continue;
            }
            Object.defineProperty(out, k, {
              value: v,
              enumerable: true,
              writable: true,
              configurable: true,
            });
          }
        } else {
          Object.defineProperty(out, entry[1], {
            value: evaluate(entry[2], current, args, ctx),
            enumerable: true,
            writable: true,
            configurable: true,
          });
        }
      }
      return out;
    }
  }
}
