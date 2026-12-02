export const classicThemes = ['midnight', 'notebook', 'goban', 'minimal'] as const
export const seasonalThemes = ['spring', 'summer', 'autumn', 'winter'] as const
export const themeNames = [...classicThemes, ...seasonalThemes] as const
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
  readonly wash?: string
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
  spring: {
    label: 'Xuân hoa đào', base: '#fff4f8', wash: '#f7e9f4', border: '#dfbccf', grid: '#cca6bd', labelColor: '#75445f',
    accent: '#95255e', first: '#a52c69', second: '#206450', firstShade: '#d082ab', secondShade: '#72a891', marks: 'ink',
  },
  summer: {
    label: 'Hè biển xanh', base: '#0b3845', wash: '#165364', border: '#316979', grid: '#4a8390', labelColor: '#c1e6ea',
    accent: '#77f5e5', first: '#83f9e3', second: '#ffd096', firstShade: '#329e95', secondShade: '#db874f', marks: 'ink',
  },
  autumn: {
    label: 'Thu lá phong', base: '#ffedcf', wash: '#efd0a5', border: '#cd9e77', grid: '#bb895e', labelColor: '#70482f',
    accent: '#8a3d25', first: '#922b27', second: '#344c69', firstShade: '#bf6f55', secondShade: '#7c91a9', marks: 'ink',
  },
  winter: {
    label: 'Đông tuyết trắng', base: '#f6faff', wash: '#dfeafb', border: '#b0c5e1', grid: '#9cb6d7', labelColor: '#496589',
    accent: '#354b9c', first: '#285293', second: '#782970', firstShade: '#7e9ecc', secondShade: '#ab76aa', marks: 'ink',
  },
}
