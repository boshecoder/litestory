import type {
  BinaryOp,
  ChoiceOption,
  Expr,
  Program,
  SpritePosition,
  Statement,
  UnaryOp,
} from './ast';
import { LiteScriptError } from './errors';
import { tokenize, type Token } from './tokenizer';

const POSITIONS: SpritePosition[] = ['left', 'center', 'right'];

const COMPARISON_OPS = new Set(['==', '!=', '<', '<=', '>', '>=']);

class Parser {
  private pos = 0;

  constructor(private readonly tokens: Token[]) {}

  parseProgram(validate = true): Program {
    const body: Statement[] = [];
    const labels = new Map<string, number>();

    this.skipNewlines();
    while (!this.isEof()) {
      const statement = this.parseStatement();
      if (statement.kind === 'label') {
        if (labels.has(statement.name)) {
          throw new LiteScriptError(
            `duplicate label "${statement.name}"`,
            statement.line,
          );
        }
        labels.set(statement.name, body.length);
      }
      body.push(statement);
      this.skipNewlines();
    }

    const program: Program = { body, labels };
    if (validate) validateReferences(program);
    return program;
  }

  private parseStatement(): Statement {
    const token = this.expect('ident', 'statement');
    const line = token.line;

    switch (token.value) {
      case 'label':
        return { kind: 'label', name: this.expectIdent(), line };
      case 'say':
        return this.parseSay(line);
      case 'bg':
        return this.parseBackground(line);
      case 'show':
        return this.parseShow(line);
      case 'hide':
        return this.parseHide(line);
      case 'scene':
        return this.parseScene(line);
      case 'clear':
        return this.parseClear(line);
      case 'animate':
        return this.parseAnimate(line);
      case 'video':
        return this.parseVideo(line);
      case 'set':
        return this.parseSet(line);
      case 'if':
        return this.parseIf(line);
      case 'jump': {
        const label = this.expectIdent();
        this.expectEol();
        return { kind: 'jump', label, line };
      }
      case 'choice':
        return this.parseChoice(line);
      case 'wait': {
        const seconds = this.parseExpression();
        this.expectEol();
        return { kind: 'wait', seconds, line };
      }
      case 'audio':
        return this.parseAudio(line);
      case 'finish':
        this.expectEol();
        return { kind: 'finish', line };
      default:
        throw new LiteScriptError(`unknown command "${token.value}"`, line, token.col);
    }
  }

  private parseSay(line: number): Statement {
    if (this.peek().type === 'string') {
      const text = this.expectString();
      this.expectEol();
      return { kind: 'say', speaker: null, text, line };
    }
    const speaker = this.expectIdent();
    const text = this.expectString();
    this.expectEol();
    return { kind: 'say', speaker, text, line };
  }

  private parseBackground(line: number): Statement {
    const asset = this.expectString();
    let fade = 0;
    if (this.matchIdent('fade')) {
      fade = this.expectNumber();
    }
    this.expectEol();
    return { kind: 'bg', asset, fade, line };
  }

  private parseShow(line: number): Statement {
    const id = this.expectIdent();
    const asset = this.expectString();
    let at: SpritePosition = 'center';
    let fade = 0;
    while (this.peek().type === 'ident') {
      const option = this.expectIdent();
      if (option === 'at') {
        const position = this.expectIdent();
        if (!POSITIONS.includes(position as SpritePosition)) {
          throw new LiteScriptError(
            `unknown position "${position}" (expected left, center or right)`,
            line,
          );
        }
        at = position as SpritePosition;
      } else if (option === 'fade') {
        fade = this.expectNumber();
      } else {
        throw new LiteScriptError(`unexpected option "${option}"`, line);
      }
    }
    this.expectEol();
    return { kind: 'show', id, asset, at, fade, line };
  }

