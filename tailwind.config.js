/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        canvas: '#060913',
        panel: '#0B1120',
        edge: '#1e293b',
      },
      boxShadow: {
        panel: '0 1px 0 0 rgba(148,163,184,0.04) inset, 0 18px 45px -30px rgba(0,0,0,0.9)',
      },
    },
  },
  plugins: [],
};
