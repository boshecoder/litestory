import type { Program, Statement } from './ast';
import { LiteScriptError } from './errors';
import { evaluate, truthy } from './eval';
import type { StoryRuntime } from './runtime';
import { GameState, toNumber, type SerializedState } from './state';

class JumpSignal {
  constructor(readonly label: string) {}
}

class FinishSignal {}

class StopSignal {}

export interface Checkpoint {
  label: string;
  vars: SerializedState;
}

export interface RunOptions {
  signal?: AbortSignal;
}

export class Interpreter {
  private lastLabel: string | null = null;

  constructor(
    private readonly program: Program,
    private readonly state: GameState,
    private readonly runtime: StoryRuntime,
  ) {}

  get checkpoint(): Checkpoint | null {
    if (!this.lastLabel) return null;
    return { label: this.lastLabel, vars: this.state.snapshot() };
  }

  async run(start = 'start', options: RunOptions = {}): Promise<void> {
    const startIndex = this.program.labels.get(start);
    if (startIndex === undefined) {
      throw new LiteScriptError(`unknown start label "${start}"`, 0);
    }

    const { signal } = options;
    this.lastLabel = start;
    let pc = startIndex;

    try {
      while (pc < this.program.body.length) {
        if (signal?.aborted) return;
        const statement = this.program.body[pc] as Statement;
        try {
          await this.execStatement(statement, signal);
        } catch (error) {
          if (error instanceof JumpSignal) {
            const target = this.program.labels.get(error.label);
            if (target === undefined) {
              throw new LiteScriptError(
                `jump to unknown label "${error.label}"`,
                statement.line,
              );
            }
            this.lastLabel = error.label;
            pc = target;
            continue;
          }
          throw error;
        }
        pc += 1;
      }
    } catch (error) {
      if (error instanceof FinishSignal || error instanceof StopSignal) return;
      throw error;
    }
  }

  private async execBlock(
    statements: Statement[],
    signal: AbortSignal | undefined,
  ): Promise<void> {
    for (const statement of statements) {
      if (signal?.aborted) throw new StopSignal();
      await this.execStatement(statement, signal);
    }
  }

  private async execStatement(
    statement: Statement,
    signal: AbortSignal | undefined,
  ): Promise<void> {
    switch (statement.kind) {
      case 'label':
        this.lastLabel = statement.name;
        return;
      case 'say':
        await this.runtime.say(statement.speaker, statement.text);
        return;
      case 'bg':
        await this.runtime.background(statement.asset, statement.fade);
        return;
      case 'show':
        await this.runtime.showSprite(
          statement.id,
          statement.asset,
          statement.at,
          statement.fade,
        );
        return;
      case 'hide':
        await this.runtime.hideSprite(statement.id, statement.fade);
        return;
      case 'scene':
        await this.runtime.scene(statement.asset, statement.fade);
        return;
      case 'clear':
        await this.runtime.clearSprites(statement.fade);
        return;
      case 'animate':
        await this.runtime.animateSprite(
          statement.id,
          statement.effect,
          statement.target,
          statement.duration,
        );
        return;
      case 'video':
        await this.runtime.playVideo(
          statement.asset,
          statement.loop,
          statement.skippable,
        );
        return;
      case 'set':
        this.state.apply(
          statement.name,
          statement.op,
          evaluate(statement.value, this.state),
        );
        return;
      case 'if': {
        for (const branch of statement.branches) {
          if (truthy(evaluate(branch.condition, this.state))) {
            await this.execBlock(branch.body, signal);
            return;
          }
        }
        if (statement.otherwise) await this.execBlock(statement.otherwise, signal);
        return;
      }
      case 'jump':
        throw new JumpSignal(statement.label);
      case 'choice': {
        const label = await this.runtime.choose(statement.options);
        throw new JumpSignal(label);
      }
      case 'wait':
        await this.runtime.wait(toNumber(evaluate(statement.seconds, this.state)));
        return;
      case 'audio':
        this.runtime.audio(statement.action, statement.asset, statement.loop);
        return;
      case 'finish':
        await this.runtime.finish();
        throw new FinishSignal();
    }
  }
}
