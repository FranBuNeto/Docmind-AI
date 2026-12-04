/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#0B192C',
          900: '#0F2942',
        },
        emerald: {
          600: '#059669',
          500: '#10B981',
        },
      },
      boxShadow: {
        card: '0 5px 20px rgba(11, 25, 44, 0.045)',
      },
    },
  },
  plugins: [],
}
