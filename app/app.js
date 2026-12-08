(function(){'use strict';
var root=document.getElementById('app'),screen='menu',inset=0,selected=0,slow=false,missing=false,generation=0,active=0,queue=[],delays=[],events=[],player=null,timer=null,locked=false,confirmed=false,storage=true,playbackEpoch=0,lastVidyTime=null,fixtureFilter='all',fixtureQuery='',fixtureIndex=0,fixtureSeason=0,fixtureEpisode=0;
var fixtureTitles=[{title:'The Calibration Journey',type:'movie',year:2020,description:'Original diagnostic fixture. The local widescreen clip stands in for a movie.',seasons:[]},{title:'The Test Signal',type:'show',year:2021,description:'Original diagnostic fixture. Episodes use the bundled local clips.',seasons:[{number:0,episodes:[{number:1,title:'Special: Alignment',clip:'fourthree'}]},{number:1,episodes:[{number:1,title:'First Light',clip:'wide'},{number:2,title:'Four Corners',clip:'fourthree'}]}]}];
var core = window.CatalogCore;
var fixtureSources = ['Fixture A', 'Fixture B'];
var fixtureOutages = [false, false];
var fixturePages = [[], []];
var fixtureDepth = [1, 1];
var cachedEpisode = false;
var publishedEpisode = false;
var fixtureRefreshInterval = 30000;
var addedEpisode = { number: 3, title: 'After the Signal', clip: 'wide' };
var fixtureCatalog = [];
var selectedOffer = null;
var fixtureCacheKey = 'tvdiag-fixture-catalog-v1';

// Fixtures are immutable and bundled. The loaded page count reconstructs each
// cached snapshot without storing duplicate metadata or any playback URL.
try {
  var snapshot = JSON.parse(localStorage.getItem(fixtureCacheKey));
  if (snapshot && Array.isArray(snapshot.depth) && Array.isArray(snapshot.outages)) {
    cachedEpisode = snapshot.addedEpisode === true;
    publishedEpisode = cachedEpisode;
    fixtureSources.forEach(function(_, index) {
      if (snapshot.depth[index] === 2) fixtureDepth[index] = 2;
      fixtureOutages[index] = snapshot.outages[index] === true;
    });
  }
} catch (error) {
  // Bundled fixture pages remain available when storage is disabled or corrupt.
}

function saveFixtureSnapshot() {
  try {
    localStorage.setItem(fixtureCacheKey, JSON.stringify({
      depth: fixtureDepth,
      outages: fixtureOutages,
      addedEpisode: cachedEpisode
    }));
  } catch (error) {
    // The current session can still use its in-memory snapshot.
  }
}

function readFixturePages(index) {
  var movie = Object.assign({}, fixtureTitles[0], {
    edition: 'Original cut',
    ids: { fixture: 'journey' },
    offer: { source: fixtureSources[index], language: 'English', clip: 'wide' }
  });
  if (index === 0) {
    movie.offer.resolution = 720;
    var sequel = {
      title: 'Beyond the Test Signal',
      type: 'movie',
      year: 2022,
      edition: 'Original cut',
      ids: { fixture: 'beyond-signal' },
      description: 'Original fixture from the second catalog page.',
      offer: { source: fixtureSources[index], language: 'English', clip: 'wide', resolution: 720 }
    };
    var series = fixtureTitles[1];
    if (cachedEpisode) {
      series = Object.assign({}, series, {
        seasons: series.seasons.map(function(season) {
          return season.number === 1 ? Object.assign({}, season, {
            episodes: season.episodes.concat(addedEpisode)
          }) : season;
        })
      });
    }
    return [[movie, series], [sequel]];
  }

  var alternateCut = Object.assign({}, movie, {
    edition: 'Alternate cut',
    offer: { source: fixtureSources[index], language: 'English', clip: 'fourthree' }
  });
  var alternateLanguage = Object.assign({}, movie, {
    offer: { source: fixtureSources[index], language: 'Spanish (fixture label)', clip: 'wide' }
  });
  return [[movie, alternateCut], [alternateLanguage]];
}

function restoreFixtureSource(index) {
  fixturePages[index] = [].concat.apply([], readFixturePages(index).slice(0, fixtureDepth[index]));
}

function refreshFixtureSource(index) {
  if (fixtureOutages[index]) return;
  if (index === 0 && publishedEpisode) cachedEpisode = true;
  restoreFixtureSource(index);
  rebuildFixtureCatalog();
  saveFixtureSnapshot();
}

function rebuildFixtureCatalog() {
  fixtureCatalog = [];
  fixturePages.forEach(function(page) {
    page.forEach(function(title) {
      var match = fixtureCatalog.find(function(item) { return core.sameTitle(item, title); });
      if (!match) {
        match = Object.assign({}, title, { offers: [] });
        fixtureCatalog.push(match);
      }
      if (title.offer) match.offers.push(title.offer);
    });
  });
}
fixtureSources.forEach(function(_, index) { restoreFixtureSource(index); });
rebuildFixtureCatalog();

function refreshFixturesAutomatically() {
  var hadEpisode = cachedEpisode;
  fixtureSources.forEach(function(_, index) { refreshFixtureSource(index); });
  // Append new rows in place. Existing controls, focus and players keep their nodes.
  if (!hadEpisode && cachedEpisode && screen === 'fixture-season') {
    var season = fixtureCatalog[fixtureIndex].seasons[fixtureSeason];
    var episodes = root.querySelector('[data-episode-list]');
    if (season.number === 1 && episodes) {
      episodes.appendChild(fixtureEpisodeButton(addedEpisode, season.episodes.length - 1));
    }
  }
}

function publishFixtureEpisode() {
  publishedEpisode = true;
  this.textContent = 'Fixture episode queued for refresh';
}

function fixtureSourceControls() {
  fixtureSources.forEach(function(source, index) {
    var controls = document.createElement('div');
    controls.appendChild(button(source + (fixtureOutages[index] ? ' • Restore connection' : ' • Simulate outage'), function() {
      fixtureOutages[index] = !fixtureOutages[index];
      refreshFixtureSource(index);
      saveFixtureSnapshot();
      render();
    }));
    var refresh = button('Refresh ' + source, function() {
      refreshFixtureSource(index);
      render();
    });
    refresh.setAttribute('data-source-refresh', index);
    controls.appendChild(refresh);
    if (!fixtureOutages[index] && fixtureDepth[index] < 2) {
      controls.appendChild(button('Load more from ' + source, function() {
        fixtureDepth[index]++;
        refreshFixtureSource(index);
        render();
        root.querySelector('[data-source-refresh="' + index + '"]').focus();
      }));
    }
    var status = document.createElement('span');
    status.setAttribute('role', 'status');
    status.textContent = fixtureOutages[index] ? ' Offline • Showing cached titles' : ' Ready';
    controls.appendChild(status);
    root.appendChild(controls);
  });
}

function log(s){events.push(new Date().toISOString().slice(11,19)+' '+s);if(events.length>30)events.shift();try{localStorage.setItem('tvdiag-events',JSON.stringify(events));}catch(e){storage=false;}}
try{events=JSON.parse(localStorage.getItem('tvdiag-events')||'[]').slice(-30);}catch(e){storage=false;events=[];}
function button(label,fn){var b=document.createElement('button');b.textContent=label;b.onclick=fn;return b;}
function heading(t){var h=document.createElement('h1');h.textContent=t;root.appendChild(h);}function para(t){var p=document.createElement('p');p.textContent=t;root.appendChild(p);return p;}
function clean(){if(screen==='embed'){collections.flushProgress();closeVidyRecovery(false);}generation++;queue=[];if(timer){clearTimeout(timer);timer=null;}if(player){if(player.tagName==='VIDEO'){player.pause();player.removeAttribute('src');player.load();}else player.src='about:blank';player.remove();player=null;}locked=false;}
function go(s, push){clean();screen=s;if(push!==false)history.pushState({screen:s,epoch:playbackEpoch},'', '#'+s);render();}
var tmdb = window.FramePilotTMDB;
var viewerTab = 'Home';
var viewerCatalog = tmdb.loadCache();
var recentCatalog = tmdb.loadRecent();
var viewerStatus = Object.create(null);
var listingRequests = Object.create(null);
var credentialVersion = 0;
var searchVersion = 0;
var searchText = '';
var searchRows = [];
var searchStatus = '';
var searchDebounce = null;
var searchDelay = 400;
var searchFilter = 'all';
var viewerScroll = null;
var selectedTitle = null;
var selectedSeason = null;
var viewerFocusKey = '';
var viewerPlaybackBackSteps = 0;
var settingsStatus = '';
var viewerUpdatePending = false;
var viewerRefreshInterval = 15 * 60 * 1000;

var collections = window.FramePilotCollections;
var selectedProvider = 0;
var providerTileFocus = '';
var selectedWatch = null;
var providerBusy = Object.create(null);
var providerStatus = Object.create(null);

function viewerCollectionCard(label, key, imageUrl, handler) {
  var tile = button('', handler);
  var providerTile = key.indexOf('provider:') === 0;
  tile.className = 'collection-tile ' + (providerTile ? 'provider-tile' : 'continue-tile');
  tile.setAttribute('data-viewer-key', key);
  var artwork = document.createElement('span');
  artwork.className = 'collection-art';
  if (imageUrl) {
    var img = document.createElement('img');
    img.alt = '';
    if (/^https:\/\/image\.tmdb\.org\/t\/p\/w185\/[a-z0-9_.-]+$/i.test(imageUrl)) {
      queue.push({gen:generation,node:img,src:imageUrl,visibleFirst:true,providerLogo:providerTile ? label : ''});
    } else queueViewerArtwork(img, imageUrl);
    artwork.appendChild(img);
  } else {
    var fallback = document.createElement('span');
    fallback.textContent = label.split(' ').map(function(word) { return word[0]; }).join('').slice(0, 4);
    fallback.setAttribute('aria-hidden', 'true');
    artwork.appendChild(fallback);
  }
  tile.appendChild(artwork);
  var name = document.createElement('strong');
  name.textContent = label;
  tile.appendChild(name);
  return tile;
}

function noteViewerPosition(key) {
  viewerFocusKey = key;
  var node = Array.prototype.find.call(root.querySelectorAll('[data-viewer-key]'), function(card) {
    return card.dataset.viewerKey === key;
  });
  var shelf = node && node.closest('.home-shelf');
  viewerScroll = { top:window.scrollY, left:shelf ? shelf.scrollLeft : 0 };
}

function homeCollections(results) {
  function row(label) {
    var title = document.createElement('h2');
    title.textContent = label;
    results.appendChild(title);
    var items = document.createElement('div');
    items.className = 'home-shelf collection-shelf ' + (label === 'Browse by Provider' ? 'provider-shelf' : 'continue-shelf');
    items.setAttribute('aria-label', label);
    results.appendChild(items);
    return items;
  }
  var watching = collections.watching();
  if (watching.length) {
    var watchRow = row('Continue Watching');
    watching.forEach(function(entry) {
      var key = 'watch:' + entry.key;
      var caption = entry.item.title + (entry.item.type === 'tv' ? ' • S' + entry.season + ' E' + entry.episode : '');
      var card = viewerCollectionCard(caption, key, entry.item.thumb || entry.item.poster, function() {
        noteViewerPosition(key);
        selectedWatch = entry;
        go('continue');
      });
      var position = document.createElement('small');
      position.textContent = 'Resume at ' + formatPosition(entry.seconds);
      card.appendChild(position);
      watchRow.appendChild(card);
    });
  }
  var serviceRow = row('Browse by Provider');
  collections.names.forEach(function(name, index) {
    var key = 'provider:' + index;
    var provider = collections.providerFor('movie', index) || collections.providerFor('tv', index);
    serviceRow.appendChild(viewerCollectionCard(name, key, provider && provider.logo, function() {
      noteViewerPosition(key);
      providerTileFocus = {key:key, scroll:viewerScroll};
      selectedProvider = index;
      go('provider');
      refreshProvider(1, 'movie');
      refreshProvider(1, 'tv');
    }));
  });
}

function refreshProvider(page, type) {
  var index = selectedProvider;
  var key = index + ':' + type;
  if (providerBusy[key]) return;
  providerBusy[key] = true;
  providerStatus[key] = '';
  showProviderShelf(type);
  collections.page(index, type, page).catch(function(message) {
    providerStatus[key] = message;
  }).then(function() {
    delete providerBusy[key];
    if (screen === 'provider' && selectedProvider === index) showProviderShelf(type);
  });
}

function showProviderShelf(type) {
  if (screen !== 'provider') return;
  var key = selectedProvider + ':' + type;
  var slot = root.querySelector('[data-provider-type="' + type + '"]');
  if (!slot) return;
  var activeNode = document.activeElement;
  var restore = slot.contains(activeNode) && (activeNode.getAttribute('data-viewer-key') || activeNode.dataset.providerAction);
  var shelf = collections.shelf(selectedProvider, type);
  var status = slot.querySelector('[role=status]');
  status.textContent = providerBusy[key] ? 'Refreshing…' : providerStatus[key] ?
    providerStatus[key] + (shelf.rows.length ? ' Showing cached titles.' : '') :
    shelf.rows.length ? '' : 'No US subscription titles returned.';
  var cards = slot.querySelector('.home-shelf');
  if (cards.providerRows !== shelf.rows) {
    cards.innerHTML = '';
    shelf.rows.forEach(function(item) { cards.appendChild(viewerCard(item)); });
    cards.providerRows = shelf.rows;
  }
  var more = slot.querySelector('[data-provider-action=more]');
  more.hidden = !shelf.next;
  if (restore && !activeNode.isConnected) {
    var match = Array.prototype.find.call(cards.children, function(node) { return node.dataset.viewerKey === restore; });
    (match || slot.querySelector('[data-provider-action=refresh]')).focus({preventScroll:true});
  }
  pump();
}

function providerView() {
  viewerPageBack();
  var intro = document.createElement('header');
  intro.className = 'provider-intro';
  var title = document.createElement('h1');
  title.textContent = collections.names[selectedProvider];
  intro.appendChild(title);
  var source = document.createElement('p');
  source.className = 'provider-source';
  source.textContent = 'US availability via TMDB • ' +
    (selectedProvider === 6 ? 'Essential or Premium subscription' : 'Subscription');
  intro.appendChild(source);
  var attribution = document.createElement('small');
  attribution.textContent = 'Availability data by JustWatch. Playback attempts use Vidy.';
  intro.appendChild(attribution);
  root.appendChild(intro);
  ['movie','tv'].forEach(function(type) {
    var section = document.createElement('section');
    section.setAttribute('data-provider-type', type);
    var bar = document.createElement('div');
    bar.className = 'provider-section-header';
    var heading = document.createElement('h2');
    heading.textContent = type === 'movie' ? 'Movies' : 'Shows';
    bar.appendChild(heading);
    section.appendChild(bar);
    var status = document.createElement('p');
    status.setAttribute('role', 'status');
    section.appendChild(status);
    var cards = document.createElement('div');
    cards.className = 'home-shelf';
    section.appendChild(cards);
    var refresh = button('Refresh ' + heading.textContent, function() { refreshProvider(1, type); });
    refresh.dataset.providerAction = 'refresh';
    bar.appendChild(refresh);
    var more = button('More ' + heading.textContent, function() {
      var next = collections.shelf(selectedProvider, type).next;
      if (next) refreshProvider(next, type);
    });
    more.dataset.providerAction = 'more';
    bar.appendChild(more);
    root.appendChild(section);
    showProviderShelf(type);
  });
}

function formatPosition(seconds) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function continueView() {
  var entry = selectedWatch;
  viewerPageBack();
  heading(entry.item.title + (entry.item.type === 'tv' ? ' • S' + entry.season + ' E' + entry.episode : ''));
  para('Saved position ' + formatPosition(entry.seconds));
  root.appendChild(button('Resume', function() {
    playViewerTitle(entry.item, entry.season, entry.episode, {seconds:entry.seconds, backSteps:2});
  }));
  root.appendChild(button('Start over', function() {
    playViewerTitle(entry.item, entry.season, entry.episode, {seconds:0,backSteps:2});
  }));
  root.appendChild(button('Remove', function() {
    collections.remove(entry.key);
    back();
  }));
}

function refreshViewer(force) {
  if (!tmdb.hasCredential()) { updateViewer(); return; }
  ['movie', 'tv'].forEach(function(type) {
    collections.directory(type, false).then(updateViewer, function() {});
  });
  ['movie', 'tv'].forEach(function(type) {
    if (listingRequests[type] && !force) return;
    var version = credentialVersion;
    if (listingRequests[type] === version + 1) return;
    listingRequests[type] = version + 1;
    viewerStatus[type] = '';
    tmdb.listing(type).then(function(rows) {
      if (version !== credentialVersion) return;
      viewerCatalog[type] = rows;
      tmdb.saveCache(viewerCatalog);
      viewerStatus[type] = rows.length ? '' : 'TMDB returned no titles.';
    }, function(message) {
      if (version === credentialVersion) viewerStatus[type] = message;
    }).then(function() {
      if (version !== credentialVersion) return;
      delete listingRequests[type];
      updateViewer();
    });
  });
  ['movie', 'tv'].forEach(function(type) {
    var key = 'recent:' + type;
    var version = credentialVersion;
    if (listingRequests[key] === version + 1) return;
    listingRequests[key] = version + 1;
    tmdb.recent(type).then(function(rows) {
      if (version !== credentialVersion) return;
      recentCatalog[type] = rows;
      tmdb.saveRecent(recentCatalog);
    }, function() {
      // A failed refresh leaves the last lineup available within its date window.
    }).then(function() {
      if (version !== credentialVersion) return;
      delete listingRequests[key];
      updateViewer();
    });
  });
  updateViewer();
}

function clearSearchDebounce() {
  if (searchDebounce !== null) clearTimeout(searchDebounce);
  searchDebounce = null;
}

function matchingSavedTitles(query) {
  if (!query) return [];
  var words = query.toLocaleLowerCase().split(/\s+/);
  var seen = Object.create(null);
  return viewerCatalog.movie.concat(viewerCatalog.tv, recentCatalog.movie, recentCatalog.tv)
    .filter(function(item) {
      if (seen[item.key]) return false;
      seen[item.key] = true;
      var title = item.title.toLocaleLowerCase();
      return words.every(function(word) { return title.indexOf(word) >= 0; });
    }).slice(0, 24);
}

function updateSearchInput(value, composing) {
  clearSearchDebounce();
  searchVersion++;
  searchText = value;
  var query = value.trim();
  searchRows = matchingSavedTitles(query);
  searchStatus = query && searchRows.length ? 'Matches from saved listings' : '';
  if (!searchRows.length && query.length === 1) searchStatus = 'Type one more character to search TMDB.';
  updateViewer();
  if (composing || query.length < 2 || !tmdb.hasCredential()) return;
  searchDebounce = setTimeout(function() {
    searchDebounce = null;
    if (screen === 'menu' && viewerTab === 'Search') searchViewer();
  }, searchDelay);
}

function searchViewer() {
  clearSearchDebounce();
  var query = searchText.trim();
  if (!query) return;
  var version = ++searchVersion;
  searchStatus = searchRows.length ? 'Searching TMDB… Showing saved matches.' : 'Searching TMDB…';
  updateViewer();
  tmdb.search(query).then(function(rows) {
    if (version !== searchVersion) return;
    searchRows = rows.length ? rows : matchingSavedTitles(query);
    searchStatus = rows.length ? '' : searchRows.length ?
      'No live matches. Showing saved listings.' : 'No movies or shows found.';
    updateViewer();
  }, function(message) {
    if (version !== searchVersion) return;
    searchStatus = message + (searchRows.length ? ' Showing saved matches.' : '');
    updateViewer();
  });
}

function openViewerTitle(item, focusKey) {
  selectedTitle = item;
  viewerFocusKey = focusKey;
  var card = Array.prototype.find.call(root.querySelectorAll('[data-viewer-key]'), function(node) {
    return node.dataset.viewerKey === focusKey;
  });
  var shelf = card && card.closest('.home-shelf');
  viewerScroll = { top:window.scrollY, left:shelf ? shelf.scrollLeft : 0 };
  go('viewer-details');
}

var featureInterval = 8000;
var featureTimer = null;
var featureKey = '';
var featureController = null;

function stopFeatureTimer() {
  if (featureTimer !== null) clearTimeout(featureTimer);
  featureTimer = null;
}

function scheduleFeature() {
  stopFeatureTimer();
  var feature = featureController;
  if (!feature || screen !== 'menu' || viewerTab !== 'Home' || document.hidden ||
      !feature.node.isConnected || feature.count < 2 || feature.node.contains(document.activeElement)) return;
  featureTimer = setTimeout(function() {
    featureTimer = null;
    if (featureController === feature && feature.node.isConnected && !document.hidden &&
        !feature.node.contains(document.activeElement)) feature.advance(1);
  }, featureInterval);
}

function addHomeFeature(results, lineup) {
  if (!lineup.length) return;
  var index = lineup.findIndex(function(item) { return item.key === featureKey; });
  if (index < 0) index = 0;
  var feature = document.createElement('section');
  feature.className = 'home-feature';
  var backdrop = null;
  var preloaded = null;
  var details = document.createElement('div');
  details.className = 'home-feature-details';
  var label = document.createElement('small');
  var title = document.createElement('h2');
  var year = document.createElement('p');
  var overview = document.createElement('p');
  overview.className = 'home-feature-overview';
  [label, title, year, overview].forEach(function(node) { details.appendChild(node); });
  var pick = button('', function() {
    var item = lineup[index];
    openViewerTitle(item, 'featured:' + item.key);
  });
  var actions = document.createElement('div');
  actions.className = 'home-feature-actions';
  actions.appendChild(pick);
  if (lineup.length > 1) {
    actions.appendChild(button('Previous', function() { advance(-1); }));
    actions.appendChild(button('Next', function() { advance(1); }));
  }
  details.appendChild(actions);
  feature.appendChild(details);
  results.appendChild(feature);

  function imageFor(item) {
    var path = item.backdrop || item.poster;
    if (!path || !/^https:\/\/image\.tmdb\.org\/t\/p\/(w1280|w342)\/[a-z0-9_.-]+$/i.test(path)) return null;
    var img = new Image();
    img.alt = '';
    img.className = 'home-feature-art' + (item.backdrop ? '' : ' home-feature-poster');
    img.onerror = function() { img.hidden = true; };
    img.src = path;
    return img;
  }
  function show() {
    var item = lineup[index];
    featureKey = item.key;
    label.textContent = item.type === 'movie' ? 'Movie' : 'Series';
    title.textContent = item.title;
    year.textContent = item.year;
    year.hidden = !item.year;
    overview.textContent = item.overview;
    overview.hidden = !item.overview;
    pick.textContent = 'Open ' + item.title;
    pick.setAttribute('data-viewer-key', 'featured:' + item.key);
    if (backdrop) backdrop.remove();
    backdrop = preloaded && preloaded.key === item.key ? preloaded.image : imageFor(item);
    if (backdrop) feature.insertBefore(backdrop, details);
    var next = lineup[(index + 1) % lineup.length];
    preloaded = lineup.length > 1 ? {key:next.key,image:imageFor(next)} : null;
    scheduleFeature();
  }
  function advance(delta) {
    index = (index + delta + lineup.length) % lineup.length;
    show();
  }
  featureController = { node:feature, count:lineup.length, advance:advance };
  feature.addEventListener('focusin', stopFeatureTimer);
  feature.addEventListener('focusout', function() { setTimeout(scheduleFeature, 0); });
  show();
}

function viewerMetadata(item) {
  var fields = [item.type === 'movie' ? 'Movie' : 'Series'];
  if (item.year) fields.push(item.year);
  if (item.rating) fields.push('TMDB ' + item.rating);
  return fields.join(' • ');
}

function queueViewerArtwork(image, url) {
  if (url && /^https:\/\/image\.tmdb\.org\/t\/p\/(w300|w342|w500|w1280)\/[a-z0-9_.-]+$/i.test(url)) {
    queue.push({gen:generation,node:image,src:url,visibleFirst:true});
  }
}

function viewerCard(item) {
  var card = button('', function() { openViewerTitle(item, item.key); });
  card.className = 'catalog-card';
  card.setAttribute('data-viewer-key', item.key);
  var art = document.createElement('span');
  art.className = 'viewer-art';
  var img = document.createElement('img');
  img.alt = '';
  art.appendChild(img);
  card.appendChild(art);
  var wide = viewerTab === 'Home' || screen === 'provider';
  if (wide && !item.thumb) art.classList.add('viewer-art-poster');
  queueViewerArtwork(img, wide ? (item.thumb || item.poster) : item.poster);
  var label = document.createElement('strong');
  label.textContent = item.title;
  card.appendChild(label);
  var year = document.createElement('small');
  year.textContent = viewerMetadata(item);
  card.appendChild(year);
  return card;
}

function updateViewer() {
  if (screen !== 'menu') return;
  var results = root.querySelector('[data-viewer-results]');
  if (!results) return;
  var status = root.querySelector('[data-viewer-status]');
  var types = viewerTab === 'Movies' ? ['movie'] : viewerTab === 'Shows' ? ['tv'] : ['movie', 'tv'];
  if (viewerTab === 'Search') {
    status.textContent = searchStatus || (tmdb.hasCredential() ? '' : 'Add a TMDB API Read Access Token in Settings.');
  } else if (!tmdb.hasCredential()) {
    status.textContent = 'Add a TMDB API Read Access Token in Settings.';
  } else {
    status.textContent = types.map(function(type) {
      var label = type === 'movie' ? 'Movies' : 'Shows';
      if (viewerStatus[type]) return label + ': ' + viewerStatus[type] + (viewerCatalog[type].length ? ' Showing cached titles.' : '');
      return listingRequests[type] && !viewerCatalog[type].length ? 'Loading ' + label.toLowerCase() + '…' : '';
    }).filter(Boolean).join(' ');
  }
  if (results.contains(document.activeElement)) {
    viewerUpdatePending = true;
    return;
  }
  viewerUpdatePending = false;
  stopFeatureTimer();
  featureController = null;
  generation++;
  queue = [];
  results.innerHTML = '';
  function shelf(name, rows) {
    if (!rows.length) return;
    if (name) {
      var title = document.createElement('h2');
      title.textContent = name;
      results.appendChild(title);
    }
    var grid = document.createElement('div');
    grid.className = viewerTab === 'Home' ? 'home-shelf' : 'grid catalog-grid';
    if (name) grid.setAttribute('aria-label', name);
    rows.forEach(function(item) { grid.appendChild(viewerCard(item)); });
    results.appendChild(grid);
  }
  if (viewerTab === 'Search') {
    var matches = searchRows.filter(function(item) { return searchFilter === 'all' || item.type === searchFilter; });
    shelf('', matches);
    if (searchRows.length && !matches.length) status.textContent = 'No matches in this filter.';
  }
  else if (viewerTab === 'Home') {
    addHomeFeature(results, tmdb.recentLineup(recentCatalog));
    homeCollections(results);
    shelf('Popular movies', viewerCatalog.movie.slice(0, 8));
    shelf('New series', tmdb.recentLineup(recentCatalog).filter(function(item) { return item.type === 'tv' && !viewerCatalog.tv.some(function(show) { return show.key === item.key; }); }));
    shelf('Popular shows', viewerCatalog.tv.slice(0, 8));
    shelf('More movies', viewerCatalog.movie.slice(8));
    shelf('More shows', viewerCatalog.tv.slice(8));
  } else types.forEach(function(type) { shelf(type === 'movie' ? 'Popular movies' : 'Popular shows', viewerCatalog[type]); });
  pump();
}

function viewerBrand() {
  var brand = document.createElement('div');
  brand.className = 'viewer-brand';
  var mark = document.createElement('span');
  mark.className = 'viewer-brand-mark';
  var icon = document.createElement('img');
  icon.alt = '';
  icon.onload = function() {
    icon.onload = null;
    var markUrl = providerMark(icon, 'FramePilot');
    if (markUrl !== icon.src) {
      icon.classList.add('clean-brand');
      icon.src = markUrl;
    }
  };
  icon.src = 'icon.png';
  mark.appendChild(icon);
  brand.appendChild(mark);
  var wordmark = document.createElement('span');
  wordmark.textContent = 'FramePilot';
  brand.appendChild(wordmark);
  return brand;
}

function menu() {
  var nav = document.createElement('nav');
  nav.className = 'topbar';
  nav.setAttribute('aria-label', 'Viewer navigation');
  nav.classList.add('viewer-header');
  nav.appendChild(viewerBrand());
  ['Home', 'Movies', 'Shows', 'Search'].forEach(function(tab) {
    var link = button(tab, function() {
      viewerTab = tab;
      render();
      if (tab === 'Search') root.querySelector('input').focus();
    });
    if (viewerTab === tab) link.setAttribute('aria-current', 'page');
    nav.appendChild(link);
  });
  nav.appendChild(button('Settings', function() { go('settings'); }));
  nav.appendChild(button('Developer mode', function() { go('developer'); }));
  root.appendChild(nav);
  heading(viewerTab);
  if (viewerTab === 'Home') root.lastChild.className = 'visually-hidden';
  if (viewerTab === 'Search') {
    var input = document.createElement('input');
    input.type = 'search';
    input.placeholder = 'Search movies and shows';
    input.setAttribute('aria-label', input.placeholder);
    input.value = searchText;
    input.oninput = function(event) { updateSearchInput(input.value, event.isComposing); };
    input.oncompositionend = function() { updateSearchInput(input.value, false); };
    input.onkeydown = function(event) {
      if (event.key === 'Enter' || event.keyCode === 13) { event.preventDefault(); searchViewer(); }
    };
    var searchTools = document.createElement('div');
    searchTools.className = 'viewer-search-tools';
    searchTools.appendChild(input);
    root.appendChild(searchTools);
  }
  var refreshButton = button(viewerTab === 'Search' ? 'Find titles' : 'Retry', function() {
    if (viewerTab === 'Search') searchViewer();
    else refreshViewer(true);
  });
  if (viewerTab === 'Home') nav.appendChild(refreshButton);
  else if (viewerTab === 'Search') {
    var tools = root.querySelector('.viewer-search-tools');
    tools.appendChild(refreshButton);
    var filters = document.createElement('div');
    filters.className = 'search-filters';
    [['All','all'],['Movies only','movie'],['Shows only','tv']].forEach(function(filter) {
      var control = button(filter[0], function() {
        searchFilter = filter[1];
        Array.prototype.forEach.call(filters.querySelectorAll('button'), function(node) {
          node.setAttribute('aria-pressed', String(node === control));
        });
        updateViewer();
      });
      control.setAttribute('aria-pressed', String(searchFilter === filter[1]));
      filters.appendChild(control);
    });
    root.appendChild(filters);
  } else root.appendChild(refreshButton);
  var status = para('');
  status.setAttribute('role', 'status');
  status.setAttribute('data-viewer-status', '');
  var results = document.createElement('div');
  results.setAttribute('data-viewer-results', '');
  results.addEventListener('focusout', function() {
    setTimeout(function() {
      if (viewerUpdatePending && results.isConnected && !results.contains(document.activeElement)) updateViewer();
    }, 0);
  });
  root.appendChild(results);
  updateViewer();
}

function viewerSettings() {
  heading('Settings');
  para('Enter your TMDB API Read Access Token. It is stored on this TV.');
  var input = document.createElement('input');
  input.type = 'password';
  input.autocomplete = 'off';
  input.maxLength = 2048;
  input.setAttribute('aria-label', 'TMDB API Read Access Token');
  input.placeholder = tmdb.hasCredential() ? 'Replace saved token' : 'TMDB API Read Access Token';
  root.appendChild(input);
  var feedback = para(settingsStatus);
  feedback.setAttribute('role', 'status');
  root.appendChild(button('Save token', function() {
    var value = input.value.trim();
    if (!/^[A-Za-z0-9_.-]+$/.test(value)) {
      feedback.textContent = 'Enter a TMDB API Read Access Token.';
      return;
    }
    settingsStatus = tmdb.setCredential(value) ? 'Token saved. Refreshing TMDB.' : 'Token available for this session only.';
    input.value = '';
    credentialVersion++;
    searchVersion++;
    viewerStatus = Object.create(null);
    searchRows = [];
    searchStatus = '';
    feedback.textContent = settingsStatus;
    refreshViewer(true);
  }));
  root.appendChild(button('Remove token', function() {
    var removed = tmdb.setCredential('');
    input.value = '';
    credentialVersion++;
    searchVersion++;
    viewerStatus = Object.create(null);
    listingRequests = Object.create(null);
    searchRows = [];
    searchStatus = '';
    settingsStatus = removed ? 'Token removed.' : 'Token cleared for this session. TV storage could not be updated.';
    feedback.textContent = settingsStatus;
  }));
  root.appendChild(button('Back', back));
  var title = document.createElement('h2');
  title.textContent = 'Credits';
  root.appendChild(title);
  var logo = document.createElement('img');
  logo.className = 'tmdb-logo';
  logo.src = 'assets/tmdb-logo.svg';
  logo.alt = 'TMDB';
  root.appendChild(logo);
  para('This product uses the TMDB API but is not endorsed or certified by TMDB.');
}

function playViewerTitle(item, season, episode, options) {
  options = options || {};
  viewerPlaybackBackSteps = options.backSteps || (item.type === 'movie' ? 2 : 3);
  vidyExample = {
    label: item.title + (item.type === 'tv' ? ' • S' + season + ' E' + episode : ''),
    watch: {item:item,season:season,episode:episode},
    progress: options.seconds,
    route: item.type === 'movie' ? '/movie/' + item.id : '/tv/' + item.id + '/' + season + '/' + episode
  };
  go('embed');
}

function loadViewerChoices(status, controls, request, makeChoice) {
  var retry = button('Retry', load);
  retry.hidden = true;
  status.parentNode.insertBefore(retry, controls);
  function load() {
    status.textContent = 'Loading from TMDB…';
    retry.hidden = true;
    request().then(function(items) {
      if (!status.isConnected) return;
      status.textContent = items.length ? '' : 'TMDB returned no choices.';
      items.forEach(function(item) { controls.appendChild(makeChoice(item)); });
      pump();
    }, function(message) {
      if (!status.isConnected) return;
      status.textContent = message;
      retry.hidden = false;
    });
  }
  load();
}

function viewerPageBack() {
  var bar = document.createElement('nav');
  bar.className = 'viewer-page-nav';
  bar.appendChild(button('Back', back));
  bar.insertBefore(viewerBrand(), bar.firstChild);
  root.appendChild(bar);
}

function viewerDetails() {
  var item = selectedTitle;
  viewerPageBack();
  var panel = document.createElement('section');
  panel.className = 'viewer-detail-hero';
  var bg = document.createElement('img');
  bg.className = 'viewer-detail-bg';
  bg.alt = '';
  queueViewerArtwork(bg, item.backdrop);
  panel.appendChild(bg);
  var body = document.createElement('div');
  body.className = 'viewer-detail-body';
  if (item.poster) {
    var poster = document.createElement('img');
    poster.alt = '';
    poster.className = 'viewer-detail-poster';
    queueViewerArtwork(poster, item.poster);
    body.appendChild(poster);
  }
  var copy = document.createElement('div');
  var title = document.createElement('h1');
  title.textContent = item.title;
  copy.appendChild(title);
  var meta = document.createElement('p');
  meta.className = 'viewer-meta';
  meta.textContent = viewerMetadata(item);
  copy.appendChild(meta);
  if (item.overview) {
    var overview = document.createElement('p');
    overview.textContent = item.overview;
    copy.appendChild(overview);
  }
  if (item.type === 'movie') {
    var play = button('Try playback with Vidy', function() { playViewerTitle(item); });
    play.className = 'viewer-primary';
    copy.appendChild(play);
  }
  body.appendChild(copy);
  panel.appendChild(body);
  root.appendChild(panel);
  pump();
  if (item.type === 'tv') {
    var label = document.createElement('h2');
    label.textContent = 'Seasons';
    root.appendChild(label);
    var status = para('');
    var controls = document.createElement('div');
    controls.className = 'viewer-season-grid';
    root.appendChild(controls);
    loadViewerChoices(status, controls, function() { return tmdb.seasons(item.id); }, function(season) {
      return button('Season ' + season.season_number, function() {
        selectedSeason = season.season_number;
        go('viewer-season');
      });
    });
  }
}

function viewerSeason() {
  var item = selectedTitle;
  var season = selectedSeason;
  viewerPageBack();
  heading(item.title + ' • Season ' + season);
  var status = para('');
  var controls = document.createElement('div');
  controls.className = 'episode-list';
  root.appendChild(controls);
  loadViewerChoices(status, controls, function() { return tmdb.episodes(item.id, season); }, function(episode) {
    var label = 'Episode ' + episode.episode_number + (episode.name ? ' • ' + episode.name : '');
    var row = button('', function() { playViewerTitle(item, season, episode.episode_number); });
    row.className = 'episode-row';
    var art = document.createElement('span');
    art.className = 'episode-art';
    var img = document.createElement('img');
    img.alt = '';
    queueViewerArtwork(img, tmdb.episodeImage(episode.still_path));
    art.appendChild(img);
    row.appendChild(art);
    var copy = document.createElement('span');
    var title = document.createElement('strong');
    title.textContent = label;
    copy.appendChild(title);
    var number = document.createElement('small');
    number.textContent = [episode.air_date, episode.runtime ? episode.runtime + ' min' : ''].filter(Boolean).join(' • ');
    copy.appendChild(number);
    if (episode.overview) {
      var synopsis = document.createElement('span');
      synopsis.className = 'episode-overview';
      synopsis.textContent = episode.overview;
      copy.appendChild(synopsis);
    }
    row.appendChild(copy);
    return row;
  });
}

function developerMenu() {
  heading('Developer mode');
  var top = document.createElement('nav');
  top.className = 'topbar';
  root.appendChild(top);
  [['Viewer Home', back], ['Fixture Movies', function() {
    fixtureFilter = 'movie'; fixtureQuery = ''; go('catalog');
  }], ['Fixture Shows', function() {
    fixtureFilter = 'show'; fixtureQuery = ''; go('catalog');
  }], ['Fixture Search', function() {
    fixtureFilter = 'all'; fixtureQuery = ''; go('catalog'); root.querySelector('input').focus();
  }], ['Diagnostic', function() { go('diagnostic'); }]].forEach(function(entry) {
    top.appendChild(button(entry[0], entry[1]));
  });
 [['Movies', 'movie'], ['Shows', 'show']].forEach(function(group) {
   var heading = document.createElement('h2');
   heading.textContent = group[0];
   root.appendChild(heading);
   var shelf = document.createElement('div');
   shelf.className = 'shelf';
   root.appendChild(shelf);
   fixtureCatalog.forEach(function(item, index) {
     if (item.type === group[1]) shelf.appendChild(fixtureCard(item, index));
   });
 });
}
function diagnostic(){heading('TV Diagnostic');para('Local tests work offline. Use arrows and OK; Back returns.');var m=document.createElement('div');m.className='menu';root.appendChild(m);[['Calibration',function(){inset=0;go('calibration');}],['Playback',function(){go('playback');}],['Poster test',function(){go('posters');}],['Results',function(){go('results');}]].forEach(function(x){m.appendChild(button(x[0],x[1]));});}
function fixtureCard(item,index){var card=button('',function(){fixtureIndex=index;go('fixture-details');});card.className='catalog-card';card.setAttribute('data-fixture-index',index);var art=document.createElement('span');art.className='fixture-art';art.textContent=item.type==='movie'?'MOVIE':'SERIES';card.appendChild(art);var name=document.createElement('strong');name.textContent=item.title;card.appendChild(name);var meta=document.createElement('small');meta.textContent=item.year+' • '+(item.edition||'Series')+' • Fixture';card.appendChild(meta);return card;}

function catalog(){
 heading('Fixture catalog');para('Original local test titles only. Search covers loaded fixture pages. Live catalogs are unavailable.');
 var nav=document.createElement('div');nav.className='catalog-nav';root.appendChild(nav);
 [['All','all'],['Movies','movie'],['Shows','show']].forEach(function(item){nav.appendChild(button(item[0]+(fixtureFilter===item[1]?' ✓':''),function(){fixtureFilter=item[1];render();}));});
 var input=document.createElement('input');input.type='search';input.placeholder='Search fixture titles';input.value=fixtureQuery;input.setAttribute('aria-label','Search fixture titles');input.oninput=function(){fixtureQuery=input.value;updateFixtureResults();};root.appendChild(input);
 fixtureSourceControls();
 var results=document.createElement('div');results.id='fixture-results';results.className='grid catalog-grid';root.appendChild(results);updateFixtureResults();
}
function updateFixtureResults(){var results=document.getElementById('fixture-results');if(!results)return;results.innerHTML='';var count=0;fixtureCatalog.forEach(function(item,index){if(fixtureFilter!=='all'&&fixtureFilter!==item.type)return;if(item.title.toLowerCase().indexOf(fixtureQuery.trim().toLowerCase())<0)return;count++;results.appendChild(fixtureCard(item,index));});if(!count){var p=document.createElement('p');p.textContent='No fixture matches.';results.appendChild(p);}}
function fixtureDetails(){var item=fixtureCatalog[fixtureIndex];heading(item.title);para(item.year+' • '+item.type+' • Local fixture');para(item.description);if(item.type==='movie'){
  para(item.edition);
  var offers = core.rankCandidates(item.offers);
  var playable = offers.filter(function(offer) {
    return offer.language === 'English' && !fixtureOutages[fixtureSources.indexOf(offer.source)];
  });
  if (playable.length) root.appendChild(button('Play best available fixture', function() { playFixtureOffer(playable[0]); }));
  offers.forEach(function(offer) {
    var offline = fixtureOutages[fixtureSources.indexOf(offer.source)];
    if (offline) {
      para(offer.source + ' • Offline • Cached offer');
      return;
    }
    root.appendChild(button(offer.source + ' • ' + offer.language + ' • ' + core.qualityLabel(offer), function() {
      playFixtureOffer(offer);
    }));
  });
}else{item.seasons.forEach(function(season,index){var seasonButton=button('Season '+season.number,function(){fixtureSeason=index;go('fixture-season');});seasonButton.setAttribute('data-season-index',index);root.appendChild(seasonButton);});}root.appendChild(button('Back',back));}
function fixtureEpisodeButton(episode, index) {
  var episodeButton = button('Episode ' + episode.number + ' • ' + episode.title, function() {
    fixtureEpisode = index;
    go('fixture-episode');
  });
  episodeButton.setAttribute('data-episode-index', index);
  return episodeButton;
}

function fixtureSeasonView() {
  var item = fixtureCatalog[fixtureIndex];
  var season = item.seasons[fixtureSeason];
  heading(item.title + ' • Season ' + season.number);
  para('Select an exact episode. These are local fixtures.');
  var episodes = document.createElement('div');
  episodes.setAttribute('data-episode-list', '');
  season.episodes.forEach(function(episode, index) {
    episodes.appendChild(fixtureEpisodeButton(episode, index));
  });
  root.appendChild(episodes);
  if (season.number === 1 && !cachedEpisode) {
    root.appendChild(button(publishedEpisode ? 'Fixture episode queued for refresh' : 'Publish fixture episode', publishFixtureEpisode));
  }
  root.appendChild(button('Back', back));
}
function fixtureEpisodeView(){var item=fixtureCatalog[fixtureIndex],season=item.seasons[fixtureSeason],episode=season.episodes[fixtureEpisode];heading(item.title);para('Season '+season.number+' • Episode '+episode.number+' • '+episode.title+' • Local fixture');root.appendChild(button('Play local fixture',function(){openVideo(episode.clip);}));root.appendChild(button('Back',back));}
function calibration(){heading('Calibration');para('Record TV aspect / zoom settings first. Which four corners and edges are visible?');para('Viewport measured: '+innerWidth+' × '+innerHeight+' CSS pixels. Inset: '+inset+' px. Insets do not prove video is uncropped.');root.appendChild(button('Decrease inset',function(){inset=Math.max(0,inset-10);render();}));root.appendChild(button('Increase inset',function(){inset=Math.min(200,inset+10);render();}));root.appendChild(button('Reset to zero',function(){inset=0;render();}));var shapes=document.createElement('div');shapes.className='shapes';shapes.innerHTML='<div class="square"></div><div class="circle"></div>';root.appendChild(shapes);var c=document.createElement('div');c.className='cal';c.innerHTML='<span class="corner tl">TOP LEFT</span><span class="corner tr">TOP RIGHT</span><span class="corner bl">BOTTOM LEFT</span><span class="corner br">BOTTOM RIGHT</span><div class="inset" style="inset:'+inset+'px"></div>';root.appendChild(c);}
function playback(){heading('Playback');para('Local clips loop. Black bars are expected when aspect ratios differ.');root.appendChild(button('Widescreen fixture',function(){openVideo('wide');}));root.appendChild(button('4:3 fixture',function(){openVideo('fourthree');}));root.appendChild(button('Optional online player',function(){go('online');}));}
function playFixtureOffer(offer, replacePlayer) {
  selectedOffer = offer;
  go('video-fixture', !replacePlayer);
}

function openVideo(which){if(locked)return;locked=true;go('video-'+which);}
function video(which){var offer=which==='fixture'?selectedOffer:null;if(offer)which=offer.clip;log('Local '+which+' • contain • status unknown');var wrap=document.createElement('div');wrap.className='player';player=document.createElement('video');player.src='assets/'+which+'.mp4';player.loop=true;player.controls=true;player.setAttribute('playsinline','');var track=document.createElement('track');track.kind='subtitles';track.label='English';track.srclang='en';track.src='assets/captions.vtt';track.default=true;player.appendChild(track);wrap.appendChild(player);var controls=document.createElement('div');controls.className='controls';
if (offer) {
  var currentPlayer = player;
  var previousTime = 0;
  var playingReported = false;
  var sourceStatus = document.createElement('span');
  sourceStatus.setAttribute('role', 'status');
  sourceStatus.textContent = offer.source + ' • ' + core.qualityLabel(offer);
  controls.appendChild(sourceStatus);
  currentPlayer.addEventListener('timeupdate', function() {
    if (player !== currentPlayer || playingReported) return;
    if (currentPlayer.currentTime > previousTime && previousTime > 0) {
      playingReported = true;
      sourceStatus.textContent += ' • Playback confirmed';
      log(offer.source + ' • media time advanced');
    }
    previousTime = currentPlayer.currentTime;
  });
  currentPlayer.addEventListener('error', function() {
    if (player === currentPlayer) sourceStatus.textContent = offer.source + ' • Playback failed. Retry or switch source.';
  });
  controls.appendChild(button('Retry fixture', function() { playFixtureOffer(offer, true); }));
  core.rankCandidates(fixtureCatalog[fixtureIndex].offers, offer.language).forEach(function(alternate) {
    if (alternate.source === offer.source || fixtureOutages[fixtureSources.indexOf(alternate.source)]) return;
    controls.appendChild(button('Switch to ' + alternate.source, function() { playFixtureOffer(alternate, true); }));
  });
}
controls.appendChild(button('Play / pause',function(){if(player.paused){var p=player.play();if(p&&p.catch)p.catch(function(){});}else player.pause();}));controls.appendChild(button('Back',back));wrap.appendChild(controls);root.appendChild(wrap);var p=player.play();if(p&&p.catch)p.catch(function(){});}
var vidyExamples = [
  { label: 'Interstellar (2014) • Vidy test', route: '/movie/157336' },
  { label: 'Movie example', route: '/movie/315162' },
  { label: 'Series example • Season 1, Episode 1', route: '/tv/1396/1/1' }
];
var vidyExample = vidyExamples[0];
var vidyStatus;
var vidyControls;
var vidyPaused = false;
var vidyRestartCandidate = null;
var vidyRecovery = null;
var vidyRecoveryTimer = null;

function online() {
  heading('Online playback diagnostic');
  para('Choose a documented Vidy example to test playback. Quality unknown. Provider playback may contain ads or pop-ups.');
  vidyExamples.forEach(function(example) {
    root.appendChild(button(example.label, function() {
      viewerPlaybackBackSteps = 0;
      vidyExample = example;
      go('embed');
    }));
  });
  root.appendChild(button('Back', back));
}

function embed() {
  vidyRestartCandidate = null;
  vidyPaused = false;
  confirmed = false;
  lastVidyTime = null;
  if(vidyExample.watch)vidyExample.watch.completed = false;
  log('Vidy ' + vidyExample.route + ' • waiting for playback');
  var wrap = document.createElement('div');
  wrap.className = 'player vidy-player';
  player = document.createElement('iframe');
  player.title = 'Vidy • ' + vidyExample.label;
  player.allow = 'encrypted-media; autoplay *; fullscreen *';
  player.setAttribute('allowfullscreen', '');
  player.src = 'https://vidy.st' + vidyExample.route + '?autoplay=true' +
    (typeof vidyExample.progress === 'number' ? '&progress=' + encodeURIComponent(vidyExample.progress) : '');
  wrap.appendChild(player);

  var controls = document.createElement('div');
  controls.className = 'controls';
  vidyControls = controls;
  vidyStatus = document.createElement('span');
  vidyStatus.setAttribute('role', 'status');
  vidyStatus.textContent = 'Waiting for playback • Quality unknown';
  controls.appendChild(vidyStatus);
  controls.appendChild(button('Focus player / manual Play', function() { player.focus(); }));
  controls.appendChild(button('Retry', function() {
    retryVidyAt(lastVidyTime);
  }));
  controls.appendChild(button('Back', back));
  wrap.appendChild(controls);
  root.appendChild(wrap);
  timer = setTimeout(function() {
    if (!confirmed) vidyStatus.textContent = 'Playback telemetry unavailable • Quality unknown';
  }, 15000);
}

function retryVidyAt(seconds) {
  if (typeof seconds === 'number' && isFinite(seconds) && seconds > 0) {
    vidyExample.progress = Math.floor(seconds);
  }
  go('embed', false);
}

function closeVidyRecovery(refocus) {
  if (vidyRecoveryTimer !== null) clearTimeout(vidyRecoveryTimer);
  vidyRecoveryTimer = null;
  if (!vidyRecovery) return;
  var focused = vidyRecovery.contains(document.activeElement);
  vidyRecovery.remove();
  vidyRecovery = null;
  if (refocus && focused && player) player.focus();
}

function showVidyRecovery(seconds) {
  closeVidyRecovery(false);
  var panel = document.createElement('section');
  panel.className = 'vidy-recovery';
  panel.setAttribute('aria-label', 'Playback restarted');
  var resume = button('Resume at ' + formatPosition(Math.floor(seconds)), function() {
    retryVidyAt(seconds);
  });
  panel.appendChild(resume);
  panel.appendChild(button('Keep watching', function() { closeVidyRecovery(true); }));
  var hadPlayerFocus = document.activeElement === player;
  player.parentNode.appendChild(panel);
  vidyRecovery = panel;
  if (hadPlayerFocus) resume.focus();
  vidyRecoveryTimer = setTimeout(function() { closeVidyRecovery(true); }, 12000);
}

function setVidyPlaying(playing) {
  if (!vidyControls || vidyControls.hidden === playing) return;
  if (playing && vidyControls.contains(document.activeElement)) player.focus();
  vidyControls.hidden = playing;
}

function confirmVidyPlayback(evidence) {
  if (confirmed) return;
  confirmed = true;
  vidyStatus.textContent = 'Playback confirmed • Quality unknown';
  log('Vidy ' + vidyExample.route + ' • ' + evidence);
}
function posterPriority(job) {
  if (!job.visibleFirst) return 0;
  var box = job.node.getBoundingClientRect();
  var shelf = job.node.closest('.home-shelf');
  var bounds = shelf ? shelf.getBoundingClientRect() : {left:0,right:innerWidth};
  return Math.max(0, box.top-innerHeight, -box.bottom)
    + Math.max(0, box.left-bounds.right, bounds.left-box.right);
}

function pump() {
  while (active < 4 && queue.length) {
    var index = 0;
    for (var i = 1; i < queue.length; i++) {
      if (posterPriority(queue[i]) < posterPriority(queue[index])) index = i;
    }
    var job = queue.splice(index, 1)[0];
    if (job.gen !== generation || !job.node.isConnected) continue;
    startPoster(job);
  }
  updateMetrics();
}

var providerMarks = Object.create(null);

function providerMark(image, label) {
  var cacheKey = label + ':' + image.src;
  if (providerMarks[cacheKey]) return providerMarks[cacheKey];
  var brightnessFloor = { 'Apple TV+':144, 'Disney Plus':138, Starz:135 }[label] || 0;
  var selective = brightnessFloor || label === 'Hulu' || label === 'FramePilot';

  try {
    // Work on a small display canvas; the TMDB asset itself stays unchanged.
    var size = 96;
    var canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    var context = canvas.getContext('2d');
    context.drawImage(image, 0, 0, size, size);
    var pixels = context.getImageData(0, 0, size, size);
    var data = pixels.data;
    var edgeColors = Object.create(null);
    var best = null;
    function sample(x, y) {
      var i = (y * size + x) * 4;
      if (data[i + 3] < 245) return;
      var key = [data[i] >> 5, data[i+1] >> 5, data[i+2] >> 5].join(',');
      var group = edgeColors[key] || (edgeColors[key] = { count:0, r:0, g:0, b:0 });
      group.count++;
      group.r += data[i];
      group.g += data[i+1];
      group.b += data[i+2];
      if (!best || group.count > best.count) best = group;
    }
    for (var n = 18; n < size - 15; n += 6) {
      sample(2, n); sample(size - 3, n); sample(n, 2); sample(n, size - 3);
    }
    if (!selective && (!best || best.count < 14)) return image.src;
    var rgb = best ? [best.r / best.count, best.g / best.count, best.b / best.count] : [0,0,0];
    var removed = 0;
    var left = size, right = -1, top = size, bottom = -1;
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var k = (y * size + x) * 4;
        var distance = Math.max(Math.abs(data[k] - rgb[0]), Math.abs(data[k+1] - rgb[1]), Math.abs(data[k+2] - rgb[2]));
        var r = data[k], g = data[k+1], b = data[k+2];
        var hide = distance < 28;
        if (brightnessFloor) hide = Math.max(r,g,b) < brightnessFloor;
        if (label === 'Hulu') hide = g > r + 26 && g > b + 12;
        if (label === 'FramePilot') hide = r < 90 || r < b + 20 || g < b + 7;
        if (data[k+3] && hide) { data[k+3] = 0; removed++; }
        if (data[k+3] > 48) {
          left = Math.min(left, x); right = Math.max(right, x);
          top = Math.min(top, y); bottom = Math.max(bottom, y);
        }
      }
    }
    if (removed < size * size * .22 || removed > size * size * (label === 'FramePilot' ? .995 : .99) || right - left < 6 || bottom - top < 6) return image.src;
    context.putImageData(pixels, 0, 0);
    var mark = document.createElement('canvas');
    mark.width = right - left + 5;
    mark.height = bottom - top + 5;
    mark.getContext('2d').drawImage(canvas, left, top, right-left+1, bottom-top+1, 2, 2, right-left+1, bottom-top+1);
    var src = mark.toDataURL();
    providerMarks[cacheKey] = src;
    return src;
  } catch (error) {
    return image.src;
  }
}

