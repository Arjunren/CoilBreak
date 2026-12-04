(function (global) {
  'use strict';
  const fighters = [
    {name:'Rivet', role:'Balanced', special:'Twin Relay', detail:'Launch both coils together', color:'#ffbb51', hp:108, speed:4.5, power:13, range:8.3, tempo:1, shape:0},
    {name:'Zip', role:'Fast striker', special:'Rapid Stitch', detail:'Follow one jab with two quick strikes', color:'#f78ca7', hp:91, speed:5.5, power:10, range:7.8, tempo:.76, shape:1},
    {name:'Ballast', role:'Heavy hitter', special:'Pile Driver', detail:'Launch a high-impact piston fist', color:'#ee7854', hp:133, speed:3.65, power:18, range:8.2, tempo:1.19, shape:2},
    {name:'Bastion', role:'Defender', special:'Lockplate', detail:'Dampen incoming hits and restore some health', color:'#79d7b2', hp:121, speed:4, power:12, range:7.8, tempo:1.08, shape:3},
    {name:'Spindle', role:'Long range', special:'Overreach', detail:'Extend a coil across the arena', color:'#bc9cff', hp:98, speed:4.25, power:12, range:10.8, tempo:1.1, shape:4},
    {name:'Slip', role:'Evasive counter', special:'Backbeat', detail:'Phase through attacks and counter if hit', color:'#80e5ff', hp:96, speed:5.15, power:11, range:8.1, tempo:.89, shape:5}
  ];
  const arenas = [
    {name:'Relay Deck', description:'Open center, clean sight lines', x:10.2, z:7.6, blocks:[], floor:'#273747', trim:'#54dfd2'},
    {name:'Foundry Loop', description:'Two cover pylons split the center', x:10.2, z:7.6,
      blocks:[{x:-3.1,z:0,r:1.1,h:2.8},{x:3.1,z:0,r:1.1,h:2.8}], floor:'#403643', trim:'#ffab66'}
  ];
  const buttons = {left:1,right:2,guard:4,dash:8,jump:16,special:32,target:64};
  const neutral = {x:0,z:0,b:0};
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const length = Math.hypot;
  const distance = (a,b) => length(a.x-b.x,a.z-b.z);
  const config = [{range:0, damage:1, recovery:1, reach:1},{range:0,damage:1.22,recovery:.8,reach:1.25},
    {range:1,damage:2.25,recovery:1.18,reach:.85},{range:6,damage:1.7,recovery:1.05,reach:1.15}];
  function makeMatch(options) {
    const m = {arena:options.arena, difficulty:options.difficulty, mode:options.mode || 'match', timeLimit:options.time || 55,
      soloBoost:options.soloBoost || 1, slots:options.slots.map(s=>({...s})), wins:[0,0], round:0, seq:0, attacks:[], events:[], tick:0};
    resetRound(m);
    return m;
  }
  function resetRound(m) {
    m.round++;
    m.time=m.timeLimit; m.phase=m.mode==='match'?'intro':'fight'; m.delay=m.round===1?4.5:1.65;
    m.attacks=[]; m.events=[];
    const count=[0,1].map(t=>m.slots.filter(s=>s.team===t).length);
    const index=[0,0];
    m.fighters=m.slots.map(s=>{
      const def=fighters[s.pick], n=index[s.team]++, max=Math.round(def.hp*(count[s.team]===1 && count[1-s.team]===3 ? m.soloBoost : 1));
      return {...s, x:(n-(count[s.team]-1)/2)*2.65, y:0, z:s.team===0?4.5:-4.5, vy:0,
        fx:0,fz:s.team===0?-1:1, hp:max,max, guard:false,dash:0, dashCd:0, dx:0,dz:0, stun:0, ward:0,counter:0,burst:0,burstN:0,
        charge:m.mode==='match'?35:100, left:0,right:0,target:null,prev:0,aiTime:0,aiMove:1,aiStep:0};
    });
    for(const f of m.fighters) chooseTarget(m,f,false);
  }
  function chooseTarget(m,f,cycle) {
    const choices=m.fighters.filter(o=>o.team!==f.team && o.hp>0).sort((a,b)=>a.id-b.id);
    const current=choices.findIndex(o=>o.id===f.target);
    if(current>=0 && !cycle) return choices[current];
    const target=current>=0 ? choices[(current+1)%choices.length] : choices.slice().sort((a,b)=>distance(f,a)-distance(f,b))[0];
    f.target=target ? target.id : null;
    return target;
  }
  function event(m,type,f,other) {
    m.events.push({id:++m.seq,type,f:f.id,other:other?.id,x:f.x,y:f.y,z:f.z});
  }
  function position(m,f,dx,dz) {
    const a=arenas[m.arena];
    let x=clamp(f.x+dx,-a.x+.62,a.x-.62), z=clamp(f.z+dz,-a.z+.62,a.z-.62);
    for(const b of a.blocks) {
      const d=length(x-b.x,z-b.z), r=b.r+.55;
      if(d<r && f.y<b.h) {
        if(d>.001) {x=b.x+(x-b.x)*r/d; z=b.z+(z-b.z)*r/d;}
        else {x=f.x; z=f.z;}
      }
    }
    f.x=x; f.z=z;
  }
  function ai(m,f,target,dt) {
    if(!target || f.kind==='still') return neutral;
    if(f.kind==='drill') return {x:0,z:0,b:m.tick%75<4?buttons.left:0};
    if(f.kind==='dummy') return {x:Math.sin(m.tick/42)*.76,z:0,b:0};
    const def=fighters[f.pick], d=distance(f,target), x=(target.x-f.x)/(d||1), z=(target.z-f.z)/(d||1);
    const level=m.difficulty, desired=def.range*(level===0?.54:.72);
    let b=0, advance=d>desired+.45?1:d<desired-1.4?(level===0?0:-.65):0;
    f.aiTime-=dt;
    if(f.aiTime<=0) {
      f.aiStep++;
      if(f.aiStep%3===0) f.aiMove*=-1;
      f.aiTime=[.58,.32,.21][level]+(f.aiStep%4)*.042;
      if(d<def.range+.55) b|=f.aiStep%2?buttons.left:buttons.right;
      if(f.charge>=100 && d<def.range+1 && (level>0 || f.aiStep%2)) b|=buttons.special;
      if(f.aiStep%7===0 && level>0) b|=buttons.dash;
      if(f.aiStep%11===0 && level===2) b|=buttons.jump;
    }
    const incoming=m.attacks.some(a=>a.team!==f.team && !a.stop && length(a.x-f.x,a.z-f.z)<[1.15,2.35,3.6][level]);
    if(incoming && (level===2 || f.aiStep%(level===0?4:2)===0)) b|=buttons.guard;
    const strafe=[.30,.60,.82][level]*f.aiMove;
    return {x:x*advance+z*strafe,z:z*advance-x*strafe,b};
  }
  function strike(m,f,hand,variant=0,target) {
    const def=fighters[f.pick], p=config[variant];
    const sx=f.fz*(hand==='left'?.61:-.61), sz=-f.fx*(hand==='left'?.61:-.61);
    const x=f.x+sx, z=f.z+sz, y=f.y+1.47;
    const angle=Math.atan2(target ? target.x-x : f.fx,target ? target.z-z : f.fz);
    const range=def.range+p.range, speed=(25/def.tempo)*p.reach;
    f[hand]=.49*def.tempo*p.recovery+range/speed*.38;
    m.attacks.push({id:++m.seq,owner:f.id,team:f.team,hand,x,z,y,ox:x,oz:z,oy:y, dx:Math.sin(angle),dz:Math.cos(angle),
      dy:target?clamp((target.y+1.38-y)/Math.max(1,length(target.x-x,target.z-z)),-.5,.43):0,
      speed,range,travel:0, damage:def.power*p.damage, variant, stop:false, returning:0});
    event(m,'swing',f);
  }
  function act(m,f,input,target,dt) {
    const def=fighters[f.pick], press=input.b & ~f.prev;
    f.prev=input.b;
    for(const timer of ['left','right','dash','dashCd','stun','ward','counter','burst']) f[timer]=Math.max(0,f[timer]-dt);
    f.charge=Math.min(100,f.charge+dt*(m.mode==='match'?3:19));
    if (!f.burst && f.burstN>0) {
      strike(m,f,f.burstN===2?'right':'left',1,target);
      f.burstN--; f.burst=.14;
    }
    const speed=length(input.x,input.z);
    const x=input.x/Math.max(1,speed), z=input.z/Math.max(1,speed);
    f.guard=!!(input.b & buttons.guard);
    if(f.guard) f.dash=0;
    if(target && !f.dash) {
      const d=distance(f,target)||1;
      f.fx=(target.x-f.x)/d; f.fz=(target.z-f.z)/d;
    }
    if(!f.stun && !f.guard) {
      if(press & buttons.dash && !f.dashCd) {
        f.dash=.19; f.dashCd=def.shape===5?.62:.92;
        f.dx=speed>.15?x:f.fx; f.dz=speed>.15?z:f.fz; event(m,'dash',f);
      }
      if(press & buttons.jump && f.y===0) {f.vy=7.8; event(m,'jump',f);}
      if(input.b & buttons.left && !f.left) strike(m,f,'left',0,target);
      if(input.b & buttons.right && !f.right) strike(m,f,'right',0,target);
      if(press & buttons.special && f.charge>=100) {
        f.charge=0; event(m,'special',f);
        switch(def.shape) {
          case 0: strike(m,f,'left',1,target); strike(m,f,'right',1,target); break;
          case 1: strike(m,f,'left',1,target); f.burst=.14; f.burstN=2; break;
          case 2: strike(m,f,'right',2,target); break;
          case 3: f.ward=2.5; f.hp=Math.min(f.max,f.hp+12); break;
          case 4: strike(m,f,'left',3,target); break;
          case 5:
            f.counter=1.6; f.dash=.21; f.dx=speed>.15?x:-f.fx; f.dz=speed>.15?z:-f.fz;
            break;
        }
      }
    }
    const move=def.speed*(f.stun?.23:f.guard?.42:1);
    position(m,f,(f.dash?f.dx*15:x*move)*dt,(f.dash?f.dz*15:z*move)*dt);
    if(f.y>0 || f.vy>0) {
      f.y=Math.max(0,f.y+f.vy*dt);
      f.vy=f.y>0?f.vy-22*dt:0;
    }
  }
  function hit(m,a,v,owner) {
    if(v.counter>0) {
      v.counter=0;
      strike(m,v,'right',2,owner);
      event(m,'block',v,owner);
      return;
    }
    const factor=v.guard?0:v.ward?.10:1;
    v.hp=Math.max(0,v.hp-a.damage*factor);
    if(v.hp===0 && m.mode!=='match') v.hp=v.max;
    v.stun=factor>.5?.17:0;
    if(factor>.5) position(m,v,a.dx*.36,a.dz*.36);
    v.charge=Math.min(100,v.charge+(factor>.5?8:11));
    owner.charge=Math.min(100,owner.charge+6);
    event(m,factor>.5?'hit':'block',v,owner);
    if(!v.hp) event(m,'ko',v,owner);
  }
  function segmentDistance(x,z,a,b) {
    const dx=b.x-a.x,dz=b.z-a.z;
    const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1),0,1);
    return {d:length(x-a.x-t*dx,z-a.z-t*dz),t};
  }
  function updateAttacks(m,dt) {
    for(const a of m.attacks.slice()) {
      const f=m.fighters.find(p=>p.id===a.owner);
      if(a.stop) {
        const dx=f.x-a.x,dy=f.y+1.42-a.y,dz=f.z-a.z,d=length(dx,dy,dz), move=dt*35;
        if(d<=move) {a.returning=1; continue;}
        a.x+=dx*move/d; a.y+=dy*move/d; a.z+=dz*move/d;
        continue;
      }
      const move=Math.min(a.range-a.travel,a.speed*dt);
      const next={x:a.x+a.dx*move,z:a.z+a.dz*move};
      let first=2, victim=null;
      for(const block of arenas[m.arena].blocks) {
        const {d,t}=segmentDistance(block.x,block.z,a,next);
        if(d<block.r+.22 && a.y+a.dy*move*t<block.h+.2) first=Math.min(first,t);
      }
      for(const v of m.fighters) {
        if(v.team===a.team || !v.hp || (v.dash>.07 && !v.counter)) continue;
        const {d,t}=segmentDistance(v.x,v.z,a,next);
        const height=a.y+a.dy*move*t-v.y;
        if(t<first && d<.86 && height>.28 && height<2.49) {first=t; victim=v;}
      }
      const actual=move*Math.min(1,first);
      a.x+=a.dx*actual; a.z+=a.dz*actual; a.y+=a.dy*actual; a.travel+=actual;
      a.stop=first<=1 || a.travel>=a.range;
      if(victim) hit(m,a,victim,f);
    }
    m.attacks=m.attacks.filter(a=>!a.returning);
  }
  function remaining(m,team) {
    const members=m.fighters.filter(f=>f.team===team);
    return members.reduce((sum,f)=>sum+f.hp,0)/members.reduce((sum,f)=>sum+f.max,0);
  }
  function step(m,inputs,dt) {
    m.tick++;
    if(m.phase==='result') return;
    if(m.phase!=='fight') {
      m.delay-=dt;
      if(m.delay<=0) {
        if(m.phase==='intro') m.phase='fight';
        else if(m.wins.includes(2) || m.round>=3) {
          m.phase='result'; m.winner=m.wins[0]===m.wins[1]?-1:m.wins[0]>m.wins[1]?0:1;
        } else resetRound(m);
      }
      return;
    }
    m.events=m.events.slice(-12);
    for(const f of m.fighters) {
      if(!f.hp) continue;
      const target=chooseTarget(m,f,false);
      const input=f.kind==='human' ? (inputs[f.id]||neutral) : ai(m,f,target,dt);
      const next=input.b & buttons.target && !(f.prev & buttons.target) ? chooseTarget(m,f,true) : target;
      act(m,f,input,next,dt);
    }
    updateAttacks(m,dt);
    if(m.mode!=='match') return;
    m.time=Math.max(0,m.time-dt);
    const a=remaining(m,0), b=remaining(m,1);
    if(m.time===0 || a===0 || b===0) {
      m.roundWinner=Math.abs(a-b)<1e-7?-1:a>b?0:1;
      if(m.roundWinner>=0) m.wins[m.roundWinner]++;
      m.phase='roundEnd'; m.delay=2.3;
    }
  }
  function snapshot(m) {
    const {arena,mode,time,phase,delay,round,roundWinner,winner,wins,tick,seq,events}=m;
    const avatars=m.fighters.map(({id,team,pick,kind,name,x,y,z,fx,fz,hp,max,guard,dash,dashCd,ward,counter,charge,target,left,right})=>
      ({id,team,pick,kind,name,x,y,z,fx,fz,hp,max,guard,dash,dashCd,ward,counter,charge,target,left,right}));
    const attacks=m.attacks.map(({id,owner,hand,x,y,z,variant})=>({id,owner,hand,x,y,z,variant}));
    return {arena,mode,time,phase,delay,round,roundWinner,winner,wins,tick,seq,events,avatars,attacks};
  }
  const api={fighters,arenas,buttons,neutral,clamp,makeMatch,step,snapshot,remaining};
  if(typeof module!=='undefined') module.exports=api;
  else global.Coil=api;
})(globalThis);
