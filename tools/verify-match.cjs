'use strict';
const assert=require('node:assert/strict');
const C=require('../app/src/main/assets/engine.js');
const R=require('../app/src/main/assets/room.js');
const {buttons:B}=C;
const dt=1/60;
const avatar=(id,team,pick,kind='human')=>({id,team,pick,kind,name:'Fighter '+id});
const match=(slots,options={})=>C.makeMatch({slots,arena:0,difficulty:1,...options});
function ticks(m,count,inputs={}) {for(let i=0;i<count;i++) C.step(m,inputs,dt);}
function fight(m) {m.phase='fight';}
function follow(m,f) {
  const target=m.fighters.find(x=>x.id===f.target);
  if(!target) return C.neutral;
  const dx=target.x-f.x,dz=target.z-f.z,d=Math.hypot(dx,dz)||1;
  return {x:d>6?dx/d:0,z:d>6?dz/d:0,b:B.left|B.right|B.special};
}
function finish(m) {
  const phases=new Set();
  for(let i=0;i<12000 && m.phase!=='result';i++) {
    const inputs={};
    for(const f of m.fighters) if(f.kind==='human') inputs[f.id]=follow(m,f);
    C.step(m,inputs,dt);
    phases.add(m.phase);
  }
  assert.equal(m.phase,'result');
  assert.ok(phases.has('fight')&&phases.has('roundEnd'));
  assert.ok(m.round>=2&&m.round<=3);
  const snap=JSON.parse(JSON.stringify(C.snapshot(m)));
  assert.equal(snap.winner,m.winner);
  assert.deepEqual(snap.wins,m.wins);
  return m.wins.join('–');
}
for(let difficulty=0;difficulty<3;difficulty++) {
  const m=match([avatar(0,0,0),avatar(1,1,1,'bot')],{difficulty});
  console.log(['Easy','Normal','Hard'][difficulty]+' 1v1 vs bot: '+finish(m));
}
for(const format of ['1v1','2v2','3v1']) {
  const room=R.makeRoom();
  assert.ok(R.changeFormat(room,format));
  assert.ok(R.addPeer(room,'peer'));
  const guest=()=>room.slots.findIndex(s=>s?.peer==='peer');
  if(format==='2v2') {
    R.moveTeam(room,guest());
    assert.equal(R.team(room,guest()),1);
  }
  if(format==='3v1') {
    R.moveTeam(room,guest());
    assert.equal(room.solo,guest());
  }
  assert.equal(R.ready(room),false);
  room.slots[guest()].ready=true;
  assert.equal(R.ready(room),true);
  assert.equal(R.visible(room).slots[guest()].peer,undefined);
  const slots=R.matchSlots(room);
  assert.equal(slots[0].pick,slots[guest()].pick);
  assert.equal(slots.filter(s=>s.kind==='bot').length,format==='1v1'?0:2);
  const m=match(slots,{soloBoost:2.25});
  if(format==='3v1') assert.equal(m.fighters[guest()].max,243);
  console.log(format+' lobby, duplicate picks, complete match: '+finish(m));
}
{
  const m=match([avatar(0,0,2),avatar(1,0,1),avatar(2,1,0),avatar(3,1,4)]);
  const [a,ally,b,other]=m.fighters;
  Object.assign(a,{x:0,z:2}); Object.assign(ally,{x:0,z:0}); Object.assign(b,{x:0,z:-2});
  Object.assign(other,{x:7,z:-4});
  a.target=b.id;
  fight(m); ticks(m,35,{0:{x:0,z:0,b:B.left}});
  assert.equal(ally.hp,ally.max);
  assert.ok(b.hp<b.max);
  ticks(m,1,{0:{x:0,z:0,b:B.target}});
  assert.equal(a.target,other.id);
  b.hp=0;
  ticks(m,1);
  assert.equal(m.phase,'fight');
  other.hp=0;
  ticks(m,1);
  assert.equal(m.roundWinner,0);
}
{
  const m=match([avatar(0,0,2),avatar(1,1,0),avatar(2,1,1),avatar(3,1,3)],{soloBoost:3});
  fight(m); m.time=.005;
  m.fighters[0].hp=m.fighters[0].max*.5;
  for(const v of m.fighters.slice(1)) v.hp=v.max*.6;
  assert.ok(m.fighters[0].hp>m.fighters.slice(1).reduce((sum,f)=>sum+f.hp,0));
  ticks(m,1); assert.equal(m.roundWinner,1);
}
{
  for(let pick=0;pick<6;pick++) {
    const m=match([avatar(0,0,pick),avatar(1,1,3,'still')],{mode:'training'});
    m.fighters[0].z=1; m.fighters[1].z=-2;
    ticks(m,1,{0:{x:0,z:0,b:B.special}});
    assert.ok(m.events.some(e=>e.type==='special'));
    assert.ok(m.fighters[0].charge<100);
    if(pick===3) assert.ok(m.fighters[0].ward>0);
    if(pick===5) assert.ok(m.fighters[0].counter>0);
    if([0,1,2,4].includes(pick)) assert.ok(m.attacks.length);
  }
}
{
  const m=match([avatar(0,0,2),avatar(1,1,3)],{arena:1});
  fight(m);
  Object.assign(m.fighters[0],{x:3.1,z:3});Object.assign(m.fighters[1],{x:3.1,z:-3});
  ticks(m,40,{0:{x:0,z:0,b:B.right}});
  assert.equal(m.fighters[1].hp,m.fighters[1].max);
}
assert.deepEqual(R.sanitize({x:3,z:'no',b:511}),{x:1,z:0,b:127});
console.log('Team KOs, friendly fire, targeting, timeout percentages, six specials, and arena cover passed.');
{
  const room=R.makeRoom();
  assert.ok(R.changeFormat(room,'2v2'));
  room.bots=false;
  for(const peer of ['a','b','c']) assert.ok(R.addPeer(room,peer));
  assert.equal(R.addPeer(room,'extra'),false);
  assert.equal(R.changeFormat(room,'1v1'),false);
  assert.equal(R.ready(room),false);
  for(const p of room.slots) p.ready=true;
  assert.equal(R.ready(room),true);
  assert.equal(R.matchSlots(room).filter(p=>p.kind==='human').length,4);
  assert.ok(R.changeFormat(room,'3v1'));
  assert.equal(R.ready(room),false);
  assert.deepEqual(R.slots(room).map(p=>p.team),[0,1,1,1]);
  console.log('Four human slots, full room, format limit, and ready reset passed.');
}
{
  const m=match([avatar(0,0,0),avatar(1,1,2),avatar(2,1,1)]);
  fight(m);
  const [guard,heavy,flank]=m.fighters;
  Object.assign(guard,{x:0,z:0,target:1,dash:.18});
  Object.assign(heavy,{x:0,z:-3,target:0,charge:100});
  Object.assign(flank,{x:0,z:3,target:0});
  ticks(m,23,{0:{x:0,z:0,b:B.guard},1:{x:0,z:0,b:B.special},2:{x:0,z:0,b:B.left}});
  assert.equal(guard.hp,guard.max);
  assert.equal(guard.dash,0);
  assert.deepEqual(m.events.filter(e=>e.type==='block'&&e.f===0).map(e=>e.other).sort(),[1,2]);
  ticks(m,45);
  ticks(m,22,{1:{x:0,z:0,b:B.right}});
  assert.ok(guard.hp<guard.max);
  console.log('Guard prevents all damage from rear attacks and heavy specials. Releasing guard restores normal damage.');
}
{
  for(const slots of [
    [avatar(0,0,0),avatar(1,1,1,'bot')],
    [avatar(0,0,0),avatar(1,0,2),avatar(2,1,1,'bot'),avatar(3,1,1,'bot')],
    [avatar(0,0,0),avatar(1,1,4),avatar(2,1,2,'bot'),avatar(3,1,0,'bot')]
  ]) {
    const m=match(slots), start=JSON.parse(JSON.stringify(C.snapshot(m)));
    assert.equal(start.phase,'intro');
    assert.ok(start.delay>=4);
    assert.deepEqual(start.avatars.map(({id,team,kind,name})=>({id,team,kind,name})),
      slots.map(({id,team,kind,name})=>({id,team,kind,name})));
    ticks(m,120);
    assert.equal(m.phase,'intro');
    assert.equal(m.time,m.timeLimit);
    for(let i=0;i<155 && m.phase==='intro';i++) ticks(m,1);
    assert.equal(m.phase,'fight');
    assert.equal(m.time,m.timeLimit);
  }
  console.log('Starting lineup in all formats carries authoritative teams and identities. Combat begins after the countdown.');
}