function startPoster(job) {
  active++;
  var img = new Image();
  if (job.providerLogo) img.crossOrigin = 'anonymous';
  var done = false;
  var timeout = setTimeout(function() { finish(false); }, 12000);
  function finish(ok) {
    if (done) return;
    done = true;
    clearTimeout(timeout);
    active--;
    if (ok && job.gen === generation && job.node.isConnected) job.node.src = job.providerLogo ? providerMark(img, job.providerLogo) : img.src;
    pump();
  }
  img.onload = function() { finish(true); };
  img.onerror = function() { finish(false); };
  img.src = job.src;
}
function updateMetrics(){var el=document.getElementById('metrics');if(el){var sorted=delays.slice().sort(function(a,b){return a-b;});el.textContent='Rendered cards: '+document.querySelectorAll('.card').length+' • Outstanding loads: '+active+' • queued: '+queue.length+' • focus samples: '+delays.length+' • p95: '+(sorted.length?sorted[Math.ceil(sorted.length*.95)-1].toFixed(1):'—')+' ms • worst: '+(sorted.length?sorted[sorted.length-1].toFixed(1):'—')+' ms';}}
function posters(){generation++;queue=[];heading('Poster test • 100 synthetic titles');var bar=document.createElement('div');bar.appendChild(button('Slow images: '+(slow?'ON':'OFF'),function(){slow=!slow;render();}));bar.appendChild(button('Missing images: '+(missing?'ON':'OFF'),function(){missing=!missing;render();}));root.appendChild(bar);var met=document.createElement('p');met.id='metrics';met.className='metrics';root.appendChild(met);var grid=document.createElement('div');grid.className='grid';root.appendChild(grid);var start=Math.max(0,Math.min(80,Math.floor(selected/5)*5-5));for(var i=start;i<Math.min(100,start+20);i++){(function(n){var b=button('',function(){selected=n;log('Synthetic title '+(n+1)+' selected');go('playback');});b.className='card';b.dataset.index=n;b.onfocus=function(){selected=n;};var img=document.createElement('img');img.alt='';b.appendChild(img);b.appendChild(document.createTextNode('Title '+(n+1)));grid.appendChild(b);var gen=generation;function enqueue(){if(gen!==generation)return;queue.push({gen:gen,node:img,src:missing&&n%2?'assets/missing-'+n+'.png':'assets/poster.png'});pump();}if(slow)setTimeout(enqueue,1200);else enqueue();})(i);}var focus=grid.querySelector('[data-index="'+selected+'"]');if(focus)focus.focus();updateMetrics();}
function results(){heading('Results • photograph this screen');para('Measured viewport: '+innerWidth+' × '+innerHeight+' CSS px. Build 0.4.6. Storage: '+(storage?'available':'unavailable; current session only'));para('TV observations and all hardware cases: UNTESTED until owner records them. Source quality: unknown.');var pre=document.createElement('div');pre.className='results';pre.textContent=events.join('\n')||'No events yet.';root.appendChild(pre);root.appendChild(button('Clear event log',function(){events=[];try{localStorage.removeItem('tvdiag-events');}catch(e){storage=false;}render();}));}
function render(){closeExitPrompt(false);if(screen!=='menu'||viewerTab!=='Search')clearSearchDebounce();stopFeatureTimer();featureController=null;var oldScreen=root.getAttribute('data-screen'),oldButtons=root.querySelectorAll('button'),focusIndex=oldScreen===screen?Array.prototype.indexOf.call(oldButtons,document.activeElement):-1;root.innerHTML='';root.setAttribute('data-screen',screen);if(screen==='menu')menu();else if(screen==='provider')providerView();else if(screen==='continue')continueView();else if(screen==='settings')viewerSettings();else if(screen==='viewer-details')viewerDetails();else if(screen==='viewer-season')viewerSeason();else if(screen==='developer')developerMenu();else if(screen==='diagnostic')diagnostic();else if(screen==='catalog')catalog();else if(screen==='fixture-details')fixtureDetails();else if(screen==='fixture-season')fixtureSeasonView();else if(screen==='fixture-episode')fixtureEpisodeView();else if(screen==='calibration')calibration();else if(screen==='playback')playback();else if(screen==='posters')posters();else if(screen==='results')results();else if(screen==='online')online();else if(screen==='embed')embed();else if(screen.indexOf('video-')===0)video(screen.slice(6));if(focusIndex>=0){var buttons=root.querySelectorAll('button');if(buttons[focusIndex])buttons[focusIndex].focus();}else if(screen!=='posters'){var first=screen==='developer'?root.querySelector('.catalog-card'):root.querySelector('button');if(first)first.focus();}}
var exitPrompt = null;
var exitPromptReturnFocus = null;

