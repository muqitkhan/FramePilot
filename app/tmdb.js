(function(root) {
'use strict';

var credentialKey = 'framepilot-tmdb-credential-v1';
var cacheKey = 'framepilot-tmdb-catalog-v1';
var recentCacheKey = 'framepilot-tmdb-recent-v1';
var recentDays = 30;
function read(key) {
  try { return localStorage.getItem(key); } catch (error) { return null; }
}
var credential = read(credentialKey) || '';

function setCredential(value) {
  credential = value.trim();
  try {
    if (credential) localStorage.setItem(credentialKey, credential);
    else localStorage.removeItem(credentialKey);
    return true;
  } catch (error) { return false; }
}

function request(path) {
  return new Promise(function(resolve, reject) {
    if (!credential) { reject('Add a TMDB API Read Access Token in Settings.'); return; }
    var xhr = new XMLHttpRequest();
    var networkError = 'Network error. Check the TV internet connection and retry.';
    xhr.open('GET', 'https://api.themoviedb.org/3' + path);
    xhr.timeout = 10000;
    xhr.setRequestHeader('Authorization', 'Bearer ' + credential);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.onerror = xhr.ontimeout = function() { reject(networkError); };
    xhr.onload = function() {
      if (xhr.status === 401 || xhr.status === 403) {
        reject('TMDB rejected the token. Update it in Settings.');
      } else if (xhr.status === 429) {
        reject('TMDB rate limit reached. Try again later.');
      } else if (xhr.status < 200 || xhr.status >= 300) {
        reject(xhr.status ? 'TMDB is unavailable. Try again later.' : networkError);
      } else {
        try { resolve(JSON.parse(xhr.responseText)); }
        catch (error) { reject('TMDB returned an unreadable response.'); }
      }
    };
    try { xhr.send(); } catch (error) { reject(networkError); }
  });
}

function validNumber(value, minimum) {
  return Number.isSafeInteger(value) && value >= minimum;
}

function titles(data, forcedType) {
  if (!data || !Array.isArray(data.results)) throw 'TMDB returned an unreadable listing.';
  var seen = Object.create(null);
  return data.results.reduce(function(rows, item) {
    if (!item) return rows;
    var type = forcedType || item.media_type;
    if (item.adult || !validNumber(item.id, 1) || (type !== 'movie' && type !== 'tv')) return rows;
    var title = type === 'movie' ? item.title : item.name;
    var date = type === 'movie' ? item.release_date : item.first_air_date;
    var key = type + ':' + item.id;
    if (typeof title !== 'string' || !title.trim() || seen[key]) return rows;
    seen[key] = true;
    rows.push({
      key: key, id: item.id, type: type, title: title,
      date: typeof date === 'string' ? date : '',
      year: typeof date === 'string' && /^\d{4}-/.test(date) ? date.slice(0, 4) : '',
      rating: typeof item.vote_average === 'number' && item.vote_average > 0 && item.vote_average <= 10 ? item.vote_average.toFixed(1) : '',
      thumb: artwork(item.backdrop_path, 'w500'), poster: artwork(item.poster_path, 'w342'), backdrop: artwork(item.backdrop_path, 'w1280'), overview: typeof item.overview === 'string' ? item.overview : ''
    });
    return rows;
  }, []).slice(0, 24);
}

function artwork(path, size) {
  return typeof path === 'string' && /^\/[a-z0-9_.-]+$/i.test(path)
    ? 'https://image.tmdb.org/t/p/' + size + path : '';
}

function loadCache(key) {
  try {
    var cache = JSON.parse(read(key));
    return {
      movie: Array.isArray(cache.movie) ? cache.movie.slice(0, 24) : [],
      tv: Array.isArray(cache.tv) ? cache.tv.slice(0, 24) : []
    };
  } catch (error) { return {movie: [], tv: []}; }
}

function saveCache(key, cache) {
  try { localStorage.setItem(key, JSON.stringify(cache)); }
  catch (error) { /* Keep this session's catalog when storage is unavailable. */ }
}

function calendarDate(date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

function recentWindow(now) {
  var start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - recentDays + 1);
  return { start: calendarDate(start), end: calendarDate(now) };
}

function eligibleRecent(rows, type, window) {
  var seen = Object.create(null);
  return rows.filter(function(item) {
    if (!item || item.type !== type || !validNumber(item.id, 1) || typeof item.title !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(item.date) || item.date < window.start || item.date > window.end) return false;
    var parsed = new Date(item.date + 'T00:00:00Z');
    if (!isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== item.date || seen[item.id]) return false;
    seen[item.id] = true;
    return true;
  }).slice(0, 6);
}

root.FramePilotTMDB = {
  hasCredential: function() { return !!credential; },
  setCredential: setCredential,
  loadCache: function() { return loadCache(cacheKey); },
  saveCache: function(cache) { saveCache(cacheKey, cache); },
  loadRecent: function() { return loadCache(recentCacheKey); },
  saveRecent: function(cache) { saveCache(recentCacheKey, cache); },
  recentLineup: function(cache) {
    var range = recentWindow(new Date());
    var movies = eligibleRecent(cache.movie, 'movie', range);
    var shows = eligibleRecent(cache.tv, 'tv', range);
    var lineup = [];
    for (var i = 0; i < Math.max(movies.length, shows.length); i++) {
      if (movies[i]) lineup.push(movies[i]);
      if (shows[i]) lineup.push(shows[i]);
    }
    return lineup;
  },
  recent: function(type) {
    var range = recentWindow(new Date());
    var field = type === 'movie' ? 'primary_release_date' : 'first_air_date';
    return request('/discover/' + type + '?include_adult=false&sort_by=popularity.desc&' +
      field + '.gte=' + range.start + '&' + field + '.lte=' + range.end).then(function(data) {
      return eligibleRecent(titles(data, type), type, range);
    });
  },
  listing: function(type) {
    return request('/' + type + '/popular').then(function(data) { return titles(data, type); });
  },
  providerDirectory: function(type) {
    return request('/watch/providers/' + type + '?watch_region=US').then(function(data) {
      if (!data || !Array.isArray(data.results)) throw 'TMDB returned an unreadable provider directory.';
      return data.results.filter(function(row) {
        return row && validNumber(row.provider_id, 1) && typeof row.provider_name === 'string';
      }).map(function(row) {
        return { id:row.provider_id, name:row.provider_name, logo:artwork(row.logo_path, 'w185') };
      });
    });
  },
  providerPage: function(type, id, page) {
    var ids = Array.isArray(id) ? id : [id];
    if (!ids.length || !ids.every(function(value) { return validNumber(value, 1); }) ||
        !validNumber(page, 1)) return Promise.reject('Invalid provider page.');
    return request('/discover/' + type + '?watch_region=US&with_watch_providers=' + encodeURIComponent(ids.join('|')) +
      '&with_watch_monetization_types=flatrate&include_adult=false&page=' + page).then(function(data) {
      if (!data || data.page !== page || !validNumber(data.total_pages, 0)) throw 'TMDB returned an unreadable provider page.';
      var rows = titles(data, type);
      rows.forEach(function(row) {
        row.availability = { source:'TMDB', region:'US', monetization:'subscription', providerIds:ids };
        if (ids.length === 1) row.availability.providerId = ids[0];
      });
      return {rows:rows, next:page < Math.min(500, data.total_pages) ? page + 1 : null};
    });
  },
  availability: function(type, id) {
    return request('/' + type + '/' + id + '/watch/providers').then(function(data) {
      var us = data && data.results && data.results.US;
      return us && Array.isArray(us.flatrate) ? us.flatrate.map(function(p) { return p.provider_id; }) : [];
    });
  },
  search: function(query) {
    return request('/search/multi?include_adult=false&query=' + encodeURIComponent(query)).then(function(data) { return titles(data); });
  },
  episodeImage: function(path) { return artwork(path, 'w300'); },
  seasons: function(id) {
    return request('/tv/' + id).then(function(data) {
      if (!Array.isArray(data.seasons)) throw 'TMDB did not return season information.';
      return data.seasons.filter(function(s) { return s && validNumber(s.season_number, 0); });
    });
  },
  episodes: function(id, season) {
    return request('/tv/' + id + '/season/' + season).then(function(data) {
      if (!Array.isArray(data.episodes)) throw 'TMDB did not return episode information.';
      return data.episodes.filter(function(e) {
        return e && e.season_number === season && validNumber(e.episode_number, 1);
      });
    });
  }
};
})(this);
