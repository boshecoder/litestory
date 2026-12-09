import { Interpreter } from './engine/interpreter';
import { linkModules, type ScriptModule } from './engine/parser';
import { GameState, type SerializedState } from './engine/state';
import { markTouchDevice, toggleFullscreen } from './platform/orientation';
import { createLuaHost } from './platform/scripting/lua';
import { AssetStore, type Manifest } from './render/assets';
import { CanvasRenderer } from './render/renderer';
import { applyThemeToCss, normalizeTheme } from './render/theme';
import { create } from './ui/dom';
import { Hud } from './ui/hud';
import { LogPanel } from './ui/log-panel';
import { MenuPanel } from './ui/menu';
import { SaveStore, type SaveSlotData } from './ui/save-store';
import { SettingsPanel } from './ui/settings-panel';
import { SettingsStore, type Settings } from './ui/settings-store';

interface ActiveRun {
  controller: AbortController;
  interpreter: Interpreter;
}

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`cannot load ${url} (HTTP ${response.status})`);
  }
  return response.text();
}

export function showError(error: unknown): void {
  document.querySelector('.ls-error')?.remove();
  const box = create(
    'div',
    'ls-error',
    `LiteStory error: ${error instanceof Error ? error.message : String(error)}`,
  );
  document.getElementById('app')?.appendChild(box);
  console.error(error);
}

function toast(message: string): void {
  document.querySelector('.ls-toast')?.remove();
  const element = create('div', 'ls-toast', message);
  document.getElementById('app')?.appendChild(element);
  setTimeout(() => element.remove(), 1600);
}

export async function boot(): Promise<void> {
  const app = document.getElementById('app');
  const canvas = document.getElementById('stage');
  const overlay = document.getElementById('overlay');
  if (!app || !(canvas instanceof HTMLCanvasElement) || !overlay) {
    throw new Error('LiteStory: #app, #stage or #overlay is missing');
  }

  markTouchDevice();

  const params = new URLSearchParams(location.search);
  const story = params.get('story') ?? 'demo';
  const baseUrl = new URL(`content/${story}/`, document.baseURI).href;

  const manifest = JSON.parse(
    await fetchText(new URL('manifest.json', baseUrl).href),
  ) as Manifest;

  const files =
    manifest.scripts && manifest.scripts.length > 0
      ? manifest.scripts
      : manifest.script
        ? [manifest.script]
        : [];
  if (files.length === 0) {
    throw new Error('manifest declares no scripts');
  }

  const modules: ScriptModule[] = [];
  for (const file of files) {
    modules.push({
      name: file,
      source: await fetchText(new URL(file, baseUrl).href),
    });
  }
  const program = linkModules(modules);

  if (manifest.lua && manifest.lua.length > 0) {
    const lua = createLuaHost();
    console.warn(
      `[LiteStory] ${manifest.lua.length} Lua module(s) declared; host available: ${lua.available}`,
    );
  }

  const theme = normalizeTheme(manifest.ui);
  applyThemeToCss(theme);

  const assets = new AssetStore(baseUrl, manifest);
  const renderer = new CanvasRenderer(canvas, overlay, assets, theme);
  const settings = new SettingsStore();
  const saves = new SaveStore(story);
  const startLabel = manifest.start ?? 'start';

  let active: ActiveRun | null = null;
  let openPanel: HTMLElement | null = null;

  function applyPreferences(current?: Settings): void {
    const value = current ?? settings.get();
    renderer.setPreferences({
      textSpeed: value.textSpeed,
      autoDelay: Math.round(value.autoDelay * 1000),
      textScale: value.textScale,
      volume: value.volume,
    });
  }

  function showPanel(root: HTMLElement): void {
    openPanel = root;
    renderer.setPaused(true);
    hud.setVisible(false);
  }

  function hidePanel(root: HTMLElement): void {
    if (openPanel !== root) return;
    openPanel = null;
    renderer.setPaused(false);
    hud.setVisible(true);
  }

  function closePanels(): void {
    menuPanel.close();
    settingsPanel.close();
    logPanel.close();
  }

  function save(slot: number): void {
    const checkpoint = active?.interpreter.checkpoint;
    if (!checkpoint) {
      toast('Пока нечего сохранять');
      return;
    }
    const data: SaveSlotData = {
      version: 1,
      story,
      label: checkpoint.label,
      vars: checkpoint.vars,
      savedAt: Date.now(),
      preview: renderer.getPreview(),
    };
    saves.write(slot, data);
    toast(`Сохранено в слот ${slot}`);
  }

  function load(slot: number): void {
    const data = saves.read(slot);
    if (!data) {
      toast('Слот пуст');
      return;
    }
    closePanels();
    toast('Загружено');
    void start(data.label, data.vars);
  }

  async function start(label: string, vars?: SerializedState): Promise<void> {
    active?.controller.abort();
    closePanels();
    renderer.reset();

    const controller = new AbortController();
    const state = new GameState(vars);
    const interpreter = new Interpreter(program, state, renderer);
    active = { controller, interpreter };

    try {
      await interpreter.run(label, { signal: controller.signal });
    } catch (error) {
      if (controller.signal.aborted) return;
      showError(error);
    }
  }

  const logPanel = new LogPanel(
    overlay,
    { getHistory: () => renderer.getHistory() },
    { onShow: showPanel, onHide: hidePanel },
  );

  const settingsPanel = new SettingsPanel(
    overlay,
    { store: settings, onChange: applyPreferences },
    { onShow: showPanel, onHide: hidePanel },
  );

  const menuPanel = new MenuPanel(
    overlay,
    {
      storyTitle: manifest.title ?? story,
      getSlots: () => saves.list(),
      onResume: () => menuPanel.close(),
      onRestart: () => {
        menuPanel.close();
        void start(startLabel);
      },
      onOpenSettings: () => {
        settingsPanel.open();
        menuPanel.close();
      },
      onOpenLog: () => {
        logPanel.open();
        menuPanel.close();
      },
      onSave: (slot) => save(slot),
      onLoad: (slot) => load(slot),
    },
    { onShow: showPanel, onHide: hidePanel },
  );

  const hud = new Hud(app, {
    onMenu: () => menuPanel.open(),
    onSave: () => save(1),
    onLoad: () => menuPanel.open(),
    onSkip: () => renderer.toggleSkipping(),
    onAuto: () => renderer.toggleAuto(),
    onLog: () => logPanel.open(),
    onSettings: () => settingsPanel.open(),
    onFullscreen: () => {
      void toggleFullscreen();
    },
  });

  renderer.onModeChange = (modes) => hud.setModes(modes);
  hud.setModes(renderer.getModes());

  app.appendChild(
    create(
      'div',
      'ls-rotate',
      'Поверните устройство горизонтально',
    ),
  );

  window.addEventListener('keydown', (event) => {
    if (event.key === 'F5') {
      event.preventDefault();
      save(1);
    } else if (event.key === 'F9') {
      event.preventDefault();
      load(1);
    } else if (event.key === 'Escape') {
      if (settingsPanel.isOpen) settingsPanel.close();
      else if (logPanel.isOpen) logPanel.close();
      else if (menuPanel.isOpen) menuPanel.close();
      else menuPanel.open();
    }
  });

  (window as unknown as { litestory: unknown }).litestory = {
    story,
    program,
    renderer,
    settings,
    save,
    load,
    restart: () => void start(startLabel),
    openMenu: () => menuPanel.open(),
  };

  applyPreferences();
  await start(startLabel);
}
