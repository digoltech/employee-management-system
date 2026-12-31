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
        // Sage and charcoal workspace palette
        primary: {
          DEFAULT: '#426b50', // Material Blue-800
          light: '#b8cdb0', // Material Blue-200 / sky-300 equivalent
          dark: '#2d4d37', // Material Blue-900 / dark blue
        },
        secondary: {
          DEFAULT: '#61795c', // Sky-600
          light: '#dce6d3', // Sky-300
          dark: '#42613d', // Sky-700
        },
        success: '#426b50',
        warning: '#b58942',
        danger: '#a74440',
        info: '#61795c',

        light: {
          bg: '#F7F8F5',
          card: '#FFFFFF',
          text: '#263A33',
          border: '#DFE5DC',
        },
        dark: {
          bg: '#17221B',
          card: '#243128',
          text: '#E7EDE3',
          border: '#4A5D4D',
        },
      },

      fontFamily: {
        sans: ['var(--font-primary)', 'ui-sans-serif', 'system-ui'],
        secondary: ['var(--font-primary)', 'ui-sans-serif', 'system-ui'],
        tertiary: ['var(--font-primary)', 'ui-sans-serif', 'system-ui'],
        mono: ['Fira Code', 'ui-monospace', 'monospace'],
      },

      boxShadow: {
        card: '0 4px 12px rgba(0, 0, 0, 0.15)',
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
            color: '#263A33', // Matches light.text
            h1: { fontWeight: '700' },
            h2: { fontWeight: '600' },
            a: {
              color: '#426b50',
              textDecoration: 'none',
              hover: { textDecoration: 'underline' },
            },
          },
        },
        dark: {
          css: {
            color: '#E7EDE3', // Matches dark.text
            h1: { fontWeight: '700' },
            h2: { fontWeight: '600' },
            a: {
              color: '#b8cdb0',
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
