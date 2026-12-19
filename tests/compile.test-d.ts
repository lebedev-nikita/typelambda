import { describe, expectTypeOf, test } from "vite-plus/test";
import { compile, l } from "../src";

type User = {
  name: string;
  profile: { age: number };
  null: string;
};

declare const users: User[];

describe("compile / l — Slice 1 types", () => {
  test("infers literal types for zero-arg lambdas", () => {
    expectTypeOf(compile("42")()).toEqualTypeOf<42>();
    expectTypeOf(compile("'hello'")()).toEqualTypeOf<"hello">();
    expectTypeOf(compile("true")()).toEqualTypeOf<true>();
    expectTypeOf(compile("null")()).toEqualTypeOf<null>();
    expectTypeOf(compile("undefined")()).toEqualTypeOf<undefined>();
  });

  test("infers identity and nested property access in .map()", () => {
    expectTypeOf(users.map(l("."))).toEqualTypeOf<User[]>();
    expectTypeOf(users.map(l(".name"))).toEqualTypeOf<string[]>();
    expectTypeOf(users.map(l(".name.length"))).toEqualTypeOf<number[]>();
    expectTypeOf(users.map(l(".profile.age"))).toEqualTypeOf<number[]>();
    expectTypeOf(users.map(l(".null"))).toEqualTypeOf<string[]>();
  });

  test("rejects missing property access in .map()", () => {
    // @ts-expect-error Property 'bogus' is missing on User
    users.map(l(".bogus"));

    // @ts-expect-error Property 'missing' is missing on User['profile']
    users.map(l(".profile.missing"));
  });

  test("reports syntax error directly on expression string", () => {
    // @ts-expect-error Leading-dot numbers are invalid syntax
    l(".5");

    // @ts-expect-error Bare identifier property access is disallowed; use '.name'
    l("name");

    // @ts-expect-error Bare identifier property access is disallowed; use '.age'
    l("age >= 18");

    // @ts-expect-error Whitespace before postfix '.' is disallowed
    l(".a .b");

    // @ts-expect-error Whitespace before postfix '.' is disallowed
    l(".a .trim()");

    // @ts-expect-error Whitespace before postfix '.' is disallowed
    l("(.a) .b");
  });
});

describe("compile / l — Slice 2 types", () => {
  test("infers arity and parameter types for $0..$3", () => {
    expectTypeOf(l("$0")(123)).toEqualTypeOf<number>();
    expectTypeOf(l("$0")(123 as const)).toEqualTypeOf<123>();
    expectTypeOf(l("$1")("a", true)).toEqualTypeOf<boolean>();
    expectTypeOf(l("$2")(1, "b", { ok: 1 as const })).toEqualTypeOf<{ ok: 1 }>();
    expectTypeOf(l("$3")(0, 1, 2, "four")).toEqualTypeOf<string>();
    expectTypeOf(users.map(l("$0.profile.age"))).toEqualTypeOf<number[]>();
  });

  test("infers context binding types from ctx", () => {
    const fn = l("@min", { min: 18 });
    expectTypeOf(fn()).toEqualTypeOf<18>();

    const nested = l("@cfg.limit", { cfg: { limit: 10 as number } });
    expectTypeOf(nested()).toEqualTypeOf<number>();
  });

  test("rejects missing context bindings and invalid positional/context syntax", () => {
    // @ts-expect-error Missing required binding 'min' in ctx
    l("@min");

    // @ts-expect-error Missing required binding 'min' in ctx
    l("@min", { other: 1 });

    // @ts-expect-error Missing nested property on ctx binding
    l("@cfg.missing", { cfg: { limit: 10 } });

    // @ts-expect-error '$' requires an integer index
    l("$");

    // @ts-expect-error '@' requires an identifier
    l("@");
  });
});

type Person = { name: string; age: number; status: "active" | "draft"; active: boolean };
declare const people: Person[];

