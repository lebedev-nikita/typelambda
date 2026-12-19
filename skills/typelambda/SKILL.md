---
name: typelambda
description: Write, debug, and integrate typelambda string expressions and compiled lambdas in TypeScript. Use when calling l(), compile(), parse(), or createCompiler() from typelambda, writing string-expression callbacks, or checking typelambda syntax, builtins, null-safe navigation, type inference, and security rules.
---

# typelambda

Compiles concise jq/JS-inspired string expressions into type-inferred, CSP-safe TypeScript functions with zero runtime dependencies (no `eval` or `new Function`).

## Install and Sync

```sh
npm install typelambda # or: bun add typelambda
npx skills sync        # or: bunx skills sync (links node_modules/typelambda/skills/typelambda)
```

## Public API

```ts
import {
  l,
  compile,
  parse,
  createCompiler,
  LambdaSyntaxError,
  LambdaSecurityError,
  LambdaRuntimeError,
} from "typelambda";
```

- `l(expr, ctx?)` / `compile(expr, ctx?)` — parses and compiles `expr` using a shared 512-entry LRU cache. `l` is an alias for `compile`. Returns a callable with readonly `.source` (`E`) and `.ast` (`AstNode`) properties.
- `createCompiler({ cacheSize? })` — returns an isolated `{ compile, l, parse }`. `cacheSize: 0` disables caching.
- `parse(expr)` — parses `expr` into the public `AstNode` tuple tree without compiling.
- Errors: `LambdaSyntaxError` (has `readonly offset: number`), `LambdaSecurityError`, `LambdaRuntimeError`.
- Exported types: `AstNode`, `ArrayItem`, `ObjectEntry`, `BuiltinName`, `Parse`, `ParseError`, `RequiredArgs`, `Eval`, `CompiledLambda`, `CompileFn`, `Compiler`, `CompilerOptions`.
- Literal string inputs get compile-time parsing, validation, and return-type inference. Widened `string` inputs compile at runtime only and return `unknown`.

## Syntax Reference

### Literals

- Numbers: `0`, `42`, `3.14` (leading-dot decimals like `.5` are syntax errors; write `0.5`).
- Strings: single- or double-quoted. Supported escapes: `\'`, `\"`, `\\`, `\n`, `\t`.
- Keywords: `true`, `false`, `null`, `undefined`.

### References and Scoping

- `.` — current value (`$0` at top level). Rebound inside pipe RHS (`|`) and collection builtins (`map`, `filter`, `sortBy`, etc.).
- `$0`..`$3` — positional call arguments. Preserved across `|` and collection builtins.
- `@name` — reads own property `name` from the optional 2nd `ctx` argument (missing key throws `LambdaRuntimeError` at runtime and fails typechecking statically).
- Property access on the current value always requires a leading dot: `.name`, `.profile.age`, `.null`. Bare identifiers outside `{ id }` object shorthand and builtins are syntax errors.

### Null-Safe Navigation, Indexing, and Methods

- `.prop`, `[idx]`, and `.method(args)` are null-safe by default: if the target is `null` or `undefined` (or a method lookup is `null`/`undefined`), they evaluate to `undefined`.
- `?.` is rejected with a syntax error pointing to default null-safety.
- Whitespace before postfix `.` is a syntax error (`.a .b`, `.a .trim()`, `(.a) .b`). Primary `.` after operators, pipes, or spread is valid (`.a + .b`, `.a | .b`, `{ ... .meta }`).
- Indexing supports non-negative integers, negative integers (via `.at()` on arrays and strings, e.g., `.tags[-1]`), string keys (`.meta['a-b']`), and dynamic expressions (`.[@k]`).
- Method calls are `this`-bound (`.trim()`, `.tags.includes('ts')`, `.slice(1, 4)`).

### Array and Object Literals and Spread

