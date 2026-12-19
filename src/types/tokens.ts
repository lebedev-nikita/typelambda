import type { BinOp, ParseError } from "./ast";

export type OpToken =
  | BinOp
  | "|"
  | "!"
  | "?"
  | ":"
  | "("
  | ")"
  | "["
  | "]"
  | "{"
  | "}"
  | ","
  | "...";

export type Token =
  | readonly ["num", number]
  | readonly ["str", string]
  | readonly ["kw", "true" | "false" | "null" | "undefined"]
  | readonly ["id", string]
  | readonly ["arg", number]
  | readonly ["var", string]
  | readonly ["dot", boolean]
  | readonly ["op", OpToken];

type Digit = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9";
type Whitespace = " " | "\t" | "\n" | "\r";

type Letter =
  | "a"
  | "b"
  | "c"
  | "d"
  | "e"
  | "f"
  | "g"
  | "h"
  | "i"
  | "j"
  | "k"
  | "l"
  | "m"
  | "n"
  | "o"
  | "p"
  | "q"
  | "r"
  | "s"
  | "t"
  | "u"
  | "v"
  | "w"
  | "x"
  | "y"
  | "z"
  | "A"
  | "B"
  | "C"
  | "D"
  | "E"
  | "F"
  | "G"
  | "H"
  | "I"
  | "J"
  | "K"
  | "L"
  | "M"
  | "N"
  | "O"
  | "P"
  | "Q"
  | "R"
  | "S"
  | "T"
  | "U"
  | "V"
  | "W"
  | "X"
  | "Y"
  | "Z";

type IdentStart = Letter | "_";
type IdentPart = IdentStart | Digit;

type TrimLeft<S extends string> = S extends `${Whitespace}${infer Rest}` ? TrimLeft<Rest> : S;

type ReadString<
  S extends string,
  Quote extends "'" | '"',
  Acc extends string = "",
> = S extends `\\${infer Esc}${infer Rest}`
  ? Esc extends "'" | '"' | "\\"
    ? ReadString<Rest, Quote, `${Acc}${Esc}`>
    : Esc extends "n"
      ? ReadString<Rest, Quote, `${Acc}\n`>
      : Esc extends "t"
        ? ReadString<Rest, Quote, `${Acc}\t`>
        : ParseError<`[Lambda Syntax Error]: Unsupported escape '\\${Esc}'`>
  : S extends `${Quote}${infer Rest}`
    ? readonly [Acc, Rest]
    : S extends `${infer Ch}${infer Rest}`
      ? ReadString<Rest, Quote, `${Acc}${Ch}`>
      : ParseError<"[Lambda Syntax Error]: Unterminated string literal">;

type ReadDigits<
  S extends string,
  Acc extends string = "",
> = S extends `${infer Ch extends Digit}${infer Rest}`
  ? ReadDigits<Rest, `${Acc}${Ch}`>
  : readonly [Acc, S];

type FinishNumber<
  Int extends string,
  Rest extends string,
> = Rest extends `.${infer D extends Digit}${infer After}`
  ? FinishFraction<Int, D, After>
  : readonly [Int extends `${infer N extends number}` ? N : never, Rest];

type FinishFraction<Int extends string, First extends string, After extends string> =
  ReadDigits<After> extends readonly [infer Frac extends string, infer Tail extends string]
    ? readonly [`${Int}.${First}${Frac}` extends `${infer N extends number}` ? N : never, Tail]
    : never;

type ReadIdent<
  S extends string,
  Acc extends string = "",
> = S extends `${infer Ch extends IdentPart}${infer Rest}`
  ? ReadIdent<Rest, `${Acc}${Ch}`>
  : readonly [Acc, S];

type EmitIdent<Name extends string> = Name extends "true" | "false" | "null" | "undefined"
  ? readonly ["kw", Name]
  : readonly ["id", Name];

