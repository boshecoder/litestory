import type { ChoiceOption } from '../src/engine/ast';
import { Interpreter } from '../src/engine/interpreter';
import { linkModules, parse } from '../src/engine/parser';
import type { StoryRuntime } from '../src/engine/runtime';
import { GameState } from '../src/engine/state';

declare const process: { exitCode: number };

let failures = 0;

function check(condition: unknown, message: string): void {
  if (condition) {
    console.log(`ok - ${message}`);
    return;
  }
  failures += 1;
  console.error(`not ok - ${message}`);
}

class MockRuntime implements StoryRuntime {
  readonly lines: string[] = [];
  readonly backgrounds: string[] = [];
  readonly shown: string[] = [];
  readonly scenes: (string | null)[] = [];
  readonly cleared: number[] = [];
  readonly animations: string[] = [];
  readonly videos: string[] = [];
  readonly choicesSeen: string[][] = [];
  private readonly answers: string[];

  constructor(answers: string[] = []) {
    this.answers = [...answers];
  }

  async say(speaker: string | null, text: string): Promise<void> {
    this.lines.push(speaker ? `${speaker}: ${text}` : text);
  }

  async background(asset: string): Promise<void> {
    this.backgrounds.push(asset);
  }

  async showSprite(id: string): Promise<void> {
    this.shown.push(id);
  }

  async hideSprite(): Promise<void> {}

  async scene(asset: string | null): Promise<void> {
    this.scenes.push(asset);
  }

  async clearSprites(fade: number): Promise<void> {
    this.cleared.push(fade);
  }

  async animateSprite(
    id: string,
    effect: string,
    target: string | null,
  ): Promise<void> {
    this.animations.push(`${id}:${effect}:${target ?? '-'}`);
  }

  async playVideo(
    asset: string,
    loop: boolean,
    skippable: boolean,
  ): Promise<void> {
    this.videos.push(`${asset}:${loop}:${skippable}`);
  }

  async choose(options: ChoiceOption[]): Promise<string> {
    this.choicesSeen.push(options.map((option) => option.label));
    return this.answers.shift() ?? (options[0] as ChoiceOption).label;
  }

  async wait(): Promise<void> {}

  audio(): void {}

  finish(): void {}
}

async function play(source: string, answers: string[] = []) {
  const program = parse(source);
  const state = new GameState();
  const runtime = new MockRuntime(answers);
  await new Interpreter(program, state, runtime).run('start');
  return { runtime, state };
}

function expectParseError(source: string, message: string): void {
  try {
    parse(source);
    check(false, message);
  } catch (error) {
    check(error instanceof Error, message);
  }
}

