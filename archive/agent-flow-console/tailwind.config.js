/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        phase: {
          1: '#64748b',
          2: '#818cf8',
          3: '#22d3ee',
          4: '#c084fc',
        },
      },
    },
  },
  plugins: [],
};