function closeExitPrompt(restoreFocus) {
  if (!exitPrompt) return;
  exitPrompt.remove();
  exitPrompt = null;
  if (restoreFocus && exitPromptReturnFocus && exitPromptReturnFocus.isConnected) {
    exitPromptReturnFocus.focus({preventScroll:true});
  }
  exitPromptReturnFocus = null;
}

function openExitPrompt() {
  exitPromptReturnFocus = document.activeElement;
  exitPrompt = document.createElement('div');
  exitPrompt.className = 'exit-overlay';
  var dialog = document.createElement('section');
  dialog.className = 'exit-dialog';
  dialog.setAttribute('role', 'alertdialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'exit-title');
  var title = document.createElement('h2');
  title.id = 'exit-title';
  title.textContent = 'Exit FramePilot?';
  dialog.appendChild(title);
  var stay = button('Stay', function() { closeExitPrompt(true); });
  dialog.appendChild(stay);
  dialog.appendChild(button('Exit', function() {
    closeExitPrompt(false);
    window.close();
  }));
  exitPrompt.appendChild(dialog);
  root.appendChild(exitPrompt);
  stay.focus();
}

function back() {
  if (exitPrompt) { closeExitPrompt(true); return; }
  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen();
    return;
  }
  if (screen === 'menu') {
    if (viewerTab !== 'Home') {
      viewerTab = 'Home';
      clearSearchDebounce();
      if (document.activeElement.tagName === 'INPUT') document.activeElement.blur();
      render();
      var homeTab = root.querySelector('.viewer-header [aria-current="page"]');
      if (homeTab) homeTab.focus();
      window.scrollTo(0, 0);
    } else {
      openExitPrompt();
    }
    return;
  }
  if (document.activeElement.tagName === 'INPUT') {
    document.activeElement.blur();
    var fallback = root.querySelector('.catalog-nav button, .topbar button, button');
    if (fallback) fallback.focus();
    return;
  }
  if (screen === 'embed' && viewerPlaybackBackSteps) {
    history.go(-viewerPlaybackBackSteps);
    return;
  }
  history.back();
}

