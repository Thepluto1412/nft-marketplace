/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // KHÔNG đặt màu tên "base": trùng tên cỡ chữ `text-base` → chữ đổi sang màu nền
        // và biến mất. Dùng nền qua `bg-[var(--base)]` hoặc alias `bg`.
        bg: 'var(--bg)',
        panel: 'var(--panel)',
        raised: 'var(--raised)',
        edge: 'var(--edge)',
        hairline: 'var(--hairline)',
        line: 'var(--line)',
        text: 'var(--text)',
        muted: 'var(--muted)',
        accent: 'var(--accent)',
        'accent-hover': 'var(--accent-hover)',
        'accent-soft': 'var(--accent-soft)',
        'on-accent': 'var(--on-accent)',
        up: 'var(--up)',
        down: 'var(--down)',
        warn: 'var(--warn)',
        overlay: 'var(--overlay)',
      },
      fontFamily: {
        sans: ['"Be Vietnam Pro"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      // Thang chữ ghim theo px (FRONTEND_SPEC §8): không phụ thuộc root 14px,
      // để text-xs không rơi xuống 10.5px (dưới mức tối thiểu 12px).
      fontSize: {
        xs: ['12px', '16px'],
        sm: ['13px', '18px'],
        base: ['14px', '21px'],
        lg: ['16px', '22px'],
        xl: ['20px', '26px'],
        '2xl': ['28px', '34px'],
        '3xl': ['40px', '46px'],
      },
      transitionTimingFunction: {
        terminal: 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
      transitionDuration: {
        180: '180ms',
        220: '220ms',
      },
      minHeight: {
        touch: '44px',
      },
      minWidth: {
        touch: '44px',
      },
    },
  },
  plugins: [],
}
