import type {
  ArrayItem,
  AstNode,
  BUILTIN_ARITY,
  BinOp,
  BuiltinName,
  ForbiddenProp,
  MutatingMethod,
  ObjectEntry,
  ParseError,
  UnaryOp,
} from "./ast";
import type { Token, Tokenize } from "./tokens";

type KeywordValue<K extends "true" | "false" | "null" | "undefined"> = K extends "true"
  ? true
  : K extends "false"
    ? false
    : K extends "null"
      ? null
      : undefined;

type ParseOk<Node extends AstNode, Rest extends readonly Token[]> = readonly [Node, Rest];

type SafePropNode<Base extends AstNode, Name extends string> = Name extends ForbiddenProp
  ? ParseError<`[Lambda Security Error]: Access to forbidden property '${Name}' is blocked`>
  : readonly ["get", Base, Name];

type SafeMethodNode<
  Base extends AstNode,
  Name extends string,
  CallArgs extends readonly AstNode[],
> = Name extends ForbiddenProp
  ? ParseError<`[Lambda Security Error]: Access to forbidden property '${Name}' is blocked`>
  : Name extends MutatingMethod
    ? ParseError<`[Lambda Security Error]: Mutating method '.${Name}()' is blocked`>
    : readonly ["call", Base, Name, CallArgs];

type ParseOkIfSafe<Node, Rest extends readonly Token[]> =
  Node extends ParseError<string> ? Node : Node extends AstNode ? ParseOk<Node, Rest> : never;

type BindCallArg<Base extends AstNode, Name extends string, Acc extends readonly AstNode[], Res> =
  Res extends ParseOk<infer Arg extends AstNode, infer Rest extends readonly Token[]>
    ? Rest extends readonly [readonly ["op", ","], ...infer AfterComma extends readonly Token[]]
      ? ParseCallArgs<Base, Name, AfterComma, readonly [...Acc, Arg]>
      : Rest extends readonly [readonly ["op", ")"], ...infer AfterClose extends readonly Token[]]
        ? FinishCall<Base, Name, readonly [...Acc, Arg], AfterClose>
        : ParseError<"[Lambda Syntax Error]: Expected ',' or ')' in argument list">
    : Res;

type FinishCall<
  Base extends AstNode,
  Name extends string,
  CallArgs extends readonly AstNode[],
  Rest extends readonly Token[],
> =
  SafeMethodNode<Base, Name, CallArgs> extends infer Node
    ? Node extends AstNode
      ? ParsePostfixLoop<Node, Rest>
      : Node
    : never;

type ParseCallArgs<
  Base extends AstNode,
  Name extends string,
  Toks extends readonly Token[],
  Acc extends readonly AstNode[],
> = Toks extends readonly [readonly ["op", ")"], ...infer After extends readonly Token[]]
  ? FinishCall<Base, Name, Acc, After>
  : BindCallArg<Base, Name, Acc, ParsePipe<Toks>>;

type ContinuePostfix<Node, Rest extends readonly Token[]> = Node extends AstNode
  ? ParsePostfixLoop<Node, Rest>
  : Node;

type ValidBuiltinArity<
  Name extends BuiltinName,
  Len extends number,
> = (typeof BUILTIN_ARITY)[Name] extends readonly [
  infer Min extends number,
  infer Max extends number,
]
  ? Len extends Min | Max
    ? true
    : false
  : false;

type FinishBuiltin<
  Name extends string,
  CallArgs extends readonly AstNode[],
  Rest extends readonly Token[],
> = Name extends BuiltinName
  ? ValidBuiltinArity<Name, CallArgs["length"]> extends true
    ? Name extends "sortBy"
      ? CallArgs extends readonly [AstNode, infer Dir]
        ? Dir extends readonly ["lit", "asc" | "desc"]
          ? ParseOk<readonly ["builtin", Name, CallArgs], Rest>
          : ParseError<"[Lambda Syntax Error]: Builtin 'sortBy()' direction must be 'asc' or 'desc'">
        : ParseOk<readonly ["builtin", Name, CallArgs], Rest>
      : ParseOk<readonly ["builtin", Name, CallArgs], Rest>
    : ParseError<`[Lambda Syntax Error]: Wrong number of arguments for builtin '${Name}()'`>
  : ParseError<`[Lambda Syntax Error]: Unknown builtin function '${Name}()'`>;

