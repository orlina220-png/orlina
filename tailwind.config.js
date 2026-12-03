/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: '#532735',
          deep: '#48212E',
          light: '#69404D',
          subtle: '#80606B',
        },
        gold: {
          DEFAULT: '#A56A78',
          light: '#E4C5CF',
          dark: '#8A5264',
          muted: '#DBB9C5',
        },
        ivory: {
          DEFAULT: '#FCF7F8',
          soft: '#FFFAFB',
          dark: '#F2E8EC',
        },
        cream: {
          DEFAULT: '#E9D9DE',
          light: '#F4E8EC',
          dark: '#D8BCC6',
        },
      },
      fontFamily: {
        serif: ['var(--font-cormorant)', 'Georgia', 'serif'],
        sans: ['var(--font-manrope)', 'system-ui', 'sans-serif'],
        arabic: ['var(--font-ibm-arabic)', 'Tahoma', 'sans-serif'],
      },
      boxShadow: {
        'boutique': '0 4px 20px -2px rgba(18, 54, 88, 0.06), 0 2px 6px -1px rgba(18, 54, 88, 0.04)',
        'boutique-hover': '0 12px 30px -4px rgba(18, 54, 88, 0.12), 0 4px 12px -2px rgba(201, 167, 117, 0.15)',
        'gold-glow': '0 0 20px rgba(201, 167, 117, 0.25)',
      },
      borderRadius: {
        'boutique': '1rem',
        'boutique-lg': '1.5rem',
      }
    },
  },
  plugins: [],
}
