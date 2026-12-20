'use strict';

var path = require('path');

var releasesLib = require('./releases');

/** @import { Release, Triple } from './releases' */
/** @typedef {Record<string, { bound: Triple, modules: string[] }>} Bounds */

var recentDays = 7;
var msPerDay = 864e5;
var dateLength = 'YYYY-MM-DD'.length;
var now = Date.now();
var today = new Date(now).toISOString().slice(0, dateLength);
var recentCutoff = new Date(now - (recentDays * msPerDay)).toISOString().slice(0, dateLength);

/** @type {Record<string, boolean | string | string[]>} */
var data = require(path.join(__dirname, '..', '..', 'core.json'));

/** @type {(specifiers: string | string[]) => string[]} */
function comparatorsOf(specifiers) {
	return /** @type {string[]} */ ([]).concat(specifiers).join(' && ').split(' && ');
}

/** @type {(comparator: string) => Triple} */
function boundOf(comparator) {
	var parts = comparator.split(' ');
	return releasesLib.toTriple(parts[parts.length - 1]);
}

/** @type {() => Bounds} */
function collectBounds() {
	/** @type {Bounds} */
	var bounds = {};
	/** @type {(bound: Triple, mod: string) => void} */
	function addBound(bound, mod) {
		var key = bound.join('.');
		if (!bounds[key]) {
			bounds[key] = { bound: bound, modules: [] };
		}
		if (bounds[key].modules.indexOf(mod) === -1) {
			bounds[key].modules.push(mod);
		}
	}
	Object.keys(data).forEach(function (mod) {
		var specifiers = data[mod];
		if (typeof specifiers !== 'boolean') {
			comparatorsOf(specifiers).map(boundOf).forEach(function (bound) {
				addBound(bound, mod);
			});
		}
	});
	return bounds;
}

/** @type {(releases: Release[], bound: Triple) => { before: Release | undefined, atOrAfter: Release | undefined }} */
function aroundBound(releases, bound) {
	var before = releases.filter(function (release) {
		return releasesLib.compareTriples(releasesLib.toTriple(release.version), bound) < 0;
	});
	var atOrAfter = releases.filter(function (release) {
		return releasesLib.compareTriples(releasesLib.toTriple(release.version), bound) >= 0;
	});
	return {
		atOrAfter: atOrAfter[0],
		before: before[before.length - 1]
	};
}

/** @type {(releases: Release[], majors: string[]) => Record<string, string[]>} */
function chooseVersions(releases, majors) {
	/** @type {Record<string, string[]>} */
	var reasons = {};
	/** @type {(release: Release | undefined, reason: string) => void} */
	function add(release, reason) {
		if (release) {
			reasons[release.version] = (reasons[release.version] || []).concat(reason);
		}
	}

	majors.forEach(function (major) {
		var releasesInMajor = releasesLib.inMajor(releases, major);
		add(releasesInMajor[releasesInMajor.length - 1], 'newest ' + major);
	});

	releases.forEach(function (release) {
		if (release.date >= recentCutoff) {
			add(release, 'released ' + release.date);
		}
	});

	var bounds = collectBounds();
	Object.keys(bounds).forEach(function (key) {
		if (majors.indexOf('v' + bounds[key].bound[0]) > -1) {
			var label = 'bound ' + key + ' (' + bounds[key].modules.join(', ') + ')';
			var around = aroundBound(releases, bounds[key].bound);
			add(around.before, 'last before ' + label);
			add(around.atOrAfter, 'first at ' + label);
		}
	});

	return reasons;
}

/** @type {(release: Release) => boolean} */
function hasLinuxBinary(release) {
	return release.files.indexOf('linux-x64') > -1;
}

/** @type {(allReleases: Release[], majors: string[]) => void} */
function output(allReleases, majors) {
	var releases = allReleases.filter(function (release) {
		return hasLinuxBinary(release) && majors.indexOf(releasesLib.majorOf(release.version)) > -1;
	});
	var reasons = chooseVersions(releases, majors);
	var versions = releases.map(function (release) {
		return release.version;
	}).filter(function (version) {
		return Object.prototype.hasOwnProperty.call(reasons, version);
	});

	versions.forEach(function (version) {
		process.stderr.write(version + ': ' + reasons[version].join('; ') + '\n');
	});
	process.stdout.write('versions=' + JSON.stringify(versions) + '\n');
}

releasesLib.getReleases().then(function (releases) {
	return releasesLib.getSupportedMajors(releases, today).then(function (majors) {
		output(releases, majors);
	});
});