type BindBuiltinArg<Name extends string, Acc extends readonly AstNode[], Res> =
  Res extends ParseOk<infer Arg extends AstNode, infer Rest extends readonly Token[]>
    ? Rest extends readonly [readonly ["op", ","], ...infer AfterComma extends readonly Token[]]
      ? ParseBuiltinArgs<Name, AfterComma, readonly [...Acc, Arg]>
      : Rest extends readonly [readonly ["op", ")"], ...infer AfterClose extends readonly Token[]]
        ? FinishBuiltin<Name, readonly [...Acc, Arg], AfterClose>
        : ParseError<"[Lambda Syntax Error]: Expected ',' or ')' in builtin call">
    : Res;

type ParseBuiltinArgs<
  Name extends string,
  Toks extends readonly Token[],
  Acc extends readonly AstNode[],
> = Toks extends readonly [readonly ["op", ")"], ...infer After extends readonly Token[]]
  ? FinishBuiltin<Name, Acc, After>
  : BindBuiltinArg<Name, Acc, ParsePipe<Toks>>;

type ParsePrimary<Toks extends readonly Token[]> = Toks extends readonly [
  infer Head extends Token,
  ...infer Rest extends readonly Token[],
]
  ? Head extends readonly ["num", infer N extends number]
    ? ParseOk<readonly ["lit", N], Rest>
    : Head extends readonly ["str", infer S extends string]
      ? ParseOk<readonly ["lit", S], Rest>
      : Head extends readonly ["kw", infer K extends "true" | "false" | "null" | "undefined"]
        ? ParseOk<readonly ["lit", KeywordValue<K>], Rest>
        : Head extends readonly ["id", infer Name extends string]
          ? Rest extends readonly [readonly ["op", "("], ...infer ArgToks extends readonly Token[]]
            ? ParseBuiltinArgs<Name, ArgToks, readonly []>
            : Name extends BuiltinName
              ? ValidBuiltinArity<Name, 0> extends true
                ? ParseOk<readonly ["builtin", Name, readonly []], Rest>
                : ParseError<`[Lambda Syntax Error]: Builtin '${Name}()' expects 1 argument, got 0`>
              : ParseError<`[Lambda Syntax Error]: Unexpected identifier '${Name}'; use '.${Name}' to access a property on the current value`>
          : Head extends readonly ["arg", infer Idx extends number]
            ? ParseOk<readonly ["arg", Idx], Rest>
            : Head extends readonly ["var", infer Name extends string]
              ? ParseOk<readonly ["var", Name], Rest>
              : Head extends readonly ["dot", boolean]
                ? Rest extends readonly [
                    readonly ["id" | "kw", infer Name extends string],
                    ...infer After extends readonly Token[],
                  ]
                  ? After extends readonly [
                      readonly ["op", "("],
                      ...infer ArgToks extends readonly Token[],
                    ]
                    ? ParseCallArgs<readonly ["cur"], Name, ArgToks, readonly []>
                    : ParseOkIfSafe<SafePropNode<readonly ["cur"], Name>, After>
                  : ParseOk<readonly ["cur"], Rest>
                : Head extends readonly ["op", "("]
                  ? FinishGroup<ParsePipe<Rest>>
                  : Head extends readonly ["op", "["]
                    ? ParseArrayItems<Rest, readonly []>
                    : Head extends readonly ["op", "{"]
                      ? ParseObjectEntries<Rest, readonly []>
                      : ParseError<"[Lambda Syntax Error]: Unexpected token">
  : ParseError<"[Lambda Syntax Error]: Unexpected end of expression">;

type BindArrayItem<Acc extends readonly ArrayItem[], Res> =
  Res extends ParseOk<infer Item extends AstNode, infer Rest extends readonly Token[]>
    ? Rest extends readonly [readonly ["op", ","], ...infer AfterComma extends readonly Token[]]
      ? ParseArrayItems<AfterComma, readonly [...Acc, Item]>
      : Rest extends readonly [readonly ["op", "]"], ...infer AfterClose extends readonly Token[]]
        ? ParseOk<readonly ["arr", readonly [...Acc, Item]], AfterClose>
        : ParseError<"[Lambda Syntax Error]: Expected ',' or ']' in array literal">
    : Res;

