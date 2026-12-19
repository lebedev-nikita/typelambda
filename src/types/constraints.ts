import type { ArrayItem, AstNode, BinOp, BuiltinName, ObjectEntry } from "./ast";

type Slot = "cur" | 0 | 1 | 2 | 3;

type BuildTuple<
  N extends number,
  Acc extends readonly unknown[] = readonly [],
> = Acc["length"] extends N ? Acc : BuildTuple<N, readonly [...Acc, unknown]>;

type MaxNum<A extends number, B extends number> = A extends -1
  ? B
  : B extends -1
    ? A
    : BuildTuple<A> extends readonly [...BuildTuple<B>, ...unknown[]]
      ? A
      : B;

type MaxArgIndexList<Nodes extends readonly AstNode[]> = Nodes extends readonly [
  infer H extends AstNode,
  ...infer T extends readonly AstNode[],
]
  ? MaxNum<MaxArgIndex<H>, MaxArgIndexList<T>>
  : -1;

type ItemNode<X extends ArrayItem> = X extends readonly ["spread", infer E extends AstNode]
  ? E
  : X extends AstNode
    ? X
    : never;

type EntryNode<X extends ObjectEntry> = X extends readonly ["prop", string, infer V extends AstNode]
  ? V
  : X extends readonly ["spread", infer E extends AstNode]
    ? E
    : never;

type MaxArgIndexItems<Nodes extends readonly ArrayItem[]> = Nodes extends readonly [
  infer H extends ArrayItem,
  ...infer T extends readonly ArrayItem[],
]
  ? MaxNum<MaxArgIndex<ItemNode<H>>, MaxArgIndexItems<T>>
  : -1;

type MaxArgIndexEntries<Entries extends readonly ObjectEntry[]> = Entries extends readonly [
  infer H extends ObjectEntry,
  ...infer T extends readonly ObjectEntry[],
]
  ? MaxNum<MaxArgIndex<EntryNode<H>>, MaxArgIndexEntries<T>>
  : -1;

type UsesCurItems<Nodes extends readonly ArrayItem[]> = Nodes extends readonly [
  infer H extends ArrayItem,
  ...infer T extends readonly ArrayItem[],
]
  ? UsesCur<ItemNode<H>> extends true
    ? true
    : UsesCurItems<T>
  : false;

type UsesCurEntries<Entries extends readonly ObjectEntry[]> = Entries extends readonly [
  infer H extends ObjectEntry,
  ...infer T extends readonly ObjectEntry[],
]
  ? UsesCur<EntryNode<H>> extends true
    ? true
    : UsesCurEntries<T>
  : false;

type HasVarsItems<Nodes extends readonly ArrayItem[]> = Nodes extends readonly [
  infer H extends ArrayItem,
  ...infer T extends readonly ArrayItem[],
]
  ? HasVars<ItemNode<H>> extends true
    ? true
    : HasVarsItems<T>
  : false;

type HasVarsEntries<Entries extends readonly ObjectEntry[]> = Entries extends readonly [
  infer H extends ObjectEntry,
  ...infer T extends readonly ObjectEntry[],
]
  ? HasVars<EntryNode<H>> extends true
    ? true
    : HasVarsEntries<T>
  : false;

type ConstrainList<
  Nodes extends readonly AstNode[],
  SlotId extends Slot,
  Ctx,
  Guard,
> = Nodes extends readonly [infer H extends AstNode, ...infer T extends readonly AstNode[]]
  ? ConstrainForSlot<H, SlotId, unknown, Ctx, Guard> & ConstrainList<T, SlotId, Ctx, Guard>
  : unknown;

type ConstrainItems<
  Nodes extends readonly ArrayItem[],
  SlotId extends Slot,
  Ctx,
  Guard,
> = Nodes extends readonly [infer H extends ArrayItem, ...infer T extends readonly ArrayItem[]]
  ? ConstrainForSlot<ItemNode<H>, SlotId, unknown, Ctx, Guard> &
      ConstrainItems<T, SlotId, Ctx, Guard>
  : unknown;

type ConstrainEntries<
  Entries extends readonly ObjectEntry[],
  SlotId extends Slot,
  Ctx,
  Guard,
