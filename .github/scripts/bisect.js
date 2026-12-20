'use strict';

var childProcess = require('child_process');
var fs = require('fs');
var os = require('os');
var path = require('path');

var releasesLib = require('./releases');

/** @import { Release } from './releases' */
/** @typedef {{ added: string[], removed: string[], version: string }} Report */
/** @typedef {{ releases: Release[], specifier: string, target: boolean }} Search */

var reportPath = process.argv[2];
if (!reportPath) {
	throw new TypeError('usage: node bisect.js <path to check-builtins.js JSON output>');
}

/** @type {Report} */
var report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
var specifiers = report.added.concat(report.removed);
var major = releasesLib.majorOf(report.version);

// a directory laid out like nvm's (`<version>/bin/node`), to probe local binaries instead of downloading them
var localDir = process.env.BISECT_NODE_DIR;
var platform = process.platform + '-' + process.arch;
var downloadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'is-core-module-bisect-'));

/** @type {(name: string, buffer: ArrayBuffer) => string} */
function extract(name, buffer) {
	var tarball = path.join(downloadDir, name + '.tar.xz');
	fs.writeFileSync(tarball, Buffer.from(buffer));
	childProcess.execFileSync('tar', [
		'-xJf',
		tarball,
		'-C',
		downloadDir
	]);
	fs.unlinkSync(tarball);
	return path.join(downloadDir, name);
}

/** @type {(version: string) => Promise<{ binary: string, cleanup: string | null }>} */
function getBinary(version) {
	var local = localDir && path.join(localDir, version, 'bin', 'node');
	if (local && fs.existsSync(local)) {
		return Promise.resolve({ binary: local, cleanup: null });
	}
	var name = 'node-' + version + '-' + platform;
	return fetch('https://nodejs.org/dist/' + version + '/' + name + '.tar.xz').then(function (response) {
		if (!response.ok) {
			throw new Error('downloading ' + name + ' failed: ' + response.status);
		}
		return response.arrayBuffer();
	}).then(function (buffer) {
		var dir = extract(name, buffer);
		return { binary: path.join(dir, 'bin', 'node'), cleanup: dir };
	});
}

var probeScript = [
	'var M = require("module");',
	'var r = {};',
	JSON.stringify(specifiers) + '.forEach(function (s) { r[s] = M.isBuiltin(s); });',
	'process.stdout.write(JSON.stringify(r));'
].join(' ');

/** @type {Record<string, Promise<Record<string, boolean>>>} */
var probes = {};

/** @type {(version: string) => Promise<Record<string, boolean>>} */
function probe(version) {
	if (!probes[version]) {
		probes[version] = getBinary(version).then(function (result) {
			var output = childProcess.execFileSync(result.binary, ['-e', probeScript], { encoding: 'utf8' });
			if (result.cleanup) {
				fs.rmSync(result.cleanup, { force: true, recursive: true });
			}
			process.stderr.write('probed ' + version + ': ' + output + '\n');
			return /** @type {Record<string, boolean>} */ (JSON.parse(output));
		});
	}
	return probes[version];
}

// finds the earliest release in [lo, hi] whose state matches hi's, assuming one transition within the major
/** @type {(search: Search, lo: number, hi: number) => Promise<number>} */
function bisect(search, lo, hi) {
	if (lo >= hi) {
		return Promise.resolve(hi);
	}
	var mid = Math.floor((lo + hi) / 2);
	return probe(search.releases[mid].version).then(function (result) {
		return result[search.specifier] === search.target
			? bisect(search, lo, mid)
			: bisect(search, mid + 1, hi);
	});
}

/** @type {(search: Search, first: number, result: Record<string, boolean>) => string} */
function describe(search, first, result) {
	var releases = search.releases;
	var state = search.target ? 'available without flags' : 'unavailable';
	var prefix = '- `' + search.specifier + '`: ' + state;
	if (result[search.specifier] !== search.target) {
		return prefix + ' in ' + report.version + ', but not monotonic within ' + major + '; check manually';
	}
	if (first === 0) {
		return prefix + ' since ' + releases[0].version + ', the first ' + major + ' release; check earlier majors';
	}
	return prefix + ' since ' + releases[first].version + ' (not in ' + releases[first - 1].version + ')';
}

/** @type {(releases: Release[], hi: number, specifier: string) => Promise<string>} */
function findFirst(releases, hi, specifier) {
	var search = {
		releases: releases,
		specifier: specifier,
		target: report.added.indexOf(specifier) > -1
	};
	return bisect(search, 0, hi).then(function (first) {
		return probe(releases[first].version).then(function (result) {
			return describe(search, first, result);
		});
	});
}

/** @type {(releases: Release[]) => Promise<string[]>} */
function findAll(releases) {
	var hi = releases.findIndex(function (release) {
		return release.version === report.version;
	});
	if (hi === -1) {
		throw new Error(report.version + ' not found in dist/index.json');
	}
	/** @type {string[]} */
	var lines = [];
	/** @type {(index: number) => Promise<string[]>} */
	function step(index) {
		if (index >= specifiers.length) {
			return Promise.resolve(lines);
		}
		return findFirst(releases, hi, specifiers[index]).then(function (line) {
			lines.push(line);
			return step(index + 1);
		});
	}
	return step(0);
}

releasesLib.getReleases().then(function (releases) {
	return findAll(releasesLib.inMajor(releases, major));
}).then(function (lines) {
	process.stdout.write('\n### first ' + major + ' release with each change\n\n' + lines.join('\n') + '\n');
})['finally'](function () {
	fs.rmSync(downloadDir, { force: true, recursive: true });
});
