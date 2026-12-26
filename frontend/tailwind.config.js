/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Angel One–inspired Dark Pro terminal palette
        ao: {
          bg: '#0E121B',
          panel: '#151B28',
          card: '#1A2233',
          hover: '#202A40',
          border: '#26314A',
          primary: '#3F5BD9',
          primaryHover: '#4E6BF0',
          buy: '#00B386',
          buySoft: 'rgba(0, 179, 134, 0.14)',
          sell: '#F05252',
          sellSoft: 'rgba(240, 82, 82, 0.14)',
          amber: '#F59E0B',
          text: '#E6ECF5',
          muted: '#8D9BB5',
          subtle: '#5E6C87',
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
