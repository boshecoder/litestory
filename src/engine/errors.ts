export class LiteScriptError extends Error {
  constructor(
    message: string,
    public readonly line: number,
    public readonly col = 0,
  ) {
    super(`[LiteScript ${line}:${col}] ${message}`);
    this.name = 'LiteScriptError';
  }
}
