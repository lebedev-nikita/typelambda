import type { AstNode, ParseError } from "./ast";
import type { Arity, HasVars, RequiredCtx } from "./constraints";
import type { Eval } from "./eval";
import type { Parse } from "./parser";
import type { Validate } from "./validate";

export type CheckExpr<E extends string> = string extends E
  ? E
  : Parse<E> extends ParseError<infer Msg>
    ? Msg
    : E;

export type CheckExprNoCtx<E extends string> = string extends E
  ? E
  : Parse<E> extends infer Res
    ? Res extends ParseError<infer Msg>
      ? Msg
      : Res extends AstNode
        ? HasVars<Res> extends true
          ? "[Lambda Error]: Expression references '@...' bindings; pass a ctx object as the second argument"
          : E
        : E
    : E;

export type CtxForExpr<E extends string> = string extends E
  ? Record<string, unknown>
  : Parse<E> extends infer Ast extends AstNode
    ? RequiredCtx<Ast>
    : Record<string, unknown>;

type BuildLambdaWithArity<
  E extends string,
  Ast extends AstNode,
  A extends number,
  Ctx,
> = A extends 0
  ? {
      (): Eval<Ast, unknown, readonly [], Ctx>;
      readonly source: E;
      readonly ast: AstNode;
    }
  : A extends 1
    ? {
        <A0>(a0: A0 & Validate<Ast, A0, readonly [A0], Ctx>): Eval<Ast, A0, readonly [A0], Ctx>;
        readonly source: E;
        readonly ast: AstNode;
      }
    : A extends 2
      ? {
          <A0, A1>(
            a0: A0 & Validate<Ast, A0, readonly [A0, A1], Ctx>,
            a1: A1,
          ): Eval<Ast, A0, readonly [A0, A1], Ctx>;
          readonly source: E;
          readonly ast: AstNode;
        }
      : A extends 3
        ? {
            <A0, A1, A2>(
              a0: A0 & Validate<Ast, A0, readonly [A0, A1, A2], Ctx>,
              a1: A1,
              a2: A2,
            ): Eval<Ast, A0, readonly [A0, A1, A2], Ctx>;
            readonly source: E;
            readonly ast: AstNode;
          }
        : A extends 4
          ? {
              <A0, A1, A2, A3>(
                a0: A0 & Validate<Ast, A0, readonly [A0, A1, A2, A3], Ctx>,
                a1: A1,
                a2: A2,
                a3: A3,
              ): Eval<Ast, A0, readonly [A0, A1, A2, A3], Ctx>;
              readonly source: E;
              readonly ast: AstNode;
            }
          : {
              (...args: unknown[]): unknown;
              readonly source: E;
              readonly ast: AstNode;
            };

export type CompiledLambda<E extends string, Ctx = Record<string, never>> = string extends E
  ? {
      (...args: unknown[]): unknown;
      readonly source: E;
      readonly ast: AstNode;
    }
  : Parse<E> extends infer Ast extends AstNode
    ? BuildLambdaWithArity<E, Ast, Arity<Ast>, Ctx>
    : {
        (): never;
        readonly source: E;
        readonly ast: AstNode;
      };
