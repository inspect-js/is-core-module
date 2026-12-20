'use strict';

/** @typedef {{ end: string }} ScheduleEntry */
/** @typedef {{ version: string }} Release */

/** @type {(url: string) => Promise<unknown>} */
function getJSON(url) {
	return fetch(url).then(function (response) {
		if (!response.ok) {
			throw new Error('GET ' + url + ' failed: ' + response.status);
		}
		return response.json();
	});
}

var today = new Date().toISOString().slice(0, 'YYYY-MM-DD'.length);

/** @type {(version: string) => string} */
function majorOf(version) {
	return version.split('.')[0];
}

/** @type {(releases: Release[], major: string) => string | undefined} */
function newestOf(releases, major) {
	// dist/index.json lists releases newest-first
	var newest = releases.find(function (release) {
		return majorOf(release.version) === major;
	});
	return newest && newest.version;
}

Promise.all([
	getJSON('https://raw.githubusercontent.com/nodejs/Release/main/schedule.json'),
	getJSON('https://nodejs.org/dist/index.json')
]).then(function (results) {
	var schedule = /** @type {Record<string, ScheduleEntry>} */ (results[0]);
	var releases = /** @type {Release[]} */ (results[1]);

	var scheduled = Object.keys(schedule).filter(function (major) {
		return schedule[major].end >= today;
	});
	// a new major can ship an alpha before nodejs/Release adds it to the schedule
	var unscheduled = releases.map(function (release) {
		return majorOf(release.version);
	}).filter(function (major) {
		return !schedule[major] && major !== 'v0';
	});

	/** @type {string[]} */
	var majors = [];
	scheduled.concat(unscheduled).forEach(function (major) {
		if (majors.indexOf(major) === -1) {
			majors.push(major);
		}
	});

	var versions = majors.map(function (major) {
		return newestOf(releases, major);
	}).filter(Boolean);

	process.stdout.write('versions=' + JSON.stringify(versions) + '\n');
});
