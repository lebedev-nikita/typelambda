import type { ArrayItem, AstNode, BinOp, BuiltinName, LambdaTypeError, ObjectEntry } from "./ast";

type Falsy = false | 0 | "" | null | undefined;

type Prettify<T> = { [K in keyof T]: T[K] } & {};

type MergeSpread<Acc, S> = [NonNullable<S>] extends [never]
  ? Acc
  : NonNullable<S> extends infer NS
    ? Omit<Acc, keyof NS> & NS
    : Acc;

type EvalEntries<
  Entries extends readonly ObjectEntry[],
  Current,
  Args extends readonly unknown[],
  Ctx,
  Guard,
  Acc = {},
> = Entries extends readonly [
  infer H extends ObjectEntry,
  ...infer Rest extends readonly ObjectEntry[],
]
  ? H extends readonly ["prop", infer K extends string, infer V extends AstNode]
    ? EvalEntries<
        Rest,
        Current,
        Args,
        Ctx,
        Guard,
        Omit<Acc, K> & { [P in K]: Eval<V, Current, Args, Ctx, Guard> }
      >
    : H extends readonly ["spread", infer E extends AstNode]
      ? EvalEntries<
          Rest,
          Current,
          Args,
          Ctx,
          Guard,
          MergeSpread<Acc, Eval<E, Current, Args, Ctx, Guard>>
        >
      : Prettify<Acc>
  : Prettify<Acc>;

type EvalItems<
  Items extends readonly ArrayItem[],
  Current,
  Args extends readonly unknown[],
  Ctx,
  Guard,
  Acc extends unknown[] = [],
> = Items extends readonly [infer H extends ArrayItem, ...infer T extends readonly ArrayItem[]]
  ? H extends readonly ["spread", infer E extends AstNode]
    ? Eval<E, Current, Args, Ctx, Guard> extends infer Arr
      ? Arr extends readonly unknown[]
        ? EvalItems<T, Current, Args, Ctx, Guard, [...Acc, ...Arr]>
        : LambdaTypeError<"Cannot spread non-array value in array literal">
      : never
    : H extends AstNode
      ? EvalItems<T, Current, Args, Ctx, Guard, [...Acc, Eval<H, Current, Args, Ctx, Guard>]>
      : Acc
  : Acc;

type EvalGet<Target, K extends string> = Target extends null | undefined
  ? undefined
  : K extends keyof Target
    ? Target[K]
    : LambdaTypeError<`Property '${K}' does not exist`>;

type EvalIdxNonNull<Target, IdxNode extends AstNode, Key> = IdxNode extends readonly [
  "unary",
  "-",
  readonly ["lit", 1],
]
  ? Target extends readonly [...unknown[], infer Last]
    ? Last
    : Target extends readonly (infer U)[]
      ? U | undefined
      : Target extends string
        ? string | undefined
        : unknown
  : Key extends string
    ? Key extends keyof Target
      ? Target[Key]
      : LambdaTypeError<`Property '${Key}' does not exist`>
    : Key extends number
      ? number extends Key
        ? Target extends readonly (infer U)[]
          ? U | undefined
          : Target extends string
            ? string | undefined
            : unknown
        : Target extends readonly unknown[]
          ? number extends Target["length"]
            ? Target[number] | undefined
            : `${Key}` extends keyof Target
              ? Target[`${Key}`]
              : undefined
          : Target extends string
            ? string | undefined
            : Key extends keyof Target
              ? Target[Key]
              : unknown
      : unknown;

type EvalIdx<Target, IdxNode extends AstNode, Key> = Target extends null | undefined
  ? undefined
  : EvalIdxNonNull<Target, IdxNode, Key>;

type Flatten1<U> = U extends readonly (infer E)[] ? E : U;

type EvalBuiltin<
  Name extends BuiltinName,
  BArgs extends readonly AstNode[],
  Current,
  Args extends readonly unknown[],
  Ctx,
