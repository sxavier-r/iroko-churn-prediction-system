/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        'iroko-green':  '#1DB954',
        'iroko-dark':   '#0A0E1A',
        'iroko-navy':   '#0F1623',
        'iroko-card':   '#141C2E',
        'iroko-border': '#1E2A42',
        'iroko-muted':  '#8892A4',
        'iroko-amber':  '#F5A623',
        'iroko-red':    '#E74C3C',
      },
      fontFamily: {
        display: ['var(--font-display)'],
        body:    ['var(--font-body)'],
        mono:    ['var(--font-mono)'],
      },
    },
  },
  plugins: [],
}
