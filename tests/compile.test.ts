import { describe, expect, test } from "vite-plus/test";
import { compile, LambdaSecurityError, l } from "../src";

describe("compile / l — Slice 1: primitives and property access", () => {
  test("evaluates primitive literals as zero-arg lambdas", () => {
    expect(compile("42")()).toBe(42);
    expect(compile("3.14")()).toBe(3.14);
    expect(compile("0")()).toBe(0);
    expect(compile("'hello'")()).toBe("hello");
    expect(compile('"world\\n\\t\\"\\\\"')()).toBe('world\n\t"\\');
    expect(compile("'it\\'s'")()).toBe("it's");
    expect(compile("true")()).toBe(true);
    expect(compile("false")()).toBe(false);
    expect(compile("null")()).toBeNull();
    expect(compile("undefined")()).toBeUndefined();
  });

  test("evaluates identity '.' and dotted property access", () => {
    const users = [
      { name: "Alice", profile: { age: 30 }, null: "keyword-key" },
      { name: "Bob", profile: { age: 25 }, null: "other" },
    ];

    expect(users.map(l("."))).toEqual(users);
    expect(users.map(l(".name"))).toEqual(["Alice", "Bob"]);
    expect(users.map(l(".name.length"))).toEqual([5, 3]);
    expect(users.map(l(".profile.age"))).toEqual([30, 25]);
    expect(users.map(l(".null"))).toEqual(["keyword-key", "other"]);
  });

  test("rejects bare identifier property access", () => {
    // @ts-expect-error Bare identifiers are disallowed; use '.name'
    expect(() => l("name")).toThrow(/use '\.name'/);
    // @ts-expect-error Bare identifiers are disallowed; use '.name'
    expect(() => l("name.length")).toThrow(/use '\.name'/);
  });

  test("rejects leading-dot decimal numbers like '.5'", () => {
    // @ts-expect-error Leading-dot numbers are invalid syntax
    expect(() => l(".5")).toThrow();
  });

  test("rejects whitespace before postfix '.' while allowing primary '.'", () => {
    // @ts-expect-error Whitespace before postfix '.' is disallowed
    expect(() => l(".a .b")).toThrow(/postfix/);
    // @ts-expect-error Whitespace before postfix '.' is disallowed
    expect(() => l(".a .trim()")).toThrow(/postfix/);
    // @ts-expect-error Whitespace before postfix '.' is disallowed
    expect(() => l("(.a) .b")).toThrow(/postfix/);

    expect(l(".a.b")({ a: { b: 1 } })).toBe(1);
    expect(l("(.a).b")({ a: { b: 2 } })).toBe(2);
    expect(l(".a + .b")({ a: 2, b: 3 })).toBe(5);
    expect(l(".a | .b")({ a: { b: 4 } })).toBe(4);
    expect(l(". * 2")(5)).toBe(10);
  });

  test("attaches source and ast metadata on compiled lambda", () => {
    const fn = l(".name.length");
    expect(fn.source).toBe(".name.length");
    expect(fn.ast).toEqual(["get", ["get", ["cur"], "name"], "length"]);
  });
});

describe("compile / l — Slice 2: positional args and context bindings", () => {
  test("evaluates positional arguments $0, $1, $2, $3", () => {
    expect(l("$0")("first")).toBe("first");
    expect(l("$0.name")({ name: "Alice" })).toBe("Alice");
    expect(l("$1")("skip", 42)).toBe(42);
    expect(l("$2.ok")(1, 2, { ok: true })).toBe(true);
    expect(l("$3")(0, 1, 2, "fourth")).toBe("fourth");
  });

  test("evaluates context bindings @var from second argument", () => {
    const fn = l("@prefix", { prefix: "user_" });
    expect(fn()).toBe("user_");

    const users = [{ name: "Alice" }, { name: "Bob" }];
    expect(users.map(l("@tag", { tag: "member" }))).toEqual(["member", "member"]);
  });

  test("throws LambdaRuntimeError when accessing missing @var at runtime", () => {
    const dynamicFn = compile("@missing" as string);
    expect(() => dynamicFn()).toThrow(/missing/);
  });

  test("rejects invalid $ and @ tokens", () => {
    // @ts-expect-error '$' requires an integer index
    expect(() => l("$")).toThrow();
    // @ts-expect-error '$a' is not a valid positional argument
    expect(() => l("$a")).toThrow();
    // @ts-expect-error '@' requires an identifier
    expect(() => l("@")).toThrow();
  });
});

