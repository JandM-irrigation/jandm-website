import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const generator='tools/build.mjs';
const page=/^(?:index|about|service-areas|services|sod-installation|spring-start-up|sprinkler-(?:installation|repair|blowouts|services-[a-z-]+))\.html$/;
const literal=/^(  |    )(title|description|intro): "([^"\\]+)",$/u;
const facts=s=>s.match(/[0-9]+(?:[-.:][0-9]+)*|\b(?:free|discount|offer|warranty|guarantee\w*|insured|licensed|emergency|certified|hours?|open|closed|price|cost|financing|same.day|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi)||[];
function safe(s) {
  assert.ok(s.length<=700 && s.trim() && /^[\p{L}\p{N} &.,!?():;'’–—|\-]+$/u.test(s),'plain copy only');
  assert.doesNotMatch(s.replaceAll('&amp;',''), /&[a-z0-9]+;|www\.|\w\.\w{2,}/i);
}
export function checkCopy(file,before,after) {
  assert.ok(file===generator || page.test(file),'owner-controlled path');
  const old=before.split('\n'),next=after.split('\n');
  assert.equal(old.length,next.length,'line structure');
  let count=0, changed=0;
  old.forEach((line,i)=>{
    if(line===next[i])return;
    count++;
    if(file===generator) {
      const a=literal.exec(line),b=literal.exec(next[i]);
      assert.ok(a&&b&&a[1]===b[1]&&a[2]===b[2],'literal generator values only');
      safe(a[3]);safe(b[3]);
      assert.deepEqual(facts(a[3]),facts(b[3]),'business data');
    } else {
      let start=0,end=0;
      const other=next[i],shorter=Math.min(line.length,other.length);
      while(start<shorter&&line[start]===other[start])start++;
      while(start+end<shorter&&line.at(-1-end)===other.at(-1-end))end++;
      changed+=Math.max(line.length,other.length)-start-end;
      assert.ok(changed<=1500,'per-page character limit');
      assert.deepEqual(facts(line),facts(next[i]),'business data');
      // Structured data contains existing @context and @type keys.
      assert.doesNotMatch(next[i].slice(start,other.length-end),/[$@]/);
      // The separate rebuild must reproduce every byte from the restricted source edit.
      const prefix=/^(?:<title>|<meta (?:name="description"|property="og:(?:description|title)") content="|<p class="intro">|<script type="application\/ld\+json">)/;
      assert.ok(line.match(prefix)?.[0] && line.match(prefix)[0]===next[i].match(prefix)?.[0],'unexpected page structure');
      assert.deepEqual(line.match(/<[^>]+>/g)?.map(tag=>tag.replace(/ content="[^"]*"/,' content=""')),next[i].match(/<[^>]+>/g)?.map(tag=>tag.replace(/ content="[^"]*"/,' content=""')));
    }
  });
  assert.ok(count>0&&count<=(file===generator?15:6),'change limit');
}
export function inspect(base,head) {
  for(const sha of [base,head])assert.match(sha,/^[0-9a-f]{40}$/);
  const git=(...args)=>execFileSync('git',args,{encoding:'utf8'});
  git('merge-base','--is-ancestor',base,head);
  const files=git('diff','--no-renames','--name-only','-z',base,head).split('\0').filter(Boolean);
  assert.ok(files.includes(generator)&&files.length>=2&&files.length<=6,'generator and one to five pages');
  for(const file of files) {
    assert.ok(file===generator||page.test(file));
    for(const sha of [base,head]) assert.match(git('ls-tree',sha,'--',file),/^100644 blob /);
    checkCopy(file,git('show',base+':'+file),git('show',head+':'+file));
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)inspect(...process.argv.slice(2));
