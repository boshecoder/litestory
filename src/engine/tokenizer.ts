import { LiteScriptError } from './errors';

export type TokenType = 'number' | 'string' | 'ident' | 'op' | 'newline' | 'eof';

export interface Token {
  type: TokenType;
  value: string;
  line: number;
  col: number;
}

const PUNCTUATION = new Set('()[]{},.=+-*/%<>!');
const MULTI = ['==', '!=', '<=', '>=', '+=', '-=', '->'];
const ESCAPES: Record<string, string> = {
  n: '\n',
  t: '\t',
  r: '\r',
  '"': '"',
  "'": "'",
  '\\': '\\',
  '0': '\0',
};

function isDigit(c: string): boolean {
  return c >= '0' && c <= '9';
}

function isIdentStart(c: string): boolean {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_';
}

function isIdentPart(c: string): boolean {
  return isIdentStart(c) || isDigit(c);
}

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  let col = 1;

  const push = (type: TokenType, value: string, startCol: number) => {
    tokens.push({ type, value, line, col: startCol });
  };

  while (i < source.length) {
    const c = source[i] as string;

    if (c === '\r') {
      i += 1;
      continue;
    }
    if (c === '\n') {
      push('newline', '\n', col);
      i += 1;
      line += 1;
      col = 1;
      continue;
    }
    if (c === ' ' || c === '\t') {
      i += 1;
      col += 1;
      continue;
    }
    if (c === '-' && source[i + 1] === '-') {
      while (i < source.length && source[i] !== '\n') i += 1;
      continue;
    }
    if (c === '"' || c === "'") {
      const startLine = line;
      const startCol = col;
      const quote = c;
      let value = '';
      i += 1;
      col += 1;
      let closed = false;
      while (i < source.length) {
        const ch = source[i] as string;
        if (ch === '\\') {
          const escaped = source[i + 1];
          if (escaped === undefined) break;
          value += ESCAPES[escaped] ?? escaped;
          i += 2;
          col += 2;
          continue;
        }
        if (ch === quote) {
          i += 1;
          col += 1;
          closed = true;
          break;
        }
        if (ch === '\n') break;
        value += ch;
        i += 1;
        col += 1;
      }
      if (!closed) {
        throw new LiteScriptError('unterminated string literal', startLine, startCol);
      }
      push('string', value, startCol);
      continue;
    }
    if (isDigit(c)) {
      const startCol = col;
      let raw = '';
      let seenDot = false;
      while (i < source.length) {
        const ch = source[i] as string;
        if (isDigit(ch)) {
          raw += ch;
          i += 1;
          col += 1;
        } else if (ch === '.' && !seenDot) {
          seenDot = true;
          raw += ch;
          i += 1;
          col += 1;
        } else {
          break;
        }
      }
      push('number', raw, startCol);
      continue;
    }
    if (isIdentStart(c)) {
      const startCol = col;
      let raw = '';
      while (i < source.length && isIdentPart(source[i] as string)) {
        raw += source[i];
        i += 1;
        col += 1;
      }
      push('ident', raw, startCol);
      continue;
    }

    const two = source.slice(i, i + 2);
    if (MULTI.includes(two)) {
      push('op', two, col);
      i += 2;
      col += 2;
      continue;
    }
    if (PUNCTUATION.has(c)) {
      push('op', c, col);
      i += 1;
      col += 1;
      continue;
    }

    throw new LiteScriptError(`unexpected character ${JSON.stringify(c)}`, line, col);
  }

  tokens.push({ type: 'eof', value: '', line, col });
  return tokens;
}
