import { useColorScheme } from 'react-native';

const light = {
  bg: '#F7F7F8',
  card: '#FFFFFF',
  text: '#16181D',
  muted: '#6B7079',
  border: '#E3E5E8',
  primary: '#3559E0',
  primaryText: '#FFFFFF',
  chip: '#EEF0F3',
  chipActive: '#DCE4FF',
  danger: '#C62828',
  warn: '#B26A00',
  ok: '#2E7D32',
};

const dark: typeof light = {
  bg: '#101114',
  card: '#1A1C21',
  text: '#ECEDEF',
  muted: '#9AA0A8',
  border: '#2B2E35',
  primary: '#7B98FF',
  primaryText: '#0D1020',
  chip: '#24272E',
  chipActive: '#2C3A6B',
  danger: '#EF6A6A',
  warn: '#F0B44C',
  ok: '#6FCF73',
};

export type Theme = typeof light;

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}

const AVATAR_COLORS = ['#5C6BC0', '#26A69A', '#EF6C00', '#8E24AA', '#D81B60', '#3949AB', '#00897B', '#6D4C41'];

export function colorFor(key: string): string {
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}