> = Entries extends readonly [
  infer H extends ObjectEntry,
  ...infer T extends readonly ObjectEntry[],
]
  ? ConstrainForSlot<EntryNode<H>, SlotId, unknown, Ctx, Guard> &
      ConstrainEntries<T, SlotId, Ctx, Guard>
  : unknown;

type RequiredCtxList<Nodes extends readonly AstNode[]> = Nodes extends readonly [
  infer H extends AstNode,
  ...infer T extends readonly AstNode[],
]
  ? RequiredCtx<H, unknown> & RequiredCtxList<T>
  : unknown;

type RequiredCtxItems<Nodes extends readonly ArrayItem[]> = Nodes extends readonly [
  infer H extends ArrayItem,
  ...infer T extends readonly ArrayItem[],
]
  ? RequiredCtx<ItemNode<H>, unknown> & RequiredCtxItems<T>
  : unknown;

type RequiredCtxEntries<Entries extends readonly ObjectEntry[]> = Entries extends readonly [
  infer H extends ObjectEntry,
  ...infer T extends readonly ObjectEntry[],
]
  ? RequiredCtx<EntryNode<H>, unknown> & RequiredCtxEntries<T>
  : unknown;

type StaticCallArgs<CallArgs extends readonly AstNode[], Ctx> = CallArgs extends readonly [
  infer H extends AstNode,
  ...infer T extends readonly AstNode[],
]
  ? [
      StaticType<H, Ctx> extends infer S ? (unknown extends S ? never : S) : never,
      ...StaticCallArgs<T, Ctx>,
    ]
  : [];

type MaxArgIndex<Node extends AstNode> = AstNode extends Node
  ? -1
  : Node extends readonly ["arg", infer N extends number]
    ? N
    : Node extends readonly ["get", infer Base extends AstNode, string]
      ? MaxArgIndex<Base>
      : Node extends readonly ["idx", infer Base extends AstNode, infer Idx extends AstNode]
        ? MaxNum<MaxArgIndex<Base>, MaxArgIndex<Idx>>
        : Node extends readonly [
              "call",
              infer Base extends AstNode,
              string,
              infer CallArgs extends readonly AstNode[],
            ]
          ? MaxNum<MaxArgIndex<Base>, MaxArgIndexList<CallArgs>>
          : Node extends readonly ["builtin", BuiltinName, infer BArgs extends readonly AstNode[]]
            ? MaxArgIndexList<BArgs>
            : Node extends readonly ["unary", string, infer Sub extends AstNode]
              ? MaxArgIndex<Sub>
              : Node extends readonly [
                    "bin",
                    BinOp,
                    infer L extends AstNode,
                    infer R extends AstNode,
                  ]
                ? MaxNum<MaxArgIndex<L>, MaxArgIndex<R>>
                : Node extends readonly ["pipe", infer L extends AstNode, infer R extends AstNode]
                  ? MaxNum<MaxArgIndex<L>, MaxArgIndex<R>>
                  : Node extends readonly [
                        "cond",
                        infer C extends AstNode,
                        infer T extends AstNode,
                        infer E extends AstNode,
                      ]
                    ? MaxNum<MaxArgIndex<C>, MaxNum<MaxArgIndex<T>, MaxArgIndex<E>>>
                    : Node extends readonly ["arr", infer Items extends readonly ArrayItem[]]
                      ? MaxArgIndexItems<Items>
                      : Node extends readonly ["obj", infer Entries extends readonly ObjectEntry[]]
                        ? MaxArgIndexEntries<Entries>
                        : -1;