describe("compile / l — Slice 3: operators and precedence", () => {
  test("respects arithmetic precedence, unary ops, and parentheses", () => {
    expect(l("1 + 2 * 3")()).toBe(7);
    expect(l("(1 + 2) * 3")()).toBe(9);
    expect(l("10 - 3 - 2")()).toBe(5);
    expect(l("10 / 4")()).toBe(2.5);
    expect(l("10 % 3")()).toBe(1);
    expect(l("-5 + +2")()).toBe(-3);
    expect(l("!false && !0")()).toBe(true);
    expect(l("'hi ' + 'there'")()).toBe("hi there");
  });

  test("evaluates strict equality, comparisons, logical, nullish, and ternary ops", () => {
    expect(l("1 == 1")()).toBe(true);
    expect(l("1 == '1'" as string)()).toBe(false);
    expect(l("1 != '1'" as string)()).toBe(true);
    expect(l("0 == false" as string)()).toBe(false);
    expect(l("2 < 3 && 3 <= 3 && 4 > 3 && 4 >= 4")()).toBe(true);
    expect(l("'a' < 'b'")()).toBe(true);
    expect(l("false || 'fallback'")()).toBe("fallback");
    expect(l("0 ?? 42")()).toBe(0);
    expect(l("null ?? 42")()).toBe(42);
    expect(l("undefined ?? 'x'")()).toBe("x");
    expect(l("true ? 1 : false ? 2 : 3")()).toBe(1);
    expect(l("false ? 1 : false ? 2 : 3")()).toBe(3);
  });

  test("short-circuits &&, ||, ??, and ? :", () => {
    const obj: { next: { val: number } | null } = { next: null };
    expect(l(".next != null && .next.val > 0")(obj)).toBe(false);
    expect(l(".next == null || .next.val > 0")(obj)).toBe(true);
    expect(l(".next != null ? .next.val : -1")(obj)).toBe(-1);
    expect(l(".next ?? -1")(obj)).toBe(-1);
  });

  test("throws LambdaRuntimeError on mixed operand types", () => {
    expect(() => l("1 + '2'" as string)()).toThrow(/number|string/);
    expect(() => l("1 < '2'" as string)()).toThrow(/number|string/);
    expect(() => l("'a' - 1" as string)()).toThrow(/number/);
  });

  test("rejects === and !== with helpful error messages", () => {
    // @ts-expect-error '===' is disallowed; use '=='
    expect(() => l("$0 === $1")).toThrow("Use '==' instead of '===' (equality is always strict)");
    // @ts-expect-error '!==' is disallowed; use '!='
    expect(() => l("$0 !== $1")).toThrow("Use '!=' instead of '!==' (equality is always strict)");
  });

  test("works in filter, sort, and reduce callbacks", () => {
    const people = [
      { name: "Charlie", age: 35, active: true },
      { name: "Alice", age: 25, active: true },
      { name: "Bob", age: 17, active: false },
    ];
    expect(people.filter(l(".age >= @min && .active", { min: 18 })).map(l(".name"))).toEqual([
      "Charlie",
      "Alice",
    ]);
    expect([...people].sort(l("$0.age - $1.age")).map(l(".name"))).toEqual([
      "Bob",
      "Alice",
      "Charlie",
    ]);
    expect([1, 2, 3].reduce(l("$0 + $1"), 0)).toBe(6);
    expect(["a", "b", "c"].reduce(l("$0 + $1"), "")).toBe("abc");
  });
});