describe("compile / l — Slice 3 types", () => {
  test("infers operator result types and callback usage", () => {
    expectTypeOf(l("1 + 2 * 3")()).toEqualTypeOf<number>();
    expectTypeOf(l("'a' + 'b'")()).toEqualTypeOf<string>();
    expectTypeOf(l("1 == 2")()).toEqualTypeOf<boolean>();
    expectTypeOf(l("1 < 2")()).toEqualTypeOf<boolean>();
    expectTypeOf(l("!true")()).toEqualTypeOf<boolean>();
    expectTypeOf(l("null ?? 'fallback'")()).toEqualTypeOf<"fallback">();
    expectTypeOf(l(".age >= 18 ? 'adult' : 'minor'")({ age: 20 })).toEqualTypeOf<
      "adult" | "minor"
    >();

    expectTypeOf(people.filter(l(".age >= 18 && .name.length > 0"))).toEqualTypeOf<Person[]>();
    expectTypeOf(people.filter(l(".status == 'active'"))).toEqualTypeOf<Person[]>();
    expectTypeOf(people.sort(l("$0.age - $1.age"))).toEqualTypeOf<Person[]>();
    expectTypeOf(people.reduce(l("$0 + $1.age"), 0)).toEqualTypeOf<number>();
    expectTypeOf([1, 2, 3].reduce(l("$0 + $1"), 0)).toEqualTypeOf<number>();
    expectTypeOf(["a", "b"].reduce(l("$0 + $1"), "")).toEqualTypeOf<string>();
  });

  test("rejects incompatible operand types and === / !==", () => {
    // @ts-expect-error Cannot compare string with number literal using '=='
    people.filter(l(".age == '18'"));

    // @ts-expect-error Cannot compare string name with number using '>='
    people.filter(l(".name >= 18"));

    // @ts-expect-error Cannot accumulate number[] into string with '$0 + $1'
    [1, 2, 3].reduce(l("$0 + $1"), "");

    // @ts-expect-error Multiple constraints: age must be number
    [{ age: "18", name: "a" }].filter(l(".age >= 18 && .name.length > 0"));

    // @ts-expect-error '===' is forbidden
    l("$0 === $1");

    // @ts-expect-error '!==' is forbidden
    l("$0 !== $1");
  });
});

type ProfiledUser = {
  profile?: { bio?: string; age?: number } | null;
  pair: [string, number];
  tags: string[];
  meta: { "a-b": boolean };
};
declare const profiledUsers: ProfiledUser[];
declare const nullableProfiledUsers: (ProfiledUser | null)[];

describe("compile / l — Slice 4 types", () => {
  test("infers null-safe navigation and ?? narrowing under exactOptionalPropertyTypes", () => {
    expectTypeOf(profiledUsers.map(l(".profile.bio"))).toEqualTypeOf<(string | undefined)[]>();
    expectTypeOf(profiledUsers.map(l(".profile.bio ?? 'none'"))).toEqualTypeOf<string[]>();
    expectTypeOf(nullableProfiledUsers.map(l(".profile.bio ?? 'anon'"))).toEqualTypeOf<string[]>();
    expectTypeOf(profiledUsers.map(l("(.profile.age ?? 0) >= 18"))).toEqualTypeOf<boolean[]>();
  });

  test("infers tuple, array, negative, string-key, and nullable indexing", () => {
    expectTypeOf(profiledUsers.map(l(".pair[0]"))).toEqualTypeOf<string[]>();
    expectTypeOf(profiledUsers.map(l(".pair[1]"))).toEqualTypeOf<number[]>();
    expectTypeOf(profiledUsers.map(l(".pair[-1]"))).toEqualTypeOf<number[]>();
    expectTypeOf(profiledUsers.map(l(".tags[0]"))).toEqualTypeOf<(string | undefined)[]>();
    expectTypeOf(profiledUsers.map(l(".tags[-1]"))).toEqualTypeOf<(string | undefined)[]>();
    expectTypeOf(profiledUsers.map(l(".meta['a-b']"))).toEqualTypeOf<boolean[]>();
    expectTypeOf(l(".tags[0]")({ tags: null as string[] | null })).toEqualTypeOf<
      string | undefined
    >();
  });

  test("rejects missing keys, '?.' syntax, null root deref, and nullable strict operators", () => {
    // @ts-expect-error Property 'nope' does not exist on meta
    profiledUsers.map(l(".meta['nope']"));

    // @ts-expect-error '?.' is removed; navigation is null-safe by default
    profiledUsers.map(l(".profile?.bio"));

    // @ts-expect-error Nullable .profile.age cannot be compared with >= without ??
    profiledUsers.map(l(".profile.age >= 18"));

    // @ts-expect-error Cannot read property on always-null root
    l(".age")(null);

    // @ts-expect-error Missing property in && RHS
    [{ age: 20 }].filter(l(".age >= 18 && .bogus"));

    // @ts-expect-error Method trim does not exist on number produced by pipe LHS
    [{ age: 20 }].map(l("(.age + 1) | .trim()"));
  });
});

