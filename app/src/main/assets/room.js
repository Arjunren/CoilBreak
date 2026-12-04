(function(global) {
  'use strict';
  const C=typeof module==='undefined'?global.Coil:require('./engine.js');
  const formats={'1v1':2,'2v2':4,'3v1':4};
  function makeRoom() {
    return {format:'1v1',arena:0,difficulty:1,boost:2.25,bots:true,solo:0,revision:0,slots:[
      {pick:0, name:'Player 1', kind:'human', ready:false, peer:'local'},null,null,null
    ]};
  }
  function team(room,i) {
    if(room.format==='3v1') return i===room.solo?0:1;
    return i<(room.format==='2v2'?2:1)?0:1;
  }
  function slots(room, includeBots=true) {
    return room.slots.slice(0,formats[room.format]).map((p,id)=>p?
      {...p,id,team:team(room,id)} : includeBots&&room.bots?
      {id,team:team(room,id),name:'Bot '+(id+1),pick:(id+(room.arena?2:0))%C.fighters.length,kind:'bot',ready:true}:null);
  }
  function visible(room) {
    return {...room,slots:slots(room).map(p=>p&&({
      id:p.id,team:p.team,name:p.name,pick:p.pick,kind:p.kind,ready:p.ready
    }))};
  }
  function ready(room) {
    return slots(room).every(p=>p&&(p.ready||p.peer==='local'));
  }
  function resetReady(room) {
    room.revision++;
    for(const p of room.slots) if(p) p.ready=false;
  }
  function changeFormat(room,format) {
    const humans=room.slots.filter(Boolean);
    if(!formats[format] || humans.length>formats[format]) return false;
    room.format=format; room.solo=0;
    room.slots=room.slots.map((_,i)=>humans[i]||null);
    resetReady(room);
    return true;
  }
  function moveTeam(room,id) {
    if(room.format==='3v1') {room.solo=id; return resetReady(room);}
    const limit=formats[room.format], other=1-team(room,id);
    let at=room.slots.slice(0,limit).findIndex((p,i)=>team(room,i)===other&&!p);
    if(at<0) at=room.slots.slice(0,limit).findIndex((p,i)=>team(room,i)===other);
    [room.slots[id],room.slots[at]]=[room.slots[at],room.slots[id]];
    resetReady(room);
  }
  function addPeer(room,peer) {
    const index=room.slots.slice(0,formats[room.format]).findIndex(p=>!p);
    if(index<0) return false;
    room.slots[index]={name:'Player '+(Math.max(0,...room.slots.filter(Boolean).map(p=>Number(p.name.slice(7))))+1),
      kind:'human',pick:0,ready:false,peer};
    resetReady(room);
    return true;
  }
  function matchSlots(room) {
    return slots(room).map(({id,team,pick,kind,name})=>({id,team,pick,kind,name}));
  }
  function sanitize(input) {
    if(!input || typeof input!=='object') return C.neutral;
    const axis=v=>Number.isFinite(v)?C.clamp(v,-1,1):0;
    return {x:axis(input.x),z:axis(input.z),b:(input.b|0)&127};
  }
  const api={formats,makeRoom,team,slots,visible,ready,resetReady,changeFormat,moveTeam,addPeer,matchSlots,sanitize};
  if(typeof module==='undefined') global.Room=api;
  else module.exports=api;
})(globalThis);