describe("compile / l — Slice 4: optional chaining and indexing", () => {
  test("uses null-safe '.', '[i]', and '.method()' by default without '?.'", () => {
    const users: ({ profile?: { bio?: string } | null } | null)[] = [
      { profile: { bio: "dev" } },
      { profile: {} },
      { profile: null },
      {},
      null,
    ];
    expect(users.map(l(".profile.bio ?? 'none'"))).toEqual(["dev", "none", "none", "none", "none"]);
    expect(users.map(l(".profile.bio.toUpperCase() ?? 'N/A'"))).toEqual([
      "DEV",
      "N/A",
      "N/A",
      "N/A",
      "N/A",
    ]);
  });

  test("evaluates positive, negative, and string-key indexing safely", () => {
    const items = [
      { tags: ["a", "b", "c"], meta: { "a-b": 99 } },
      { tags: [] as string[], meta: { "a-b": 1 } },
    ];
    expect(items.map(l(".tags[0]"))).toEqual(["a", undefined]);
    expect(items.map(l(".tags[-1]"))).toEqual(["c", undefined]);
    expect(items.map(l(".meta['a-b']"))).toEqual([99, 1]);
    expect(l(".tags[0]")({ tags: null as string[] | null })).toBeUndefined();
    expect(l(".tags[-1]")({ tags: ["x", "y"] as string[] | null })).toBe("y");
    expect(l(".[-1]")("abc")).toBe("c");
    expect(l(".profile.bio")({ profile: null as { bio: string } | null })).toBeUndefined();
    expect(l(".tags[0]")({ tags: undefined as string[] | undefined })).toBeUndefined();
  });

  test("rejects '?.' syntax explaining navigation is null-safe by default", () => {
    // @ts-expect-error '?.' is removed; navigation is null-safe by default
    expect(() => l(".profile?.bio")).toThrow(/null-safe by default/);
    // @ts-expect-error '?.' is removed; navigation is null-safe by default
    expect(() => l(".tags?.[0]")).toThrow(/null-safe by default/);
    // @ts-expect-error '?.' is removed; navigation is null-safe by default
    expect(() => l(".name?.trim()")).toThrow(/null-safe by default/);
  });
});

describe("compile / l — Slice 5: object and array literals", () => {
  test("evaluates object literals with shorthand, string keys, and trailing commas", () => {
    const users = [
      { id: 1, name: "Alice", age: 30 },
      { id: 2, name: "Bob", age: 16 },
    ];
    expect(users.map(l("{ id, adult: .age >= 18, }"))).toEqual([
      { id: 1, adult: true },
      { id: 2, adult: false },
    ]);
    expect(users.map(l("{ 'user-id': .id, name }"))).toEqual([
      { "user-id": 1, name: "Alice" },
      { "user-id": 2, name: "Bob" },
    ]);
    expect(l("{}")()).toEqual({});
  });

  test("evaluates array/tuple literals including empty and trailing commas", () => {
    const users = [
      { id: 1, name: "Alice" },
      { id: 2, name: "Bob" },
    ];
    expect(users.map(l("[.id, .name,]"))).toEqual([
      [1, "Alice"],
      [2, "Bob"],
    ]);
    expect(l("[]")()).toEqual([]);
  });

  test("evaluates spread in object and array literals", () => {
    const users = [
      { id: 1, name: "Alice", age: 30, meta: { vip: true } },
      { id: 2, name: "Bob", age: 16, meta: { vip: false } },
    ];
    expect(users.map(l("{ ..., adult: .age >= 18 }"))).toEqual([
      { id: 1, name: "Alice", age: 30, meta: { vip: true }, adult: true },
      { id: 2, name: "Bob", age: 16, meta: { vip: false }, adult: false },
    ]);
    expect(l("{ ...$0, ...$1 }")({ a: 1, b: 2 }, { b: 20, c: 3 })).toEqual({ a: 1, b: 20, c: 3 });
    expect(users.map(l("{ ... .meta, id }"))).toEqual([
      { vip: true, id: 1 },
      { vip: false, id: 2 },
    ]);
    expect(l("{ ...$0, ok: true }")(null as { a: number } | null)).toEqual({ ok: true });
    expect(l("[..., 'x']")(["a", "b"])).toEqual(["a", "b", "x"]);
    expect(l("[... .tags, 'featured']")({ tags: ["ts"] })).toEqual(["ts", "featured"]);

    expect(() => l("[...$0]" as string)(42)).toThrow(/array/i);
    expect(() => l("{ ...$0 }" as string)(42)).toThrow(/object/i);
    expect(() => l("{ ...$0 }" as string)([1, 2])).toThrow(/object/i);
  });
});