  private parseHide(line: number): Statement {
    const id = this.expectIdent();
    let fade = 0;
    if (this.matchIdent('fade')) {
      fade = this.expectNumber();
    }
    this.expectEol();
    return { kind: 'hide', id, fade, line };
  }

  private parseScene(line: number): Statement {
    let asset: string | null;
    if (this.matchIdent('clear')) {
      asset = null;
    } else {
      asset = this.expectString();
    }
    let fade = 0;
    if (this.matchIdent('fade')) {
      fade = this.expectNumber();
    }
    this.expectEol();
    return { kind: 'scene', asset, fade, line };
  }

  private parseClear(line: number): Statement {
    let fade = 0;
    if (this.matchIdent('fade')) {
      fade = this.expectNumber();
    }
    this.expectEol();
    return { kind: 'clear', fade, line };
  }

  private parseAnimate(line: number): Statement {
    const id = this.expectIdent();
    const effect = this.expectIdent();
    if (effect !== 'move' && effect !== 'shake' && effect !== 'pulse') {
      throw new LiteScriptError(
        `unknown animation "${effect}" (expected move, shake or pulse)`,
        line,
      );
    }

    let target: SpritePosition | null = null;
    if (effect === 'move') {
      const position = this.expectIdent();
      if (!POSITIONS.includes(position as SpritePosition)) {
        throw new LiteScriptError(
          `unknown position "${position}" (expected left, center or right)`,
          line,
        );
      }
      target = position as SpritePosition;
    }

    let duration = 0.5;
    if (this.matchIdent('duration')) {
      duration = this.expectNumber();
    }
    this.expectEol();
    return { kind: 'animate', id, effect, target, duration, line };
  }

  private parseVideo(line: number): Statement {
    const asset = this.expectString();
    const loop = this.matchIdent('loop');
    const skippable = !this.matchIdent('noskip');
    this.expectEol();
    return { kind: 'video', asset, loop, skippable, line };
  }

  private parseSet(line: number): Statement {
    const name = this.expectIdent();
    const opToken = this.expect('op', 'assignment operator');
    if (opToken.value !== '=' && opToken.value !== '+=' && opToken.value !== '-=') {
      throw new LiteScriptError(
        `expected =, += or -= but got "${opToken.value}"`,
        line,
        opToken.col,
      );
    }
    const value = this.parseExpression();
    this.expectEol();
    return {
      kind: 'set',
      name,
      op: opToken.value as '=' | '+=' | '-=',
      value,
      line,
    };
  }

  private parseIf(line: number): Statement {
    const branches: { condition: Expr; body: Statement[] }[] = [];
    let otherwise: Statement[] | null = null;

    const first = this.parseExpression();
    this.expectEol();
    branches.push({
      condition: first,
      body: this.parseBlock(new Set(['elif', 'else', 'end'])),
    });

    while (this.peekIdent('elif')) {
      this.next();
      const condition = this.parseExpression();
      this.expectEol();
      branches.push({
        condition,
        body: this.parseBlock(new Set(['elif', 'else', 'end'])),
      });
    }

    if (this.peekIdent('else')) {
      this.next();
      this.expectEol();
      otherwise = this.parseBlock(new Set(['end']));
    }

    this.expectIdent('end');
    this.expectEol();
    return { kind: 'if', branches, otherwise, line };
  }

  private parseChoice(line: number): Statement {
    this.expectEol();
    const options: ChoiceOption[] = [];
    this.skipNewlines();
    while (this.peekIdent('option')) {
      this.next();
      const text = this.expectString();
      this.expectIdent('goto');
      const label = this.expectIdent();
      this.expectEol();
      options.push({ text, label });
      this.skipNewlines();
    }
    if (options.length === 0) {
      throw new LiteScriptError('choice requires at least one option', line);
    }
    this.expectIdent('end');
    this.expectEol();
    return { kind: 'choice', options, line };
  }

