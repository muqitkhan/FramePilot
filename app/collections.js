(function(root) {
'use strict';

var providers = [
  ['Netflix'], ['Amazon Prime Video'], ['Disney Plus', 'Disney+'],
  ['Apple TV+', 'Apple TV Plus', 350], ['Hulu'], ['HBO Max', 'Max'],
  ['Paramount Plus', 2303, 2616], ['Peacock Premium'], ['Crunchyroll'],
  ['Starz'], ['AMC+', 'AMC Plus'], ['MGM Plus', 'MGM+'],
  ['Discovery Plus', 'Discovery+', 'Discovery +'], ['Brit Box', 'BritBox'],
  ['Shudder'], ['Mubi']
];
var api = root.FramePilotTMDB;
var prefix = 'framepilot-provider-us-v1:';
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; }
  catch (error) { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch (error) { /* Keep the active session usable. */ }
}
var directory = read(prefix + 'directory', {});
var inflight = Object.create(null);
var cachedShelves = Object.create(null);
var watchKey = 'framepilot-continue-v1';
var watch = read(watchKey, []);
if (!Array.isArray(watch)) watch = [];
var lastWatchWrite = 0;
var watchDirty = false;

function flushProgress() {
  if (!watchDirty) return;
  save(watchKey, watch);
  lastWatchWrite = Date.now();
  watchDirty = false;
}

function providerFor(type, index) {
  var entry = providers[index];
  var rows = directory[type] || [];
  var id = entry.find(function(value) { return typeof value === 'number'; });
  if (id) return rows.find(function(row) { return row.id === id; });
  return rows.find(function(row) {
    return entry.some(function(name) { return String(name).toLowerCase() === row.name.toLowerCase(); });
  });
}

function getDirectory(type, force) {
  if (inflight[type]) return inflight[type];
  if (!force && directory[type]) return Promise.resolve();
  if (!api.hasCredential()) return Promise.reject('Add a TMDB token in Settings.');
  inflight[type] = api.providerDirectory(type).then(function(rows) {
    directory[type] = rows;
    save(prefix + 'directory', directory);
  });
  inflight[type].then(function() { delete inflight[type]; }, function() { delete inflight[type]; });
  return inflight[type];
}

function shelf(index, type) {
  var key = prefix + index + ':' + type;
  if (!cachedShelves[key]) cachedShelves[key] = read(key, {rows:[], next:null});
  return cachedShelves[key];
}

function page(index, type, number) {
  if (!api.hasCredential()) return Promise.reject('Add a TMDB token in Settings.');
  return getDirectory(type, false).then(function() {
    var provider = providerFor(type, index);
    if (!provider) return { rows:[], next:null };
    var ids = providers[index].filter(function(value) { return typeof value === 'number'; })
      .filter(function(id) { return directory[type].some(function(row) { return row.id === id; }); });
    return api.providerPage(type, ids.length > 1 ? ids : provider.id, number);
  }).then(function(result) {
    var previous = shelf(index, type);
    var key = prefix + index + ':' + type;
    var combined = number > 1 ? previous.rows.concat(result.rows) : result.rows;
    var seen = Object.create(null);
    var rows = combined.filter(function(row) {
      if (seen[row.key]) return false;
      seen[row.key] = true;
      return true;
    });
    cachedShelves[key] = { rows:rows, next:result.next };
    // Bound the offline snapshot without changing the active browsing session.
    if (rows.length <= 120) save(key, cachedShelves[key]);
    return cachedShelves[key];
  });
}

function playbackKey(item, season, episode) {
  return item.type + ':' + item.id + (item.type === 'tv' ? ':' + season + ':' + episode : '');
}

function saveProgress(session, seconds, duration, event) {
  if (!session || !session.item) return;
  var key = playbackKey(session.item, session.season, session.episode);
  if (event === 'ended') {
    session.completed = true;
    remove(key);
    return;
  }
  if (session.completed || (event !== 'timeupdate' && event !== 'pause') ||
      typeof seconds !== 'number' || !isFinite(seconds) || seconds < 1 ||
      (typeof duration === 'number' && isFinite(duration) && duration > 0 && seconds > duration)) return;
  var position = Math.floor(seconds);
  watch = [{ key:key, item:session.item, season:session.season, episode:session.episode,
    seconds:position, updatedAt:Date.now() }].concat(watch.filter(function(row) {
    return row.key !== key;
  })).slice(0, 30);
  watchDirty = true;
  if (event === 'pause' || Date.now() - lastWatchWrite >= 5000) flushProgress();
}

function remove(key) {
  watch = watch.filter(function(row) { return row.key !== key; });
  watchDirty = true;
  flushProgress();
}

root.FramePilotCollections = {
  names: providers.map(function(row) { return row[0]; }),
  providerFor: providerFor,
  directory: getDirectory,
  shelf: shelf,
  page: page,
  saveProgress: saveProgress,
  flushProgress: flushProgress,
  remove: remove,
  watching: function() { return watch.slice().sort(function(a,b) { return b.updatedAt - a.updatedAt; }); }
};
})(this);