type BindArraySpread<Acc extends readonly ArrayItem[], Res> =
  Res extends ParseOk<infer Expr extends AstNode, infer Rest extends readonly Token[]>
    ? Rest extends readonly [readonly ["op", ","], ...infer AfterComma extends readonly Token[]]
      ? ParseArrayItems<AfterComma, readonly [...Acc, readonly ["spread", Expr]]>
      : Rest extends readonly [readonly ["op", "]"], ...infer AfterClose extends readonly Token[]]
        ? ParseOk<readonly ["arr", readonly [...Acc, readonly ["spread", Expr]]], AfterClose>
        : ParseError<"[Lambda Syntax Error]: Expected ',' or ']' in array literal">
    : Res;

type ParseArrayItems<
  Toks extends readonly Token[],
  Acc extends readonly ArrayItem[],
> = Toks extends readonly [readonly ["op", "]"], ...infer After extends readonly Token[]]
  ? ParseOk<readonly ["arr", Acc], After>
  : Toks extends readonly [readonly ["op", "..."], ...infer AfterDots extends readonly Token[]]
    ? AfterDots extends readonly [readonly ["op", "," | "]"], ...(readonly Token[])]
      ? BindArraySpread<Acc, ParseOk<readonly ["cur"], AfterDots>>
      : BindArraySpread<Acc, ParsePipe<AfterDots>>
    : BindArrayItem<Acc, ParsePipe<Toks>>;

type BindObjectValue<Key extends string, Acc extends readonly ObjectEntry[], Res> =
  Res extends ParseOk<infer Val extends AstNode, infer Rest extends readonly Token[]>
    ? Rest extends readonly [readonly ["op", ","], ...infer AfterComma extends readonly Token[]]
      ? ParseObjectEntries<AfterComma, readonly [...Acc, readonly ["prop", Key, Val]]>
      : Rest extends readonly [readonly ["op", "}"], ...infer AfterClose extends readonly Token[]]
        ? ParseOk<readonly ["obj", readonly [...Acc, readonly ["prop", Key, Val]]], AfterClose>
        : ParseError<"[Lambda Syntax Error]: Expected ',' or '}' in object literal">
    : Res;

type BindObjectSpread<Acc extends readonly ObjectEntry[], Res> =
  Res extends ParseOk<infer Expr extends AstNode, infer Rest extends readonly Token[]>
    ? Rest extends readonly [readonly ["op", ","], ...infer AfterComma extends readonly Token[]]
      ? ParseObjectEntries<AfterComma, readonly [...Acc, readonly ["spread", Expr]]>
      : Rest extends readonly [readonly ["op", "}"], ...infer AfterClose extends readonly Token[]]
        ? ParseOk<readonly ["obj", readonly [...Acc, readonly ["spread", Expr]]], AfterClose>
        : ParseError<"[Lambda Syntax Error]: Expected ',' or '}' in object literal">
    : Res;

type BindObjectShorthand<
  Key extends string,
  Acc extends readonly ObjectEntry[],
  Node,
  Rest extends readonly Token[],
> = Node extends AstNode ? BindObjectValue<Key, Acc, ParseOk<Node, Rest>> : Node;

type ParseObjectEntries<
  Toks extends readonly Token[],
  Acc extends readonly ObjectEntry[],
> = Toks extends readonly [readonly ["op", "}"], ...infer After extends readonly Token[]]
  ? ParseOk<readonly ["obj", Acc], After>
  : Toks extends readonly [readonly ["op", "..."], ...infer AfterDots extends readonly Token[]]
    ? AfterDots extends readonly [readonly ["op", "," | "}"], ...(readonly Token[])]
      ? BindObjectSpread<Acc, ParseOk<readonly ["cur"], AfterDots>>
      : BindObjectSpread<Acc, ParsePipe<AfterDots>>
    : Toks extends readonly [infer Head extends Token, ...infer Rest extends readonly Token[]]
      ? Head extends readonly ["id", infer Key extends string]
        ? Rest extends readonly [readonly ["op", ":"], ...infer AfterColon extends readonly Token[]]
          ? BindObjectValue<Key, Acc, ParsePipe<AfterColon>>
          : BindObjectShorthand<Key, Acc, SafePropNode<readonly ["cur"], Key>, Rest>
        : Head extends readonly ["str" | "kw", infer Key extends string]
          ? Rest extends readonly [
              readonly ["op", ":"],
              ...infer AfterColon extends readonly Token[],
            ]
            ? BindObjectValue<Key, Acc, ParsePipe<AfterColon>>
            : ParseError<"[Lambda Syntax Error]: Expected ':' after property key in object literal">
          : ParseError<"[Lambda Syntax Error]: Expected property key in object literal">
      : ParseError<"[Lambda Syntax Error]: Unexpected end of object literal">;

