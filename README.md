<img src="assets/icon.svg" width="64" height="64" alt="">

# typelambda

Zero-runtime-dependency TypeScript library that compiles concise jq/JS-inspired string expressions into type-inferred, CSP-safe lambda functions (no `eval` or `new Function`).

## Install

```sh
bun add typelambda # or: npm install typelambda
```

## Agent skill

This package ships [skills/typelambda/SKILL.md](skills/typelambda/SKILL.md) with the full API and syntax reference. Link it into your coding agents with `npx skills sync` (or `bunx skills sync`).

## Usage

```ts
import { compile, createCompiler, parse, l } from "typelambda";

type User = {
  id: number;
  name: string;
  age: number;
  role: "admin" | "member" | "guest";
  active: boolean;
  tags: string[];
  orders: { category: string; price: number; qty: number; paid: boolean }[];
  profile?: { bio?: string } | null;
};

users.map(l(".name.length")); // number[]
users.filter(l(".age >= @min && .active", { min: 18 })); // User[]
users.filter(l(".role in ['admin', 'member']")); // User[]
users.sort(l("$0.age - $1.age")); // User[]
users.reduce(l("$0 + $1.age"), 0); // number
users.map(l(".profile.bio.trim() ?? 'none'")); // string[]
users.map(l("{ ..., adult: .age >= 18 }")); // { id: number; ...; adult: boolean }[]
users.map(l(".orders | filter(.paid) | sortBy(.price, 'desc') | map(.price * .qty) | sum")); // number[]
users.map(l(".orders | groupBy(.category)")); // Partial<Record<string, User["orders"]>>[]

// Public AST and isolated compiler with bounded LRU cache
const ast = parse(".orders | filter(.paid) | len");
const compiler = createCompiler({ cacheSize: 128 });
const fn = compiler.compile(".age >= 18"); // fn.source, fn.ast
```

## Key rules

- `.` and `.name` refer to the current value (`$0` at top level); bare identifiers outside object shorthand (`{ id }` ≡ `{ id: .id }`) are rejected. `$0..$3` reference positional call arguments and stay intact across pipes and collection builtins; `@name` reads from the optional second `ctx` argument.
- Property access (`.name`), indexing (`[i]`), and method calls (`.method()`) are null-safe by default; `?.` is removed and whitespace before postfix `.` (e.g., `.a .b`) is rejected. Strict operators (`+`, `-`, `<`, `>`, etc.) still require non-nullable operands.
- Equality uses `==` / `!=` only and is always strict (`===` / `!==` are rejected). `in` checks array membership at relational precedence (`.role in ['admin', 'member']`).
- Object and array literals support spread (`{ ..., k: v }`, `{ ... .meta, id }`, `[..., 'x']`, `[... .tags, 'featured']`); object spread skips `null`/`undefined` and forbidden prototype keys.
- `+` and relational comparisons (`<`, `<=`, `>`, `>=`) require matching `number` or `string` operands.
- Builtins operate on the current value: `map`, `filter`, `find`, `some`, `every`, `flatMap`, `sortBy`, `sum`, `count`, `unique`, `min`, `max`, `avg`, `len`, `first`, `last`, `keys`, `values`, `entries`, `groupBy`, `flat`, `reverse`. Zero-arg forms work both bare and with `()` (`sum` or `sum()`). `sortBy(e, 'asc' | 'desc')` is stable, non-mutating, and keeps `null`/`undefined` last.
- Access to `__proto__`, `prototype`, `constructor`, mutating array methods (`push`, `pop`, `shift`, `unshift`, `splice`, `sort`, `reverse`, `fill`, `copyWithin`), and `Function` constructors is blocked.

## Verification

Tests are the source of truth for syntax, runtime semantics, and type inference:

- Runtime: [tests/compile.test.ts](tests/compile.test.ts), [tests/parse.test.ts](tests/parse.test.ts), [tests/compiler.test.ts](tests/compiler.test.ts)
- Types & benchmark: [tests/compile.test-d.ts](tests/compile.test-d.ts), [tests/typebench.test-d.ts](tests/typebench.test-d.ts)

```sh
just ci          # vp check + fallow dead-code + vp test run + vp pack
just typebench   # tsc --noEmit --extendedDiagnostics
```
