import type { ArrayItem, AstNode, BinOp, BuiltinName, LambdaTypeError, ObjectEntry } from "./ast";
import type { Eval, IsExactNode, NullCheckTarget } from "./eval";

type Err<Msg extends string> = LambdaTypeError<Msg>;

type IsErr<T> = T extends LambdaTypeError<string> ? true : false;

type Chain<A, B> = IsErr<A> extends true ? A : B;

type WidenPrimitive<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends boolean
      ? boolean
      : unknown;

type ApplyGuard<Base extends AstNode, Target, Guard> =
  IsExactNode<Base, Extract<Guard, Base>> extends true ? NonNullable<Target> : Target;

type EvalArgTuple<
  CallArgs extends readonly AstNode[],
  Current,
  Args extends readonly unknown[],
  Ctx,
  Guard,
  Acc extends unknown[] = [],
> = CallArgs extends readonly [infer H extends AstNode, ...infer T extends readonly AstNode[]]
  ? EvalArgTuple<T, Current, Args, Ctx, Guard, [...Acc, Eval<H, Current, Args, Ctx, Guard>]>
  : Acc;

type ValidateList<
  Nodes extends readonly AstNode[],
  Current,
  Args extends readonly unknown[],
  Ctx,
  Guard,
> = Nodes extends readonly [infer H extends AstNode, ...infer T extends readonly AstNode[]]
  ? Chain<Validate<H, Current, Args, Ctx, Guard>, ValidateList<T, Current, Args, Ctx, Guard>>
  : unknown;

type ValidateArrayItems<
  Items extends readonly ArrayItem[],
  Current,
  Args extends readonly unknown[],
  Ctx,
  Guard,
> = Items extends readonly [infer H extends ArrayItem, ...infer T extends readonly ArrayItem[]]
  ? H extends readonly ["spread", infer E extends AstNode]
    ? Chain<
        Validate<E, Current, Args, Ctx, Guard>,
        Chain<
          [Eval<E, Current, Args, Ctx, Guard>] extends [readonly unknown[]]
            ? unknown
            : Err<"Cannot spread non-array value in array literal">,
          ValidateArrayItems<T, Current, Args, Ctx, Guard>
        >
      >
    : H extends AstNode
      ? Chain<
          Validate<H, Current, Args, Ctx, Guard>,
          ValidateArrayItems<T, Current, Args, Ctx, Guard>
        >
      : unknown
  : unknown;

type ValidateEntries<
  Entries extends readonly ObjectEntry[],
  Current,
  Args extends readonly unknown[],
  Ctx,
  Guard,
> = Entries extends readonly [
  infer H extends ObjectEntry,
  ...infer T extends readonly ObjectEntry[],
]
  ? H extends readonly ["prop", string, infer V extends AstNode]
    ? Chain<Validate<V, Current, Args, Ctx, Guard>, ValidateEntries<T, Current, Args, Ctx, Guard>>
    : H extends readonly ["spread", infer E extends AstNode]
      ? Chain<
          Validate<E, Current, Args, Ctx, Guard>,
          Chain<
            [Eval<E, Current, Args, Ctx, Guard>] extends [null | undefined]
              ? unknown
              : NonNullable<Eval<E, Current, Args, Ctx, Guard>> extends readonly unknown[]
                ? Err<"Cannot spread array in object literal">
                : NonNullable<Eval<E, Current, Args, Ctx, Guard>> extends Record<string, unknown>
                  ? unknown
                  : Err<"Cannot spread non-object value in object literal">,
            ValidateEntries<T, Current, Args, Ctx, Guard>
          >
        >
      : unknown
  : unknown;

type ValidateEq<L, R> = [L] extends [null | undefined]
  ? unknown
  : [R] extends [null | undefined]
    ? unknown
    : [NonNullable<L>] extends [never]
      ? unknown
      : [NonNullable<R>] extends [never]
        ? unknown
        : [Extract<NonNullable<L>, WidenPrimitive<NonNullable<R>>>] extends [never]
          ? Err<"Cannot compare incompatible types">
          : unknown;

