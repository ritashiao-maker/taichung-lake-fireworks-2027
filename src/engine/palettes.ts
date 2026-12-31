export type TextPaletteId = 'gold' | 'rose' | 'ice' | 'jade' | 'rainbow';

export interface FireworkColor {
  r: number;
  g: number;
  b: number;
}

export interface TextPalette {
  id: TextPaletteId;
  label: string;
  swatch: string;
  /** Primary star colors used for the text glyph particles */
  colors: FireworkColor[];
  /** Secondary framing burst colors */
  companion: FireworkColor[];
  /** Subtle ambient sky flash color */
  flash: FireworkColor;
}

export const TEXT_PALETTES: TextPalette[] = [
  {
    id: 'gold',
    label: '金燦',
    swatch: '#f6cb6d',
    colors: [
      { r: 255, g: 244, b: 196 },
      { r: 255, g: 214, b: 112 },
      { r: 255, g: 184, b: 77 },
      { r: 255, g: 230, b: 160 },
    ],
    companion: [
      { r: 255, g: 205, b: 96 },
      { r: 255, g: 150, b: 70 },
    ],
    flash: { r: 255, g: 210, b: 120 },
  },
  {
    id: 'rose',
    label: '玫瑰',
    swatch: '#f795b4',
    colors: [
      { r: 255, g: 224, b: 234 },
      { r: 255, g: 138, b: 178 },
      { r: 244, g: 92, b: 138 },
      { r: 255, g: 206, b: 148 },
    ],
    companion: [
      { r: 255, g: 120, b: 165 },
      { r: 255, g: 214, b: 156 },
    ],
    flash: { r: 255, g: 130, b: 175 },
  },
  {
    id: 'ice',
    label: '冰藍',
    swatch: '#86d2ff',
    colors: [
      { r: 230, g: 247, b: 255 },
      { r: 135, g: 214, b: 255 },
      { r: 92, g: 172, b: 255 },
      { r: 198, g: 236, b: 255 },
    ],
    companion: [
      { r: 120, g: 210, b: 255 },
      { r: 228, g: 240, b: 255 },
    ],
    flash: { r: 130, g: 208, b: 255 },
  },
  {
    id: 'jade',
    label: '翠綠',
    swatch: '#7ee6be',
    colors: [
      { r: 224, g: 255, b: 242 },
      { r: 112, g: 235, b: 186 },
      { r: 72, g: 204, b: 166 },
      { r: 246, g: 238, b: 178 },
    ],
    companion: [
      { r: 92, g: 225, b: 178 },
      { r: 255, g: 224, b: 148 },
    ],
    flash: { r: 110, g: 228, b: 182 },
  },
  {
    id: 'rainbow',
    label: '七彩',
    swatch: 'linear-gradient(135deg, #ff7e9b, #ffd56b, #6de3c0, #76c4ff)',
    colors: [
      { r: 255, g: 118, b: 148 },
      { r: 255, g: 198, b: 92 },
      { r: 255, g: 242, b: 158 },
      { r: 114, g: 232, b: 186 },
      { r: 122, g: 208, b: 255 },
      { r: 196, g: 154, b: 255 },
    ],
    companion: [
      { r: 255, g: 214, b: 122 },
      { r: 255, g: 146, b: 178 },
    ],
    flash: { r: 230, g: 208, b: 255 },
  },
];

/** Authentic pyrotechnic shell combinations for sky bursts */
export const SHELL_PALETTES: Array<{
  primary: FireworkColor[];
  secondary: FireworkColor[];
  flash: FireworkColor;
}> = [
  // Champagne brocade gold
  {
    primary: [
      { r: 255, g: 236, b: 178 },
      { r: 255, g: 198, b: 96 },
      { r: 244, g: 156, b: 64 },
    ],
    secondary: [{ r: 255, g: 248, b: 224 }],
    flash: { r: 255, g: 196, b: 108 },
  },
  // Strontium crimson & silver pearl
  {
    primary: [
      { r: 255, g: 96, b: 112 },
      { r: 255, g: 146, b: 152 },
    ],
    secondary: [
      { r: 244, g: 248, b: 255 },
      { r: 255, g: 224, b: 162 },
    ],
    flash: { r: 255, g: 104, b: 120 },
  },
  // Copper turquoise & gold core
  {
    primary: [
      { r: 78, g: 220, b: 235 },
      { r: 128, g: 242, b: 255 },
    ],
    secondary: [
      { r: 255, g: 212, b: 122 },
      { r: 245, g: 252, b: 255 },
    ],
    flash: { r: 96, g: 216, b: 242 },
  },
  // Royal amethyst & champagne
  {
    primary: [
      { r: 198, g: 132, b: 255 },
      { r: 232, g: 184, b: 255 },
    ],
    secondary: [
      { r: 255, g: 224, b: 142 },
      { r: 255, g: 170, b: 212 },
    ],
    flash: { r: 188, g: 134, b: 255 },
  },
  // Blossom pink & pearl
  {
    primary: [
      { r: 255, g: 148, b: 196 },
      { r: 255, g: 196, b: 224 },
    ],
    secondary: [
      { r: 255, g: 238, b: 184 },
      { r: 255, g: 252, b: 255 },
    ],
    flash: { r: 255, g: 152, b: 198 },
  },
  // Warm mandarin & jade ring
  {
    primary: [
      { r: 255, g: 162, b: 78 },
      { r: 255, g: 204, b: 124 },
    ],
    secondary: [
      { r: 108, g: 238, b: 184 },
      { r: 255, g: 246, b: 206 },
    ],
    flash: { r: 255, g: 168, b: 86 },
  },
  // Pure titanium silver chrysanthemum
  {
    primary: [
      { r: 246, g: 250, b: 255 },
      { r: 196, g: 222, b: 255 },
    ],
    secondary: [
      { r: 255, g: 222, b: 152 },
    ],
    flash: { r: 210, g: 228, b: 255 },
  },
  // Barium emerald & gold willow tips
  {
    primary: [
      { r: 96, g: 238, b: 166 },
      { r: 170, g: 255, b: 212 },
    ],
    secondary: [
      { r: 255, g: 218, b: 122 },
    ],
    flash: { r: 104, g: 234, b: 172 },
  },
];

export function getTextPalette(id: TextPaletteId): TextPalette {
  return TEXT_PALETTES.find((p) => p.id === id) ?? TEXT_PALETTES[0];
}
