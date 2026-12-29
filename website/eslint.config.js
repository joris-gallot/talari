import antfu from '@antfu/eslint-config'

export default antfu(
  {
    typescript: true,
    astro: true,
    ignores: ['dist/**', '.astro/**'],
  },
  {
    rules: {
      // v10 default: splits every non-trivial ternary and inline list item over several lines.
      'antfu/reasonable-newline': 'off',
    },
  },
)
