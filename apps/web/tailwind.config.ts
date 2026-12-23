import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        cosmos: {
          50: '#eef2ff',
          100: '#d8dfff',
          200: '#b4bfff',
          300: '#8b99ff',
          400: '#6366f1',
          500: '#3b3f8a',
          600: '#252966',
          700: '#1a234d',
          800: '#111736',
          900: '#0a0e21',
          950: '#050711',
        },
        neon: {
          cyan: '#06b6d4',
          violet: '#8b5cf6',
          pink: '#ec4899',
          orange: '#f97316',
          emerald: '#10b981',
          lime: '#84cc16',
          red: '#ef4444',
          gold: '#eab308',
        },
      },
      boxShadow: {
        'neon-violet': '0 0 24px -4px rgba(139, 92, 246, 0.45)',
        'neon-cyan': '0 0 24px -4px rgba(6, 182, 212, 0.45)',
        'neon-pink': '0 0 24px -4px rgba(236, 72, 153, 0.45)',
        'neon-emerald': '0 0 24px -4px rgba(16, 185, 129, 0.45)',
        'neon-gold': '0 0 24px -4px rgba(234, 179, 8, 0.45)',
        'glow-lg': '0 0 60px -12px rgba(139, 92, 246, 0.3), 0 0 30px -8px rgba(6, 182, 212, 0.25)',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-8px)' },
        },
        'pulse-glow': {
          '0%, 100%': { opacity: '0.6' },
          '50%': { opacity: '1' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        'slide-up': {
          '0%': { transform: 'translateY(16px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        'slide-down': {
          '0%': { transform: 'translateY(-16px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        'glow-pulse': {
          '0%, 100%': { boxShadow: '0 0 20px -4px rgba(139, 92, 246, 0.4)' },
          '50%': { boxShadow: '0 0 40px -4px rgba(6, 182, 212, 0.6)' },
        },
      },
      animation: {
        float: 'float 3s ease-in-out infinite',
        'pulse-glow': 'pulse-glow 2s ease-in-out infinite',
        shimmer: 'shimmer 2s linear infinite',
        'slide-up': 'slide-up 0.3s ease-out',
        'slide-down': 'slide-down 0.3s ease-out',
        'glow-pulse': 'glow-pulse 3s ease-in-out infinite',
      },
      backgroundImage: {
        'radial-glow': 'radial-gradient(ellipse at center, rgba(139, 92, 246, 0.15) 0%, transparent 70%)',
        'mesh-gradient': 'radial-gradient(at 40% 20%, rgba(139, 92, 246, 0.12) 0%, transparent 50%), radial-gradient(at 80% 0%, rgba(6, 182, 212, 0.12) 0%, transparent 50%), radial-gradient(at 0% 50%, rgba(236, 72, 153, 0.08) 0%, transparent 50%)',
      },
    },
  },
  plugins: [],
};

export default config;
