import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {checkCopy} from './policy.mjs';
import {matchesHTML,checkRedirect} from './live.mjs';
import {judgeAttestation} from './attestation_check.mjs';
const f='sprinkler-blowouts.html';
const old='A blowout clears the water out with compressed air.';
const next='A blowout clears water from the lines with compressed air.';
const src='<p class="intro">'+old+'</p>';
test('bounded paragraph',()=>checkCopy(f,src,src.replace(old,next)));
test('existing JSON-LD keys survive generated metadata updates',()=>{
  const ld='<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","description":"'+old+'"}</script>';
  checkCopy(f,ld,ld.replace(old,next));
  assert.throws(()=>checkCopy(f,ld,ld.replace(old,'Email us at example@example.com')));
});
test('character budget is cumulative across rendered lines',()=>{
  const html=(c,n)=>['<title>'+c.repeat(500)+'</title>','<p class="intro">'+c.repeat(500)+'</p>','<meta name="description" content="'+c.repeat(n)+'">'].join('\n');
  checkCopy(f,html('a',500),html('b',500));
  assert.throws(()=>checkCopy(f,html('a',501),html('b',501)),/character limit/);
});
const desc='Clear the water from your sprinkler system before freezing weather.';
const change='Clear water from your sprinkler system before freezing weather.';
for(const begin of ['<meta name="description" content="','<meta property="og:description" content="','    description: "']){
  test('metadata '+begin,()=>checkCopy(begin.startsWith(' ')?'tools/build.mjs':f,begin+desc+'"'+(begin.startsWith(' ')?',':'>'),begin+change+'"'+(begin.startsWith(' ')?',':'>')));
}
for(const [name,a,b] of [
 ['markup',src,src+'<em>yes</em>'],['form',src,'<form>'+src+'</form>'],['script',src,src+'<script></script>'],
 ['style',src,src+'<style></style>'],['canonical',src,src+'<link rel="canonical">'],['robots',src,src+'<meta name="robots">'],
 ['price',src,src.replace(old,'Only $10')],['hours',src,src.replace(old,'Open daily')],['line count',src,src+'\n'],
 ['generator code','    intro: "'+old+'",','    intro: "'+next+'", run()'],
 ['changed script text','<script>'+old+'</script>','<script>'+next+'</script>']
])test('denies '+name,()=>assert.throws(()=>checkCopy(name==='generator code'?'tools/build.mjs':f,a,b)));
for(const file of ['.moa/auto-release.json','netlify.toml','tools/check-site.mjs','.github/workflows/deploy.yml','privacy.html','content/site.json']){
  test('protected '+file,()=>assert.throws(()=>checkCopy(file,src,src.replace(old,next))));
}
const tag='<form class="lead__form" name="quote" method="POST" action="/" data-netlify="true" netlify-honeypot="company" data-lead-form data-form-id="quote">';
const rendered=tag.replace(' data-netlify="true" netlify-honeypot="company"','');
test('Netlify consumes known detector attributes',()=>assert.ok(matchesHTML(tag,rendered)));
for(const mutation of [rendered.replace('POST','GET'),rendered.replace('action="/"','action="/other"'),rendered.replace('quote','other'),rendered+'<input>',rendered+'x']){
  test('form mutation '+mutation,()=>assert.equal(matchesHTML(tag,mutation),false));
}
test('query preserved',()=>checkRedirect(301,'/sprinkler-services-colorado-springs.html?q=1','?q=1'));
for(const [s,l] of [[302,'/sprinkler-services-colorado-springs.html?q=1'],[301,'/sprinkler-services-colorado-springs.html'],[301,'https://example.org/sprinkler-services-colorado-springs.html?q=1']]){
  test('redirect rejected '+s+l,()=>assert.throws(()=>checkRedirect(s,l,'?q=1')));
}
const status={id:1,state:'success',context:'moa/registered-verification',creator:{id:2},description:'workforce task fixture; evidence sha256 '+'f'.repeat(64)};
const judge=(statuses,authorId=1)=>judgeAttestation({statuses,authorId,head:'a'.repeat(40),policy:{authors:['fixture'],attestors:[2]}});
test('independent signed status accepted',()=>assert.deepEqual(judge([status]),[]));
test('self attestation denied',()=>assert.ok(judge([status],2).length));
test('missing exact-head status denied',()=>assert.ok(judge([]).length));
test('foreign attestor denied',()=>assert.ok(judge([{...status,creator:{id:3}}]).length));
test('independent attestor configured',()=>assert.deepEqual(JSON.parse(readFileSync(new URL('../auto-release.json',import.meta.url))).attestors,[334695146]));
