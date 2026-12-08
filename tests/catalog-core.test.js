'use strict';
const assert=require('assert');
const c=require('../app/catalog-core');
const a={type:'movie',edition:'theatrical',year:2020,ids:{tmdb:1},originalTitle:'Example',director:'Example Director'};
assert(c.sameTitle(a,{...a,ids:{tmdb:1}}));
assert(!c.sameTitle(a,{...a,edition:'extended'}));
assert(!c.sameTitle(a,{...a,ids:{tmdb:2}}));
assert(!c.sameTitle(a,{...a,year:2021}));
assert(!c.sameTitle({...a,year:null,ids:{}},{...a,year:null,ids:{}}));
assert(c.sameTitle({...a,ids:{}},{...a,ids:{}}));
const ranked=c.rankCandidates([{id:'720',resolution:720,language:'en'},{id:'bad',resolution:2160,compatible:false,language:'en'},{id:'1080',resolution:1080,language:'en'},{id:'fr',resolution:2160,language:'fr'},{id:'unknown',language:'en'}],'en');
assert.deepStrictEqual(ranked.map(x=>x.id),['1080','720','unknown']);
assert.strictEqual(c.qualityLabel({}), 'Quality unknown');
assert.strictEqual(c.qualityLabel({adaptive:true}), 'Auto');
assert.strictEqual(c.qualityLabel({resolution:1080}), '1080p');
console.log('PASS: conservative identity and candidate ranking fixtures');

assert.strictEqual(c.qualityLabel({resolution:-1}), 'Quality unknown');
assert.strictEqual(c.qualityLabel({resolution:'not known'}), 'Quality unknown');