type FinishGroup<Res> =
  Res extends ParseOk<infer Inner extends AstNode, infer Rest extends readonly Token[]>
    ? Rest extends readonly [readonly ["op", ")"], ...infer After extends readonly Token[]]
      ? ParseOk<Inner, After>
      : ParseError<"[Lambda Syntax Error]: Expected closing ')'">
    : Res;

type FinishIndex<Node extends AstNode, Res> =
  Res extends ParseOk<infer Idx extends AstNode, infer Rest extends readonly Token[]>
    ? Rest extends readonly [readonly ["op", "]"], ...infer After extends readonly Token[]]
      ? Idx extends readonly ["lit", infer K extends ForbiddenProp]
        ? ParseError<`[Lambda Security Error]: Access to forbidden property '${K}' is blocked`>
        : ParsePostfixLoop<readonly ["idx", Node, Idx], After>
      : ParseError<"[Lambda Syntax Error]: Expected closing ']'">
    : Res;

type ParsePostfixLoop<Node extends AstNode, Toks extends readonly Token[]> = Toks extends readonly [
  infer Head extends Token,
  ...infer Rest extends readonly Token[],
]
  ? Head extends readonly ["dot", infer Spaced extends boolean]
    ? Spaced extends true
      ? ParseError<"[Lambda Syntax Error]: Unexpected whitespace before postfix '.'">
      : Rest extends readonly [
            readonly ["id" | "kw", infer Name extends string],
            ...infer After extends readonly Token[],
          ]
        ? After extends readonly [readonly ["op", "("], ...infer ArgToks extends readonly Token[]]
          ? ParseCallArgs<Node, Name, ArgToks, readonly []>
          : ContinuePostfix<SafePropNode<Node, Name>, After>
        : ParseError<"[Lambda Syntax Error]: Expected property name after '.'">
    : Head extends readonly ["op", "["]
      ? FinishIndex<Node, ParsePipe<Rest>>
      : ParseOk<Node, Toks>
  : ParseOk<Node, Toks>;

type BindPostfix<Res> =
  Res extends ParseOk<infer Node extends AstNode, infer Rest extends readonly Token[]>
    ? ParsePostfixLoop<Node, Rest>
    : Res;

type ParsePostfix<Toks extends readonly Token[]> = BindPostfix<ParsePrimary<Toks>>;

type BindUnary<Op extends UnaryOp, Res> =
  Res extends ParseOk<infer Sub extends AstNode, infer Rest extends readonly Token[]>
    ? ParseOk<readonly ["unary", Op, Sub], Rest>
    : Res;

type ParseUnary<Toks extends readonly Token[]> = Toks extends readonly [
  readonly ["op", infer Op extends UnaryOp],
  ...infer Rest extends readonly Token[],
]
  ? BindUnary<Op, ParseUnary<Rest>>
  : ParsePostfix<Toks>;

type BinLoop<
  Ops extends BinOp,
  Left extends AstNode,
  Rest extends readonly Token[],
> = Rest extends readonly [
  readonly ["op", infer Op extends Ops],
  ...infer AfterOp extends readonly Token[],
]
  ? BindBinRight<Ops, Op, Left, ParseNext<Ops, AfterOp>>
  : "in" extends Ops
    ? Rest extends readonly [readonly ["id", "in"], ...infer AfterOp extends readonly Token[]]
      ? BindBinRight<Ops, "in" & Ops, Left, ParseNext<Ops, AfterOp>>
      : ParseOk<Left, Rest>
    : ParseOk<Left, Rest>;

type BindBinRight<Ops extends BinOp, Op extends Ops, Left extends AstNode, RightRes> =
  RightRes extends ParseOk<infer Right extends AstNode, infer Rest extends readonly Token[]>
    ? BinLoop<Ops, readonly ["bin", Op, Left, Right], Rest>
    : RightRes;

type BindBinStart<Ops extends BinOp, LeftRes> =
  LeftRes extends ParseOk<infer Left extends AstNode, infer Rest extends readonly Token[]>
    ? BinLoop<Ops, Left, Rest>
    : LeftRes;