export type UsesCur<Node extends AstNode> = AstNode extends Node
  ? boolean
  : Node extends readonly ["cur"]
    ? true
    : Node extends readonly ["get", infer Base extends AstNode, string]
      ? UsesCur<Base>
      : Node extends readonly ["idx", infer Base extends AstNode, infer Idx extends AstNode]
        ? UsesCur<Base> extends true
          ? true
          : UsesCur<Idx>
        : Node extends readonly [
              "call",
              infer Base extends AstNode,
              string,
              infer CallArgs extends readonly AstNode[],
            ]
          ? UsesCur<Base> extends true
            ? true
            : UsesCurItems<CallArgs>
          : Node extends readonly ["builtin", BuiltinName, readonly AstNode[]]
            ? true
            : Node extends readonly ["unary", string, infer Sub extends AstNode]
              ? UsesCur<Sub>
              : Node extends readonly [
                    "bin",
                    BinOp,
                    infer L extends AstNode,
                    infer R extends AstNode,
                  ]
                ? UsesCur<L> extends true
                  ? true
                  : UsesCur<R>
                : Node extends readonly ["pipe", infer L extends AstNode, AstNode]
                  ? UsesCur<L>
                  : Node extends readonly [
                        "cond",
                        infer C extends AstNode,
                        infer T extends AstNode,
                        infer E extends AstNode,
                      ]
                    ? UsesCur<C> extends true
                      ? true
                      : UsesCur<T> extends true
                        ? true
                        : UsesCur<E>
                    : Node extends readonly ["arr", infer Items extends readonly ArrayItem[]]
                      ? UsesCurItems<Items>
                      : Node extends readonly ["obj", infer Entries extends readonly ObjectEntry[]]
                        ? UsesCurEntries<Entries>
                        : false;

export type Arity<Node extends AstNode> = AstNode extends Node
  ? number
  : MaxArgIndex<Node> extends infer M extends number
    ? M extends -1
      ? UsesCur<Node> extends true
        ? 1
        : 0
      : [...BuildTuple<M>, unknown]["length"]
    : 0;

type WidenPrimitive<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends boolean
      ? boolean
      : unknown;

type StaticType<Node extends AstNode, Ctx> = AstNode extends Node
  ? unknown
  : Node extends readonly ["lit", infer V]
    ? V
    : Node extends readonly ["var", infer Name extends string]
      ? Name extends keyof Ctx
        ? Ctx[Name]
        : unknown
      : Node extends readonly ["get", infer Base extends AstNode, infer K extends string]
        ? StaticType<Base, Ctx> extends infer T
          ? unknown extends T
            ? unknown
            : K extends keyof T
              ? T[K]
              : unknown
          : unknown
        : Node extends readonly ["unary", "-", AstNode]
          ? number
          : Node extends readonly ["unary", "+", AstNode]
            ? number
            : Node extends readonly ["unary", "!", AstNode]
              ? boolean
              : Node extends readonly ["bin", "-" | "*" | "/" | "%", AstNode, AstNode]
                ? number
                : Node extends readonly [
                      "bin",
                      "==" | "!=" | "in" | "<" | "<=" | ">" | ">=",
                      AstNode,
                      AstNode,
                    ]
                  ? boolean
                  : Node extends readonly [
                        "bin",
                        "+",
                        infer L extends AstNode,
                        infer R extends AstNode,
                      ]
                    ? StaticType<L, Ctx> extends string
                      ? string
                      : StaticType<R, Ctx> extends string
                        ? string
                        : StaticType<L, Ctx> extends number
                          ? number
                          : StaticType<R, Ctx> extends number
                            ? number
                            : unknown
                    : unknown;

type EqExpect<Other extends AstNode, Ctx> =
  StaticType<Other, Ctx> extends infer T
    ? [T] extends [null | undefined]
      ? unknown
      : unknown extends T
        ? unknown
        : WidenPrimitive<T>
    : unknown;

type AddExpect<Other extends AstNode, Ctx> =
  StaticType<Other, Ctx> extends infer T
    ? unknown extends T
      ? number | string
      : [T] extends [string]
        ? string
        : [T] extends [number]
          ? number
          : number | string
    : number | string;

type RelExpect<Other extends AstNode, Ctx> = AddExpect<Other, Ctx>;

type NullCheckTarget<Node extends AstNode, Op extends "!=" | "=="> = Node extends readonly [
  "bin",
  Op,
  infer L extends AstNode,
  readonly ["lit", null | undefined],
]
  ? L
  : Node extends readonly ["bin", Op, readonly ["lit", null | undefined], infer R extends AstNode]
    ? R
    : never;

type IsExactNode<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

type ConstrainBin<
  Op extends BinOp,
  L extends AstNode,
  R extends AstNode,
  SlotId extends Slot,
  Expect,
  Ctx,
  Guard,
