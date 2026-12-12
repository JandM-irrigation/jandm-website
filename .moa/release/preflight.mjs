import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export const repo='JandM-irrigation/jandm-website';
export const preview='netlify/jmirrigationlaunch/deploy-preview';
export function rulesOK(rules,details) {
  const types=new Set(), checks=new Set();
  for(const r of rules) {
    const detail=details.get(r.ruleset_id);
    assert.equal(detail?.enforcement,'active');
    // GitHub omits bypass_actors for non-admin readers. Only accept the owner-audited
    // J&M ruleset in that case. All effective checks below remain mandatory.
    if (detail.bypass_actors === undefined) {
      assert.equal(r.ruleset_id,29342168);
      assert.equal(detail.name,'main-release-gate');
      assert.equal(detail.source,repo);
      // Empty bypass list inspected by the repository owner at this exact revision.
      // Refuse edited rules even when the name and ID remain the same.
      assert.equal(Date.parse(detail.updated_at),Date.parse('2026-12-12T03:14:19.751Z'),'re-audit the owner-only bypass list after any ruleset edit');
    } else assert.deepEqual(detail.bypass_actors,[]);
    types.add(r.type);
    if(r.type==='required_status_checks' && r.parameters.strict_required_status_checks_policy===true){
      for(const c of r.parameters.required_status_checks) checks.add(c.context+'@'+c.integration_id);
    }
  }
  for(const t of ['pull_request','non_fast_forward','deletion']) assert.ok(types.has(t),t);
  for(const c of ['build-and-check@15368',preview+'@13473']) assert.ok(checks.has(c),c);
}
export function prOK(pr,base,head,number,p) {
  assert.equal(pr.number,number); assert.equal(pr.state,'open'); assert.equal(pr.draft,false);
  assert.equal(pr.base.repo.full_name,repo); assert.equal(pr.head.repo.full_name,repo);
  assert.equal(pr.base.ref,'main'); assert.equal(pr.base.sha,base); assert.equal(pr.head.sha,head);
  assert.deepEqual(p.authors,['moa-claude-code']); assert.deepEqual(p.authorIds,[345622507]);
  assert.equal(pr.user.login,p.authors[0]); assert.equal(pr.user.id,p.authorIds[0]);
  assert.deepEqual(p.classes,['content']); assert.equal(p.label,'moa-auto-release');
  assert.deepEqual(p.attestors,[334695146]);
  assert.ok(pr.labels.some(l=>l.name===p.label));
  assert.ok(p.attestors.length && p.attestors.every(id=>Number.isSafeInteger(id)&&id>0&&!p.authorIds.includes(id)));
  assert.equal(pr.mergeable,true); assert.equal(pr.mergeable_state,'clean');
}
export function checksOK(runs,statuses,head) {
  const builds=runs.filter(r=>r.name==='build-and-check');
  assert.equal(builds.length,1); assert.equal(builds[0].app.id,15368);
  assert.equal(builds[0].head_sha,head); assert.equal(builds[0].conclusion,'success');
  const latest=statuses.filter(s=>s.context===preview).sort((a,b)=>b.id-a.id)[0];
  assert.equal(latest?.state,'success'); // GitHub enforces the separate integration-bound strict branch rule.
}
async function run() {
  const {REPO,HEAD,BASE,NUMBER,GH_TOKEN}=process.env;
  assert.equal(REPO,repo); for(const sha of [HEAD,BASE]) assert.match(sha,/^[a-f0-9]{40}$/);
  assert.match(NUMBER,/^[1-9][0-9]*$/);
  const get=async(path)=>{
    const res=await fetch('https://api.github.com/repos/'+repo+path,{headers:{Authorization:'Bearer '+GH_TOKEN,Accept:'application/vnd.github+json'},redirect:'error',signal:AbortSignal.timeout(15000)});
    assert.ok(res.ok,'GitHub GET '+path+' '+res.status);return res.json();
  };
  async function pages(path,key) {
    const all=[];
    for(let page=1;page<=100;page++){
      const result=await get(path+(path.includes('?')?'&':'?')+'per_page=100&page='+page);
      const rows=key?result[key]:result; assert.ok(Array.isArray(rows));all.push(...rows);
      if(rows.length<100)return all;
    }
    throw Error('pagination exceeded');
  }
  const rules=await get('/rules/branches/main'), details=new Map();
  assert.ok(rules.every(rule=>rule.ruleset_id===29342168));
  for(const id of new Set(rules.map(r=>r.ruleset_id))) details.set(id,await get('/rulesets/'+id));
  rulesOK(rules,details);
  const role=await get('/collaborators/moa-claude-code/permission');
  assert.equal(role.role_name,'write','publisher requires repository Write only');
  const prior=await pages('/actions/workflows/deploy.yml/runs?branch=main&head_sha='+BASE,'workflow_runs');
  const current=prior.filter(r=>r.head_sha===BASE && r.path==='.github/workflows/deploy.yml').sort((a,b)=>b.id-a.id)[0];
  assert.equal(current?.conclusion,'success','previous main needs a successful production verification');
  assert.ok(!(await pages('/issues?state=open')).some(i=>!i.pull_request&&i.title.startsWith('[Release failed]')),'release paused');
  checksOK(await pages('/commits/'+HEAD+'/check-runs?filter=latest','check_runs'),await pages('/commits/'+HEAD+'/statuses'),HEAD);
  assert.equal((await get('/git/ref/heads/main')).object.sha,BASE,'main moved');
  prOK(await get('/pulls/'+NUMBER),BASE,HEAD,Number(NUMBER),JSON.parse(readFileSync('.moa/auto-release.json')));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) await run();
