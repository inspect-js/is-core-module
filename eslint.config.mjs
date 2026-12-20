import json from '@eslint/json';
import ljharb from '@ljharb/eslint-config/flat';

const jsFiles = [
	'**/*.js',
	'**/*.mjs',
	'**/*.cjs',
];

export default [
	// the shared config's FlatCompat-converted ignores also ignore all dot-directories, which hides .github
	...ljharb
		.filter((c) => !(c.ignores && Object.keys(c).length === 1))
		// the shared config's JS rules would otherwise also apply to JSON files
		.map((c) => (c.files ? c : { ...c, files: jsFiles })),
	{ ignores: ['coverage/', '.nyc_output/'] },
	{
		files: jsFiles,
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
	{
		files: ['*.json'],
		language: 'json/json',
		plugins: { json },
		rules: {
			'json/no-duplicate-keys': 'error',
		},
	},
];