type ParseMul<Toks extends readonly Token[]> = BindBinStart<"*" | "/" | "%", ParseUnary<Toks>>;
type ParseAdd<Toks extends readonly Token[]> = BindBinStart<"+" | "-", ParseMul<Toks>>;
type ParseRel<Toks extends readonly Token[]> = BindBinStart<
  "<" | "<=" | ">" | ">=" | "in",
  ParseAdd<Toks>
>;
type ParseEq<Toks extends readonly Token[]> = BindBinStart<"==" | "!=", ParseRel<Toks>>;
type ParseAnd<Toks extends readonly Token[]> = BindBinStart<"&&", ParseEq<Toks>>;
type ParseOr<Toks extends readonly Token[]> = BindBinStart<"||", ParseAnd<Toks>>;
type ParseNullish<Toks extends readonly Token[]> = BindBinStart<"??", ParseOr<Toks>>;

type ParseNext<Ops extends BinOp, Toks extends readonly Token[]> = [Ops] extends ["*" | "/" | "%"]
  ? ParseUnary<Toks>
  : [Ops] extends ["+" | "-"]
    ? ParseMul<Toks>
    : [Ops] extends ["<" | "<=" | ">" | ">=" | "in"]
      ? ParseAdd<Toks>
      : [Ops] extends ["==" | "!="]
        ? ParseRel<Toks>
        : [Ops] extends ["&&"]
          ? ParseEq<Toks>
          : [Ops] extends ["||"]
            ? ParseAnd<Toks>
            : [Ops] extends ["??"]
              ? ParseOr<Toks>
              : ParseError<"[Lambda Syntax Error]: Internal precedence error">;

type BindTernaryAlt<Cond extends AstNode, Cons extends AstNode, AltRes> =
  AltRes extends ParseOk<infer Alt extends AstNode, infer Rest extends readonly Token[]>
    ? ParseOk<readonly ["cond", Cond, Cons, Alt], Rest>
    : AltRes;

type BindTernaryCons<Cond extends AstNode, ConsRes> =
  ConsRes extends ParseOk<infer Cons extends AstNode, infer Rest extends readonly Token[]>
    ? Rest extends readonly [readonly ["op", ":"], ...infer AfterColon extends readonly Token[]]
      ? BindTernaryAlt<Cond, Cons, ParseTernary<AfterColon>>
      : ParseError<"[Lambda Syntax Error]: Expected ':' in conditional expression">
    : ConsRes;

type BindTernary<CondRes> =
  CondRes extends ParseOk<infer Cond extends AstNode, infer Rest extends readonly Token[]>
    ? Rest extends readonly [readonly ["op", "?"], ...infer AfterQ extends readonly Token[]]
      ? BindTernaryCons<Cond, ParseTernary<AfterQ>>
      : CondRes
    : CondRes;

type ParseTernary<Toks extends readonly Token[]> = BindTernary<ParseNullish<Toks>>;

type BindPipeRight<Left extends AstNode, RightRes> =
  RightRes extends ParseOk<infer Right extends AstNode, infer Rest extends readonly Token[]>
    ? PipeLoop<readonly ["pipe", Left, Right], Rest>
    : RightRes;

type PipeLoop<Left extends AstNode, Rest extends readonly Token[]> = Rest extends readonly [
  readonly ["op", "|"],
  ...infer AfterPipe extends readonly Token[],
]
  ? BindPipeRight<Left, ParseTernary<AfterPipe>>
  : ParseOk<Left, Rest>;

type BindPipeStart<LeftRes> =
  LeftRes extends ParseOk<infer Left extends AstNode, infer Rest extends readonly Token[]>
    ? PipeLoop<Left, Rest>
    : LeftRes;

type ParsePipe<Toks extends readonly Token[]> = BindPipeStart<ParseTernary<Toks>>;

type FinishParse<Res> =
  Res extends ParseOk<infer Node extends AstNode, infer Rest extends readonly Token[]>
    ? Rest extends readonly []
      ? Node
      : ParseError<"[Lambda Syntax Error]: Unexpected trailing token">
    : Res;

type ParseTokens<Toks extends readonly Token[]> = Toks extends readonly []
  ? ParseError<"[Lambda Syntax Error]: Empty expression">
  : FinishParse<ParsePipe<Toks>>;

type BindTokenize<Toks> = Toks extends readonly Token[] ? ParseTokens<Toks> : Toks;

export type Parse<E extends string> = BindTokenize<Tokenize<E>>;