  private parseAudio(line: number): Statement {
    const action = this.expectIdent();
    if (action !== 'play' && action !== 'stop') {
      throw new LiteScriptError(
        `expected audio play or audio stop, got "${action}"`,
        line,
      );
    }
    const asset = this.expectString();
    const loop = action === 'play' && this.matchIdent('loop');
    this.expectEol();
    return { kind: 'audio', action, asset, loop, line };
  }

  private parseBlock(stop: Set<string>): Statement[] {
    const body: Statement[] = [];
    this.skipNewlines();
    while (!this.isEof()) {
      const token = this.peek();
      if (token.type === 'ident' && stop.has(token.value)) break;
      body.push(this.parseStatement());
      this.skipNewlines();
    }
    return body;
  }

  private parseExpression(): Expr {
    return this.parseOr();
  }

  private parseOr(): Expr {
    let left = this.parseAnd();
    while (this.peekIdent('or')) {
      this.next();
      left = { kind: 'binary', op: 'or', left, right: this.parseAnd() };
    }
    return left;
  }

  private parseAnd(): Expr {
    let left = this.parseEquality();
    while (this.peekIdent('and')) {
      this.next();
      left = { kind: 'binary', op: 'and', left, right: this.parseEquality() };
    }
    return left;
  }

  private parseEquality(): Expr {
    let left = this.parseComparison();
    while (true) {
      const token = this.peek();
      if (token.type !== 'op' || (token.value !== '==' && token.value !== '!=')) {
        break;
      }
      this.next();
      left = {
        kind: 'binary',
        op: token.value as BinaryOp,
        left,
        right: this.parseComparison(),
      };
    }
    return left;
  }

  private parseComparison(): Expr {
    let left = this.parseAdditive();
    while (true) {
      const token = this.peek();
      if (token.type !== 'op' || !COMPARISON_OPS.has(token.value)) break;
      this.next();
      left = {
        kind: 'binary',
        op: token.value as BinaryOp,
        left,
        right: this.parseAdditive(),
      };
    }
    return left;
  }

  private parseAdditive(): Expr {
    let left = this.parseMultiplicative();
    while (true) {
      const token = this.peek();
      if (token.type !== 'op' || (token.value !== '+' && token.value !== '-')) break;
      this.next();
      left = {
        kind: 'binary',
        op: token.value as BinaryOp,
        left,
        right: this.parseMultiplicative(),
      };
    }
    return left;
  }

  private parseMultiplicative(): Expr {
    let left = this.parseUnary();
    while (true) {
      const token = this.peek();
      if (
        token.type !== 'op' ||
        (token.value !== '*' && token.value !== '/' && token.value !== '%')
      ) {
        break;
      }
      this.next();
      left = {
        kind: 'binary',
        op: token.value as BinaryOp,
        left,
        right: this.parseUnary(),
      };
    }
    return left;
  }