describe("compile / l — Slice 6: method calls and security guards", () => {
  test("evaluates this-bound and optional method calls", () => {
    expect(["  hi ", "bye  "].map(l(".trim()"))).toEqual(["hi", "bye"]);
    const users = [
      { name: "Alice", tags: ["ts", "js"], profile: { bio: "dev" } as { bio?: string } | null },
      { name: "Bob", tags: ["go"], profile: null },
    ];
    expect(users.map(l(".name.toLowerCase()"))).toEqual(["alice", "bob"]);
    expect(users.filter(l(".tags.includes('ts')")).map(l(".name"))).toEqual(["Alice"]);
    expect(users.map(l(".profile.bio.toUpperCase() ?? 'N/A'"))).toEqual(["DEV", "N/A"]);
    expect(["hello"].map(l(".slice(1, 4)"))).toEqual(["ell"]);
    expect(["a,b,c"].map(l(".split(',')"))).toEqual([["a", "b", "c"]]);
  });

  test("blocks prototype-pollution property access statically and dynamically", () => {
    // @ts-expect-error .__proto__ is blocked
    expect(() => l(".__proto__")).toThrow(LambdaSecurityError);
    // @ts-expect-error .constructor is blocked
    expect(() => l(".name.constructor")).toThrow(LambdaSecurityError);
    // @ts-expect-error .prototype is blocked
    expect(() => l(".prototype")).toThrow(LambdaSecurityError);
    // @ts-expect-error ['constructor'] is blocked
    expect(() => l(".['constructor']")).toThrow(LambdaSecurityError);
    // @ts-expect-error shorthand { __proto__ } is blocked
    expect(() => l("{ __proto__ }")).toThrow(LambdaSecurityError);

    const dynamicKey = "constructor";
    expect(() => l(".[@k]", { k: dynamicKey })({})).toThrow(LambdaSecurityError);
    expect(() => l(".[@k]", { k: "__proto__" })({})).toThrow(LambdaSecurityError);
    expect(() => l(".[@k]", { k: "prototype" })({})).toThrow(LambdaSecurityError);
  });

  test("blocks mutating array methods and non-array dynamic Function calls", () => {
    const mutators = [
      ".push(1)",
      ".pop()",
      ".shift()",
      ".unshift(1)",
      ".splice(0, 1)",
      ".sort()",
      ".reverse()",
      ".fill(0)",
      ".copyWithin(0, 1)",
    ];
    for (const expr of mutators) {
      expect(() => compile(expr as string)).toThrow(LambdaSecurityError);
    }
    expect(() => l(".push(1)" as string)([1, 2])).toThrow(LambdaSecurityError);

    const evilObj = { run: Function };
    expect(() => l("run('return 1')" as string)(evilObj)).toThrow();
    expect(() => l(".run('return 1')" as string)(evilObj)).toThrow(LambdaSecurityError);
    expect(() => l(".run('return 1')" as string)({ run: (async () => {}).constructor })).toThrow(
      LambdaSecurityError,
    );
    expect(() => l(".run('return 1')" as string)({ run: function* () {}.constructor })).toThrow(
      LambdaSecurityError,
    );
  });
});

describe("compile / l — Slice 7: jq-style pipes and scoping", () => {
  test("evaluates single and chained pipes", () => {
    const orders = [
      { items: [{ price: 10, qty: 3 }] as [{ price: number; qty: number }], name: "  hi  " },
      { items: [{ price: 5, qty: 2 }] as [{ price: number; qty: number }], name: "   " },
    ];
    expect(orders.map(l(".items[0] | .price * .qty"))).toEqual([30, 10]);
    expect(orders.map(l(".name.trim() | .length > 0"))).toEqual([true, false]);
    expect(orders.map(l(".items | .[0] | .price + .qty"))).toEqual([13, 7]);
  });

  test("preserves $0, $1, and @ctx across pipes", () => {
    const fn = l("$0.user | .age * @factor > $1", { factor: 2 });
    expect(fn({ user: { age: 15 } }, 25)).toBe(true);
    expect(fn({ user: { age: 10 } }, 25)).toBe(false);
    expect(l(".user | .name == $0.label")({ user: { name: "ok" }, label: "ok" })).toBe(true);
  });
});

