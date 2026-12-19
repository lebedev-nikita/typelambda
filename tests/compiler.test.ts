import { describe, expect, test } from "vite-plus/test";
import { createCompiler } from "../src";

describe("createCompiler — Seam 4: caching and isolation", () => {
  test("reuses cached AST for repeated compile calls", () => {
    const compiler = createCompiler({ cacheSize: 4 });
    const fn1 = compiler.compile(".age >= 18");
    const fn2 = compiler.compile(".age >= 18");
    const fn3 = compiler.l(".age >= 18");

    expect(fn1.ast).toBe(fn2.ast);
    expect(fn2.ast).toBe(fn3.ast);
    expect(fn1.source).toBe(".age >= 18");
  });

  test("evicts oldest entry when cacheSize is exceeded", () => {
    const compiler = createCompiler({ cacheSize: 2 });
    const a1 = compiler.compile(".a");
    const b1 = compiler.compile(".b");
    const c1 = compiler.compile(".c"); // evicts ".a"

    expect(compiler.compile(".b").ast).toBe(b1.ast);
    expect(compiler.compile(".c").ast).toBe(c1.ast);
    expect(compiler.compile(".a").ast).not.toBe(a1.ast);
  });

  test("disables caching when cacheSize is 0", () => {
    const compiler = createCompiler({ cacheSize: 0 });
    const fn1 = compiler.compile(".x");
    const fn2 = compiler.compile(".x");

    expect(fn1.ast).not.toBe(fn2.ast);
    expect(fn1.ast).toEqual(fn2.ast);
  });

  test("isolates caches between compiler instances", () => {
    const c1 = createCompiler({ cacheSize: 4 });
    const c2 = createCompiler({ cacheSize: 4 });

    const f1 = c1.compile(".name");
    const f2 = c2.compile(".name");

    expect(f1.ast).not.toBe(f2.ast);
    expect(f1.ast).toEqual(f2.ast);
    expect(c1.parse(".name")).toEqual(c2.parse(".name"));
  });

  test("keeps fn.ast and fn.source readonly", () => {
    const compiler = createCompiler();
    const fn = compiler.compile(".age");
    expect(Object.getOwnPropertyDescriptor(fn, "source")?.writable).toBe(false);
    expect(Object.getOwnPropertyDescriptor(fn, "ast")?.writable).toBe(false);
  });
});