type RecordUser = { id: number; name: string; age: number };
declare const recordUsers: RecordUser[];

describe("compile / l — Slice 5 types", () => {
  test("infers exact object and tuple literal types", () => {
    expectTypeOf(recordUsers.map(l("{ id, adult: .age >= 18 }"))).toEqualTypeOf<
      { id: number; adult: boolean }[]
    >();
    expectTypeOf(recordUsers.map(l("{ 'user-id': .id, }"))).toEqualTypeOf<
      { "user-id": number }[]
    >();
    expectTypeOf(recordUsers.map(l("[.id, .name,]"))).toEqualTypeOf<[number, string][]>();
    expectTypeOf(l("[]")()).toEqualTypeOf<[]>();
    expectTypeOf(l("{}")()).toEqualTypeOf<{}>();
  });

  test("rejects missing properties inside object and array literals", () => {
    // @ts-expect-error Property 'bogus' is missing on RecordUser
    recordUsers.map(l("{ bogus }"));

    // @ts-expect-error Property 'bogus' is missing on RecordUser
    recordUsers.map(l("[.id, .bogus]"));
  });

  test("infers object and array spreads and overrides", () => {
    expectTypeOf(recordUsers.map(l("{ ..., adult: .age >= 18 }"))).toEqualTypeOf<
      { id: number; name: string; age: number; adult: boolean }[]
    >();
    expectTypeOf(recordUsers.map(l("{ ..., age: 'str' }"))).toEqualTypeOf<
      { id: number; name: string; age: "str" }[]
    >();
    expectTypeOf(l("{ ...$0, ...$1 }")({ a: 1, b: 2 }, { b: "x", c: true })).toEqualTypeOf<{
      a: number;
      b: string;
      c: boolean;
    }>();
    expectTypeOf(l("[..., 'x']")(["a"] as [string])).toEqualTypeOf<[string, "x"]>();
    expectTypeOf(l("[... .tags, 'featured']")({ tags: ["ts"] })).toEqualTypeOf<
      [...string[], "featured"]
    >();

    // @ts-expect-error Cannot spread non-array in array literal
    l("[...$0]")(123);

    // @ts-expect-error Cannot spread primitive in object literal
    l("{ ...$0 }")(123);
  });
});

type MethodUser = {
  name: string;
  tags: string[];
  profile?: { bio?: string } | null;
};
declare const methodUsers: MethodUser[];

describe("compile / l — Slice 6 types", () => {
  test("infers method call return types and optional method chaining", () => {
    expectTypeOf(["  hi "].map(l(".trim()"))).toEqualTypeOf<string[]>();
    expectTypeOf(methodUsers.map(l(".name.toLowerCase()"))).toEqualTypeOf<string[]>();
    expectTypeOf(methodUsers.filter(l(".tags.includes('ts')"))).toEqualTypeOf<MethodUser[]>();
    expectTypeOf(methodUsers.map(l(".profile.bio.toUpperCase()"))).toEqualTypeOf<
      (string | undefined)[]
    >();
    expectTypeOf(methodUsers.map(l(".profile.bio.toUpperCase() ?? 'none'"))).toEqualTypeOf<
      string[]
    >();
    expectTypeOf(["a,b"].map(l(".split(',')"))).toEqualTypeOf<string[][]>();
  });

  test("enforces contravariant method arg types and blocks unsafe properties/methods", () => {
    // @ts-expect-error 'ts' is not assignable to number parameter of number[].includes
    [{ tags: [1, 2] }].filter(l(".tags.includes('ts')"));

    // @ts-expect-error trim does not exist on MethodUser
    methodUsers.map(l(".trim()"));

    // @ts-expect-error .__proto__ is blocked at compile time
    l(".__proto__");

    // @ts-expect-error .constructor is blocked at compile time
    l(".name.constructor");

    // @ts-expect-error ['prototype'] is blocked at compile time
    l(".['prototype']");

    // @ts-expect-error shorthand { __proto__ } is blocked at compile time
    l("{ __proto__ }");

    // @ts-expect-error mutating array method push is blocked at compile time
    l(".push(1)");

    // @ts-expect-error mutating array method sort is blocked at compile time
    l(".tags.sort()");
  });
});

