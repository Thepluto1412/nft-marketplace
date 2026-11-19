/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Art Auction Palette
        parchment: {
          50:  '#FDFCF8',
          100: '#FAF8F2',
          200: '#F4F0E6',
          DEFAULT: '#F5F0E8',
        },
        ink: {
          900: '#0F0F0E',
          800: '#1A1917',
          700: '#2D2C29',
          600: '#3D3C38',
          DEFAULT: '#1A1917',
        },
        vermilion: {
          50:  '#FFF1F1',
          100: '#FFE0E0',
          200: '#FFC5C5',
          500: '#C0392B',
          600: '#A93226',
          700: '#8B1A1A',
          800: '#6B1414',
          DEFAULT: '#8B1A1A',
        },
        sage: {
          50:  '#F3F5F0',
          100: '#E4EAE0',
          500: '#5A7A5A',
          600: '#4A6A4A',
          700: '#3A5A3A',
          DEFAULT: '#4A6A4A',
        },
        muted: '#6B6962',
        border: '#DDD9D0',
      },
      fontFamily: {
        serif: ['Fraunces', 'Georgia', 'serif'],
        sans:  ['Inter', 'system-ui', 'sans-serif'],
        mono:  ['"JetBrains Mono"', '"Fira Code"', 'monospace'],
      },
      fontSize: {
        'display': ['clamp(2.5rem, 5vw, 4rem)', { lineHeight: '1.05', letterSpacing: '-0.02em' }],
        'heading': ['clamp(1.5rem, 3vw, 2.25rem)', { lineHeight: '1.15', letterSpacing: '-0.01em' }],
        'subheading': ['1.125rem', { lineHeight: '1.3', letterSpacing: '0' }],
      },
      spacing: {
        'section': '5rem',
      },
      transitionDuration: {
        '150': '150ms',
        '250': '250ms',
      },
      transitionTimingFunction: {
        'auction': 'cubic-bezier(0.4, 0, 0.2, 1)',
      },
      animation: {
        'fade-in': 'fadeIn 200ms cubic-bezier(0.4,0,0.2,1)',
        'slide-up': 'slideUp 250ms cubic-bezier(0.4,0,0.2,1)',
        'pulse-soft': 'pulseSoft 1.8s ease-in-out infinite',
      },
      keyframes: {
        fadeIn:   { from: { opacity: '0' }, to: { opacity: '1' } },
        slideUp:  { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        pulseSoft:{ '0%,100%': { opacity: '0.5' }, '50%': { opacity: '1' } },
      },
      boxShadow: {
        'hairline': '0 1px 0 0 #DDD9D0',
        'lot': '0 0 0 1px #DDD9D0',
        'lot-hover': '0 4px 24px -4px rgba(26,25,23,0.12)',
      },
    },
  },
  plugins: [],
}
