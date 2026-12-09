import type { Expr } from './ast';
import { GameState, toNumber, type Value } from './state';

export function truthy(value: Value): boolean {
  if (value === false) return false;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') return value.length > 0;
  return true;
}

function compare(left: Value, right: Value): number | null {
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  if (typeof left === 'string' && typeof right === 'string') {
    return left < right ? -1 : left > right ? 1 : 0;
  }
  return null;
}

function equals(left: Value, right: Value): boolean {
  if (typeof left === 'number' || typeof right === 'number') {
    return toNumber(left) === toNumber(right);
  }
  return left === right;
}

export function evaluate(expr: Expr, state: GameState): Value {
  switch (expr.kind) {
    case 'number':
      return expr.value;
    case 'string':
      return expr.value;
    case 'bool':
      return expr.value;
    case 'var':
      return state.get(expr.name);
    case 'unary': {
      const value = evaluate(expr.expr, state);
      return expr.op === '-' ? -toNumber(value) : !truthy(value);
    }
    case 'binary': {
      if (expr.op === 'and') {
        return truthy(evaluate(expr.left, state)) && truthy(evaluate(expr.right, state));
      }
      if (expr.op === 'or') {
        return truthy(evaluate(expr.left, state)) || truthy(evaluate(expr.right, state));
      }

      const left = evaluate(expr.left, state);
      const right = evaluate(expr.right, state);

      switch (expr.op) {
        case '+':
          if (typeof left === 'string' || typeof right === 'string') {
            return String(left) + String(right);
          }
          return toNumber(left) + toNumber(right);
        case '-':
          return toNumber(left) - toNumber(right);
        case '*':
          return toNumber(left) * toNumber(right);
        case '/': {
          const divisor = toNumber(right);
          return divisor === 0 ? 0 : toNumber(left) / divisor;
        }
        case '%': {
          const divisor = toNumber(right);
          return divisor === 0 ? 0 : toNumber(left) % divisor;
        }
        case '==':
          return equals(left, right);
        case '!=':
          return !equals(left, right);
        case '<': {
          const cmp = compare(left, right);
          return cmp !== null && cmp < 0;
        }
        case '<=': {
          const cmp = compare(left, right);
          return cmp !== null && cmp <= 0;
        }
        case '>': {
          const cmp = compare(left, right);
          return cmp !== null && cmp > 0;
        }
        case '>=': {
          const cmp = compare(left, right);
          return cmp !== null && cmp >= 0;
        }
      }
    }
  }
}