describe("compile / l — Slice 7 types", () => {
  test("infers pipe results and preserves $0, $1, @ctx across pipes", () => {
    expectTypeOf([{ user: { age: 20 } }].filter(l(".user | .age > 18"))).toEqualTypeOf<
      { user: { age: number } }[]
    >();
    expectTypeOf([{ name: " hi " }].map(l(".name.trim() | .length > 0"))).toEqualTypeOf<
      boolean[]
    >();
    expectTypeOf(
      l("$0.user | .age * @factor > $1", { factor: 2 })({ user: { age: 15 } }, 25),
    ).toEqualTypeOf<boolean>();
    expectTypeOf(
      [{ items: [{ price: 10, qty: 2 }] as [{ price: number; qty: number }] }].map(
        l(".items[0] | .price * .qty"),
      ),
    ).toEqualTypeOf<number[]>();
  });

  test("propagates constraints backwards through '|'", () => {
    // @ts-expect-error user.age is string, expected number via pipe constraint
    [{ user: { age: "18" } }].filter(l(".user | .age > 18"));

    // @ts-expect-error missing user.missing inside pipe RHS
    [{ user: { age: 18 } }].filter(l(".user | .missing > 0"));
  });
});

type OrderItem = { price: number; qty: number; paid: boolean };
type OrderUser = { orders: OrderItem[] };
declare const orderUsers: OrderUser[];

describe("compile / l — Slice 8a types", () => {
  test("infers map, filter, find, some, every and preserves $1/@ctx", () => {
    expectTypeOf(orderUsers.map(l(".orders | filter(.paid) | map(.price * .qty)"))).toEqualTypeOf<
      number[][]
    >();
    expectTypeOf(orderUsers.map(l(".orders | find(.paid)"))).toEqualTypeOf<
      (OrderItem | undefined)[]
    >();
    expectTypeOf(orderUsers.map(l(".orders | some(.paid)"))).toEqualTypeOf<boolean[]>();
    expectTypeOf(orderUsers.map(l(".orders | every(.price > 0)"))).toEqualTypeOf<boolean[]>();
    expectTypeOf(
      l("$0.orders | filter(.price * @tax > $1)", { tax: 1.5 })(
        { orders: [{ price: 10, paid: true }] },
        12,
      ),
    ).toEqualTypeOf<{ price: number; paid: boolean }[]>();
  });

  test("propagates element constraints backwards through builtins", () => {
    // @ts-expect-error price is string, expected number
    [{ orders: [{ price: "10", qty: 2 }] }].map(l(".orders | map(.price * .qty)"));

    // @ts-expect-error orders is not an array
    [{ orders: "nope" }].map(l(".orders | filter(.paid)"));
  });
});

describe("compile / l — Slice 8b types", () => {
  test("infers flatMap, sortBy, reverse, and flat", () => {
    expectTypeOf(l("flatMap(.tags)")([{ tags: ["a"] }, { tags: ["b"] }])).toEqualTypeOf<string[]>();
    expectTypeOf(l("sortBy(.age)")([{ age: 2 }, { age: 1 }])).toEqualTypeOf<{ age: number }[]>();
    expectTypeOf(l("sortBy(.age, 'desc')")([{ age: 2 }, { age: 1 }])).toEqualTypeOf<
      { age: number }[]
    >();
    expectTypeOf(l("sortBy(.age, 'asc')")([{ age: 2 }, { age: 1 }])).toEqualTypeOf<
      { age: number }[]
    >();
    expectTypeOf(l("reverse()")([1, 2, 3])).toEqualTypeOf<number[]>();
    expectTypeOf(l("flat()")([[1, 2], [3]])).toEqualTypeOf<number[]>();
  });

  test("rejects non-array inputs for flatMap/sortBy/reverse/flat", () => {
    // @ts-expect-error reverse() requires an array
    l("reverse()")("abc");

    // @ts-expect-error flat() requires an array
    l("flat()")(123);

    // @ts-expect-error invalid sortBy direction
    l("sortBy(.age, 'up')");

    // @ts-expect-error sortBy direction must be string literal 'asc' or 'desc'
    l("sortBy(.age, 1)");
  });
});