type ValidateBinOp<Op extends BinOp, L, R> = Op extends "-" | "*" | "/" | "%"
  ? [L] extends [number]
    ? [R] extends [number]
      ? unknown
      : Err<`Operator '${Op}' requires number operands`>
    : Err<`Operator '${Op}' requires number operands`>
  : Op extends "+"
    ? [L] extends [number]
      ? [R] extends [number]
        ? unknown
        : Err<"Cannot add incompatible types">
      : [L] extends [string]
        ? [R] extends [string]
          ? unknown
          : Err<"Cannot add incompatible types">
        : Err<"Cannot add incompatible types">
    : Op extends "<" | "<=" | ">" | ">="
      ? [L] extends [number]
        ? [R] extends [number]
          ? unknown
          : Err<`Operator '${Op}' requires matching number or string operands`>
        : [L] extends [string]
          ? [R] extends [string]
            ? unknown
            : Err<`Operator '${Op}' requires matching number or string operands`>
          : Err<`Operator '${Op}' requires matching number or string operands`>
      : Op extends "==" | "!="
        ? ValidateEq<L, R>
        : Op extends "in"
          ? [R] extends [readonly (infer Elem)[]]
            ? ValidateEq<L, Elem>
            : Err<"Operator 'in' requires an array on the right-hand side">
          : unknown;

type ValidateBuiltin<
  Name extends BuiltinName,
  BArgs extends readonly AstNode[],
  Current,
  Args extends readonly unknown[],
  Ctx,
> = Name extends "len"
  ? [Current] extends [string | readonly unknown[] | Record<string, unknown>]
    ? unknown
    : Err<"Builtin 'len()' requires a string, array, or object">
  : Name extends "keys" | "values" | "entries"
    ? [Current] extends [Record<string, unknown>]
      ? unknown
      : Err<`Builtin '${Name}()' requires an object`>
    : [Current] extends [readonly (infer T)[]]
      ? BArgs extends readonly [infer Sub extends AstNode, ...(readonly AstNode[])]
        ? Chain<
            Validate<Sub, T, Args, Ctx, never>,
            Name extends "sum" | "avg"
              ? [Eval<Sub, T, Args, Ctx, never>] extends [number]
                ? unknown
                : Err<`Builtin '${Name}()' requires numeric values`>
              : Name extends "min" | "max"
                ? [Eval<Sub, T, Args, Ctx, never>] extends [number]
                  ? unknown
                  : [Eval<Sub, T, Args, Ctx, never>] extends [string]
                    ? unknown
                    : Err<`Builtin '${Name}()' requires matching number or string values`>
                : Name extends "groupBy"
                  ? [Eval<Sub, T, Args, Ctx, never>] extends [string | number]
                    ? unknown
                    : Err<"Builtin 'groupBy()' key must be string or number">
                  : Name extends "sortBy"
                    ? [Eval<Sub, T, Args, Ctx, never>] extends [
                        number | string | boolean | null | undefined,
                      ]
                      ? unknown
                      : Err<"Builtin 'sortBy()' key must be number, string, boolean, null, or undefined">
                    : unknown
          >
        : Name extends "sum" | "avg"
          ? [Current] extends [readonly number[]]
            ? unknown
            : Err<`Builtin '${Name}()' requires a number array`>
          : Name extends "min" | "max"
            ? [Current] extends [readonly number[]]
              ? unknown
              : [Current] extends [readonly string[]]
                ? unknown
                : Err<`Builtin '${Name}()' requires a number or string array`>
            : unknown
      : Err<`Builtin '${Name}()' requires an array`>;

export type Validate<
  Node extends AstNode,
  Current,
  Args extends readonly unknown[],
  Ctx,
  Guard = never,
