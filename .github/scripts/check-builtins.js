'use strict';

// must run with no node flags, so that flag-gated modules count as unavailable

var path = require('path');
var Module = require('module');

var root = path.resolve(process.argv[2] || '.');
var isCore = require(path.join(root, 'index.js'));
var data = require(path.join(root, 'core.json'));

if (typeof Module.isBuiltin !== 'function') {
	throw new TypeError('module.isBuiltin is required (node ^16.17 || >= 18.6); got ' + process.version);
}

var prefix = 'node:';

/** @type {(name: string) => string} */
function strip(name) {
	return name.indexOf(prefix) === 0 ? name.slice(prefix.length) : name;
}

// every builtin id compiled into this binary, flagged or not
/** @type {string[]} */
var natives = [];
try {
	natives = Object.keys(/** @type {{ binding(name: string): object }} */ (/** @type {unknown} */ (process)).binding('natives')).filter(function (id) {
		return id.indexOf('internal/') !== 0 && id !== 'config' && id !== 'configs';
	});
} catch (e) {
	process.stderr.write('process.binding(\'natives\') unavailable; falling back to builtinModules: ' + (e instanceof Error ? e.message : String(e)) + '\n');
}

/** @type {Record<string, boolean>} */
var seen = {};
/** @type {string[]} */
var bases = [];
natives.concat(Module.builtinModules, Object.keys(data)).forEach(function (name) {
	var base = strip(name);
	if (!Object.prototype.hasOwnProperty.call(seen, base)) {
		seen[base] = true;
		bases.push(base);
	}
});
bases.sort();

/** @type {string[]} */
var added = [];
/** @type {string[]} */
var removed = [];
bases.forEach(function (base) {
	[base, prefix + base].forEach(function (specifier) {
		var actual = Module.isBuiltin(specifier);
		var expected = isCore(specifier);
		if (actual && !expected) {
			added.push(specifier);
		} else if (expected && !actual) {
			removed.push(specifier);
		}
	});
});

var flagged = natives.filter(function (id) {
	return !Module.isBuiltin(id) && !Module.isBuiltin(prefix + id);
}).sort();

process.stdout.write(JSON.stringify({
	added: added,
	flagged: flagged,
	removed: removed,
	version: process.version
}) + '\n');

if (added.length > 0 || removed.length > 0) {
	process.exitCode = 1;
}