> = Op extends "-" | "*" | "/" | "%"
  ? ConstrainForSlot<L, SlotId, number, Ctx, Guard> &
      ConstrainForSlot<R, SlotId, number, Ctx, Guard>
  : Op extends "+"
    ? ConstrainForSlot<L, SlotId, AddExpect<R, Ctx>, Ctx, Guard> &
        ConstrainForSlot<R, SlotId, AddExpect<L, Ctx>, Ctx, Guard>
    : Op extends "<" | "<=" | ">" | ">="
      ? ConstrainForSlot<L, SlotId, RelExpect<R, Ctx>, Ctx, Guard> &
          ConstrainForSlot<R, SlotId, RelExpect<L, Ctx>, Ctx, Guard>
      : Op extends "==" | "!="
        ? ConstrainForSlot<L, SlotId, EqExpect<R, Ctx>, Ctx, Guard> &
            ConstrainForSlot<R, SlotId, EqExpect<L, Ctx>, Ctx, Guard>
        : Op extends "??"
          ? ConstrainForSlot<L, SlotId, unknown, Ctx, Guard> &
              ConstrainForSlot<R, SlotId, Expect, Ctx, Guard>
          : Op extends "&&"
            ? ConstrainForSlot<L, SlotId, unknown, Ctx, Guard> &
                ConstrainForSlot<R, SlotId, unknown, Ctx, Guard | NullCheckTarget<L, "!=">>
            : Op extends "||"
              ? ConstrainForSlot<L, SlotId, unknown, Ctx, Guard> &
                  ConstrainForSlot<R, SlotId, unknown, Ctx, Guard | NullCheckTarget<L, "==">>
              : ConstrainForSlot<L, SlotId, unknown, Ctx, Guard> &
                  ConstrainForSlot<R, SlotId, unknown, Ctx, Guard>;

type ConstrainForSlot<
  Node extends AstNode,
  SlotId extends Slot,
  Expect,
  Ctx,
  Guard = never,
