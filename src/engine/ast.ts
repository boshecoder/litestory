export type SpritePosition = 'left' | 'center' | 'right';

export type BinaryOp =
  | '+'
  | '-'
  | '*'
  | '/'
  | '%'
  | '=='
  | '!='
  | '<'
  | '<='
  | '>'
  | '>='
  | 'and'
  | 'or';

export type UnaryOp = '-' | 'not';

export type Expr =
  | { kind: 'number'; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'bool'; value: boolean }
  | { kind: 'var'; name: string }
  | { kind: 'unary'; op: UnaryOp; expr: Expr }
  | { kind: 'binary'; op: BinaryOp; left: Expr; right: Expr };

export interface ChoiceOption {
  text: string;
  label: string;
}

export type Statement =
  | { kind: 'label'; name: string; line: number }
  | { kind: 'say'; speaker: string | null; text: string; line: number }
  | { kind: 'bg'; asset: string; fade: number; line: number }
  | {
      kind: 'show';
      id: string;
      asset: string;
      at: SpritePosition;
      fade: number;
      line: number;
    }
  | { kind: 'hide'; id: string; fade: number; line: number }
  | { kind: 'scene'; asset: string | null; fade: number; line: number }
  | { kind: 'clear'; fade: number; line: number }
  | {
      kind: 'animate';
      id: string;
      effect: 'move' | 'shake' | 'pulse';
      target: SpritePosition | null;
      duration: number;
      line: number;
    }
  | {
      kind: 'video';
      asset: string;
      loop: boolean;
      skippable: boolean;
      line: number;
    }
  | {
      kind: 'set';
      name: string;
      op: '=' | '+=' | '-=';
      value: Expr;
      line: number;
    }
  | {
      kind: 'if';
      branches: { condition: Expr; body: Statement[] }[];
      otherwise: Statement[] | null;
      line: number;
    }
  | { kind: 'jump'; label: string; line: number }
  | { kind: 'choice'; options: ChoiceOption[]; line: number }
  | { kind: 'wait'; seconds: Expr; line: number }
  | {
      kind: 'audio';
      action: 'play' | 'stop';
      asset: string;
      loop: boolean;
      line: number;
    }
  | { kind: 'finish'; line: number };

export interface Program {
  body: Statement[];
  labels: Map<string, number>;
}
