import { describe, expectTypeOf, test } from "vite-plus/test";
import { l } from "../src";

type Item = {
  id: number;
  name: string;
  price: number;
  qty: number;
  paid: boolean;
  tags: string[];
  category: "a" | "b" | "c";
  meta?: { note?: string; score?: number } | null;
};

type Account = {
  id: number;
  name: string;
  age: number;
  active: boolean;
  role: "admin" | "member" | "guest";
  orders: Item[];
  pair: [string, number];
  flags: { "is-vip": boolean; "tier-level": number };
  profile?: { bio?: string; links?: string[] } | null;
};

declare const accounts: Account[];
declare const nums: number[];
declare const strs: string[];

describe("typebench — 50+ varied expressions and long pipelines", () => {
  test("typechecks all benchmark expressions without TS2589", () => {
    expectTypeOf(l("0")()).toEqualTypeOf<0>();
    expectTypeOf(l("42")()).toEqualTypeOf<42>();
    expectTypeOf(l("3.14")()).toEqualTypeOf<3.14>();
    expectTypeOf(l("'hello'")()).toEqualTypeOf<"hello">();
    expectTypeOf(l("true")()).toEqualTypeOf<true>();
    expectTypeOf(l("false")()).toEqualTypeOf<false>();
    expectTypeOf(l("null")()).toEqualTypeOf<null>();
    expectTypeOf(l("undefined")()).toEqualTypeOf<undefined>();
    expectTypeOf(l("1 + 2 * 3 - 4 / 2 % 3")()).toEqualTypeOf<number>();
    expectTypeOf(l("'foo' + ' ' + 'bar'")()).toEqualTypeOf<string>();

    expectTypeOf(accounts.map(l("."))).toEqualTypeOf<Account[]>();
    expectTypeOf(accounts.map(l(".id"))).toEqualTypeOf<number[]>();
    expectTypeOf(accounts.map(l(".name"))).toEqualTypeOf<string[]>();
    expectTypeOf(accounts.map(l(".name.length"))).toEqualTypeOf<number[]>();
    expectTypeOf(accounts.map(l(".pair[0]"))).toEqualTypeOf<string[]>();
    expectTypeOf(accounts.map(l(".pair[-1]"))).toEqualTypeOf<number[]>();
    expectTypeOf(accounts.map(l(".flags['is-vip']"))).toEqualTypeOf<boolean[]>();
    expectTypeOf(accounts.map(l(".flags['tier-level'] + 1"))).toEqualTypeOf<number[]>();
    expectTypeOf(accounts.map(l(".profile.bio ?? 'none'"))).toEqualTypeOf<string[]>();
    expectTypeOf(accounts.map(l(".profile.bio.trim() ?? ''"))).toEqualTypeOf<string[]>();

    expectTypeOf(accounts.filter(l(".active"))).toEqualTypeOf<Account[]>();
    expectTypeOf(accounts.filter(l("!.active"))).toEqualTypeOf<Account[]>();
    expectTypeOf(accounts.filter(l(".age >= 18 && .active"))).toEqualTypeOf<Account[]>();
    expectTypeOf(accounts.filter(l(".role == 'admin' || .role == 'member'"))).toEqualTypeOf<
      Account[]
    >();
    expectTypeOf(accounts.filter(l(".role != 'guest' && .age > 20"))).toEqualTypeOf<Account[]>();
    expectTypeOf(accounts.filter(l(".age >= @min && .active", { min: 21 }))).toEqualTypeOf<
      Account[]
    >();
    expectTypeOf(accounts.sort(l("$0.age - $1.age"))).toEqualTypeOf<Account[]>();
    expectTypeOf(accounts.reduce(l("$0 + $1.age"), 0)).toEqualTypeOf<number>();
    expectTypeOf(nums.reduce(l("$0 + $1"), 0)).toEqualTypeOf<number>();
    expectTypeOf(strs.reduce(l("$0 + $1"), "")).toEqualTypeOf<string>();

    expectTypeOf(accounts.map(l("{ id, name, adult: .age >= 18 }"))).toEqualTypeOf<
      { id: number; name: string; adult: boolean }[]
    >();
    expectTypeOf(accounts.map(l("[.id, .name, .age]"))).toEqualTypeOf<[number, string, number][]>();
    expectTypeOf(accounts.map(l(".name.toLowerCase()"))).toEqualTypeOf<string[]>();
    expectTypeOf(accounts.map(l(".name.trim() | .length > 0"))).toEqualTypeOf<boolean[]>();
    expectTypeOf(accounts.map(l(".age >= 18 ? 'adult' : 'minor'"))).toEqualTypeOf<
      ("adult" | "minor")[]
    >();
    expectTypeOf(accounts.map(l(".profile.links[0] ?? 'none'"))).toEqualTypeOf<string[]>();
    expectTypeOf(accounts.map(l(".profile.links.includes('x') ?? false"))).toEqualTypeOf<
      boolean[]
    >();

    expectTypeOf(
      accounts.map(l(".orders | filter(.paid) | map(.price * .qty) | sum()")),
    ).toEqualTypeOf<number[]>();
    expectTypeOf(accounts.map(l(".orders | count(.paid)"))).toEqualTypeOf<number[]>();
    expectTypeOf(accounts.map(l(".orders | find(.paid)"))).toEqualTypeOf<(Item | undefined)[]>();
    expectTypeOf(accounts.map(l(".orders | some(.paid)"))).toEqualTypeOf<boolean[]>();
    expectTypeOf(accounts.map(l(".orders | every(.price > 0)"))).toEqualTypeOf<boolean[]>();
    expectTypeOf(accounts.map(l(".orders | flatMap(.tags) | unique()"))).toEqualTypeOf<
      string[][]
    >();
    expectTypeOf(accounts.map(l(".orders | sortBy(.price) | reverse() | first()"))).toEqualTypeOf<
      (Item | undefined)[]
    >();
    expectTypeOf(accounts.map(l(".orders | sortBy(.qty) | last()"))).toEqualTypeOf<
      (Item | undefined)[]
    >();
    expectTypeOf(accounts.map(l(".orders | map(.tags) | flat() | len()"))).toEqualTypeOf<
      number[]
    >();
    expectTypeOf(accounts.map(l(".flags | keys()"))).toEqualTypeOf<string[][]>();
    expectTypeOf(accounts.map(l(".flags | values()"))).toEqualTypeOf<(boolean | number)[][]>();
    expectTypeOf(accounts.map(l(".orders | unique(.category) | count()"))).toEqualTypeOf<
      number[]
    >();
    expectTypeOf(accounts.map(l(".orders | sum(.price * .qty)"))).toEqualTypeOf<number[]>();
    expectTypeOf(accounts.map(l(".orders | map(.meta.score ?? 0) | sum()"))).toEqualTypeOf<
      number[]
    >();
    expectTypeOf(
      accounts.map(
        l(".orders | filter(.paid && .price > 0) | sortBy(.qty) | map(.name.trim()) | len()"),
      ),
    ).toEqualTypeOf<number[]>();

    // Long ~120-char multi-stage pipelines
    expectTypeOf(
      accounts.map(
        l(
          ".orders | filter(.paid && .qty > 0) | sortBy(.price) | reverse() | map({ id, total: .price * .qty, label: .name.trim() }) | len()",
        ),
      ),
    ).toEqualTypeOf<number[]>();
    expectTypeOf(
      accounts.map(
        l(".orders | filter(.paid && .price >= @minPrice) | map(.price * .qty) | sum()", {
          minPrice: 10,
        }),
      ),
    ).toEqualTypeOf<number[]>();
    expectTypeOf(
      accounts.map(
        l(
          ".orders | filter(.paid) | map(.tags) | flat() | unique() | sortBy(.) | reverse() | first() ?? 'none'",
        ),
      ),
    ).toEqualTypeOf<string[]>();
    expectTypeOf(
      accounts.map(
        l(
          "{ id, label: .name.trim(), vip: .flags['is-vip'], spent: .orders | filter(.paid) | sum(.price * .qty), bio: .profile.bio ?? 'n/a' }",
        ),
      ),
    ).toEqualTypeOf<{ id: number; label: string; vip: boolean; spent: number; bio: string }[]>();

    // Upgrade batch: bare 0-arg builtins, in, spreads, sortBy dir, min/max/avg/entries/groupBy
    expectTypeOf(accounts.filter(l(".role in ['admin', 'member']"))).toEqualTypeOf<Account[]>();
    expectTypeOf(accounts.map(l(".profile.bio.toUpperCase() ?? 'none'"))).toEqualTypeOf<string[]>();
    expectTypeOf(accounts.map(l("{ ..., adult: .age >= 18 }"))).toEqualTypeOf<
      {
        id: number;
        name: string;
        age: number;
        active: boolean;
        role: "admin" | "member" | "guest";
        orders: Item[];
        pair: [string, number];
        flags: { "is-vip": boolean; "tier-level": number };
        profile?: { bio?: string; links?: string[] } | null;
        adult: boolean;
      }[]
    >();
    expectTypeOf(accounts.map(l("{ ... .flags, id }"))).toEqualTypeOf<
      { "is-vip": boolean; "tier-level": number; id: number }[]
    >();
    expectTypeOf(l("[..., 'x']")(["a"] as [string])).toEqualTypeOf<[string, "x"]>();
    expectTypeOf(accounts.map(l(".orders | sortBy(.price, 'desc') | first"))).toEqualTypeOf<
      (Item | undefined)[]
    >();
    expectTypeOf(
      accounts.map(l(".orders | filter(.paid) | map(.price * .qty) | sum")),
    ).toEqualTypeOf<number[]>();
    expectTypeOf(accounts.map(l(".orders | min(.price)"))).toEqualTypeOf<(number | undefined)[]>();
    expectTypeOf(accounts.map(l(".orders | max(.price)"))).toEqualTypeOf<(number | undefined)[]>();
    expectTypeOf(accounts.map(l(".orders | avg(.price)"))).toEqualTypeOf<(number | undefined)[]>();
    expectTypeOf(l("min")(nums)).toEqualTypeOf<number | undefined>();
    expectTypeOf(l("max")(strs)).toEqualTypeOf<string | undefined>();
    expectTypeOf(l("avg")(nums)).toEqualTypeOf<number | undefined>();
    expectTypeOf(accounts.map(l(".flags | entries"))).toEqualTypeOf<
      [string, boolean | number][][]
    >();
    expectTypeOf(accounts.map(l(".orders | groupBy(.category)"))).toEqualTypeOf<
      Partial<Record<"a" | "b" | "c", Item[]>>[]
    >();
    expectTypeOf(accounts.map(l(".orders | map(.tags) | flat | unique | len"))).toEqualTypeOf<
      number[]
    >();
    expectTypeOf(accounts.map(l(".orders | reverse | last"))).toEqualTypeOf<(Item | undefined)[]>();
    expectTypeOf(accounts.map(l(".flags | keys"))).toEqualTypeOf<string[][]>();
    expectTypeOf(accounts.map(l(".flags | values"))).toEqualTypeOf<(boolean | number)[][]>();
    expectTypeOf(accounts.map(l(".orders | count"))).toEqualTypeOf<number[]>();
  });
});
