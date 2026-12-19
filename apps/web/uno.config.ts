import { defineConfig, presetWind3, presetAttributify, presetIcons } from 'unocss';

/**
 * UnoCSS 配置：theme.colors.sky 映射 src/styles/theme.css 的天蓝色 CSS 变量，
 * 页面内可用 text-sky-600 / bg-sky-50 等原子类引用主题色。
 */
export default defineConfig({
  presets: [presetWind3(), presetAttributify(), presetIcons()],
  shortcuts: {
    'flex-center': 'flex items-center justify-center',
    'flex-between': 'flex items-center justify-between',
    'section-py': 'py-16 sm:py-20 lg:py-24',
    container: 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8',
  },
  theme: {
    colors: {
      sky: {
        50: 'var(--sky-50)',
        100: 'var(--sky-100)',
        200: 'var(--sky-200)',
        300: 'var(--sky-300)',
        400: 'var(--sky-400)',
        500: 'var(--sky-500)',
        600: 'var(--sky-600)',
        700: 'var(--sky-700)',
        800: 'var(--sky-800)',
        900: 'var(--sky-900)',
      },
    },
    fontFamily: {
      sans: [
        'system-ui',
        '-apple-system',
        'PingFang SC',
        'Microsoft YaHei',
        'Segoe UI',
        'Roboto',
        'sans-serif',
      ],
    },
  },
});
