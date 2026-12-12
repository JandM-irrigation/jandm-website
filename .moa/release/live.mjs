import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';

const origin='https://jmirrigationco.com';
const city='/sprinkler-services-colorado-springs';
const normalizeLines=s=>s.replaceAll('\r\n','\n');
export function matchesHTML(expected,served) {
  expected=normalizeLines(expected); served=normalizeLines(served);
  // Compare the complete document against trusted, explicitly enumerated form opening tags.
  // Netlify may consume detection attributes and change quote style on these tags.
  const normalized=expected.replace(/<form class="lead__form" name="(quote|estimate)" method="POST" action="\/" data-netlify="true" netlify-honeypot="company" data-lead-form data-form-id="\1">/g, (tag,name)=>{
    const attrs=['class="lead__form"','name="'+name+'"','method="POST"','action="/"','data-lead-form','data-form-id="'+name+'"'];
    const variants=[tag,'<form '+attrs.join(' ')+'>',"<form "+attrs.map(a=>a.replaceAll('"',"'")).join(' ')+'>',
      "<form action='/' class='lead__form' data-form-id='"+name+"' data-lead-form method='POST' name='"+name+"'>"];
    return variants.find(v=>served.includes(v)) ?? tag;
  });
  return normalized===served;
}
export function checkRedirect(status,location,query) {
  assert.equal(status,301);
  assert.ok(location===city+'.html'+query || location===origin+city+'.html'+query,'unexpected redirect');
}
async function get(path) {
  const url=new URL(path,origin);
  assert.equal(url.origin,origin);
  const response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(10000)});
  const chunks=[]; let size=0;
  for await(const chunk of response.body){size+=chunk.length;assert.ok(size<=8*1024*1024,'response too large');chunks.push(chunk);}
  return {response,body:Buffer.concat(chunks)};
}
async function verify() {
  const paths=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(p=>
    /^(?:[^/]+\.html|projects\/[^/]+\.html|(?:assets|images|js|content)\/.+\.(?:css|js|json|webp|png)|sitemap\.xml|robots\.txt)$/.test(p));
  assert.ok(paths.includes('index.html') && paths.includes('sprinkler-blowouts.html') && paths.includes('sprinkler-services-castle-rock.html'));
  for(const file of paths){
    const route=file==='index.html'?'/':'/'+file;
    const {response,body}=await get(route);
    assert.equal(response.status,200,file);
    const expected=execFileSync('git',['show','HEAD:'+file],{maxBuffer:8*1024*1024});
    if(file.endsWith('.html')){
      const html=expected.toString();
      assert.ok(matchesHTML(html,body.toString()),file+' differs');
      if(!['404.html','review.html'].includes(file)){
        assert.ok(html.includes('<link rel="canonical" href="'+origin+route+'">'),file+' canonical');
        assert.doesNotMatch(response.headers.get('x-robots-tag')||'',/noindex/i);
      }
      if(file==='sprinkler-blowouts.html') assert.ok(html.includes('href="/sprinkler-services-castle-rock.html"'));
      if(file==='sprinkler-services-castle-rock.html') assert.ok(html.includes('href="/sprinkler-blowouts.html"'));
    } else assert.ok(expected.equals(body),file+' differs');
  }
  for(const suffix of ['','/']) for(const query of ['','?utm_source=verification']){
    const {response}=await get(city+suffix+query);
    checkRedirect(response.status,response.headers.get('location'),query);
  }
  assert.equal((await get('/moa-verification-missing-page')).response.status,404);
  for(const path of ['/tools/build.mjs','/netlify/functions/reviews.mjs','/.moa/release/preflight.mjs','/.moa/auto-release.json','/.github/workflows/auto-release.yml']){
    assert.ok([403,404].includes((await get(path)).response.status),'public build internals: '+path);
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  assert.equal(process.argv[2],'--verify');
  const tries=process.env.GITHUB_ACTIONS==='true'?6:1;
  for(let attempt=1;attempt<=tries;attempt++){
    try{await verify();console.log('Production verification passed');break;}catch(error){if(attempt===tries)throw error;console.error(error.message);await delay(30000);}
  }
}
