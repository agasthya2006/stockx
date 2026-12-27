/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Angel One–inspired theme tokens backed by CSS variables (Dark + Light)
        ao: {
          bg: 'rgb(var(--ao-bg) / <alpha-value>)',
          panel: 'rgb(var(--ao-panel) / <alpha-value>)',
          card: 'rgb(var(--ao-card) / <alpha-value>)',
          hover: 'rgb(var(--ao-hover) / <alpha-value>)',
          border: 'rgb(var(--ao-border) / <alpha-value>)',
          primary: 'rgb(var(--ao-primary) / <alpha-value>)',
          primaryHover: 'rgb(var(--ao-primary-hover) / <alpha-value>)',
          buy: 'rgb(var(--ao-buy) / <alpha-value>)',
          buySoft: 'var(--ao-buy-soft)',
          sell: 'rgb(var(--ao-sell) / <alpha-value>)',
          sellSoft: 'var(--ao-sell-soft)',
          amber: 'rgb(var(--ao-amber) / <alpha-value>)',
          text: 'rgb(var(--ao-text) / <alpha-value>)',
          heading: 'rgb(var(--ao-heading) / <alpha-value>)',
          accentText: 'rgb(var(--ao-accent-text) / <alpha-value>)',
          muted: 'rgb(var(--ao-muted) / <alpha-value>)',
          subtle: 'rgb(var(--ao-subtle) / <alpha-value>)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};