- Arrays: `[]`, `[.id, .name]`, trailing commas allowed.
- Array spread: `[..., 'x']` (bare `...` spreads `.`), `[... .tags, 'featured']`. Runtime rejects non-arrays.
- Objects: `{}`, `{ id, 'k-v': .x }`, trailing commas allowed. Shorthand `{ id }` equals `{ id: .id }` and checks forbidden property names.
- Object spread: `{ ..., adult: .age >= 18 }` (bare `...` spreads `.`), `{ ...$0, ...$1 }`, `{ ... .meta, id }`. Later keys override earlier ones. Object spread skips `null`/`undefined` and forbidden prototype keys; runtime rejects primitives and arrays.

### Operators (Precedence High → Low)

| Precedence | Operators                                  | Semantics                                                                                                                        |
| ---------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| 1          | `(expr)`, `.prop`, `[idx]`, `.method(...)` | Grouping and null-safe postfix                                                                                                   |
| 2          | `!`, `-`, `+`                              | Logical NOT; numeric unary `-`, `+`                                                                                              |
| 3          | `*`, `/`, `%`                              | Numeric operands required                                                                                                        |
| 4          | `+`, `-`                                   | `+`: both `number` or both `string`; `-`: `number`                                                                               |
| 5          | `<`, `<=`, `>`, `>=`, `in`                 | Relational: both `number` or both `string`; `in`: array membership (`right.includes(left)`). `.in` and `{ in: 1 }` remain valid. |
| 6          | `==`, `!=`                                 | Always strict (`===` / `!==`). `===` and `!==` are syntax errors.                                                                |
| 7          | `&&`                                       | Short-circuit; narrows `x != null` / `x != undefined` on RHS                                                                     |
| 8          | `                                          |                                                                                                                                  | `                                                                                     | Short-circuit; narrows `x == null` / `x == undefined` on RHS |
| 9          | `??`                                       | Short-circuit nullish coalescing                                                                                                 |
| 10         | `cond ? a : b`                             | Right-associative, short-circuit; narrows null checks                                                                            |
| 11         | `                                          | `                                                                                                                                | Left-associative pipe (lowest precedence); rebinds `.`, preserves `$0..$3` and `@ctx` |

### Builtins (All 22)

Builtins operate on the current value `.` without a leading dot. Forms with 0 args work both bare and with `()` (`sum` or `sum()`). Builtins requiring an argument reject bare usage. Inside object literals, `{ count }` is property shorthand (`.count`), while `{ n: count }` invokes the builtin.

