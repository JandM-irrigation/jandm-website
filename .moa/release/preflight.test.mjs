import test from 'node:test';
import assert from 'node:assert/strict';
import {rulesOK,prOK,checksOK,repo,preview} from './preflight.mjs';
function rules(){return ['pull_request','non_fast_forward','deletion','required_status_checks'].map(type=>({type,ruleset_id:1,parameters:{strict_required_status_checks_policy:true,required_status_checks:[{context:'build-and-check',integration_id:15368},{context:preview,integration_id:13473}]}}));}
const details=new Map([[1,{enforcement:'active',bypass_actors:[]}]]);
test('strict rules pinned to both apps',()=>rulesOK(rules(),details));
test('non-admin view requires the exact owner-audited revision',()=>{
  const selected=rules().map(r=>({...r,ruleset_id:29342168}));
  const d={enforcement:'active',source:repo,name:'main-release-gate',updated_at:'2026-12-11T20:14:19.751-07:00'};
  const run=detail=>rulesOK(selected,new Map([[29342168,detail]]));
  run(d);
  for(const updated_at of [undefined,'2026-12-12T03:14:19.752Z'])assert.throws(()=>run({...d,updated_at}));
  assert.throws(()=>run({...d,bypass_actors:[{id:123}]}));
});
for(const actor of [undefined,[{id:1}]])test('denies unknown or granted bypass '+JSON.stringify(actor),()=>assert.throws(()=>rulesOK(rules(),new Map([[1,{enforcement:'active',bypass_actors:actor}]]))));
for(const edit of [r=>r.pop(),r=>r.shift(),r=>r.at(-1).parameters.strict_required_status_checks_policy=false,r=>r.at(-1).parameters.required_status_checks[1].integration_id=15368]){
  test('invalid rules '+edit,()=>{const r=rules();edit(r);assert.throws(()=>rulesOK(r,details));});
}
const policy={authors:['moa-claude-code'],authorIds:[345622507],attestors:[334695146],label:'moa-auto-release',classes:['content']};
const pr={number:1,state:'open',draft:false,base:{repo:{full_name:repo},sha:'b',ref:'main'},head:{repo:{full_name:repo},sha:'h'},user:{login:'moa-claude-code',id:345622507},labels:[{name:'moa-auto-release'}],mergeable:true,mergeable_state:'clean'};
test('fresh independent authorized PR',()=>prOK(pr,'b','h',1,policy));
for(const edit of [p=>p.base.sha='moved',p=>p.head.sha='moved',p=>p.head.repo.full_name='fork',p=>p.draft=true,p=>p.labels=[],p=>p.user.id=3,p=>p.mergeable_state='blocked']){
 test('PR rejected '+edit,()=>{const p=structuredClone(pr);edit(p);assert.throws(()=>prOK(p,'b','h',1,policy));});
}
for(const ids of [[],[345622507]])test('attestor config '+ids,()=>assert.throws(()=>prOK(pr,'b','h',1,{...policy,attestors:ids})));
const run={name:'build-and-check',app:{id:15368},head_sha:'h',conclusion:'success'};
const status={context:preview,id:1,state:'success'};
test('exact build and preview',()=>checksOK([run],[status],'h'));
for(const wrong of [{...run,head_sha:'old'},{...run,app:{id:1}},{...run,conclusion:'neutral'}])test('bad build '+JSON.stringify(wrong),()=>assert.throws(()=>checksOK([wrong],[status],'h')));
test('newer failed status wins',()=>assert.throws(()=>checksOK([run],[status,{...status,id:2,state:'failure'}],'h')));