> = Name extends "len"
  ? Current extends string | readonly unknown[] | Record<string, unknown>
    ? number
    : LambdaTypeError<"Builtin 'len()' requires a string, array, or object">
  : Name extends "keys"
    ? Current extends Record<string, unknown>
      ? string[]
      : LambdaTypeError<"Builtin 'keys()' requires an object">
    : Name extends "values"
      ? Current extends Record<string, unknown>
        ? Current[keyof Current][]
        : LambdaTypeError<"Builtin 'values()' requires an object">
      : Name extends "entries"
        ? Current extends Record<string, unknown>
          ? [string, Current[keyof Current]][]
          : LambdaTypeError<"Builtin 'entries()' requires an object">
        : Current extends readonly (infer T)[]
          ? BArgs extends readonly [infer Sub extends AstNode, ...(readonly AstNode[])]
            ? Name extends "map"
              ? Eval<Sub, T, Args, Ctx>[]
              : Name extends "flatMap"
                ? Flatten1<Eval<Sub, T, Args, Ctx>>[]
                : Name extends "filter" | "sortBy" | "unique"
                  ? T[]
                  : Name extends "find"
                    ? T | undefined
                    : Name extends "min" | "max"
                      ? Eval<Sub, T, Args, Ctx> | undefined
                      : Name extends "avg"
                        ? [T] extends [never]
                          ? undefined
                          : number | undefined
                        : Name extends "groupBy"
                          ? Partial<Record<Extract<Eval<Sub, T, Args, Ctx>, string | number>, T[]>>
                          : Name extends "sum" | "count"
                            ? number
                            : boolean
            : Name extends "reverse" | "unique"
              ? T[]
              : Name extends "flat"
                ? Flatten1<T>[]
                : Name extends "min" | "max"
                  ? T | undefined
                  : Name extends "avg"
                    ? [T] extends [never]
                      ? undefined
                      : number | undefined
                    : Name extends "sum" | "count"
                      ? number
                      : Name extends "first"
                        ? Current extends readonly [infer H, ...unknown[]]
                          ? H
                          : T | undefined
                        : Name extends "last"
                          ? Current extends readonly [...unknown[], infer L]
                            ? L
                            : T | undefined
                          : never
          : LambdaTypeError<`Builtin '${Name}()' requires an array`>;

type EvalCallNonNull<Target, Method extends string> = Method extends keyof Target
  ? Target[Method] extends infer Fn
    ? Fn extends null | undefined
      ? undefined
      : Fn extends (...args: any[]) => infer R
        ? R
        : LambdaTypeError<`Property '${Method}' is not callable`>
    : never
  : LambdaTypeError<`Method '${Method}' does not exist`>;

type EvalCall<Target, Method extends string> = Target extends null | undefined
  ? undefined
  : EvalCallNonNull<Target, Method>;

export type NullCheckTarget<Node extends AstNode, Op extends "!=" | "=="> = Node extends readonly [
  "bin",
  Op,
  infer L extends AstNode,
  readonly ["lit", null | undefined],
]
  ? L
  : Node extends readonly ["bin", Op, readonly ["lit", null | undefined], infer R extends AstNode]
    ? R
    : never;

export type IsExactNode<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

type EvalBin<Op extends BinOp, L, R> = Op extends "==" | "!=" | "in" | "<" | "<=" | ">" | ">="
  ? Op extends "<" | "<=" | ">" | ">="
    ? [L] extends [number]
      ? [R] extends [number]
        ? boolean
        : LambdaTypeError<`Operator '${Op}' requires matching number or string operands`>
      : [L] extends [string]
        ? [R] extends [string]
          ? boolean
          : LambdaTypeError<`Operator '${Op}' requires matching number or string operands`>
        : [L] extends [number | string]
          ? [R] extends [number | string]
            ? boolean
            : LambdaTypeError<`Operator '${Op}' requires matching number or string operands`>
          : LambdaTypeError<`Operator '${Op}' requires number or string operands`>
    : boolean
  : Op extends "+"
    ? [L] extends [number]
      ? [R] extends [number]
        ? number
        : LambdaTypeError<"Cannot add incompatible types">
      : [L] extends [string]
        ? [R] extends [string]
          ? string
          : LambdaTypeError<"Cannot add incompatible types">
        : LambdaTypeError<"Cannot add incompatible types">
    : Op extends "-" | "*" | "/" | "%"
      ? [L] extends [number]
        ? [R] extends [number]
          ? number
          : LambdaTypeError<`Operator '${Op}' requires number operands`>
        : LambdaTypeError<`Operator '${Op}' requires number operands`>
      : Op extends "??"
        ? NonNullable<L> | (null extends L ? R : undefined extends L ? R : never)
        : Op extends "&&"
          ? [L] extends [Falsy]
            ? L
            : boolean extends L
              ? L extends boolean
                ? [R] extends [boolean]
                  ? boolean
                  : false | R
                : Extract<L, Falsy> | R
              : [Extract<L, Falsy>] extends [never]
                ? R
                : Extract<L, Falsy> | R
          : Op extends "||"
            ? [L] extends [Falsy]
              ? R
              : [Extract<L, Falsy>] extends [never]
                ? L
                : Exclude<L, Falsy> | R
            : never;