window.addEventListener('popstate',function(e){var previous=screen;clean();screen=e.state&&e.state.screen||'menu';if((screen==='embed'||screen.indexOf('video-')===0)&&(!e.state||e.state.epoch!==playbackEpoch)){screen='menu';history.replaceState({screen:'menu',epoch:playbackEpoch},'','#menu');}if(screen==='menu'&&previous==='provider'&&providerTileFocus){viewerFocusKey=providerTileFocus.key;viewerScroll=providerTileFocus.scroll;}render();if((screen==='menu'||screen==='provider')&&viewerFocusKey){var viewerCardToFocus=Array.prototype.find.call(root.querySelectorAll('[data-viewer-key]'),function(card){return card.dataset.viewerKey===viewerFocusKey;});if(viewerCardToFocus){viewerCardToFocus.focus({preventScroll:true});if(viewerScroll){var restoredShelf=viewerCardToFocus.closest('.home-shelf');if(restoredShelf)restoredShelf.scrollLeft=viewerScroll.left;window.scrollTo(0,viewerScroll.top);}}}if(screen==='fixture-details'&&fixtureCatalog[fixtureIndex].type==='show'){var seasonButton=root.querySelector('[data-season-index="'+fixtureSeason+'"]');if(seasonButton)seasonButton.focus();}if(screen==='fixture-season'){var ep=root.querySelector('[data-episode-index="'+fixtureEpisode+'"]');if(ep)ep.focus();}if(screen==='catalog'||screen==='developer'){var card=root.querySelector('[data-fixture-index="'+fixtureIndex+'"]');if(card)card.focus();}});window.addEventListener('message', function(event) {
  if (screen !== 'embed' || !player || event.source !== player.contentWindow ||
      (event.origin !== 'https://vidy.st' && event.origin !== 'https://www.vidy.st') ||
      typeof event.data !== 'string') return;
  var envelope;
  try { envelope = JSON.parse(event.data); } catch (error) { return; }
  if (!envelope || typeof envelope !== 'object') return;
  var data = envelope.type === 'PLAYER_EVENT' ? envelope.data : envelope;
  if (!data || ['play','timeupdate','pause','ended'].indexOf(data.event) < 0) return;
  var watch = vidyExample.watch;
  if (watch && ((data.id != null && String(data.id) !== String(watch.item.id)) ||
      (data.mediaType && data.mediaType !== watch.item.type) ||
      (watch.item.type === 'tv' && ((data.season != null && String(data.season) !== String(watch.season)) ||
      (data.episode != null && String(data.episode) !== String(watch.episode)))))) return;

  if (data.event === 'play') {
    // A quality switch on Vidy can emit a new play event without a media clock.
    // Offer recovery only if the next clock is near zero; never auto-seek.
    if (confirmed && !vidyPaused && data.currentTime == null && lastVidyTime >= 15 && !vidyRecovery) {
      vidyRestartCandidate = {seconds:lastVidyTime, expires:Date.now() + 15000};
    }
    vidyPaused = false;
    confirmVidyPlayback('play event received');
    setVidyPlaying(true);
  } else if (data.event === 'pause' || data.event === 'ended') {
    vidyRestartCandidate = null;
    closeVidyRecovery(false);
    vidyPaused = true;
    setVidyPlaying(false);
  }
  if (data.event === 'timeupdate' && typeof data.currentTime === 'number' && isFinite(data.currentTime) &&
      data.currentTime >= 0 && !(typeof data.duration === 'number' && data.duration > 0 && data.currentTime > data.duration)) {
    var restart = vidyRestartCandidate;
    vidyRestartCandidate = null;
    if (restart && Date.now() <= restart.expires && data.currentTime < 4) showVidyRecovery(restart.seconds);
    if (!vidyPaused && lastVidyTime !== null && data.currentTime > lastVidyTime) {
      confirmVidyPlayback('media time advanced');
      setVidyPlaying(true);
    }
    lastVidyTime = data.currentTime;
  }
  collections.saveProgress(watch, data.currentTime, data.duration, data.event);
  if (data.event !== 'timeupdate') log('Vidy event ' + data.event);
});