describe("compile / l — Slice 8a: map, filter, find, some, every", () => {
  test("evaluates map, filter, find, some, every on Current", () => {
    const users = [
      {
        orders: [
          { price: 10, qty: 2, paid: true },
          { price: 5, qty: 1, paid: false },
        ],
      },
      { orders: [{ price: 4, qty: 3, paid: false }] },
    ];
    expect(users.map(l(".orders | filter(.paid) | map(.price * .qty)"))).toEqual([[20], []]);
    expect(users.map(l(".orders | find(.paid)"))).toEqual([
      { price: 10, qty: 2, paid: true },
      undefined,
    ]);
    expect(users.map(l(".orders | some(.paid)"))).toEqual([true, false]);
    expect(users.map(l(".orders | every(.price > 0)"))).toEqual([true, true]);
    expect(users.map(l(".orders | every(.paid)"))).toEqual([false, false]);
  });

  test("preserves $1 and @ctx inside builtin sub-expressions", () => {
    const fn = l("$0.orders | filter(.price * @tax > $1)", { tax: 1.5 });
    const order = {
      orders: [
        { price: 10, paid: true },
        { price: 20, paid: true },
      ],
    };
    expect(fn(order, 20)).toEqual([{ price: 20, paid: true }]);
  });
});

describe("compile / l — Slice 8b: flatMap, sortBy, reverse, flat", () => {
  test("evaluates flatMap, flat, and non-mutating reverse", () => {
    const input = [1, 2, 3];
    expect(l("reverse()")(input)).toEqual([3, 2, 1]);
    expect(input).toEqual([1, 2, 3]);
    expect(l("flat()")([[1, 2], [3], [[4]]])).toEqual([1, 2, 3, [4]]);
    expect(l("flatMap(.tags)")([{ tags: ["a", "b"] }, { tags: ["c"] }])).toEqual(["a", "b", "c"]);
  });

  test("evaluates stable non-mutating sortBy ascending with null/undefined last", () => {
    const rows = [
      { id: 1, score: 20 },
      { id: 2, score: null as number | null | undefined },
      { id: 3, score: 10 },
      { id: 4, score: undefined as number | null | undefined },
      { id: 5, score: 10 },
    ];
    const sorted = l("sortBy(.score)")(rows);
    expect(sorted.map((r) => r.id)).toEqual([3, 5, 1, 2, 4]);
    expect(rows.map((r) => r.id)).toEqual([1, 2, 3, 4, 5]);
    expect(l("sortBy(.name)")([{ name: "b" }, { name: "a" }])).toEqual([
      { name: "a" },
      { name: "b" },
    ]);
    expect(l("sortBy(.ok)")([{ ok: true }, { ok: false }])).toEqual([{ ok: false }, { ok: true }]);
  });

  test("supports optional 'asc' | 'desc' direction while keeping ties stable and null/undefined last", () => {
    const rows = [
      { id: 1, score: 10 },
      { id: 2, score: null as number | null | undefined },
      { id: 3, score: 30 },
      { id: 4, score: 10 },
      { id: 5, score: undefined as number | null | undefined },
      { id: 6, score: 20 },
    ];
    expect(l("sortBy(.score, 'desc')")(rows).map((r) => r.id)).toEqual([3, 6, 1, 4, 2, 5]);
    expect(l("sortBy(.score, 'asc')")(rows).map((r) => r.id)).toEqual([1, 4, 6, 3, 2, 5]);
    expect(l("sortBy(.name, 'desc')")([{ name: "a" }, { name: "c" }, { name: "b" }])).toEqual([
      { name: "c" },
      { name: "b" },
      { name: "a" },
    ]);
    // @ts-expect-error invalid sortBy direction
    expect(() => l("sortBy(.name, 'up')")).toThrow(/asc.*desc/);
    // @ts-expect-error sortBy direction must be string literal 'asc' or 'desc'
    expect(() => l("sortBy(.name, 1)")).toThrow(/asc.*desc/);
  });
});

