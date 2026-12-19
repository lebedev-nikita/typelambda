export type {
  ArrayItem,
  AstNode,
  BUILTIN_ARITY,
  BinOp,
  BuiltinName,
  ForbiddenProp,
  MutatingMethod,
  ObjectEntry,
  UnaryOp,
} from "../ast";

export type ParseError<Msg extends string> = readonly ["err", Msg];

export type LambdaTypeError<Msg extends string> = {
  readonly __lambdaTypeError: Msg;
};