export type Eval<
  Node extends AstNode,
  Current,
  Args extends readonly unknown[] = readonly [Current],
  Ctx = Record<string, never>,
  Guard = never,
> = AstNode extends Node
  ? unknown
  : Node extends readonly ["lit", infer V]
    ? V
    : Node extends readonly ["cur"]
      ? Current
      : Node extends readonly ["arg", infer N extends number]
        ? N extends keyof Args
          ? Args[N]
          : undefined
        : Node extends readonly ["var", infer Name extends string]
          ? Name extends keyof Ctx
            ? Ctx[Name]
            : LambdaTypeError<`Unknown context binding '@${Name}'`>
          : Node extends readonly ["get", infer Base extends AstNode, infer K extends string]
            ? EvalGet<
                IsExactNode<Base, Extract<Guard, Base>> extends true
                  ? NonNullable<Eval<Base, Current, Args, Ctx, Guard>>
                  : Eval<Base, Current, Args, Ctx, Guard>,
                K
              >
            : Node extends readonly [
                  "idx",
                  infer Base extends AstNode,
                  infer IdxNode extends AstNode,
                ]
              ? EvalIdx<
                  IsExactNode<Base, Extract<Guard, Base>> extends true
                    ? NonNullable<Eval<Base, Current, Args, Ctx, Guard>>
                    : Eval<Base, Current, Args, Ctx, Guard>,
                  IdxNode,
                  Eval<IdxNode, Current, Args, Ctx, Guard>
                >
              : Node extends readonly [
                    "call",
                    infer Base extends AstNode,
                    infer Method extends string,
                    readonly AstNode[],
                  ]
                ? EvalCall<
                    IsExactNode<Base, Extract<Guard, Base>> extends true
                      ? NonNullable<Eval<Base, Current, Args, Ctx, Guard>>
                      : Eval<Base, Current, Args, Ctx, Guard>,
                    Method
                  >
                : Node extends readonly [
                      "builtin",
                      infer Name extends BuiltinName,
                      infer BArgs extends readonly AstNode[],
                    ]
                  ? EvalBuiltin<Name, BArgs, Current, Args, Ctx>
                  : Node extends readonly ["unary", infer Op, infer Sub extends AstNode]
                    ? Op extends "!"
                      ? boolean
                      : Eval<Sub, Current, Args, Ctx, Guard> extends number
                        ? number
                        : LambdaTypeError<`Unary '${string & Op}' requires a number operand`>
                    : Node extends readonly [
                          "bin",
                          infer Op extends BinOp,
                          infer L extends AstNode,
                          infer R extends AstNode,
                        ]
                      ? EvalBin<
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
                      : Node extends readonly [
                            "pipe",
                            infer L extends AstNode,
                            infer R extends AstNode,
                          ]
                        ? Eval<R, Eval<L, Current, Args, Ctx, Guard>, Args, Ctx>
                        : Node extends readonly [
                              "cond",
                              infer C extends AstNode,
                              infer T extends AstNode,
                              infer E extends AstNode,
                            ]
                          ? Eval<C, Current, Args, Ctx, Guard> extends infer CV
                            ? [CV] extends [Falsy]
                              ? Eval<E, Current, Args, Ctx, Guard | NullCheckTarget<C, "==">>
                              : [Extract<CV, Falsy>] extends [never]
                                ? Eval<T, Current, Args, Ctx, Guard | NullCheckTarget<C, "!=">>
                                : | Eval<T, Current, Args, Ctx, Guard | NullCheckTarget<C, "!=">>
                                  | Eval<E, Current, Args, Ctx, Guard | NullCheckTarget<C, "==">>
                            : never
                          : Node extends readonly ["arr", infer Items extends readonly ArrayItem[]]
                            ? EvalItems<Items, Current, Args, Ctx, Guard>
                            : Node extends readonly [
                                  "obj",
                                  infer Entries extends readonly ObjectEntry[],
                                ]
                              ? EvalEntries<Entries, Current, Args, Ctx, Guard>
                              : never;