  private parseUnary(): Expr {
    const token = this.peek();
    if (token.type === 'op' && token.value === '-') {
      this.next();
      return { kind: 'unary', op: '-', expr: this.parseUnary() };
    }
    if (token.type === 'ident' && token.value === 'not') {
      this.next();
      return { kind: 'unary', op: 'not', expr: this.parseUnary() };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): Expr {
    const token = this.peek();
    if (token.type === 'number') {
      this.next();
      return { kind: 'number', value: Number(token.value) };
    }
    if (token.type === 'string') {
      this.next();
      return { kind: 'string', value: token.value };
    }
    if (token.type === 'ident') {
      this.next();
      if (token.value === 'true') return { kind: 'bool', value: true };
      if (token.value === 'false') return { kind: 'bool', value: false };
      return { kind: 'var', name: token.value };
    }
    if (token.type === 'op' && token.value === '(') {
      this.next();
      const expr = this.parseExpression();
      this.expectOp(')');
      return expr;
    }
    throw new LiteScriptError(
      `unexpected token "${token.value || token.type}" in expression`,
      token.line,
      token.col,
    );
  }

  private peek(): Token {
    return this.tokens[this.pos] as Token;
  }

  private next(): Token {
    const token = this.peek();
    if (token.type !== 'eof') this.pos += 1;
    return token;
  }

  private isEof(): boolean {
    return this.peek().type === 'eof';
  }

  private peekIdent(value: string): boolean {
    const token = this.peek();
    return token.type === 'ident' && token.value === value;
  }

  private matchIdent(value: string): boolean {
    if (!this.peekIdent(value)) return false;
    this.next();
    return true;
  }

  private skipNewlines(): void {
    while (this.peek().type === 'newline') this.next();
  }

  private expectEol(): void {
    const token = this.peek();
    if (token.type === 'newline') {
      this.next();
      return;
    }
    if (token.type === 'eof') return;
    throw new LiteScriptError(
      `expected end of line but got "${token.value || token.type}"`,
      token.line,
      token.col,
    );
  }

  private expect(type: Token['type'], what: string): Token {
    const token = this.peek();
    if (token.type !== type) {
      throw new LiteScriptError(
        `expected ${what} but got "${token.value || token.type}"`,
        token.line,
        token.col,
      );
    }
    return this.next();
  }

  private expectIdent(value?: string): string {
    const token = this.expect('ident', value ? `"${value}"` : 'identifier');
    if (value !== undefined && token.value !== value) {
      throw new LiteScriptError(
        `expected "${value}" but got "${token.value}"`,
        token.line,
        token.col,
      );
    }
    return token.value;
  }

  private expectString(): string {
    return this.expect('string', 'a quoted string').value;
  }

  private expectNumber(): number {
    const token = this.expect('number', 'a number');
    return Number(token.value);
  }

  private expectOp(value: string): void {
    const token = this.expect('op', `"${value}"`);
    if (token.value !== value) {
      throw new LiteScriptError(
        `expected "${value}" but got "${token.value}"`,
        token.line,
        token.col,
      );
    }
  }
}

function validateReferences(program: Program): void {
  const check = (statements: Statement[]) => {
    for (const statement of statements) {
      if (statement.kind === 'jump' && !program.labels.has(statement.label)) {
        throw new LiteScriptError(
          `jump to unknown label "${statement.label}"`,
          statement.line,
        );
      }
      if (statement.kind === 'choice') {
        for (const option of statement.options) {
          if (!program.labels.has(option.label)) {
            throw new LiteScriptError(
              `choice "${option.text}" points to unknown label "${option.label}"`,
              statement.line,
            );
          }
        }
      }
      if (statement.kind === 'if') {
        for (const branch of statement.branches) check(branch.body);
        if (statement.otherwise) check(statement.otherwise);
      }
    }
  };
  check(program.body);
}

export function parse(source: string): Program {
  return new Parser(tokenize(source)).parseProgram(true);
}

export function parseModule(source: string): Program {
  return new Parser(tokenize(source)).parseProgram(false);
}

export interface ScriptModule {
  name: string;
  source: string;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function linkModules(modules: ScriptModule[]): Program {
  const body: Statement[] = [];
  const labels = new Map<string, number>();
  const origin = new Map<string, string>();

  for (const module of modules) {
    let part: Program;
    try {
      part = parseModule(module.source);
    } catch (error) {
      throw new Error(`${module.name}: ${errorMessage(error)}`);
    }

    const offset = body.length;
    for (const [label, index] of part.labels) {
      if (labels.has(label)) {
        const statement = part.body[index];
        throw new LiteScriptError(
          `duplicate label "${label}" (already defined in ${origin.get(label)})`,
          statement?.line ?? 0,
        );
      }
      labels.set(label, index + offset);
      origin.set(label, module.name);
    }
    body.push(...part.body);
  }

  const program: Program = { body, labels };
  try {
    validateReferences(program);
  } catch (error) {
    throw new Error(errorMessage(error));
  }
  return program;
}

export type { UnaryOp };
