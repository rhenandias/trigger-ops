export type ColorThemeId =
  | 'neutral'
  | 'zinc'
  | 'slate'
  | 'stone'
  | 'gray'
  | 'mauve'
  | 'olive'
  | 'mist'
  | 'taupe'
  | 'red'
  | 'rose'
  | 'pink'
  | 'fuchsia'
  | 'purple'
  | 'violet'
  | 'indigo'
  | 'blue'
  | 'sky'
  | 'cyan'
  | 'teal'
  | 'emerald'
  | 'green'
  | 'lime'
  | 'yellow'
  | 'amber'
  | 'orange'

export interface ColorThemeOption {
  id: ColorThemeId
  label: string
  category: 'neutral' | 'accent'
  swatchLight: string
  swatchDark: string
}

export const DEFAULT_COLOR_THEME: ColorThemeId = 'neutral'
export const COLOR_THEME_STORAGE_KEY = 'trigger_ops_color_theme'

export const COLOR_THEMES: ColorThemeOption[] = [
  // Tons Neutros (9)
  {
    id: 'neutral',
    label: 'Neutro (Padrão)',
    category: 'neutral',
    swatchLight: 'oklch(20.5% 0 0)',
    swatchDark: 'oklch(92.2% 0 0)',
  },
  {
    id: 'zinc',
    label: 'Zinco',
    category: 'neutral',
    swatchLight: 'oklch(21% 0.006 285.885)',
    swatchDark: 'oklch(87.1% 0.006 286.286)',
  },
  {
    id: 'slate',
    label: 'Ardósia',
    category: 'neutral',
    swatchLight: 'oklch(20.8% 0.042 265.755)',
    swatchDark: 'oklch(86.9% 0.022 252.894)',
  },
  {
    id: 'stone',
    label: 'Pedra',
    category: 'neutral',
    swatchLight: 'oklch(21.6% 0.006 56.043)',
    swatchDark: 'oklch(86.9% 0.005 56.366)',
  },
  {
    id: 'gray',
    label: 'Cinza',
    category: 'neutral',
    swatchLight: 'oklch(21% 0.034 264.665)',
    swatchDark: 'oklch(87.2% 0.01 258.338)',
  },
  {
    id: 'mauve',
    label: 'Malva',
    category: 'neutral',
    swatchLight: 'oklch(21.2% 0.019 322.12)',
    swatchDark: 'oklch(86.5% 0.012 325.6)',
  },
  {
    id: 'olive',
    label: 'Oliva',
    category: 'neutral',
    swatchLight: 'oklch(22.8% 0.013 107.4)',
    swatchDark: 'oklch(88% 0.011 106.6)',
  },
  {
    id: 'mist',
    label: 'Névoa',
    category: 'neutral',
    swatchLight: 'oklch(21.8% 0.008 223.9)',
    swatchDark: 'oklch(87.2% 0.007 219.6)',
  },
  {
    id: 'taupe',
    label: 'Taupe',
    category: 'neutral',
    swatchLight: 'oklch(21.4% 0.009 43.1)',
    swatchDark: 'oklch(86.8% 0.007 39.5)',
  },

  // Cores de Destaque (17)
  {
    id: 'violet',
    label: 'Lilás',
    category: 'accent',
    swatchLight: 'oklch(54.1% 0.281 293.009)',
    swatchDark: 'oklch(60.6% 0.25 292.717)',
  },
  {
    id: 'purple',
    label: 'Roxo',
    category: 'accent',
    swatchLight: 'oklch(55.8% 0.288 302.321)',
    swatchDark: 'oklch(62.7% 0.265 303.9)',
  },
  {
    id: 'indigo',
    label: 'Índigo',
    category: 'accent',
    swatchLight: 'oklch(51.1% 0.262 276.966)',
    swatchDark: 'oklch(58.5% 0.233 277.117)',
  },
  {
    id: 'blue',
    label: 'Azul',
    category: 'accent',
    swatchLight: 'oklch(54.6% 0.245 262.881)',
    swatchDark: 'oklch(62.3% 0.214 259.815)',
  },
  {
    id: 'sky',
    label: 'Azul Céu',
    category: 'accent',
    swatchLight: 'oklch(58.8% 0.158 241.966)',
    swatchDark: 'oklch(68.5% 0.169 237.323)',
  },
  {
    id: 'cyan',
    label: 'Ciano',
    category: 'accent',
    swatchLight: 'oklch(60.9% 0.126 221.723)',
    swatchDark: 'oklch(71.5% 0.143 215.221)',
  },
  {
    id: 'teal',
    label: 'Teal',
    category: 'accent',
    swatchLight: 'oklch(60% 0.118 184.704)',
    swatchDark: 'oklch(70.4% 0.14 182.503)',
  },
  {
    id: 'emerald',
    label: 'Esmeralda',
    category: 'accent',
    swatchLight: 'oklch(59.6% 0.145 163.225)',
    swatchDark: 'oklch(69.6% 0.17 162.48)',
  },
  {
    id: 'green',
    label: 'Verde',
    category: 'accent',
    swatchLight: 'oklch(62.7% 0.194 149.214)',
    swatchDark: 'oklch(72.3% 0.219 149.579)',
  },
  {
    id: 'lime',
    label: 'Lima',
    category: 'accent',
    swatchLight: 'oklch(76.8% 0.233 130.85)',
    swatchDark: 'oklch(76.8% 0.233 130.85)',
  },
  {
    id: 'yellow',
    label: 'Amarelo',
    category: 'accent',
    swatchLight: 'oklch(79.5% 0.184 86.047)',
    swatchDark: 'oklch(79.5% 0.184 86.047)',
  },
  {
    id: 'amber',
    label: 'Âmbar',
    category: 'accent',
    swatchLight: 'oklch(76.9% 0.188 70.08)',
    swatchDark: 'oklch(76.9% 0.188 70.08)',
  },
  {
    id: 'orange',
    label: 'Laranja',
    category: 'accent',
    swatchLight: 'oklch(64.6% 0.222 41.116)',
    swatchDark: 'oklch(70.5% 0.213 47.604)',
  },
  {
    id: 'red',
    label: 'Vermelho',
    category: 'accent',
    swatchLight: 'oklch(57.7% 0.245 27.325)',
    swatchDark: 'oklch(63.7% 0.237 25.331)',
  },
  {
    id: 'rose',
    label: 'Rosa',
    category: 'accent',
    swatchLight: 'oklch(58.6% 0.253 17.585)',
    swatchDark: 'oklch(64.5% 0.246 16.439)',
  },
  {
    id: 'pink',
    label: 'Pink',
    category: 'accent',
    swatchLight: 'oklch(59.2% 0.249 0.584)',
    swatchDark: 'oklch(65.6% 0.241 354.308)',
  },
  {
    id: 'fuchsia',
    label: 'Fúcsia',
    category: 'accent',
    swatchLight: 'oklch(59.1% 0.293 322.896)',
    swatchDark: 'oklch(66.7% 0.295 322.15)',
  },
]

const VALID_THEME_IDS = new Set<string>(COLOR_THEMES.map((t) => t.id))

export function isValidColorTheme(value: unknown): value is ColorThemeId {
  return typeof value === 'string' && VALID_THEME_IDS.has(value)
}

export function applyColorThemeToDom(theme: ColorThemeId): void {
  if (typeof document === 'undefined') return
  const resolved = isValidColorTheme(theme) ? theme : DEFAULT_COLOR_THEME
  if (resolved === DEFAULT_COLOR_THEME) {
    document.documentElement.removeAttribute('data-color-theme')
  } else {
    document.documentElement.setAttribute('data-color-theme', resolved)
  }
  try {
    localStorage.setItem(COLOR_THEME_STORAGE_KEY, resolved)
  } catch {
    // Ignora falha de armazenamento local
  }
}
