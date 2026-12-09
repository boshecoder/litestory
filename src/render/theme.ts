export interface Theme {
  accent: string;
  textColor: string;
  speakerColor: string;
  panelColor: string;
  panelStroke: string;
  fontFamily: string;
  backgroundTop: string;
  backgroundBottom: string;
}

export const DEFAULT_THEME: Theme = {
  accent: '#ffd27a',
  textColor: '#f2f4fb',
  speakerColor: '#ffd27a',
  panelColor: 'rgba(10, 12, 20, 0.84)',
  panelStroke: 'rgba(255, 255, 255, 0.14)',
  fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  backgroundTop: '#101830',
  backgroundBottom: '#05060a',
};

export function normalizeTheme(partial?: Partial<Theme> | null): Theme {
  const theme = { ...DEFAULT_THEME };
  if (!partial) return theme;
  for (const key of Object.keys(DEFAULT_THEME) as (keyof Theme)[]) {
    const value = partial[key];
    if (typeof value === 'string' && value.trim()) theme[key] = value.trim();
  }
  return theme;
}

export function applyThemeToCss(
  theme: Theme,
  root: HTMLElement = document.documentElement,
): void {
  root.style.setProperty('--ls-accent', theme.accent);
  root.style.setProperty('--ls-text', theme.textColor);
  root.style.setProperty('--ls-speaker', theme.speakerColor);
  root.style.setProperty('--ls-panel', theme.panelColor);
  root.style.setProperty('--ls-panel-stroke', theme.panelStroke);
  root.style.setProperty('--ls-font', theme.fontFamily);
}
