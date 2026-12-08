/* Pure catalog and playback helpers. Provider adapters must supply observed metadata. */
(function (root) {
'use strict';
function same(a,b) {
 if (!a || !b || !a.type || a.type !== b.type || !a.edition || a.edition !== b.edition) return false;
 if (a.year && b.year && a.year !== b.year) return false;
 var ai=a.ids||{}, bi=b.ids||{}, shared=false, conflict=false;
 Object.keys(ai).forEach(function(k){if (bi[k] != null && ai[k] != null) { if(String(ai[k])===String(bi[k])) shared=true; else conflict=true; }});
 if(conflict) return false;
 if(shared) return true;
 return !!(a.year && b.year && a.year===b.year && a.originalTitle && b.originalTitle && a.director && b.director && a.originalTitle.toLowerCase()===b.originalTitle.toLowerCase() && a.director.toLowerCase()===b.director.toLowerCase());
}
function resolution(x) { var n=Number(x.resolution); return isFinite(n) && n>0 && Math.floor(n)===n ? n : 0; }
function candidates(items, language) {
 return items.filter(function(x){return x.compatible !== false && (!language || x.language===language);}).map(function(x,i){return {value:x,index:i};}).sort(function(a,b){var ar=resolution(a.value),br=resolution(b.value);return br-ar || (b.value.previouslySuccessful?1:0)-(a.value.previouslySuccessful?1:0) || a.index-b.index;}).map(function(x){return x.value;});
}
function label(x){return resolution(x) ? resolution(x)+'p' : x.adaptive ? 'Auto' : 'Quality unknown';}
var api={sameTitle:same,rankCandidates:candidates,qualityLabel:label};
if(typeof module!=='undefined' && module.exports) module.exports=api; else root.CatalogCore=api;
})(this);
