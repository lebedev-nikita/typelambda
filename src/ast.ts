export const BUILTIN_ARITY = {
  map: [1, 1],
  filter: [1, 1],
  find: [1, 1],
  some: [1, 1],
  every: [1, 1],
  flatMap: [1, 1],
  sortBy: [1, 2],
  reverse: [0, 0],
  flat: [0, 0],
  sum: [0, 1],
  count: [0, 1],
  unique: [0, 1],
  len: [0, 0],
  first: [0, 0],
  last: [0, 0],
  keys: [0, 0],
  values: [0, 0],
  entries: [0, 0],
  min: [0, 1],
  max: [0, 1],
  avg: [0, 1],
  groupBy: [1, 1],
} as const satisfies Record<string, readonly [number, number]>;
export type BuiltinName = keyof typeof BUILTIN_ARITY;
export const BUILTIN_SET: ReadonlySet<string> = new Set(Object.keys(BUILTIN_ARITY));

export type LiteralValue = number | string | boolean | null | undefined;

export type UnaryOp = "!" | "-" | "+";

export type BinOp =
  | "??"
  | "||"
  | "&&"
  | "=="
  | "!="
  | "<"
  | "<="
  | ">"
  | ">="
  | "in"
  | "+"
  | "-"
  | "*"
  | "/"
  | "%";

const FORBIDDEN_PROPS_LIST = ["__proto__", "prototype", "constructor"] as const;
export type ForbiddenProp = (typeof FORBIDDEN_PROPS_LIST)[number];
export const FORBIDDEN_PROPS: ReadonlySet<string> = new Set(FORBIDDEN_PROPS_LIST);

const MUTATING_METHODS_LIST = [
  "push",
  "pop",
  "shift",
  "unshift",
  "splice",
  "sort",
  "reverse",
  "fill",
  "copyWithin",
] as const;
export type MutatingMethod = (typeof MUTATING_METHODS_LIST)[number];
export const MUTATING_METHODS: ReadonlySet<string> = new Set(MUTATING_METHODS_LIST);

export type ArrayItem = AstNode | readonly ["spread", AstNode];

export type ObjectEntry = readonly ["prop", string, AstNode] | readonly ["spread", AstNode];

export type AstNode =
  | readonly ["lit", LiteralValue]
  | readonly ["cur"]
  | readonly ["arg", number]
  | readonly ["var", string]
  | readonly ["get", AstNode, string]
  | readonly ["idx", AstNode, AstNode]
  | readonly ["call", AstNode, string, readonly AstNode[]]
  | readonly ["builtin", BuiltinName, readonly AstNode[]]
  | readonly ["unary", UnaryOp, AstNode]
  | readonly ["bin", BinOp, AstNode, AstNode]
  | readonly ["pipe", AstNode, AstNode]
  | readonly ["cond", AstNode, AstNode, AstNode]
  | readonly ["arr", readonly ArrayItem[]]
  | readonly ["obj", readonly ObjectEntry[]];
