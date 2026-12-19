export class LambdaSyntaxError extends Error {
  readonly offset: number;

  constructor(message: string, offset: number) {
    super(message);
    this.name = "LambdaSyntaxError";
    this.offset = offset;
  }
}

export class LambdaSecurityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LambdaSecurityError";
  }
}

export class LambdaRuntimeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LambdaRuntimeError";
  }
}