> = AstNode extends Node
  ? unknown
  : Node extends readonly ["cur"]
    ? SlotId extends "cur"
      ? Expect
      : unknown
    : Node extends readonly ["arg", infer N extends number]
      ? SlotId extends N
        ? Expect
        : unknown
      : Node extends readonly ["get", infer Base extends AstNode, infer K extends string]
        ? ConstrainForSlot<
            Base,
            SlotId,
            IsExactNode<Base, Extract<Guard, Base>> extends true
              ? { readonly [P in K]: Expect } | null | undefined
              : unknown extends Expect
                ? { readonly [P in K]: Expect }
                : undefined extends Expect
                  ? { readonly [P in K]?: Expect }
                  : { readonly [P in K]: Expect },
            Ctx,
            Guard
          >
        : Node extends readonly ["idx", infer Base extends AstNode, infer Idx extends AstNode]
          ? ConstrainForSlot<
              Base,
              SlotId,
              Idx extends readonly ["lit", infer K extends string]
                ? { readonly [P in K]: Expect }
                : readonly unknown[] | string | Record<PropertyKey, unknown>,
              Ctx,
              Guard
            > &
              ConstrainForSlot<Idx, SlotId, unknown, Ctx, Guard>
          : Node extends readonly [
                "call",
                infer Base extends AstNode,
                infer Method extends string,
                infer CallArgs extends readonly AstNode[],
              ]
            ? ConstrainForSlot<
                Base,
                SlotId,
                {
                  readonly [P in Method]: (...args: StaticCallArgs<CallArgs, Ctx>) => unknown;
                },
                Ctx,
                Guard
              > &
                ConstrainList<CallArgs, SlotId, Ctx, Guard>
            : Node extends readonly [
                  "builtin",
                  infer Name extends BuiltinName,
                  infer BArgs extends readonly AstNode[],
                ]
              ? BArgs extends readonly [infer Sub extends AstNode, ...(readonly AstNode[])]
                ? SlotId extends "cur"
                  ? Name extends "map"
                    ? readonly ConstrainForSlot<
                        Sub,
                        "cur",
                        Expect extends readonly (infer E)[] ? E : unknown,
                        Ctx
                      >[]
                    : Name extends "filter" | "unique"
                      ? readonly (ConstrainForSlot<Sub, "cur", unknown, Ctx> &
                          (Expect extends readonly (infer E)[] ? E : unknown))[]
                      : Name extends "sum" | "avg"
                        ? readonly ConstrainForSlot<Sub, "cur", number, Ctx>[]
                        : Name extends "min" | "max"
                          ? readonly ConstrainForSlot<Sub, "cur", number | string, Ctx>[]
                          : Name extends "groupBy"
                            ? readonly ConstrainForSlot<Sub, "cur", string | number, Ctx>[]
                            : Name extends "sortBy"
                              ? readonly (ConstrainForSlot<
                                  Sub,
                                  "cur",
                                  number | string | boolean | null | undefined,
                                  Ctx
                                > &
                                  (Expect extends readonly (infer E)[] ? E : unknown))[]
                              : readonly ConstrainForSlot<Sub, "cur", unknown, Ctx>[]
                  : ConstrainForSlot<Sub, SlotId, unknown, Ctx, Guard>
                : SlotId extends "cur"
                  ? Name extends "reverse" | "unique"
                    ? readonly (Expect extends readonly (infer E)[] ? E : unknown)[]
                    : Name extends "sum" | "avg"
                      ? readonly number[]
                      : Name extends "min" | "max"
                        ? readonly (number | string)[]
                        : Name extends "len"
                          ? string | readonly unknown[] | Record<string, unknown>
                          : Name extends "keys" | "values" | "entries"
                            ? Record<string, unknown>
                            : readonly unknown[]
                  : unknown
              : Node extends readonly ["unary", infer Op, infer Sub extends AstNode]
                ? Op extends "-" | "+"
                  ? ConstrainForSlot<Sub, SlotId, number, Ctx, Guard>
                  : ConstrainForSlot<Sub, SlotId, unknown, Ctx, Guard>
                : Node extends readonly [
                      "bin",
                      infer Op extends BinOp,
                      infer L extends AstNode,
                      infer R extends AstNode,
                    ]
                  ? ConstrainBin<Op, L, R, SlotId, Expect, Ctx, Guard>
                  : Node extends readonly ["pipe", infer L extends AstNode, infer R extends AstNode]
                    ? ConstrainForSlot<R, "cur", Expect, Ctx> extends infer NeedCur
                      ? SlotId extends "cur"
                        ? ConstrainForSlot<L, "cur", NeedCur, Ctx, Guard>
                        : ConstrainForSlot<L, SlotId, NeedCur, Ctx, Guard> &
                            ConstrainForSlot<R, SlotId, Expect, Ctx, Guard>
                      : unknown
                    : Node extends readonly [
                          "cond",
                          infer C extends AstNode,
                          infer T extends AstNode,
                          infer E extends AstNode,
                        ]
                      ? ConstrainForSlot<C, SlotId, unknown, Ctx, Guard> &
                          ConstrainForSlot<
                            T,
                            SlotId,
                            Expect,
                            Ctx,
                            Guard | NullCheckTarget<C, "!=">
                          > &
                          ConstrainForSlot<E, SlotId, Expect, Ctx, Guard | NullCheckTarget<C, "==">>
                      : Node extends readonly ["arr", infer Items extends readonly ArrayItem[]]
                        ? ConstrainItems<Items, SlotId, Ctx, Guard>
                        : Node extends readonly [
                              "obj",
                              infer Entries extends readonly ObjectEntry[],
                            ]
                          ? ConstrainEntries<Entries, SlotId, Ctx, Guard>
                          : unknown;

type Arg0Req<Node extends AstNode, Ctx> = ConstrainForSlot<Node, "cur", unknown, Ctx> &
  ConstrainForSlot<Node, 0, unknown, Ctx>;

type BuildRequiredArgs<Node extends AstNode, A extends number, Ctx> = A extends 0
  ? readonly []
  : A extends 1
    ? readonly [Arg0Req<Node, Ctx>]
    : A extends 2
      ? readonly [Arg0Req<Node, Ctx>, ConstrainForSlot<Node, 1, unknown, Ctx>]
      : A extends 3
        ? readonly [
            Arg0Req<Node, Ctx>,
            ConstrainForSlot<Node, 1, unknown, Ctx>,
            ConstrainForSlot<Node, 2, unknown, Ctx>,
          ]
        : A extends 4
          ? readonly [
              Arg0Req<Node, Ctx>,
              ConstrainForSlot<Node, 1, unknown, Ctx>,
              ConstrainForSlot<Node, 2, unknown, Ctx>,
              ConstrainForSlot<Node, 3, unknown, Ctx>,
            ]
          : readonly unknown[];

