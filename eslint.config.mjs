import ljharb from '@ljharb/eslint-config/flat';

export default [
	// the shared config's FlatCompat-converted ignores also ignore all dot-directories, which hides .github
	...ljharb.filter((c) => !(c.ignores && Object.keys(c).length === 1)),
	{ ignores: ['coverage/', '.nyc_output/'] },
	{
		rules: {
			'func-style': 'off',
			'no-extra-parens': 'off',
		},
	},
	{
		files: ['test/**'],
		rules: {
			'global-require': 'off',
			'max-depth': 'off',
			'max-lines-per-function': 'off',
			'no-negated-condition': 'off',
		},
	},
];
