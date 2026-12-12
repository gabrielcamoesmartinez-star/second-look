import type { Config } from 'tailwindcss';

// Design tokens from the approved canvas (Brand direction B, "Second Look").
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#030303',
        surface: '#0C0C0E',
        'surface-2': '#141416',
        muted: '#9A9A9A',
        dim: '#8A8A8A',
        link: '#C9D6FF',
        pass: '#8FE0A6',
        warn: '#F5C065',
        fail: '#FF9B80',
      },
      borderColor: { line: 'rgba(255,255,255,.10)', 'line-soft': 'rgba(255,255,255,.07)' },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'system-ui', 'sans-serif'],
        serif: ['"Instrument Serif"', 'Georgia', 'serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
    },
  },
} satisfies Config;