describe("compile / l — Slice 8c types", () => {
  test("infers sum, count, and unique (0 and 1 arg)", () => {
    expectTypeOf(l("sum()")([1, 2, 3])).toEqualTypeOf<number>();
    expectTypeOf(l("sum(.price * .qty)")([{ price: 10, qty: 2 }])).toEqualTypeOf<number>();
    expectTypeOf(l("count()")(["a", "b"])).toEqualTypeOf<number>();
    expectTypeOf(l("count(.paid)")([{ paid: true }])).toEqualTypeOf<number>();
    expectTypeOf(l("unique()")([1, 2, 1])).toEqualTypeOf<number[]>();
    expectTypeOf(l("unique(.role)")([{ id: 1, role: "a" }])).toEqualTypeOf<
      { id: number; role: string }[]
    >();
    expectTypeOf(
      orderUsers.map(l(".orders | filter(.paid) | map(.price * .qty) | sum()")),
    ).toEqualTypeOf<number[]>();
  });

  test("rejects non-number inputs to sum() and sum(e)", () => {
    // @ts-expect-error sum() requires number[]
    l("sum()")(["a", "b"]);

    // @ts-expect-error sum(.price) requires price: number
    l("sum(.price)")([{ price: "10" }]);
  });
});

describe("compile / l — Slice 8d types", () => {
  test("infers len, first, last (tuple & array), keys, and values", () => {
    expectTypeOf(l("len()")("hello")).toEqualTypeOf<number>();
    expectTypeOf(l("len()")([1, 2, 3])).toEqualTypeOf<number>();
    expectTypeOf(l("len()")({ a: 1, b: 2 })).toEqualTypeOf<number>();

    expectTypeOf(l("first()")([1, "two"] as [number, string])).toEqualTypeOf<number>();
    expectTypeOf(l("last()")([1, "two"] as [number, string])).toEqualTypeOf<string>();
    expectTypeOf(l("first()")([1, 2, 3])).toEqualTypeOf<number | undefined>();
    expectTypeOf(l("last()")([1, 2, 3])).toEqualTypeOf<number | undefined>();

    expectTypeOf(l("keys()")({ a: 1, b: "x" })).toEqualTypeOf<string[]>();
    expectTypeOf(l("values()")({ a: 1, b: "x" })).toEqualTypeOf<(number | string)[]>();
  });

  test("rejects invalid inputs to len/keys/values/first/last", () => {
    // @ts-expect-error len() does not accept number
    l("len()")(123);

    // @ts-expect-error keys() requires an object
    l("keys()")("abc");

    // @ts-expect-error first() requires an array
    l("first()")("abc");
  });
});

describe("compile / l — Slice 8e: unknown builtin and wrong arity", () => {
  test("rejects unknown builtins and wrong argument counts", () => {
    // @ts-expect-error unknown builtin foo()
    l("foo()");

    // @ts-expect-error map() expects 1 argument
    l("map()");

    // @ts-expect-error map() expects 1 argument
    l("map(.a, .b)");

    // @ts-expect-error len() expects 0 arguments
    l("len(.a)");

    // @ts-expect-error sum() expects 0 or 1 argument
    l("sum(.a, .b)");
  });
});

describe("compile / l — Slice C: bare 0-arg builtins", () => {
  test("infers bare 0-arg builtins identically to () form", () => {
    expectTypeOf(l("sum")([1, 2, 3])).toEqualTypeOf<number>();
    expectTypeOf(l("count")(["a", "b"])).toEqualTypeOf<number>();
    expectTypeOf(l("unique")([1, 2, 1])).toEqualTypeOf<number[]>();
    expectTypeOf(l("len")("hello")).toEqualTypeOf<number>();
    expectTypeOf(l("first")([1, "two"] as [number, string])).toEqualTypeOf<number>();
    expectTypeOf(l("last")([1, "two"] as [number, string])).toEqualTypeOf<string>();
    expectTypeOf(l("keys")({ a: 1 })).toEqualTypeOf<string[]>();
    expectTypeOf(l("values")({ a: 1, b: "x" })).toEqualTypeOf<(number | string)[]>();
    expectTypeOf(l("flat")([[1, 2], [3]])).toEqualTypeOf<number[]>();
    expectTypeOf(l("reverse")([1, 2, 3])).toEqualTypeOf<number[]>();
    expectTypeOf(
      orderUsers.map(l(".orders | filter(.paid) | map(.price * .qty) | sum")),
    ).toEqualTypeOf<number[]>();
    expectTypeOf(l("{ count, n: .count }")({ count: 7 })).toEqualTypeOf<{
      count: number;
      n: number;
    }>();
    expectTypeOf(l("{ n: len }")([1, 2])).toEqualTypeOf<{ n: number }>();
  });

  test("rejects bare builtins that require arguments", () => {
    // @ts-expect-error map requires 1 argument
    l("map");

    // @ts-expect-error filter requires 1 argument
    l("filter");
  });
});

