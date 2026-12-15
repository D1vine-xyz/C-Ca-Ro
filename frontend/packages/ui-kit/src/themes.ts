import { snowCrystals, mapleLeaves, oceanWaves, cherryBlossoms, registrationMarks, woodGrain, notebookPaper, nightSky } from './surfaces.js'
import { eclipsedKeep, moonlitKitsune, roadwornShield, swordInStone } from './legend-surfaces.js'

export const classicThemes = ['midnight', 'notebook', 'goban', 'minimal'] as const
export const seasonalThemes = ['spring', 'summer', 'autumn', 'winter'] as const
export const legendThemes = ['eclipse', 'knight', 'kitsune', 'sword-in-stone'] as const
export const themeNames = [...classicThemes, ...seasonalThemes, ...legendThemes] as const
export type ThemeName = typeof themeNames[number]

export const monochrome = {
  base: '#FAFAFA',
  border: '#E5E5E5',
  grid: '#E5E5E5',
  labelColor: '#595959',
  accent: '#111111',
} as const

export interface BoardTheme {
  readonly surface?: { readonly wash: string; readonly draw: (ctx: CanvasRenderingContext2D) => void }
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
  readonly pieceOutline?: string
}

export const themes: Record<ThemeName, BoardTheme> = {
  kitsune: {
    base: '#191d36', border: '#816a9a', grid: '#655980', labelColor: '#e0d2eb', accent: '#ffa898',
    surface: { wash: '#343052', draw: moonlitKitsune }, label: 'Hồ Ly Dưới Trăng',
    first: '#e3c8ff', second: '#ffae91', firstShade: '#aa80ce', secondShade: '#cc7c70', marks: 'ink',
  },
  'sword-in-stone': {
    base: '#c4cdb4', border: '#849979', grid: '#768c76', labelColor: '#334a38', accent: '#785324',
    surface: { wash: '#e8ddaf', draw: swordInStone }, label: 'Kiếm Trong Đá',
    first: '#21483c', second: '#812f3f', firstShade: '#598171', secondShade: '#af6471', marks: 'ink',
  },
  eclipse: {
    base: '#1a1624', border: '#61485c', grid: '#59485f', labelColor: '#cdb9ce', accent: '#f0cf97',
    surface: { wash: '#3a273e', draw: eclipsedKeep }, label: 'Hắc Nguyệt',
    first: '#dec0ff', second: '#ffb593', firstShade: '#ac84c7', secondShade: '#d78c71', marks: 'ink',
  },
  knight: {
    base: '#ac9c83', border: '#766853', grid: '#8b7c66', labelColor: '#44392e', accent: '#493724',
    surface: { wash: '#dbceb4', draw: roadwornShield }, label: 'Kỵ Sĩ Phong Trần',
    first: '#183e50', second: '#873b24', firstShade: '#466571', secondShade: '#a16a4d', marks: 'ink',
  },
  midnight: {
    base: '#101827', border: '#304353', grid: '#38505a', labelColor: '#a9c7cb', accent: '#8dedcf',
    surface: { wash: '#1b3442', draw: nightSky }, label: 'Đêm neon',
    first: '#b5f4cb', second: '#ffac83', firstShade: '#4ad89c', secondShade: '#cf654b', marks: 'ink', pieceOutline: '#525252',
  },
  notebook: {
    base: '#fbf7e9', border: '#d9d3bf', grid: '#a6bccb', labelColor: '#46596c', accent: '#304f79',
    surface: { wash: '#fffdf4', draw: notebookPaper },
    label: 'Giấy vở',
    first: '#2158b7', second: '#bc2d48', firstShade: '#668ad4', secondShade: '#db7991', marks: 'ink',
  },
  goban: {
    base: '#cf965e', border: '#845830', grid: '#976b42', labelColor: '#513620', accent: '#63331d',
    surface: { wash: '#efd09b', draw: woodGrain },
    label: 'Gỗ cổ điển',
    first: '#171d1d', second: '#f7f0df', firstShade: '#66706f', secondShade: '#bbb09b', marks: 'stones',
  },
  minimal: {
    ...monochrome, grid: '#d7d9da', surface: { wash: '#ffffff', draw: registrationMarks },
    label: 'Tối giản sáng',
    first: '#21382f', second: '#b65045', firstShade: '#708279', secondShade: '#cf867b', marks: 'ink',
  },
  spring: {
    base: '#f8e2de', border: '#d8a4ae', grid: '#c7a7ae', labelColor: '#6a4150', accent: '#90455e',
    surface: { wash: '#fff5ed', draw: cherryBlossoms },
    label: 'Xuân hoa đào',
    first: '#a52c69', second: '#206450', firstShade: '#d082ab', secondShade: '#72a891', marks: 'ink',
  },
  summer: {
    base: '#104053', border: '#326979', grid: '#467985', labelColor: '#c1e4e0', accent: '#a2f5dd',
    surface: { wash: '#1b596a', draw: oceanWaves },
    label: 'Hè biển xanh',
    first: '#83f9e3', second: '#ffd096', firstShade: '#329e95', secondShade: '#db874f', marks: 'ink', pieceOutline: '#525252',
  },
  autumn: {
    base: '#f2d4aa', border: '#be9067', grid: '#bd9a75', labelColor: '#664328', accent: '#8b461e',
    surface: { wash: '#fff0d8', draw: mapleLeaves },
    label: 'Thu lá phong',
    first: '#922b27', second: '#344c69', firstShade: '#bf6f55', secondShade: '#7c91a9', marks: 'ink',
  },
  winter: {
    base: '#dae9f3', border: '#a5c1d1', grid: '#a1bdcf', labelColor: '#3a5a71', accent: '#355d86',
    surface: { wash: '#f4f9fc', draw: snowCrystals },
    label: 'Đông tuyết trắng',
    first: '#285293', second: '#782970', firstShade: '#7e9ecc', secondShade: '#ab76aa', marks: 'ink',
  },
}