type TokenizeOp<T extends string, Acc extends readonly Token[]> = T extends `===${string}`
  ? ParseError<"[Lambda Syntax Error]: Use '==' instead of '===' (equality is always strict)">
  : T extends `==${infer Rest}`
    ? TokenizeLoop<Rest, readonly [...Acc, readonly ["op", "=="]]>
    : T extends `=${string}`
      ? ParseError<"[Lambda Syntax Error]: Unexpected character '='; use '==' for equality">
      : T extends `!==${string}`
        ? ParseError<"[Lambda Syntax Error]: Use '!=' instead of '!==' (equality is always strict)">
        : T extends `!=${infer Rest}`
          ? TokenizeLoop<Rest, readonly [...Acc, readonly ["op", "!="]]>
          : T extends `??${infer Rest}`
            ? TokenizeLoop<Rest, readonly [...Acc, readonly ["op", "??"]]>
            : T extends `?.${string}`
              ? ParseError<"[Lambda Syntax Error]: '?.' is not needed; '.', '[...]', and '.method()' are null-safe by default">
              : T extends `&&${infer Rest}`
                ? TokenizeLoop<Rest, readonly [...Acc, readonly ["op", "&&"]]>
                : T extends `||${infer Rest}`
                  ? TokenizeLoop<Rest, readonly [...Acc, readonly ["op", "||"]]>
                  : T extends `|${infer Rest}`
                    ? TokenizeLoop<Rest, readonly [...Acc, readonly ["op", "|"]]>
                    : T extends `<=${infer Rest}`
                      ? TokenizeLoop<Rest, readonly [...Acc, readonly ["op", "<="]]>
                      : T extends `>=${infer Rest}`
                        ? TokenizeLoop<Rest, readonly [...Acc, readonly ["op", ">="]]>
                        : T extends `${infer Ch extends
                              | "!"
                              | "<"
                              | ">"
                              | "+"
                              | "-"
                              | "*"
                              | "/"
                              | "%"
                              | "?"
                              | ":"
                              | "("
                              | ")"
                              | "["
                              | "]"
                              | "{"
                              | "}"
                              | ","}${infer Rest}`
                          ? TokenizeLoop<Rest, readonly [...Acc, readonly ["op", Ch]]>
                          : T extends `${infer Ch}${string}`
                            ? ParseError<`[Lambda Syntax Error]: Unexpected character '${Ch}'`>
                            : ParseError<"[Lambda Syntax Error]: Unexpected input">;

type HasLeadingSpace<S extends string> = S extends `${Whitespace}${string}` ? true : false;

type TokenizeTrimmed<
  T extends string,
  Spaced extends boolean,
  Acc extends readonly Token[],
> = T extends ""
  ? Acc
  : T extends `...${infer Rest}`
    ? TokenizeLoop<Rest, readonly [...Acc, readonly ["op", "..."]]>
    : T extends `.${infer D extends Digit}${string}`
      ? ParseError<`[Lambda Syntax Error]: Leading decimal point is not allowed; use '0.${D}...'`>
      : T extends `.${infer Rest}`
        ? TokenizeLoop<Rest, readonly [...Acc, readonly ["dot", Spaced]]>
        : T extends `'${infer Rest}`
          ? ReadString<Rest, "'"> extends infer Res
            ? Res extends readonly [infer Str extends string, infer Tail extends string]
              ? TokenizeLoop<Tail, readonly [...Acc, readonly ["str", Str]]>
              : Res
            : never
          : T extends `"${infer Rest}`
            ? ReadString<Rest, '"'> extends infer Res
              ? Res extends readonly [infer Str extends string, infer Tail extends string]
                ? TokenizeLoop<Tail, readonly [...Acc, readonly ["str", Str]]>
                : Res
              : never
            : T extends `${infer D extends Digit}${infer Rest}`
              ? ReadDigits<Rest, D> extends readonly [
                  infer Int extends string,
                  infer AfterInt extends string,
                ]
                ? FinishNumber<Int, AfterInt> extends readonly [
                    infer Num extends number,
                    infer Tail extends string,
                  ]
                  ? TokenizeLoop<Tail, readonly [...Acc, readonly ["num", Num]]>
                  : never
                : never
              : T extends `${infer C extends IdentStart}${infer Rest}`
                ? ReadIdent<Rest, C> extends readonly [
                    infer Name extends string,
                    infer Tail extends string,
                  ]
                  ? TokenizeLoop<Tail, readonly [...Acc, EmitIdent<Name>]>
                  : never
                : T extends `$${infer Rest}`
                  ? Rest extends `${infer D extends Digit}${infer AfterD}`
                    ? ReadDigits<AfterD, D> extends readonly [
                        infer Digits extends string,
                        infer Tail extends string,
                      ]
                      ? Tail extends `${IdentStart}${string}`
                        ? ParseError<"[Lambda Syntax Error]: Invalid positional argument">
                        : TokenizeLoop<
                            Tail,
                            readonly [
                              ...Acc,
                              readonly [
                                "arg",
                                Digits extends `${infer N extends number}` ? N : never,
                              ],
                            ]
                          >
                      : never
                    : ParseError<"[Lambda Syntax Error]: Expected integer index after '$'">
                  : T extends `@${infer Rest}`
                    ? Rest extends `${infer C extends IdentStart}${infer AfterC}`
                      ? ReadIdent<AfterC, C> extends readonly [
                          infer Name extends string,
                          infer Tail extends string,
                        ]
                        ? TokenizeLoop<Tail, readonly [...Acc, readonly ["var", Name]]>
                        : never
                      : ParseError<"[Lambda Syntax Error]: Expected identifier after '@'">
                    : TokenizeOp<T, Acc>;

type TokenizeLoop<S extends string, Acc extends readonly Token[]> = TokenizeTrimmed<
  TrimLeft<S>,
  HasLeadingSpace<S>,
  Acc
>;

export type Tokenize<S extends string> = TokenizeLoop<S, readonly []>;
