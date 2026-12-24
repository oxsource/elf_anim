/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#071016',
        surface: '#0c1a23',
        'surface-2': '#10232e',
        line: '#1e3a47',
        'line-strong': '#2b5263',
        paper: '#e8f1f2',
        muted: '#8aa3ad',
        code: '#45c6f0',
        rodata: '#67d99a',
        data: '#f2b45c',
        bss: '#a48cf7',
        dyn: '#e66fd0',
        danger: '#ff7a6b',
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          '"PingFang SC"',
          '"Hiragino Sans GB"',
          '"Microsoft YaHei"',
          'sans-serif',
        ],
        mono: [
          '"SFMono-Regular"',
          '"JetBrains Mono"',
          'Menlo',
          'Monaco',
          'Consolas',
          '"Liberation Mono"',
          'monospace',
        ],
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(69, 198, 240, 0.12), 0 18px 50px -24px rgba(69, 198, 240, 0.35)',
      },
    },
  },
  plugins: [],
};
