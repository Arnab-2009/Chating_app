/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        wa: {
          teal: '#00a884',
          'teal-dark': '#008069',
          'bg-light': '#efeae2',
          'bg-dark': '#0b141a',
          'panel-light': '#ffffff',
          'panel-dark': '#111b21',
          'header-light': '#f0f2f5',
          'header-dark': '#202c33',
          'bubble-out-light': '#d9fdd3',
          'bubble-out-dark': '#005c4b',
          'bubble-in-light': '#ffffff',
          'bubble-in-dark': '#202c33',
          'hover-light': '#f5f6f6',
          'hover-dark': '#2a3942',
          'border-light': '#e9edef',
          'border-dark': '#222d34',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Roboto',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};
