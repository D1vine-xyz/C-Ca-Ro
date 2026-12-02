export const themeNames = ['midnight', 'notebook', 'goban', 'minimal'] as const
export type ThemeName = typeof themeNames[number]

export interface BoardTheme {
  readonly label: string
  readonly base: string
  readonly border: string
  readonly grid: string
  readonly labelColor: string
  readonly accent: string
  readonly first: string
  readonly second: string
  readonly firstShade: string
  readonly secondShade: string
  readonly marks: 'ink' | 'stones'
}

export const themes: Record<ThemeName, BoardTheme> = {
  midnight: {
    label: 'Đêm neon', base: '#172923', border: '#243932', grid: '#395149', labelColor: '#a4bdaf',
    accent: '#def687', first: '#b5f4cb', second: '#ffac83', firstShade: '#4ad89c', secondShade: '#cf654b', marks: 'ink',
  },
  notebook: {
    label: 'Giấy vở', base: '#f0f6fa', border: '#d3e3ef', grid: '#b6cfe3', labelColor: '#436680',
    accent: '#3556ae', first: '#2158b7', second: '#bc2d48', firstShade: '#668ad4', secondShade: '#db7991', marks: 'ink',
  },
  goban: {
    label: 'Gỗ cổ điển', base: '#dca365', border: '#bd8755', grid: '#805737', labelColor: '#582f1e',
    accent: '#713426', first: '#171d1d', second: '#f7f0df', firstShade: '#66706f', secondShade: '#bbb09b', marks: 'stones',
  },
  minimal: {
    label: 'Tối giản sáng', base: '#f9faf9', border: '#d9dddb', grid: '#ccd4cf', labelColor: '#46534e',
    accent: '#2e7559', first: '#21382f', second: '#b65045', firstShade: '#708279', secondShade: '#cf867b', marks: 'ink',
  },
}