function moveFocus(key){var current=document.activeElement,buttons=Array.prototype.slice.call((exitPrompt||root).querySelectorAll('button:not([hidden]), input'));if(!current||buttons.indexOf(current)<0){if(buttons[0])buttons[0].focus();return;}var from=current.getBoundingClientRect(),fx=from.left+from.width/2,fy=from.top+from.height/2,best=null,bestScore=Infinity;buttons.forEach(function(b){if(b===current)return;var r=b.getBoundingClientRect(),dx=r.left+r.width/2-fx,dy=r.top+r.height/2-fy,primary=(key===37?-dx:key===39?dx:key===38?-dy:dy),cross=(key===37||key===39?Math.abs(dy):Math.abs(dx));if(primary<=1)return;var score=primary+cross*2;if(score<bestScore){bestScore=score;best=b;}});if(best)best.focus();}
document.addEventListener('keydown',function(e){if(exitPrompt&&e.key==='Tab'){e.preventDefault();var options=exitPrompt.querySelectorAll('button');(document.activeElement===options[0]?options[1]:options[0]).focus();return;}if(e.keyCode===8&&document.activeElement.tagName==='INPUT')return;if(e.keyCode===461||e.keyCode===8||e.key==='Escape'){e.preventDefault();back();return;}var key=e.keyCode;if([37,38,39,40].indexOf(key)<0)return;if(document.activeElement.tagName==='INPUT'&&(key===37||key===39))return;if(screen==='posters'&&document.activeElement.classList.contains('card')){e.preventDefault();var t=performance.now(),n=selected;if(key===38&&selected<5){root.querySelector('button').focus();return;}if(key===37)n--;if(key===39)n++;if(key===38)n-=5;if(key===40)n+=5;selected=Math.max(0,Math.min(99,n));generation++;queue=[];root.setAttribute('data-screen','');render();requestAnimationFrame(function(){delays.push(performance.now()-t);if(delays.length>500)delays.shift();updateMetrics();});return;}if(screen==='posters'&&key===40&&document.activeElement.tagName==='BUTTON'&&!document.activeElement.classList.contains('card')){e.preventDefault();var card=root.querySelector('[data-index="'+selected+'"]');if(card)card.focus();return;}if(document.activeElement.tagName==='BUTTON'||document.activeElement.tagName==='INPUT'){e.preventDefault();moveFocus(key);}});
document.addEventListener('visibilitychange',function(){if(!document.hidden){refreshFixturesAutomatically();refreshViewer(false);scheduleFeature();return;}stopFeatureTimer();if(document.hidden&&(screen.indexOf('video-')===0||screen==='embed')){clean();playbackEpoch++;screen='menu';history.replaceState({screen:'menu',epoch:playbackEpoch},'','#menu');log('Backgrounded: playback stopped');render();}});history.replaceState({screen:'menu',epoch:playbackEpoch},'','#menu');render();
setTimeout(function() {
  if (!document.hidden) { refreshFixturesAutomatically(); refreshViewer(false); }
}, 0);
setInterval(function() {
  if (!document.hidden && screen === 'menu') refreshViewer(false);
}, viewerRefreshInterval);
setInterval(function() {
  if (!document.hidden && (screen === 'developer' || screen === 'catalog' || screen.indexOf('fixture-') === 0)) {
    refreshFixturesAutomatically();
  }
}, fixtureRefreshInterval);
})();