describe("compile / l — Slice 8c: sum, count, unique", () => {
  test("evaluates sum(), sum(e), count(), count(e), unique(), unique(e)", () => {
    expect(l("sum()")([1, 2, 3])).toBe(6);
    expect(l("sum()")([])).toBe(0);
    expect(
      l("sum(.price * .qty)")([
        { price: 10, qty: 2 },
        { price: 5, qty: 3 },
      ]),
    ).toBe(35);
    expect(() => l("sum()" as string)(["a", "b"])).toThrow(/number/);
    expect(() => l("sum(.x)" as string)([{ x: "a" }])).toThrow(/number/);

    expect(l("count()")([1, 2, 3])).toBe(3);
    expect(l("count(.paid)")([{ paid: true }, { paid: false }, { paid: true }])).toBe(2);

    expect(l("unique()")([1, 2, 1, 3, 2])).toEqual([1, 2, 3]);
    expect(
      l("unique(.role)")([
        { id: 1, role: "admin" },
        { id: 2, role: "user" },
        { id: 3, role: "admin" },
      ]),
    ).toEqual([
      { id: 1, role: "admin" },
      { id: 2, role: "user" },
    ]);
  });
});

describe("compile / l — Slice 8d: len, first, last, keys, values", () => {
  test("evaluates len(), first(), last(), keys(), values()", () => {
    expect(l("len()")("hello")).toBe(5);
    expect(l("len()")([10, 20, 30])).toBe(3);
    expect(l("len()")({ a: 1, b: 2 })).toBe(2);
    expect(() => l("len()" as string)(123)).toThrow(/string|array|object/i);
    expect(() => l("len()" as string)(null)).toThrow(/string|array|object/i);

    expect(l("first()")([10, 20, 30])).toBe(10);
    expect(l("first()")([])).toBeUndefined();
    expect(l("last()")([10, 20, 30])).toBe(30);
    expect(l("last()")([])).toBeUndefined();

    expect(l("keys()")({ a: 1, b: "x" })).toEqual(["a", "b"]);
    expect(l("values()")({ a: 1, b: "x" })).toEqual([1, "x"]);
    expect(() => l("keys()" as string)(null)).toThrow(/object/i);
    expect(() => l("values()" as string)(42)).toThrow(/object/i);
  });
});

describe("compile / l — Slice C: bare 0-arg builtins", () => {
  test("supports both bare and () forms for 0-arg builtins", () => {
    expect(l("sum")([1, 2, 3])).toBe(6);
    expect(l("count")([1, 2, 3])).toBe(3);
    expect(l("unique")([1, 2, 1])).toEqual([1, 2]);
    expect(l("len")("hello")).toBe(5);
    expect(l("first")([10, 20])).toBe(10);
    expect(l("last")([10, 20])).toBe(20);
    expect(l("keys")({ a: 1, b: 2 })).toEqual(["a", "b"]);
    expect(l("values")({ a: 1, b: 2 })).toEqual([1, 2]);
    expect(l("flat")([[1], [2]])).toEqual([1, 2]);
    expect(l("reverse")([1, 2, 3])).toEqual([3, 2, 1]);
    expect(
      l(".orders | filter(.paid) | map(.price * .qty) | sum")({
        orders: [{ price: 4, qty: 3, paid: true }],
      }),
    ).toBe(12);
    expect(l("{ count, n: .count }")({ count: 99 })).toEqual({ count: 99, n: 99 });
    expect(l("{ items: len }")([1, 2, 3])).toEqual({ items: 3 });
  });

  test("rejects bare builtins that require an argument", () => {
    // @ts-expect-error map requires 1 argument
    expect(() => l("map")).toThrow(/expects 1 argument/);
    // @ts-expect-error filter requires 1 argument
    expect(() => l("filter")).toThrow(/expects 1 argument/);
  });
});

describe("compile / l — Slice D: in membership operator", () => {
  test("evaluates membership in array literals and @ctx arrays", () => {
    const users = [
      { role: "admin", in: true },
      { role: "member", in: false },
      { role: "guest", in: true },
    ];
    expect(users.filter(l(".role in ['admin', 'member']"))).toHaveLength(2);
    expect(users.filter(l(".role in @allowed", { allowed: ["guest"] }))).toHaveLength(1);
    expect(users.map(l(".in"))).toEqual([true, false, true]);
    expect(l("{ in: 1 }")()).toEqual({ in: 1 });
    expect(() => l(".role in 'admin'" as string)({ role: "a" })).toThrow(/array/i);
  });
});

