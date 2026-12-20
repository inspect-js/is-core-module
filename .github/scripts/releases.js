'use strict';

/** @typedef {{ version: string, date: string, files: string[] }} Release */
/** @typedef {{ end: string }} ScheduleEntry */
/** @typedef {[number, number, number]} Triple */

/** @type {(url: string) => Promise<unknown>} */
function getJSON(url) {
	return fetch(url).then(function (response) {
		if (!response.ok) {
			throw new Error('GET ' + url + ' failed: ' + response.status);
		}
		return response.json();
	});
}

// matches index.js: only the first three numeric parts count, so 27.0.0-alpha.0.4.0 is 27.0.0
/** @type {(version: string) => Triple} */
function toTriple(version) {
	var parts = version.replace(/^v/, '').split('.');
	return [
		parseInt(parts[0] || '0', 10),
		parseInt(parts[1] || '0', 10),
		parseInt(parts[2] || '0', 10)
	];
}

/** @type {(a: Triple, b: Triple) => number} */
function compareTriples(a, b) {
	return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

/** @type {(version: string) => string} */
function majorOf(version) {
	return 'v' + toTriple(version)[0];
}

/** @type {(a: string, b: string) => number} */
function compareStrings(a, b) {
	if (a === b) {
		return 0;
	}
	return a < b ? -1 : 1;
}

/** @type {(a: Release, b: Release) => number} */
function compareReleases(a, b) {
	return compareTriples(toTriple(a.version), toTriple(b.version)) || compareStrings(a.date, b.date);
}

/** @type {() => Promise<Release[]>} */
function getReleases() {
	return getJSON('https://nodejs.org/dist/index.json').then(function (releases) {
		return /** @type {Release[]} */ (releases).slice().sort(compareReleases);
	});
}

/** @type {(list: string[], item: string) => string[]} */
function addUnique(list, item) {
	if (list.indexOf(item) === -1) {
		list.push(item);
	}
	return list;
}

/** @type {(schedule: Record<string, ScheduleEntry>, releases: Release[], today: string) => string[]} */
function supportedMajors(schedule, releases, today) {
	var scheduled = Object.keys(schedule).filter(function (major) {
		return schedule[major].end >= today;
	});
	// a new major can ship an alpha before nodejs/Release adds it to the schedule
	var unscheduled = releases.map(function (release) {
		return majorOf(release.version);
	}).filter(function (major) {
		return !schedule[major] && major !== 'v0';
	});
	return scheduled.concat(unscheduled).reduce(addUnique, /** @type {string[]} */ ([]));
}

/** @type {(releases: Release[], today: string) => Promise<string[]>} */
function getSupportedMajors(releases, today) {
	return getJSON('https://raw.githubusercontent.com/nodejs/Release/main/schedule.json').then(function (schedule) {
		return supportedMajors(/** @type {Record<string, ScheduleEntry>} */ (schedule), releases, today);
	});
}

/** @type {(releases: Release[], major: string) => Release[]} */
function inMajor(releases, major) {
	return releases.filter(function (release) {
		return majorOf(release.version) === major;
	});
}

module.exports = {
	compareTriples: compareTriples,
	getReleases: getReleases,
	getSupportedMajors: getSupportedMajors,
	inMajor: inMajor,
	majorOf: majorOf,
	toTriple: toTriple
};
