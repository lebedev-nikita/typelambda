import { describe, expect, test } from "vite-plus/test";
import { LambdaSecurityError, LambdaSyntaxError, parse } from "../src";

describe("parse — Slice 1", () => {
  test("parses literals and property access into compact tuple AST", () => {
    expect(parse("42")).toEqual(["lit", 42]);
    expect(parse("'hi'")).toEqual(["lit", "hi"]);
    expect(parse("true")).toEqual(["lit", true]);
    expect(parse("null")).toEqual(["lit", null]);
    expect(parse("undefined")).toEqual(["lit", undefined]);
    expect(parse(".")).toEqual(["cur"]);
    expect(parse(".name")).toEqual(["get", ["cur"], "name"]);
    expect(parse(".user.profile.age")).toEqual([
      "get",
      ["get", ["get", ["cur"], "user"], "profile"],
      "age",
    ]);
  });

  test("rejects bare identifier property access with hint and offset", () => {
    const cases: [string, number][] = [
      ["name", 0],
      ["  name.length", 2],
    ];
    for (const [expr, offset] of cases) {
      let caught: unknown;
      try {
        parse(expr);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(LambdaSyntaxError);
      expect((caught as LambdaSyntaxError).message).toBe(
        "Unexpected identifier 'name'; use '.name' to access a property on the current value",
      );
      expect((caught as LambdaSyntaxError).offset).toBe(offset);
    }
  });

  test("throws LambdaSyntaxError with offset on invalid syntax", () => {
    expect(() => parse("")).toThrow(LambdaSyntaxError);
    expect(() => parse(".5")).toThrow(LambdaSyntaxError);
    try {
      parse(".5");
    } catch (err) {
      expect(err).toBeInstanceOf(LambdaSyntaxError);
      expect((err as LambdaSyntaxError).offset).toBe(0);
    }
  });
});

describe("parse — Slice 2", () => {
  test("parses positional args and context variables", () => {
    expect(parse("$0")).toEqual(["arg", 0]);
    expect(parse("$12.name")).toEqual(["get", ["arg", 12], "name"]);
    expect(parse("@min")).toEqual(["var", "min"]);
    expect(parse("@cfg.limit")).toEqual(["get", ["var", "cfg"], "limit"]);
  });

  test("rejects malformed $ and @ tokens with offset", () => {
    expect(() => parse("$")).toThrow(LambdaSyntaxError);
    expect(() => parse("@")).toThrow(LambdaSyntaxError);
    expect(() => parse("$abc")).toThrow(LambdaSyntaxError);
  });
});

describe("parse — Slice 3", () => {
  test("parses operator precedence into binary, unary, and conditional AST nodes", () => {
    expect(parse("1 + 2 * 3")).toEqual([
      "bin",
      "+",
      ["lit", 1],
      ["bin", "*", ["lit", 2], ["lit", 3]],
    ]);
    expect(parse("!.a")).toEqual(["unary", "!", ["get", ["cur"], "a"]]);
    expect(parse(".a ? .b : .c")).toEqual([
      "cond",
      ["get", ["cur"], "a"],
      ["get", ["cur"], "b"],
      ["get", ["cur"], "c"],
    ]);
  });

  test("rejects === and !== with strict-equality hint and offset", () => {
    try {
      parse("$0 === $1");
    } catch (err) {
      expect(err).toBeInstanceOf(LambdaSyntaxError);
      expect((err as LambdaSyntaxError).message).toBe(
        "Use '==' instead of '===' (equality is always strict)",
      );
      expect((err as LambdaSyntaxError).offset).toBe(3);
    }
  });
});

describe("parse — Slice 4", () => {
  test("parses null-safe indexing AST nodes and rejects '?.'", () => {
    expect(parse(".a.b")).toEqual(["get", ["get", ["cur"], "a"], "b"]);
    expect(parse(".a[0]")).toEqual(["idx", ["get", ["cur"], "a"], ["lit", 0]]);
    expect(parse(".a[-1]")).toEqual(["idx", ["get", ["cur"], "a"], ["unary", "-", ["lit", 1]]]);
    expect(parse(".a['k']")).toEqual(["idx", ["get", ["cur"], "a"], ["lit", "k"]]);
    expect(() => parse(".a?.b")).toThrow(LambdaSyntaxError);
  });
});

describe("parse — Slice 5", () => {
  test("parses object and array literals into tuple AST nodes", () => {
    expect(parse("[.id, .name]")).toEqual([
      "arr",
      [
        ["get", ["cur"], "id"],
        ["get", ["cur"], "name"],
      ],
    ]);
    expect(parse("{ id, 'a-b': .name }")).toEqual([
      "obj",
      [
        ["prop", "id", ["get", ["cur"], "id"]],
        ["prop", "a-b", ["get", ["cur"], "name"]],
      ],
    ]);
    expect(parse("{ ..., adult: .age >= 18 }")).toEqual([
      "obj",
      [
        ["spread", ["cur"]],
        ["prop", "adult", ["bin", ">=", ["get", ["cur"], "age"], ["lit", 18]]],
      ],
    ]);
    expect(parse("[..., 'x']")).toEqual([
      "arr",
      [
        ["spread", ["cur"]],
        ["lit", "x"],
      ],
    ]);
    expect(parse("[... .tags, 'featured']")).toEqual([
      "arr",
      [
        ["spread", ["get", ["cur"], "tags"]],
        ["lit", "featured"],
      ],
    ]);
    expect(parse("[]")).toEqual(["arr", []]);
    expect(parse("{}")).toEqual(["obj", []]);
  });
});

describe("parse — Slice 6", () => {
  test("parses method calls into call AST nodes", () => {
    expect(parse(".trim()")).toEqual(["call", ["cur"], "trim", []]);
    expect(parse(".tags.includes('ts')")).toEqual([
      "call",
      ["get", ["cur"], "tags"],
      "includes",
      [["lit", "ts"]],
    ]);
    expect(parse(".profile.bio.toUpperCase()")).toEqual([
      "call",
      ["get", ["get", ["cur"], "profile"], "bio"],
      "toUpperCase",
      [],
    ]);
  });

  test("throws LambdaSecurityError for forbidden properties and mutating methods", () => {
    expect(() => parse(".__proto__")).toThrow(LambdaSecurityError);
    expect(() => parse(".a.constructor")).toThrow(LambdaSecurityError);
    expect(() => parse(".a['prototype']")).toThrow(LambdaSecurityError);
    expect(() => parse("{ __proto__ }")).toThrow(LambdaSecurityError);
    expect(() => parse(".push(1)")).toThrow(LambdaSecurityError);
    expect(() => parse(".items.splice(0, 1)")).toThrow(LambdaSecurityError);
  });
});

describe("parse — Slice 7", () => {
  test("parses left-associative pipes at lowest precedence", () => {
    expect(parse(".a | .b | .c")).toEqual([
      "pipe",
      ["pipe", ["get", ["cur"], "a"], ["get", ["cur"], "b"]],
      ["get", ["cur"], "c"],
    ]);
    expect(parse(".user | .age > 18 ? 1 : 0")).toEqual([
      "pipe",
      ["get", ["cur"], "user"],
      ["cond", ["bin", ">", ["get", ["cur"], "age"], ["lit", 18]], ["lit", 1], ["lit", 0]],
    ]);
  });
});

describe("parse — Slice 8a", () => {
  test("parses builtin calls without leading dot", () => {
    expect(parse(".orders | filter(.paid) | map(.price * .qty)")).toEqual([
      "pipe",
      ["pipe", ["get", ["cur"], "orders"], ["builtin", "filter", [["get", ["cur"], "paid"]]]],
      ["builtin", "map", [["bin", "*", ["get", ["cur"], "price"], ["get", ["cur"], "qty"]]]],
    ]);
  });
});

describe("parse — Slice 8c", () => {
  test("parses 0-arg and 1-arg sum/count/unique", () => {
    expect(parse("sum()")).toEqual(["builtin", "sum", []]);
    expect(parse("sum(.price)")).toEqual(["builtin", "sum", [["get", ["cur"], "price"]]]);
    expect(parse("count()")).toEqual(["builtin", "count", []]);
    expect(parse("unique(.id)")).toEqual(["builtin", "unique", [["get", ["cur"], "id"]]]);
  });
});

describe("parse — Slice 8d", () => {
  test("parses len/first/last/keys/values", () => {
    expect(parse("len()")).toEqual(["builtin", "len", []]);
    expect(parse("sortBy(.age, 'desc')")).toEqual([
      "builtin",
      "sortBy",
      [
        ["get", ["cur"], "age"],
        ["lit", "desc"],
      ],
    ]);
    expect(parse("first()")).toEqual(["builtin", "first", []]);
    expect(parse("last()")).toEqual(["builtin", "last", []]);
    expect(parse("keys()")).toEqual(["builtin", "keys", []]);
    expect(parse("values()")).toEqual(["builtin", "values", []]);
  });
});

describe("parse — Slice C: bare 0-arg builtins", () => {
  test("parses bare 0-arg builtins into the same AST as () form", () => {
    expect(parse("sum")).toEqual(["builtin", "sum", []]);
    expect(parse("len")).toEqual(["builtin", "len", []]);
    expect(parse("reverse")).toEqual(["builtin", "reverse", []]);
    expect(parse(".items | first")).toEqual([
      "pipe",
      ["get", ["cur"], "items"],
      ["builtin", "first", []],
    ]);
  });

  test("reports arity error for bare 1-arg builtins with offset", () => {
    let caught: unknown;
    try {
      parse(".items | map");
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(LambdaSyntaxError);
    expect((caught as LambdaSyntaxError).message).toMatch(
      /Builtin 'map\(\)' expects 1 argument, got 0/,
    );
    expect((caught as LambdaSyntaxError).offset).toBe(9);
  });
});

describe("parse — Slice D: in membership operator", () => {
  test("parses 'in' at relational precedence without breaking .in or { in: 1 }", () => {
    expect(parse(".role in ['a', 'b']")).toEqual([
      "bin",
      "in",
      ["get", ["cur"], "role"],
      [
        "arr",
        [
          ["lit", "a"],
          ["lit", "b"],
        ],
      ],
    ]);
    expect(parse(".in")).toEqual(["get", ["cur"], "in"]);
    expect(parse("{ in: 1 }")).toEqual(["obj", [["prop", "in", ["lit", 1]]]]);
  });
});

describe("parse — Slice G: min, max, avg, entries, groupBy", () => {
  test("parses bare, (), and 1-arg forms and rejects bare groupBy", () => {
    expect(parse("min")).toEqual(["builtin", "min", []]);
    expect(parse("min()")).toEqual(["builtin", "min", []]);
    expect(parse("min(.price)")).toEqual(["builtin", "min", [["get", ["cur"], "price"]]]);
    expect(parse("max")).toEqual(["builtin", "max", []]);
    expect(parse("max(.price)")).toEqual(["builtin", "max", [["get", ["cur"], "price"]]]);
    expect(parse("avg")).toEqual(["builtin", "avg", []]);
    expect(parse("avg(.price)")).toEqual(["builtin", "avg", [["get", ["cur"], "price"]]]);
    expect(parse("entries")).toEqual(["builtin", "entries", []]);
    expect(parse("entries()")).toEqual(["builtin", "entries", []]);
    expect(parse("groupBy(.role)")).toEqual(["builtin", "groupBy", [["get", ["cur"], "role"]]]);

    let caught: unknown;
    try {
      parse(".users | groupBy");
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(LambdaSyntaxError);
    expect((caught as LambdaSyntaxError).message).toMatch(
      /Builtin 'groupBy\(\)' expects 1 argument, got 0/,
    );
    expect((caught as LambdaSyntaxError).offset).toBe(9);
  });
});

describe("parse — Slice 8e and Slice 9: offsets and full AST contract", () => {
  test("reports accurate offset for unknown builtins and wrong arity", () => {
    const cases: [string, RegExp, number][] = [
      [".items | foo()", /Unknown builtin function 'foo\(\)'/, 9],
      ["map()", /Builtin 'map\(\)' expects 1 argument, got 0/, 0],
      ["map(.a, .b)", /Builtin 'map\(\)' expects 1 argument, got 2/, 0],
      ["len(.a)", /Builtin 'len\(\)' expects 0 arguments, got 1/, 0],
      ["sum(.a, .b)", /Builtin 'sum\(\)' expects 0 or 1 arguments, got 2/, 0],
    ];
    for (const [expr, msg, offset] of cases) {
      let caught: unknown;
      try {
        parse(expr);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(LambdaSyntaxError);
      expect((caught as LambdaSyntaxError).message).toMatch(msg);
      expect((caught as LambdaSyntaxError).offset).toBe(offset);
    }
  });

  test("reports accurate offset for lexer and parser syntax errors", () => {
    const cases: [string, number][] = [
      ["", 0],
      ["  .5", 2],
      [".a === .b", 3],
      [".a !== .b", 3],
      ["'unterminated", 0],
      ["'bad\\q'", 4],
      [".a 1", 3],
      ["(.a + .b", 8],
      ["[1, 2", 5],
      ["{ a: 1", 6],
      [".a.", 3],
      [".a .b", 3],
      [".a .trim()", 3],
      ["(.a) .b", 5],
    ];
    for (const [expr, offset] of cases) {
      let caught: unknown;
      try {
        parse(expr);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(LambdaSyntaxError);
      expect((caught as LambdaSyntaxError).offset).toBe(offset);
    }
  });
});