| Builtin   | Forms / Arity                           | Input                       | Behavior & Return Type                                                                                                          |
| --------- | --------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `map`     | `map(e)` (1)                            | array `T[]`                 | `U[]`                                                                                                                           |
| `filter`  | `filter(e)` (1)                         | array `T[]`                 | Truthy-filtered `T[]`                                                                                                           |
| `find`    | `find(e)` (1)                           | array `T[]`                 | First truthy match `T \| undefined`                                                                                             |
| `some`    | `some(e)` (1)                           | array `T[]`                 | `boolean`                                                                                                                       |
| `every`   | `every(e)` (1)                          | array `T[]`                 | `boolean`                                                                                                                       |
| `flatMap` | `flatMap(e)` (1)                        | array `T[]`                 | 1-level flattened `U[]`                                                                                                         |
| `sortBy`  | `sortBy(e, 'asc' \| 'desc'?)` (1–2)     | array `T[]`                 | Stable non-mutating `T[]` (`toSorted`); keys `number \| string \| boolean \| null \| undefined`; `null`/`undefined` always last |
| `reverse` | `reverse`, `reverse()` (0)              | array `T[]`                 | Non-mutating `T[]` (`toReversed`)                                                                                               |
| `flat`    | `flat`, `flat()` (0)                    | array `T[]`                 | 1-level flattened array                                                                                                         |
| `sum`     | `sum`, `sum()`, `sum(e)` (0–1)          | array                       | Sum of numbers (`0` on empty array); `number`                                                                                   |
| `count`   | `count`, `count()`, `count(e)` (0–1)    | array                       | Length (0-arg) or count of truthy matches (1-arg); `number`                                                                     |
| `unique`  | `unique`, `unique()`, `unique(e)` (0–1) | array `T[]`                 | First-seen deduplication via `Set`; `T[]`                                                                                       |
| `min`     | `min`, `min()`, `min(e)` (0–1)          | array                       | Min of matching `number` or `string` values; `undefined` on empty array                                                         |
| `max`     | `max`, `max()`, `max(e)` (0–1)          | array                       | Max of matching `number` or `string` values; `undefined` on empty array                                                         |
| `avg`     | `avg`, `avg()`, `avg(e)` (0–1)          | array                       | Arithmetic mean of numbers; `number \| undefined` (`undefined` on empty array)                                                  |
| `len`     | `len`, `len()` (0)                      | `string \| array \| object` | `.length` or `Object.keys(x).length`; `number`                                                                                  |
| `first`   | `first`, `first()` (0)                  | array / tuple               | First element (`H` for non-empty tuples, `T \| undefined` otherwise)                                                            |
| `last`    | `last`, `last()` (0)                    | array / tuple               | Last element (`L` for non-empty tuples, `T \| undefined` otherwise)                                                             |
| `keys`    | `keys`, `keys()` (0)                    | object                      | `Object.keys`; `string[]`                                                                                                       |
| `values`  | `values`, `values()` (0)                | object                      | `Object.values`; `Current[keyof Current][]`                                                                                     |
| `entries` | `entries`, `entries()` (0)              | object                      | `Object.entries`; `[string, Current[keyof Current]][]`                                                                          |
| `groupBy` | `groupBy(e)` (1)                        | array `T[]`                 | Groups by `string \| number` key into prototype-safe plain object `Partial<Record<K, T[]>>`                                     |

## Type-Checking Rules

- Null-safe navigation widens results with `undefined`. Unwrap with `??` or guard before passing into strict operators (`+`, `-`, `*`, `/`, `%`, `<`, `<=`, `>`, `>=`) or numeric builtins.
- Because `==` and `!=` are always strict (`===` / `!==`), `undefined != null` evaluates to `true`. Check optional or null-safe chains with `!= undefined` or `??`.
- Static validation still rejects nonexistent properties or methods, invalid method argument types, null-root dereferences (`l('.age')(null)`), mixed `min`/`max` types, and incompatible `==`/`in` operands.

## Security Rules

- Forbidden property names (static `.prop`, `['prop']`, `{ prop }` shorthand, dynamic `.[@k]`): `__proto__`, `prototype`, `constructor`. Object spread skips these keys via `Object.defineProperty`.
- Blocked mutating array methods (static and runtime on arrays): `push`, `pop`, `shift`, `unshift`, `splice`, `sort`, `reverse`, `fill`, `copyWithin`.
- Blocked dynamic callables: `Function`, `AsyncFunction`, `GeneratorFunction`, `AsyncGeneratorFunction`.

## Public AST (`parse`)

`AstNode` tuple variants:

- `["lit", LiteralValue]`
- `["cur"]`
- `["arg", number]`
- `["var", string]`
- `["get", AstNode, string]`
- `["idx", AstNode, AstNode]`
- `["call", AstNode, string, readonly AstNode[]]`
- `["builtin", BuiltinName, readonly AstNode[]]`
- `["unary", "!" | "-" | "+", AstNode]`
- `["bin", BinOp, AstNode, AstNode]`
- `["pipe", AstNode, AstNode]`
- `["cond", AstNode, AstNode, AstNode]`
- `["arr", readonly ArrayItem[]]` where `ArrayItem = AstNode | readonly ["spread", AstNode]`
- `["obj", readonly ObjectEntry[]]` where `ObjectEntry = readonly ["prop", string, AstNode] | readonly ["spread", AstNode]`