describe("compile / l — Slice D: in membership operator", () => {
  test("infers boolean for in operator and allows .in / { in: 1 }", () => {
    const users: { role: "admin" | "member" | "guest"; age: number; in: boolean }[] = [];
    expectTypeOf(users.filter(l(".role in ['admin', 'member']"))).toEqualTypeOf<typeof users>();
    expectTypeOf(
      users.filter(l(".role in @allowed", { allowed: ["admin"] as ("admin" | "guest")[] })),
    ).toEqualTypeOf<typeof users>();
    expectTypeOf(users.map(l(".in"))).toEqualTypeOf<boolean[]>();
    expectTypeOf(l("{ in: 1 }")()).toEqualTypeOf<{ in: 1 }>();
  });

  test("rejects incompatible element type and non-array RHS for in", () => {
    const users: { role: "admin" | "guest"; age: number }[] = [];
    // @ts-expect-error number is incompatible with string array
    users.filter(l(".age in ['admin']"));

    // @ts-expect-error RHS of 'in' must be an array
    users.filter(l(".role in 'admin'"));
  });
});

describe("compile / l — Slice G: min, max, avg, entries, groupBy", () => {
  test("infers min, max, avg, entries, and groupBy return types", () => {
    expectTypeOf(l("min")([1, 2, 3])).toEqualTypeOf<number | undefined>();
    expectTypeOf(l("min()")(["a", "b"])).toEqualTypeOf<string | undefined>();
    expectTypeOf(l("min")([])).toEqualTypeOf<undefined>();
    expectTypeOf(l(".orders | min(.price)")(orderUsers[0]!)).toEqualTypeOf<number | undefined>();

    expectTypeOf(l("max")([1, 2, 3])).toEqualTypeOf<number | undefined>();
    expectTypeOf(l("max()")(["a", "b"])).toEqualTypeOf<string | undefined>();
    expectTypeOf(l("max")([])).toEqualTypeOf<undefined>();
    expectTypeOf(l(".orders | max(.price)")(orderUsers[0]!)).toEqualTypeOf<number | undefined>();

    expectTypeOf(l("avg")([1, 2, 3])).toEqualTypeOf<number | undefined>();
    expectTypeOf(l("avg()")([1, 2, 3])).toEqualTypeOf<number | undefined>();
    expectTypeOf(l("avg")([])).toEqualTypeOf<undefined>();
    expectTypeOf(l(".orders | avg(.price)")(orderUsers[0]!)).toEqualTypeOf<number | undefined>();

    expectTypeOf(l("entries")({ a: 1, b: "x" })).toEqualTypeOf<[string, number | string][]>();
    expectTypeOf(l("entries()")({ a: 1, b: "x" })).toEqualTypeOf<[string, number | string][]>();

    type RoleRow = { id: number; role: "admin" | "user" };
    expectTypeOf(l("groupBy(.role)")([] as RoleRow[])).toEqualTypeOf<
      Partial<Record<"admin" | "user", RoleRow[]>>
    >();
    expectTypeOf(l("groupBy(.n)")([] as { n: number }[])).toEqualTypeOf<
      Partial<Record<number, { n: number }[]>>
    >();
  });

  test("rejects invalid inputs and missing arguments for new builtins", () => {
    // @ts-expect-error min() rejects mixed number/string arrays
    l("min")([1, "a"]);
    // @ts-expect-error max() rejects boolean arrays
    l("max")([true]);
    // @ts-expect-error min(.x) rejects mixed number/string fields
    l("min(.x)")([] as { x: number | string }[]);
    // @ts-expect-error avg() requires number[]
    l("avg")(["a"]);
    // @ts-expect-error avg(.price) requires number
    l("avg(.price)")([{ price: "10" }]);
    // @ts-expect-error entries() requires an object
    l("entries")("abc");
    // @ts-expect-error groupBy key must be string or number
    l("groupBy(.ok)")([{ ok: true }]);
    // @ts-expect-error bare groupBy requires 1 argument
    l("groupBy");
  });
});