describe("compile / l — Slice G: min, max, avg, entries, groupBy", () => {
  test("evaluates min and max (bare, (), and 1-arg) on numbers, strings, and objects", () => {
    expect(l("min")([3, 1, 2])).toBe(1);
    expect(l("min()")([3, 1, 2])).toBe(1);
    expect(l("min")([])).toBeUndefined();
    expect(l("min")(["b", "a", "c"])).toBe("a");
    expect(l("max")([3, 1, 2])).toBe(3);
    expect(l("max()")([3, 1, 2])).toBe(3);
    expect(l("max")([])).toBeUndefined();
    expect(l("max")(["b", "a", "c"])).toBe("c");

    const user = {
      orders: [
        { id: 1, price: 30 },
        { id: 2, price: 10 },
        { id: 3, price: 20 },
      ],
    };
    expect(l(".orders | min(.price)")(user)).toBe(10);
    expect(l(".orders | max(.price)")(user)).toBe(30);
    expect(l("min(.price)")([] as { price: number }[])).toBeUndefined();
    expect(l("max(.price)")([] as { price: number }[])).toBeUndefined();

    expect(() => l("min()" as string)([1, "a"])).toThrow(/matching|number|string/i);
    expect(() => l("max()" as string)([true, false])).toThrow(/number|string/i);
    expect(() => l("min(.x)" as string)([{ x: 1 }, { x: "a" }])).toThrow(/matching|number|string/i);
    expect(() => l("min()" as string)(42)).toThrow(/array/i);
  });

  test("evaluates avg (bare, (), and 1-arg) on numbers and objects", () => {
    expect(l("avg")([2, 4, 6])).toBe(4);
    expect(l("avg()")([1, 2])).toBe(1.5);
    expect(l("avg")([])).toBeUndefined();
    expect(l(".orders | avg(.price)")({ orders: [{ price: 10 }, { price: 30 }] })).toBe(20);
    expect(l("avg(.price)")([] as { price: number }[])).toBeUndefined();

    expect(() => l("avg()" as string)(["a", "b"])).toThrow(/number/i);
    expect(() => l("avg(.x)" as string)([{ x: "a" }])).toThrow(/number/i);
    expect(() => l("avg()" as string)(null)).toThrow(/array/i);
  });

  test("evaluates entries (bare and ()) on objects", () => {
    expect(l("entries")({ a: 1, b: "x" })).toEqual([
      ["a", 1],
      ["b", "x"],
    ]);
    expect(l("entries()")({})).toEqual([]);
    expect(() => l("entries()" as string)(null)).toThrow(/object/i);
    expect(() => l("entries()" as string)("abc")).toThrow(/object/i);
  });

  test("evaluates groupBy safely including prototype-named keys", () => {
    const users = [
      { id: 1, role: "admin" },
      { id: 2, role: "user" },
      { id: 3, role: "admin" },
    ];
    expect(l("groupBy(.role)")(users)).toEqual({
      admin: [
        { id: 1, role: "admin" },
        { id: 3, role: "admin" },
      ],
      user: [{ id: 2, role: "user" }],
    });
    expect(l("groupBy(.n)")([{ n: 1 }, { n: 2 }, { n: 1 }])).toEqual({
      "1": [{ n: 1 }, { n: 1 }],
      "2": [{ n: 2 }],
    });

    const special = l("groupBy(.k)")([
      { id: 1, k: "__proto__" },
      { id: 2, k: "constructor" },
      { id: 3, k: "__proto__" },
    ]);
    expect(Object.getPrototypeOf(special)).toBe(Object.prototype);
    expect(Object.hasOwn(special, "__proto__")).toBe(true);
    expect(Object.hasOwn(special, "constructor")).toBe(true);
    expect(special["__proto__"]).toEqual([
      { id: 1, k: "__proto__" },
      { id: 3, k: "__proto__" },
    ]);
    expect(special["constructor"]).toEqual([{ id: 2, k: "constructor" }]);
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined();

    expect(() => l("groupBy(.k)" as string)([{ k: true }])).toThrow(/string|number/i);
    expect(() => l("groupBy(.k)" as string)(42)).toThrow(/array/i);
    // @ts-expect-error groupBy requires 1 argument
    expect(() => l("groupBy")).toThrow(/expects 1 argument/);
  });
});