async function main(): Promise<void> {
  {
    const { runtime, state } = await play(`
      label start
        set score = 2
        set score += 3
        if score >= 5
          say narrator "big"
        else
          say narrator "small"
        end
        say narrator "done"
        finish
    `);
    check(state.get('score') === 5, 'set: = and += update variables');
    check(
      runtime.lines.join('|') === 'narrator: big|narrator: done',
      'if/else picks the true branch and continues',
    );
  }

  {
    const { runtime, state } = await play(
      `
      label start
        choice
          option "A" goto branchA
          option "B" goto branchB
        end
      label branchA
        set path = "a"
        jump final
      label branchB
        set path = "b"
        jump final
      label final
        if path == "a"
          say narrator "A chosen"
        elif path == "b"
          say narrator "B chosen"
        end
        finish
      `,
      ['branchB'],
    );
    check(state.get('path') === 'b', 'choice: selected option updates state');
    check(
      runtime.choicesSeen.length === 1 && runtime.choicesSeen[0]?.join(',') === 'branchA,branchB',
      'choice: options parsed in order',
    );
    check(
      runtime.lines.join('|') === 'narrator: B chosen',
      'choice + jump + elif runs the expected branch',
    );
  }

  {
    const { runtime } = await play(`
      label start
        set n = 3
        if n > 1
          if n > 2
            jump deep
          end
          say narrator "wrong"
        end
        say narrator "wrong2"
      label deep
        say narrator "deep"
        finish
    `);
    check(
      runtime.lines.join('|') === 'narrator: deep',
      'jump exits nested blocks',
    );
  }

  {
    const { runtime } = await play(`
      label start
        say narrator "one"
        finish
        say narrator "two"
    `);
    check(runtime.lines.length === 1, 'finish stops execution immediately');
  }

  {
    const { state } = await play(`
      label start
        set text = "x" + 1
        set total = missing + 4
        set half = 7 / 2
        set custom = 2 and 5 > 1
        finish
    `);
    check(state.get('text') === 'x1', 'expression: string concatenation');
    check(state.get('total') === 4, 'expression: missing variables default to 0');
    check(state.get('half') === 3.5, 'expression: division');
    check(state.get('custom') === true, 'expression: boolean operators');
  }

  {
    const { runtime } = await play(`
      label start
        bg "room" fade 0
        show alice "alice" at left fade 0
        hide alice fade 0
        audio play "theme"
        audio stop "theme"
        finish
    `);
    check(runtime.backgrounds[0] === 'room', 'bg command reaches the runtime');
    check(runtime.shown[0] === 'alice', 'show command reaches the runtime');
  }


  {
    const { runtime } = await play(`
      label start
        scene "room" fade 0.5
        show alice "alice" at left fade 0
        animate alice move right duration 0.4
        animate alice shake duration 0.2
        animate alice pulse duration 0.2
        clear fade 0.3
        scene clear fade 0
        video "intro" loop
        finish
    `);
    check(
      runtime.scenes[0] === 'room' && runtime.scenes[1] === null,
      'scene: asset and clear variants',
    );
    check(
      runtime.animations.join('|') ===
        'alice:move:right|alice:shake:-|alice:pulse:-',
      'animate: effects parsed and executed',
    );
    check(runtime.cleared[0] === 0.3, 'clear: fade reaches the runtime');
    check(
      runtime.videos[0] === 'intro:true:true',
      'video: loop and skippable flags reach the runtime',
    );
  }

  {
    const program = linkModules([
      {
        name: 'a.ls',
        source:
          'label start\n  set n = 1\n  choice\n    option "go" goto second\n  end\n',
      },
      {
        name: 'b.ls',
        source:
          'label second\n  say narrator "cross file"\n  finish\n',
      },
    ]);
    const runtime = new MockRuntime(['second']);
    await new Interpreter(program, new GameState(), runtime).run('start');
    check(
      runtime.lines.join('|') === 'narrator: cross file',
      'multi-file: cross-file jump and choice work',
    );
  }

  {
    let rejected = false;
    try {
      linkModules([
        { name: 'a.ls', source: 'label start\n  finish\n' },
        { name: 'b.ls', source: 'label start\n  finish\n' },
      ]);
    } catch {
      rejected = true;
    }
    check(rejected, 'multi-file: duplicate labels across modules are rejected');
  }

  expectParseError(
    'label start\n  animate alice spin\n',
    'unknown animation is rejected',
  );
  expectParseError(
    'label start\n  scene\n',
    'scene without asset or clear is rejected',
  );

  expectParseError(
    'label start\n  jump nowhere\n',
    'jump to an unknown label is rejected',
  );
  expectParseError(
    'label start\n  jump loop\nlabel loop\n  jump loop\nlabel loop\n  finish\n',
    'duplicate labels are rejected',
  );
  expectParseError(
    'label start\n  choice\n  end\n',
    'empty choice is rejected',
  );
  expectParseError(
    'label start\n  explode\n',
    'unknown command is rejected',
  );
  expectParseError(
    'label start\n  say narrator "unterminated\n',
    'unterminated string is rejected',
  );

  if (failures > 0) {
    console.error(`${failures} test(s) failed`);
    process.exitCode = 1;
  } else {
    console.log('all tests passed');
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
