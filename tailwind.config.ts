import type { Config } from 'tailwindcss'

// Espaço: só 4, 8, 16, 24 e 32px. Vale para padding, margin, gap e space-*; largura
// e altura seguem a escala do Tailwind. Classe fora daqui não gera CSS.
const espaco = { 0: '0px', 1: '4px', 2: '8px', 4: '16px', 6: '24px', 8: '32px' }

const config: Config = {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    // `afixo` não é respiro: é o lugar do R$, do % e do botão limpar dentro do campo.
    padding: { ...espaco, afixo: '44px', 'afixo-duplo': '84px' },
    margin: { auto: 'auto', ...espaco },
    gap: espaco,
    space: espaco,
    // Texto: cinco tamanhos. 12 apoio, 14 corpo, 16 nome de item e campo, 20 título,
    // 32 o elemento dominante da tela (um por tela). `icone-*` é só para ícone.
    fontSize: {
      xs: ['12px', '18px'],
      sm: ['14px', '21px'],
      base: ['16px', '24px'],
      xl: ['20px', '28px'],
      '3xl': ['32px', '40px'],
      'icone-sm': ['16px', '1'],
      'icone-md': ['20px', '1'],
      'icone-lg': ['24px', '1'],
      'icone-xl': ['40px', '1'],
    },
    fontWeight: { normal: '400', medium: '500', semibold: '600' },
    fontFamily: {
      sans: ['Inter Variable', 'Inter', 'system-ui', 'sans-serif'],
    },
    extend: {
      colors: {
        'on-surface-variant': '#c7c4d7',
        'surface-container-low': '#1b1b20',
        'on-primary-fixed': '#07006c',
        'surface-container-highest': '#35343a',
        'on-primary': '#1000a9',
        'surface-container-high': '#2a292f',
        'inverse-primary': '#494bd6',
        'surface-tint': '#c0c1ff',
        'on-surface': '#e4e1e9',
        'primary-fixed': '#e1e0ff',
        'secondary-container': '#3a4a5f',
        'on-primary-container': '#0d0096',
        'on-secondary': '#213145',
        'on-background': '#e4e1e9',
        'background': '#131318',
        'primary': '#c0c1ff',
        'surface-variant': '#35343a',
        'tertiary-container': '#00a74b',
        'surface-dim': '#131318',
        'outline-variant': '#464554',
        'on-error': '#690005',
        'outline': '#908fa0',
        'on-secondary-container': '#a9bad3',
        'primary-container': '#8083ff',
        'error': '#ffb4ab',
        'error-container': '#93000a',
        'on-error-container': '#ffdad6',
        'tertiary': '#4ae176',
        'warning': '#facc15',
        'surface': '#131318',
        'tertiary-fixed': '#6bff8f',
        'surface-container': '#1f1f25',
        'surface-container-lowest': '#0e0e13',
        'secondary': '#b7c8e1',
        'primary-fixed-dim': '#c0c1ff',
        'inverse-on-surface': '#303036',
        'surface-bright': '#39383e',
        'on-tertiary': '#003915',
      },
      backdropBlur: {
        xl: '20px',
      },
      keyframes: {
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideIn: {
          '0%': { opacity: '0', transform: 'translateX(20px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        badgeGreen: {
          '0%': { transform: 'scale(1)' },
          '50%': { transform: 'scale(1.15)' },
          '100%': { transform: 'scale(1)' },
        },
      },
      animation: {
        shimmer: 'shimmer 1.5s infinite linear',
        fadeIn: 'fadeIn 0.3s ease-out',
        slideIn: 'slideIn 0.3s ease-out',
        badgeGreen: 'badgeGreen 0.4s ease-out',
      },
    },
  },
  plugins: [],
}

export default config