export type RequiredArgs<Node extends AstNode, Ctx = Record<string, never>> = AstNode extends Node
  ? readonly unknown[]
  : BuildRequiredArgs<Node, Arity<Node>, Ctx>;

export type HasVars<Node extends AstNode> = AstNode extends Node
  ? boolean
  : Node extends readonly ["var", string]
    ? true
    : Node extends readonly ["get", infer Base extends AstNode, string]
      ? HasVars<Base>
      : Node extends readonly ["idx", infer Base extends AstNode, infer Idx extends AstNode]
        ? HasVars<Base> extends true
          ? true
          : HasVars<Idx>
        : Node extends readonly [
              "call",
              infer Base extends AstNode,
              string,
              infer CallArgs extends readonly AstNode[],
            ]
          ? HasVars<Base> extends true
            ? true
            : HasVarsItems<CallArgs>
          : Node extends readonly ["builtin", BuiltinName, infer BArgs extends readonly AstNode[]]
            ? HasVarsItems<BArgs>
            : Node extends readonly ["unary", string, infer Sub extends AstNode]
              ? HasVars<Sub>
              : Node extends readonly [
                    "bin",
                    BinOp,
                    infer L extends AstNode,
                    infer R extends AstNode,
                  ]
                ? HasVars<L> extends true
                  ? true
                  : HasVars<R>
                : Node extends readonly ["pipe", infer L extends AstNode, infer R extends AstNode]
                  ? HasVars<L> extends true
                    ? true
                    : HasVars<R>
                  : Node extends readonly [
                        "cond",
                        infer C extends AstNode,
                        infer T extends AstNode,
                        infer E extends AstNode,
                      ]
                    ? HasVars<C> extends true
                      ? true
                      : HasVars<T> extends true
                        ? true
                        : HasVars<E>
                    : Node extends readonly ["arr", infer Items extends readonly ArrayItem[]]
                      ? HasVarsItems<Items>
                      : Node extends readonly ["obj", infer Entries extends readonly ObjectEntry[]]
                        ? HasVarsEntries<Entries>
                        : false;

export type RequiredCtx<Node extends AstNode, Expect = unknown> = AstNode extends Node
  ? Record<string, unknown>
  : Node extends readonly ["var", infer Name extends string]
    ? { readonly [P in Name]: Expect }
    : Node extends readonly ["get", infer Base extends AstNode, infer K extends string]
      ? RequiredCtx<Base, { readonly [P in K]: Expect }>
      : Node extends readonly ["idx", infer Base extends AstNode, infer Idx extends AstNode]
        ? RequiredCtx<Base, unknown> & RequiredCtx<Idx, unknown>
        : Node extends readonly [
              "call",
              infer Base extends AstNode,
              string,
              infer CallArgs extends readonly AstNode[],
            ]
          ? RequiredCtx<Base, unknown> & RequiredCtxList<CallArgs>
          : Node extends readonly ["builtin", BuiltinName, infer BArgs extends readonly AstNode[]]
            ? RequiredCtxList<BArgs>
            : Node extends readonly ["unary", string, infer Sub extends AstNode]
              ? RequiredCtx<Sub, unknown>
              : Node extends readonly [
                    "bin",
                    BinOp,
                    infer L extends AstNode,
                    infer R extends AstNode,
                  ]
                ? RequiredCtx<L, unknown> & RequiredCtx<R, unknown>
                : Node extends readonly ["pipe", infer L extends AstNode, infer R extends AstNode]
                  ? RequiredCtx<L, unknown> & RequiredCtx<R, unknown>
                  : Node extends readonly [
                        "cond",
                        infer C extends AstNode,
                        infer T extends AstNode,
                        infer E extends AstNode,
                      ]
                    ? RequiredCtx<C, unknown> & RequiredCtx<T, unknown> & RequiredCtx<E, unknown>
                    : Node extends readonly ["arr", infer Items extends readonly ArrayItem[]]
                      ? RequiredCtxItems<Items>
                      : Node extends readonly ["obj", infer Entries extends readonly ObjectEntry[]]
                        ? RequiredCtxEntries<Entries>
                        : unknown;