> = AstNode extends Node
  ? unknown
  : Node extends readonly ["lit", unknown] | readonly ["cur"]
    ? unknown
    : Node extends readonly ["arg", number]
      ? unknown
      : Node extends readonly ["var", infer Name extends string]
        ? Name extends keyof Ctx
          ? unknown
          : Err<`Unknown context binding '@${Name}'`>
        : Node extends readonly ["get", infer Base extends AstNode, infer K extends string]
          ? Chain<
              Validate<Base, Current, Args, Ctx, Guard>,
              NonNullable<
                ApplyGuard<Base, Eval<Base, Current, Args, Ctx, Guard>, Guard>
              > extends infer NT
                ? [NT] extends [never]
                  ? Err<`Cannot read property '${K}' of null or undefined`>
                  : K extends keyof NT
                    ? unknown
                    : Err<`Property '${K}' does not exist`>
                : never
            >
          : Node extends readonly ["idx", infer Base extends AstNode, infer Idx extends AstNode]
            ? Chain<
                Validate<Base, Current, Args, Ctx, Guard>,
                Chain<
                  Validate<Idx, Current, Args, Ctx, Guard>,
                  NonNullable<
                    ApplyGuard<Base, Eval<Base, Current, Args, Ctx, Guard>, Guard>
                  > extends infer NT
                    ? [NT] extends [never]
                      ? Err<"Cannot index null or undefined">
                      : Idx extends readonly ["lit", infer K extends string]
                        ? K extends keyof NT
                          ? unknown
                          : Err<`Property '${K}' does not exist`>
                        : Eval<Idx, Current, Args, Ctx, Guard> extends string
                          ? [NT] extends [Record<string, unknown>]
                            ? unknown
                            : Err<"Cannot index non-object with string key">
                          : [NT] extends [readonly unknown[] | string | Record<number, unknown>]
                            ? unknown
                            : Err<"Value is not indexable">
                    : never
                >
              >
            : Node extends readonly [
                  "call",
                  infer Base extends AstNode,
                  infer Method extends string,
                  infer CallArgs extends readonly AstNode[],
                ]
              ? Chain<
                  Validate<Base, Current, Args, Ctx, Guard>,
                  Chain<
                    ValidateList<CallArgs, Current, Args, Ctx, Guard>,
                    NonNullable<
                      ApplyGuard<Base, Eval<Base, Current, Args, Ctx, Guard>, Guard>
                    > extends infer NT
                      ? [NT] extends [never]
                        ? Err<`Cannot call method '${Method}()' on null or undefined`>
                        : Method extends keyof NT
                          ? NonNullable<NT[Method]> extends (
                              ...args: EvalArgTuple<CallArgs, Current, Args, Ctx, Guard>
                            ) => unknown
                            ? unknown
                            : Err<`Invalid arguments for method '${Method}()'`>
                          : Err<`Method '${Method}' does not exist`>
                      : never
                  >
                >
              : Node extends readonly [
                    "builtin",
                    infer Name extends BuiltinName,
                    infer BArgs extends readonly AstNode[],
                  ]
                ? ValidateBuiltin<Name, BArgs, Current, Args, Ctx>
                : Node extends readonly ["unary", infer Op, infer Sub extends AstNode]
                  ? Chain<
                      Validate<Sub, Current, Args, Ctx, Guard>,
                      Op extends "!"
                        ? unknown
                        : [Eval<Sub, Current, Args, Ctx, Guard>] extends [number]
                          ? unknown
                          : Err<`Unary '${string & Op}' requires a number operand`>
                    >
                  : Node extends readonly [
                        "bin",
                        infer Op extends BinOp,
                        infer L extends AstNode,
                        infer R extends AstNode,
                      ]
                    ? Chain<
                        Validate<L, Current, Args, Ctx, Guard>,
                        Chain<
                          Validate<
                            R,
                            Current,
                            Args,
                            Ctx,
                            Op extends "&&"
                              ? Guard | NullCheckTarget<L, "!=">
                              : Op extends "||"
                                ? Guard | NullCheckTarget<L, "==">
                                : Guard
                          >,
                          ValidateBinOp<
                            Op,
                            Eval<L, Current, Args, Ctx, Guard>,
                            Eval<
                              R,
                              Current,
                              Args,
                              Ctx,
                              Op extends "&&"
                                ? Guard | NullCheckTarget<L, "!=">
                                : Op extends "||"
                                  ? Guard | NullCheckTarget<L, "==">
                                  : Guard
                            >
                          >
                        >
                      >
                    : Node extends readonly [
                          "pipe",
                          infer L extends AstNode,
                          infer R extends AstNode,
                        ]
                      ? Chain<
                          Validate<L, Current, Args, Ctx, Guard>,
                          Validate<R, Eval<L, Current, Args, Ctx, Guard>, Args, Ctx, never>
                        >
                      : Node extends readonly [
                            "cond",
                            infer C extends AstNode,
                            infer T extends AstNode,
                            infer E extends AstNode,
                          ]
                        ? Chain<
                            Validate<C, Current, Args, Ctx, Guard>,
                            Chain<
                              Validate<T, Current, Args, Ctx, Guard | NullCheckTarget<C, "!=">>,
                              Validate<E, Current, Args, Ctx, Guard | NullCheckTarget<C, "==">>
                            >
                          >
                        : Node extends readonly ["arr", infer Items extends readonly ArrayItem[]]
                          ? ValidateArrayItems<Items, Current, Args, Ctx, Guard>
                          : Node extends readonly [
                                "obj",
                                infer Entries extends readonly ObjectEntry[],
                              ]
                            ? ValidateEntries<Entries, Current, Args, Ctx, Guard>
                            : unknown;
