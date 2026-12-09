export type Value = number | string | boolean;

export type SerializedState = Record<string, Value>;

export class GameState {
  private readonly vars = new Map<string, Value>();

  constructor(initial?: SerializedState) {
    if (initial) {
      for (const [key, value] of Object.entries(initial)) {
        this.vars.set(key, value);
      }
    }
  }

  get(name: string): Value {
    return this.vars.get(name) ?? 0;
  }

  set(name: string, value: Value): void {
    this.vars.set(name, value);
  }

  apply(name: string, op: '=' | '+=' | '-=', value: Value): void {
    if (op === '=') {
      this.set(name, value);
      return;
    }
    const current = toNumber(this.get(name));
    const delta = toNumber(value);
    this.set(name, op === '+=' ? current + delta : current - delta);
  }

  snapshot(): SerializedState {
    const result: SerializedState = {};
    for (const [key, value] of this.vars) result[key] = value;
    return result;
  }
}

export function toNumber(value: Value): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}
