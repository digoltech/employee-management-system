import tailwindTypography from '@tailwindcss/typography';
export default {
  content: [
    './src/**/*.{js,jsx,ts,tsx}',
    './public/index.html',
    './node_modules/@headlessui/react/**/*.{js,ts,jsx,tsx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Brand colors (unchanged)
        primary: {
          DEFAULT: '#1565c0', // Material Blue-800
          light: '#90caf9', // Material Blue-200 / sky-300 equivalent
          dark: '#0d47a1', // Material Blue-900 / dark blue
        },
        secondary: {
          DEFAULT: '#0284c7', // Sky-600
          light: '#7dd3fc', // Sky-300
          dark: '#0369a1', // Sky-700
        },
        success: '#22c55e',
        warning: '#facc15',
        danger: '#ef4444',
        info: '#0ea5e9',

        // Soft SaaS surfaces: airy page background, pure-white cards, subtle
        // hairline borders. Dark mode pairs the same roles one step deeper.
        light: {
          bg: '#F6F8FB',
          card: '#FFFFFF',
          text: '#0F172A',
          border: '#E6EAF2',
        },
        dark: {
          bg: '#0F172A',
          card: '#1E293B',
          text: '#E2E8F0',
          border: '#334155',
        },
      },

      borderRadius: {
        card: '14px',
        ctl: '9px',
      },

      fontFamily: {
        sans: ['var(--font-primary)', 'ui-sans-serif', 'system-ui'],
        secondary: ['var(--font-primary)', 'ui-sans-serif', 'system-ui'],
        tertiary: ['var(--font-primary)', 'ui-sans-serif', 'system-ui'],
        mono: ['Fira Code', 'ui-monospace', 'monospace'],
      },

      boxShadow: {
        card: '0 1px 2px rgba(15, 23, 42, 0.04), 0 14px 30px -24px rgba(15, 23, 42, 0.5)',
        pop: '0 12px 32px -12px rgba(15, 23, 42, 0.18)',
        brand: '0 8px 18px -10px rgba(21, 101, 192, 0.9)',
      },

      transitionProperty: {
        width: 'width',
      },

      animation: {
        fade: 'fade 0.3s ease-in-out',
        'float-slow': 'floatSlow 6s ease-in-out infinite',
        'pulse-glow': 'pulseGlow 4s ease-in-out infinite',
        'slide-in-up': 'slideInUp 1s ease-out forwards',
        shimmer: 'shimmer 8s ease-in-out infinite',
      },
      keyframes: {
        fade: {
          '0%': { opacity: 0 },
          '100%': { opacity: 1 },
        },
        floatSlow: {
          '0%, 100%': { transform: 'translateY(0px) scale(1)' },
          '50%': { transform: 'translateY(-16px) scale(1.02)' },
        },
        pulseGlow: {
          '0%, 100%': { opacity: '0.06' },
          '50%': { opacity: '0.12' },
        },
        slideInUp: {
          '0%': { opacity: '0', transform: 'translateY(20px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        shimmer: {
          '0%, 100%': { filter: 'blur(0px)', opacity: '0.15' },
          '33%': { filter: 'blur(1px)', opacity: '0.2' },
          '66%': { filter: 'blur(0px)', opacity: '0.12' },
        },
      },
      typography: {
        DEFAULT: {
          css: {
            color: '#1E293B', // Matches light.text
            h1: { fontWeight: '700' },
            h2: { fontWeight: '600' },
            a: {
              color: '#1565c0',
              textDecoration: 'none',
              hover: { textDecoration: 'underline' },
            },
          },
        },
        dark: {
          css: {
            color: '#e2e8f0', // Matches dark.text
            h1: { fontWeight: '700' },
            h2: { fontWeight: '600' },
            a: {
              color: '#90caf9',
              textDecoration: 'none',
              hover: { textDecoration: 'underline' },
            },
          },
        },
      },
    },
  },
  plugins: [tailwindTypography],
};
