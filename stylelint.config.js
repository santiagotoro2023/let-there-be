const tokensOnly = [
  '/color$/',
  'background',
  'fill',
  'stroke',
  'border-radius',
  'font-size',
  'font-family',
  'box-shadow',
  'z-index',
]

export default {
  extends: ['stylelint-config-standard'],
  plugins: ['stylelint-declaration-strict-value'],
  rules: {
    // CSS Modules are read as styles.camelCase.
    'selector-class-pattern': '^[a-z][a-zA-Z0-9]*$',
    'custom-property-empty-line-before': null,
    // Written as in DESIGN.md.
    'alpha-value-notation': 'number',
    'color-hex-length': 'long',
    'import-notation': 'string',
    'selector-pseudo-class-no-unknown': [true, { ignorePseudoClasses: ['global', 'local'] }],
    'color-no-hex': true,
    'function-disallowed-list': ['rgb', 'rgba', 'hsl', 'hsla', 'oklch', 'oklab', 'blur'],
    // People can change the look, so a value outside the tokens would not follow (docs/CUSTOMISING.md).
    'scale-unlimited/declaration-strict-value': [
      tokensOnly,
      {
        ignoreValues: [
          'transparent',
          'inherit',
          'currentcolor',
          'currentColor',
          'none',
          '0',
          'auto',
        ],
        disableFix: true,
      },
    ],
  },
  overrides: [
    {
      files: ['**/styles/tokens.css'],
      rules: {
        'color-no-hex': null,
        'function-disallowed-list': null,
        'scale-unlimited/declaration-strict-value': null,
      },
    },
  ],
}
