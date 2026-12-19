import type { AstNode } from "./ast";
import { evaluate } from "./evaluator";
import { parse } from "./parser";
import type { CheckExpr, CheckExprNoCtx, CompiledLambda, CtxForExpr } from "./types/lambda";

const EMPTY_CTX: Record<string, unknown> = Object.freeze({});
const DEFAULT_CACHE_SIZE = 512;

export interface CompileFn {
  <const E extends string>(
    expr: E extends CheckExprNoCtx<E> ? E : CheckExprNoCtx<E>,
  ): CompiledLambda<E>;
  <const E extends string, const Ctx extends CtxForExpr<E>>(
    expr: E extends CheckExpr<E> ? E : CheckExpr<E>,
    ctx: Ctx,
  ): CompiledLambda<E, Ctx>;
}

export interface Compiler {
  readonly compile: CompileFn;
  readonly l: CompileFn;
  readonly parse: typeof parse;
}

export interface CompilerOptions {
  readonly cacheSize?: number;
}

export function createCompiler(options?: CompilerOptions): Compiler {
  const maxSize = Math.max(0, options?.cacheSize ?? DEFAULT_CACHE_SIZE);
  const cache = new Map<string, AstNode>();

  function parseCached(expr: string): AstNode {
    if (maxSize === 0) {
      return parse(expr);
    }
    const existing = cache.get(expr);
    if (existing !== undefined) {
      cache.delete(expr);
      cache.set(expr, existing);
      return existing;
    }
    const ast = parse(expr);
    if (cache.size >= maxSize) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) {
        cache.delete(oldest);
      }
    }
    cache.set(expr, ast);
    return ast;
  }

  function compileImpl(expr: string, ctx?: Record<string, unknown>): unknown {
    const ast = parseCached(expr);
    const bindings = ctx ?? EMPTY_CTX;
    const fn = (...args: unknown[]): unknown => evaluate(ast, args[0], args, bindings);
    Object.defineProperties(fn, {
      source: { value: expr, enumerable: true, writable: false, configurable: false },
      ast: { value: ast, enumerable: true, writable: false, configurable: false },
    });
    return fn;
  }

  const compileTyped = compileImpl as CompileFn;
  return {
    compile: compileTyped,
    l: compileTyped,
    parse: parseCached,
  };
}

const defaultCompiler = createCompiler();

export const compile: CompileFn = defaultCompiler.compile;
export const l: CompileFn = defaultCompiler.l;
