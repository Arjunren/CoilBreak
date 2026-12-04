(function() {
  'use strict';
  const C=window.Coil, R=window.Room, B=C.buttons;
  const $=id=>document.getElementById(id), menu=$('menu'), play=$('play'), versus=$('versus'), native=window.CoilNative;
  const roster=C.fighters, arenas=C.arenas, teamColors=View.colors.team, teamNames=['Mint','Ember'];
  const roomRules=3;
  const prefs={volume:.65,vibration:true,effects:!window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    stick:'fixed',layout:'right',controlSize:'standard'};
  try {Object.assign(prefs,JSON.parse(localStorage.getItem('coil-settings')||'{}'));} catch(error) {}
  const setup={pick:0,arena:0,difficulty:1,format:'1v1',boost:2.25,solo:false,dummy:'still'};
  let view, graphicsError='', audio, noticeTimer, route='home', mode='', role='', room, publicRoom, local=0, address='',
    found=new Map(), scanText='', match, state, priorTime=0, accumulate=0, netClock=0, lastEvent=0, screenMatch=0,
    remote={}, lastRemote={}, remotePressed={}, modal='', training, progress=0,
    tags='', marks=[], hud=[], showResult=false, rematchNote='', lastPhase='', fightBanner=0;
  let lineupKey='', portraitCanvas, portraitView, portraitError=false, previewAngle=null, drag=null, portraitTime=0;
  try {view=View.create($('scene'));} catch(error) {graphicsError=error.message;}
  $('scene').addEventListener('webglcontextlost',event=>{
    event.preventDefault(); view=null; announce('The 3D view was interrupted. Waiting for graphics.');
  });
  $('scene').addEventListener('webglcontextrestored',()=>{
    try {view=View.create($('scene')); $('notice').hidden=true;} catch(error) {announce(error.message);}
  });

  function announce(text) {
    clearTimeout(noticeTimer);
    $('notice').textContent=text; $('notice').hidden=!text;
    if(text) noticeTimer=setTimeout(()=>$('notice').hidden=true,5200);
  }
  function soundUnlock() {
    if(!audio && window.AudioContext) audio=new AudioContext();
    if(audio?.state==='suspended') audio.resume().catch(()=>{});
  }
  function sound(type) {
    if(!audio || prefs.volume<=0) return;
    const notes={swing:[240,105,.07,'triangle',.20],hit:[116,45,.16,'sawtooth',.28],block:[710,340,.13,'triangle',.23],
      dash:[400,122,.11,'triangle',.15],jump:[220,560,.12,'sine',.20],special:[195,880,.36,'sine',.46],ko:[140,42,.6,'square',.20]};
    const entry=notes[type]; if(!entry) return;
    const [start,end,time,wave,loud]=entry, now=audio.currentTime, osc=audio.createOscillator(), gain=audio.createGain();
    osc.type=wave; osc.frequency.setValueAtTime(start,now); osc.frequency.exponentialRampToValueAtTime(end,now+time);
    gain.gain.setValueAtTime(Math.max(.002,loud*prefs.volume),now);
    gain.gain.exponentialRampToValueAtTime(.001,now+time);
    osc.connect(gain); gain.connect(audio.destination); osc.start(); osc.stop(now+time+.02);
  }
  const button=(label,action,main=false,disabled=false)=>
    '<button class="action'+(main?' main':'')+'" data-action="'+action+'"'+(disabled?' disabled':'')+'>'+label+'</button>';
  const panel=(title,body,back='home',narrow=false)=>
    '<section class="panel'+(narrow?' narrow':'')+'"><header><h1>'+title+'</h1>'+
    (back?'<button class="back" data-action="'+back+'">← Back</button>':'')+'</header>'+body+'</section>';
  const opts=(id,label,values,current)=>
    '<label>'+label+'<select id="'+id+'">'+values.map(([value,name])=>
      '<option value="'+value+'"'+(String(current)===String(value)?' selected':'')+'>'+name+'</option>').join('')+'</select></label>';
  const checked=(id,label,on)=>'<label class="check"><input id="'+id+'" type="checkbox"'+(on?' checked':'')+'>'+label+'</label>';
  const difficulty=[[0,'Easy'],[1,'Normal'],[2,'Hard']], formats=Object.keys(R.formats).map(f=>[f,f]);
  const arenaOpts=arenas.map((a,i)=>[i,a.name]), boosts=[[1,'1.0×'],[1.5,'1.5×'],[2,'2.0×'],[2.25,'2.25×'],[2.5,'2.5×'],[3,'3.0×']];
  const portrait=(pick,team,label)=>'<canvas class="fighter-portrait" width="240" height="280" data-pick="'+pick+
    '" data-team="'+team+'" aria-label="'+label+'"></canvas>';
  function picker(index,team=0) {
    const f=roster[index]||roster[0];
    return '<div class="fighter-preview" style="--fighter:'+f.color+'"><div class="preview-frame">'+portrait(index,team,f.name+' 3D preview')+
      '<small>Drag to rotate</small></div><div class="fighter-profile"><h2>'+f.name+'</h2><p>'+f.role+'</p>'+
      '<div class="stats"><b>'+f.special+'</b><br>'+f.detail+'<br>HP '+f.hp+' · Speed '+f.speed+'<br>Power '+f.power+' · Reach '+f.range+
      '</div></div></div><div class="roster">'+roster.map((p,i)=>'<button class="pick" style="--fighter:'+p.color+'" data-action="pick:'+i+
      '" aria-pressed="'+(i===index)+'"><strong>'+p.name+'</strong><small>'+p.role+'</small></button>').join('')+
      '</div>';
  }
  function show(name) {
    route=name; modal=''; menu.hidden=false;
    versus.hidden=true; lineupKey=''; drag=null;
    menu.className=name==='home'?'home':'';
    if(name==='home') {
      menu.innerHTML='<div class="home-body"><h1 class="wordmark">Coil<span>break</span></h1>'+
        '<p class="strap">Extendable fists. Close calls.</p><div class="stack">'+
        button('Single player <span>VS BOT</span>','single',true,!view)+
        button('Local multiplayer <span>WI-FI</span>','lan',false,!view)+'</div><div class="home-extras">'+
        button('Training','training',false,!view)+button('Tutorial','tutorial',false,!view)+button('Settings','settings')+'</div></div>';
      if(graphicsError&&!view) announce(graphicsError);
    }
    if(name==='single'||name==='training') {
      const solo=name==='single';
      menu.innerHTML=panel(solo?'Single player':'Training',
        '<div class="split"><div>'+picker(setup.pick)+'</div><div class="stack">'+
        opts('setupArena','Arena',arenaOpts,setup.arena)+'<p class="copy">'+arenas[setup.arena].description+'</p>'+
        (solo?'<div class="row">'+opts('setupDifficulty','Difficulty',difficulty,setup.difficulty)+
          opts('setupFormat','Format',formats,setup.format)+'</div>'+
          (setup.format==='3v1'?'<div class="row">'+opts('setupSolo','Solo fighter',[[0,'Bot'],[1,'You']],Number(setup.solo))+
          opts('setupBoost','Solo starting health',boosts,setup.boost)+'</div>':''):
          opts('setupDummy','Dummy',[['still','Stationary'],['dummy','Moving']],setup.dummy))+
        '</div></div><div class="footer">'+button(solo?'Fight':'Enter arena',solo?'startSingle':'startTraining',true)+'</div>');
    }
    if(name==='lan') menu.innerHTML=panel('Local multiplayer',
      '<p class="copy">Connect to the same Wi-Fi network. The host chooses teams and can add bots.</p><div class="row">'+
      button('Create room','create',true)+button('Join room','browse')+'</div>','home',true);
    if(name==='find') renderFind();
    if(name==='lobby') renderLobby();
    if(name==='settings') renderSettings();
  }
  function renderFind() {
    const previous=$('manual')?.value||'';
    menu.innerHTML=panel('Join room','<p id="scan" class="copy"></p><div id="room-list" class="rooms"></div><div class="row">'+
      '<label>Host IP address<input id="manual" type="text" inputmode="url" placeholder="192.168.1.42" maxlength="64"></label>'+
      button('Join by IP','manual',true)+button('Rescan','scan')+'</div>','lan',true);
    $('manual').value=previous;
    $('manual').addEventListener('keydown',e=>{if(e.key==='Enter') join(e.currentTarget.value);});
    updateFind();
  }
  function updateFind() {
    if(route!=='find'||!$('scan')) return;
    $('scan').textContent=scanText;
    const list=$('room-list'); list.replaceChildren();
    for(const [ip,title] of found) {
      const b=document.createElement('button'), label=document.createElement('span'), sub=document.createElement('small');
      b.className='action room'; b.dataset.action='join:'+ip; label.textContent=title; sub.textContent=ip;
      b.append(label, sub); list.append(b);
    }
  }
  function renderSettings() {
    menu.innerHTML=panel('Settings','<div class="stack"><label>Sound volume <span id="volume-label">'+Math.round(prefs.volume*100)+
      '%</span><input id="volume" type="range" min="0" max="100" value="'+Math.round(prefs.volume*100)+'"></label>'+
      '<div class="row">'+opts('layout','Action buttons',[['right','Right side'],['left','Left side']],prefs.layout)+
      opts('stick','Movement stick',[['fixed','Fixed'],['floating','Floating']],prefs.stick)+
      opts('controlSize','Control size',[['compact','Compact'],['standard','Standard'],['large','Large']],prefs.controlSize)+'</div>'+
      '<div class="row">'+checked('vibration','Vibration on local hits',prefs.vibration)+checked('effects','Impact effects and camera shake',prefs.effects)+'</div></div>','home',true);
  }
  const viewedRoom=()=>role==='host'?R.visible(room):publicRoom;
  function renderLobby() {
    const host=role==='host', r=viewedRoom();
    if(!r) {
      menu.innerHTML=panel(host?'Creating room':'Joining room','<p class="copy">Connecting over Wi-Fi…</p>','leave',true);
      return;
    }
    const me=r.slots[local], options=host?
      '<div class="row lobby-options">'+opts('lobbyFormat','Format',formats,r.format)+opts('lobbyArena','Arena',arenaOpts,r.arena)+
      opts('lobbyDifficulty','Bot level',difficulty,r.difficulty)+(r.format==='3v1'?opts('lobbyBoost','Solo health',boosts,r.boost):'')+
      '</div>'+checked('lobbyBots','Fill empty slots with bots',r.bots):'<p class="copy">'+r.format+' · '+arenas[r.arena].name+
      (r.format==='3v1'?' · Solo health '+r.boost+'×':'')+'</p>';
    const rows=r.slots.map((p,i)=>{
      const t=R.team(r,i), control=host? (r.format==='3v1'?
        (i===r.solo?'<span>Solo</span>':button('Make solo','team:'+i,false,!p)):
        button('Swap team','team:'+i,false,!p||p.kind!=='human')):'';
      return '<div class="slot" style="--team:'+teamColors[t]+'"><strong>'+teamNames[t]+' · '+(i+1)+'</strong><span>'+
        (p?(p.name+(i===local?' (you)':'')):'Open')+'</span><span>'+(p?roster[p.pick].name:'')+'</span><span>'+
        (p?(p.ready||p.kind==='bot'?'<span class="ready">Ready</span>':'<span class="waiting">Waiting</span>'):'')+
        '</span>'+control+'</div>';
    }).join('');
    menu.innerHTML=panel('Room lobby',options+'<div class="split"><div class="slots">'+rows+'</div><div>'+
      picker(me?.pick||0,me?.team||0)+'</div></div><div class="footer"><p class="copy">'+(host?
      'Host IP <span id="host-ip" class="ip"></span>':'Waiting for host to start')+'</p><div class="row">'+
      (me?button(me.ready?'Unready':'Ready','ready',!host):'')+(host?button('Start match','startRoom',true,!R.ready(room)):'')+
      '</div></div>','leave');
    if(host) $('host-ip').textContent=address||'IP unavailable';
    menu.querySelector('.panel').classList.add('lobby-panel');
  }
  function away(reason='') {
    if(role) native?.close();
    mode=''; role=''; room=null; publicRoom=null; match=null; state=null; address=''; remote={}; lastRemote={}; remotePressed={};
    play.hidden=true; local=0; resetControls(); view?.reset(); show('home'); announce(reason);
  }
  function scan() {
    if(!native) {announce('Local Wi-Fi is available in the Android app.'); return;}
    role='scan'; found=new Map(); scanText='Looking for rooms on this Wi-Fi network…'; show('find'); native.discover();
  }
  function join(ip) {
    ip=ip.trim();
    if(!/^[0-9a-fA-F:.%]{3,64}$/.test(ip)) {announce('Enter the host’s numeric IP address.');return;}
    role='guest';publicRoom=null;show('lobby');native.join(ip);
  }
  function send(peer,message) {native?.send(peer,JSON.stringify(message));}
  function syncLobby() {
    const r=R.visible(room);
    room.slots.forEach((p,i)=>{if(p&&p.peer!=='local') send(p.peer,{type:'lobby',room:r,local:i,rules:roomRules});});
    if(route==='lobby') {local=room.slots.findIndex(p=>p?.peer==='local'); renderLobby();}
  }
  function activate(initial,mine) {
    play.hidden=false; menu.hidden=true; menu.className=''; route='play'; modal=''; local=mine;
    view?.reset(); applyControls();
    state=initial; tags=''; lastEvent=0; showResult=false; netClock=0; accumulate=0; rematchNote='';lastPhase='';fightBanner=0;lineupKey='';
    syncVersus(initial);
    resetControls();
  }
  function begin(options) {
    mode=options.mode||'match'; match=C.makeMatch(options); screenMatch++;
    const initial=C.snapshot(match);
    activate(initial,local);
    if(role==='host') room.slots.forEach((p,i)=>{
      if(p&&p.peer!=='local') send(p.peer,{type:'start',state:initial,local:i,match:screenMatch});
    });
  }
  function startOffline(kind) {
    local=0; progress=0; training=null;
    const s={id:0,team:0,pick:setup.pick,kind:'human',name:'Player 1'};
    const options={mode:kind,arena:kind==='tutorial'?0:setup.arena,difficulty:setup.difficulty,soloBoost:setup.boost,slots:[s]};
    if(kind==='match') {
      let shape=setup.pick+1;
      for(let i=1;i<R.formats[setup.format];i++) {
        const team=setup.format==='2v2'?(i<2?0:1):setup.format==='3v1'?(setup.solo||i===1?1:0):1;
        options.slots.push({id:i,team,pick:shape++%roster.length,kind:'bot',name:'Bot '+(i+1)});
      }
    } else {
      options.slots.push({id:1,team:1,pick:3,kind:kind==='tutorial'?'still':setup.dummy,name:'Dummy'});
      training=options;
    }
    begin(options);
    if(kind==='tutorial') {match.fighters[0].z=2.8; match.fighters[1].z=-2.5;}
  }
  function startRoom(rematch) {
    if(!R.ready(room) && !rematch) {announce('Fill every slot and wait for guests to ready up.');return;}
    local=room.slots.findIndex(p=>p?.peer==='local');
    remote={}; lastRemote={}; remotePressed={};
    begin({arena:room.arena,difficulty:room.difficulty,soloBoost:room.boost,slots:R.matchSlots(room)});
  }
  window.coilNetwork=(event,id,data)=>{
    if(event==='host' && role==='host') {address=data; syncLobby(); return;}
    if(event==='room' && role==='scan') {found.set(id,data); updateFind(); return;}
    if(event==='scanDone' && role==='scan') {
      scanText=data||(found.size?'Choose a nearby room.':'No rooms found. Try the host’s IP address.');
      updateFind(); return;
    }
    if(event==='error' && role) {away(data);return;}
    if(role==='host') {
      if(event==='connected') {
        if(route!=='lobby'||!R.addPeer(room,id)) send(id,{type:'reject',reason:'This room is full or already in a match.'});
        else syncLobby();
        return;
      }
      if(event==='disconnected') {
        const index=room.slots.findIndex(p=>p?.peer===id);
        if(index<0) return;
        if(match) {
          const f=match.fighters.find(p=>p.id===index), s=match.slots.find(p=>p.id===index);
          f.kind='bot'; s.kind='bot';
          room.slots[index]={...room.slots[index],peer:null,kind:'bot',ready:true,name:'Bot '+(index+1)};
          delete remote[index]; delete lastRemote[index]; delete remotePressed[index];
          announce('Player '+(index+1)+' left. A bot took their place.');
        } else {
          room.slots[index]=null; R.resetReady(room); syncLobby();
        }
        return;
      }
      if(event==='message') {
        const i=room.slots.findIndex(p=>p?.peer===id);
        if(i<0) return;
        let e; try {e=JSON.parse(data);} catch(error) {return;}
        if(!e||typeof e!=='object') return;
        if(e.type==='input'&&match&&e.match===screenMatch) {
          const input=R.sanitize(e.input);
          remotePressed[i]=(remotePressed[i]||0)|(input.b & ~(remote[i]?.b||0) & ~B.guard);
          remote[i]=input;lastRemote[i]=performance.now();
        }
        if(e.type==='pick'&&route==='lobby'&&Number.isInteger(e.pick)&&roster[e.pick]) {
          room.slots[i].pick=e.pick; room.slots[i].ready=false; syncLobby();
        }
        if(e.type==='ready'&&route==='lobby') {
          if(e.rules!==roomRules) {
            send(id,{type:'reject',reason:'This room needs the same Coilbreak version on every device.'});
            return;
          }
          room.slots[i].ready=e.ready===true; syncLobby();
        }
        if(e.type==='rematch'&&match?.phase==='result') {rematchNote=room.slots[i].name+' requested a rematch.'; drawResult();}
      }
    } else if(role==='guest') {
      if(event==='disconnected') {away('The host left or the connection was lost.');return;}
      if(event!=='message') return;
      let e; try {e=JSON.parse(data);} catch(error) {return;}
      if(!e||typeof e!=='object') return;
      if(e.type==='reject') {away(e.reason);return;}
      if(e.type==='lobby') {
        if(e.rules!==roomRules) {away('This room needs the same Coilbreak version on every device.');return;}
        publicRoom=e.room;local=e.local;mode='';state=null;play.hidden=true;show('lobby');
      }
      if(e.type==='start') {mode='match';screenMatch=e.match;activate(e.state,e.local);}
      if(e.type==='state'&&e.match===screenMatch&&mode==='match'&&e.state?.avatars) state=e.state;
    }
  };

  function drawPause() {
    resetControls(); modal='pause';menu.hidden=false;menu.className='match-overlay';
    menu.innerHTML=panel(role?'Match menu':mode==='match'?'Paused':mode==='tutorial'?'Tutorial':'Training',
      '<div class="row">'+button('Resume','resume',true)+
      (mode==='training'?button('Reset dummy','resetTraining'):'')+button('Main menu','leave')+'</div>','',true);
  }
  function drawResult() {
    const won=state.avatars.find(p=>p.id===local)?.team===state.winner;
    const title=state.winner<0?'Draw':won?'Victory':'Defeat';
    modal='result'; menu.hidden=false; menu.className='match-overlay';
    menu.innerHTML=panel(title,'<p class="big-score">'+state.wins[0]+' – '+state.wins[1]+'</p><p class="copy">'+
      (state.winner<0?'Both teams finished level.':teamNames[state.winner]+' wins the match.')+
      '</p><p id="rematch-note" class="copy"></p><div class="row">'+
      button(role==='guest'?'Request rematch':'Rematch','rematch',true)+
      (role==='host'?button('Room lobby','backLobby'):'')+button('Main menu','leave')+'</div>','',true);
    $('rematch-note').textContent=rematchNote;
  }
  function action(name) {
    soundUnlock();
    const colon=name.indexOf(':'), key=colon<0?name:name.slice(0,colon), value=name.slice(colon+1);
    if(['home','single','lan','training','settings'].includes(key)) {
      if(role==='scan') {native?.close(); role='';}
      show(key);return;
    }
    switch(key) {
      case 'create':
        if(!native) {announce('Local Wi-Fi is available in the Android app.'); break;}
        role='host'; room=R.makeRoom(); show('lobby'); native.host(); break;
      case 'scan': case 'browse': scan(); break;
      case 'join': join(value); break;
      case 'manual': join($('manual').value); break;
      case 'leave': away(); break;
      case 'pick':
        previewAngle=null;
        if(route!=='lobby') {setup.pick=Number(value);show(route);break;}
        if(role==='host') {room.slots[local].pick=Number(value);room.slots[local].ready=false;syncLobby();}
        else send('host',{type:'pick',pick:Number(value)});
        break;
      case 'team': R.moveTeam(room,Number(value));syncLobby();break;
      case 'ready':
        if(role==='host') {room.slots[local].ready=!room.slots[local].ready;syncLobby();}
        else if(publicRoom.slots[local]) send('host',{type:'ready',ready:!publicRoom.slots[local].ready,rules:roomRules});
        break;
      case 'startSingle': startOffline('match');break;
      case 'startTraining': startOffline('training');break;
      case 'startRoom': startRoom(false);break;
      case 'tutorial': startOffline('tutorial');break;
      case 'resume': modal='';menu.hidden=true;break;
      case 'resetTraining': begin(training);break;
      case 'rematch':
        if(role==='host') startRoom(true);
        else if(role==='guest') {send('host',{type:'rematch'});rematchNote='Rematch requested. Waiting for the host.';drawResult();}
        else startOffline('match');
        break;
      case 'backLobby':
        state=null; match=null; mode='';play.hidden=true; R.resetReady(room);show('lobby');syncLobby();break;
    }
  }
  menu.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(b)action(b.dataset.action);});
  menu.addEventListener('change',e=>{
    const {id,value,checked:check}=e.target;
    if(id.startsWith('setup')) {
      const field=id.slice(5).toLowerCase();
      setup[field]=field==='solo'?value==='1':['format','dummy'].includes(field)?value:Number(value);
      show(route);
    } else if(id.startsWith('lobby')&&role==='host') {
      const field=id.slice(5).toLowerCase();
      if(field==='format') {
        if(!R.changeFormat(room,value)) announce('There are too many players for that format.');
      } else {
        room[field]=field==='bots'?check:Number(value);R.resetReady(room);
      }
      syncLobby();
    } else if(id==='vibration'||id==='effects') {prefs[id]=check;save();}
    else if(['layout','stick','controlSize'].includes(id)) {prefs[id]=value; applyControls(); save();}
  });
  function save() {try {localStorage.setItem('coil-settings',JSON.stringify(prefs));} catch(error) {}}
  menu.addEventListener('input',e=>{
    if(e.target.id!=='volume') return;
    prefs.volume=Number(e.target.value)/100; $('volume-label').textContent=e.target.value+'%';save();
  });
  $('pause').addEventListener('click',drawPause);
  window.coilBack=()=>{
    if(modal==='pause') action('resume');
    else if(modal==='result') away();
    else if(route==='play') drawPause();
    else if(route==='lobby'||route==='find') away();
    else if(route!=='home') show('home');
  };
  window.coilBackground=()=>{
    resetControls();
    if(role) away(role==='guest'?'Wi-Fi room closed when the app went to the background.':'Local room closed.');
    else if(route==='play'&&!modal) drawPause();
  };

  menu.addEventListener('pointerdown',e=>{
    const target=e.target.closest('.preview-frame');
    if(!target||drag||e.button!==0) return;
    drag={id:e.pointerId,x:e.clientX};
    previewAngle??=Math.sin(performance.now()/820)*.52+.24;
    target.setPointerCapture(e.pointerId);
  });
  menu.addEventListener('pointermove',e=>{
    if(e.pointerId!==drag?.id) return;
    previewAngle+=(e.clientX-drag.x)*.024;
    drag.x=e.clientX;
    portraitTime=0;
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture']) menu.addEventListener(event,e=>{
    if(e.pointerId===drag?.id) drag=null;
  });
  function lineupActive(s) {
    return s?.mode==='match'&&s.phase==='intro'&&s.round===1&&!modal;
  }
  function syncVersus(s) {
    const visible=lineupActive(s);
    versus.hidden=!visible;
    play.classList.toggle('lineup',visible);
    if(!visible) {lineupKey='';return;}
    const groups=[0,1].map(team=>s.avatars.filter(f=>f.team===team));
    const key=s.avatars.map(f=>[f.id,f.kind,f.team,f.pick].join(':')).join('|')+'@'+local;
    if(key!==lineupKey) {
      lineupKey=key;
      const format=groups.map(group=>group.length).sort((a,b)=>b-a).join('v');
      const cards=groups.map((group,team)=>'<div class="lineup-team" style="--team:'+teamColors[team]+
        ';--fighters:'+group.length+'" aria-label="'+teamNames[team]+' team"><h2>'+teamNames[team]+'</h2><div class="lineup-cards">'+
        group.map(f=>{
          const def=roster[f.pick];
          return '<article class="lineup-card" style="--fighter:'+def.color+'">'+portrait(f.pick,team,def.name)+
            '<strong>'+def.name+'</strong><small data-fighter="'+f.id+'"></small></article>';
        }).join('')+'</div></div>');
      versus.innerHTML='<div class="lineup-shell"><header><p>'+format+'</p><h1>'+arenas[s.arena].name+
        '</h1></header><div class="lineup-body" style="--mint:'+groups[0].length+'fr;--ember:'+groups[1].length+'fr">'+
        cards[0]+'<div class="lineup-vs" aria-hidden="true">VS</div>'+cards[1]+
        '</div><p id="lineup-countdown" class="lineup-countdown"></p></div>';
      for(const f of s.avatars) {
        const label=versus.querySelector('[data-fighter="'+f.id+'"]');
        label.textContent=f.id===local?'You':(f.name||(f.kind==='bot'?'Bot ':'Player ')+(f.id+1));
      }
    }
    $('lineup-countdown').textContent='Fight in '+Math.max(1,Math.ceil(s.delay||0));
  }
  function renderPortraits(now) {
    const root=!versus.hidden?versus:!menu.hidden?menu:null;
    const cards=root?.querySelectorAll('.fighter-portrait');
    if(!cards?.length||portraitError||now-portraitTime<46) return;
    if(!portraitView) {
      try {
        portraitCanvas=document.createElement('canvas');
        portraitCanvas.width=240;portraitCanvas.height=280;
        portraitView=View.create(portraitCanvas);
        portraitCanvas.addEventListener('webglcontextlost',event=>{
          event.preventDefault();portraitView=null;
          document.querySelectorAll('.fighter-portrait').forEach(card=>delete card.dataset.drawn);
        });
      } catch(error) {
        portraitError=true;
        announce('3D portraits are unavailable on this device.');
        return;
      }
    }
    portraitTime=now;
    for(const card of cards) {
      if(root===versus&&card.dataset.drawn) continue;
      const pick=Number(card.dataset.pick), team=Number(card.dataset.team);
      const angle=root===versus?(team===0?.30:-.30):(previewAngle??(.24+Math.sin(now/820)*.52));
      portraitView.portrait(pick,team,angle,now/1000);
      card.getContext('2d').drawImage(portraitCanvas,0,0);
      card.dataset.drawn='true';
    }
  }
  const touch=TouchControls.create(play,prefs,()=>route==='play'&&!modal&&state?.phase!=='result'&&!lineupActive(state),
    ()=>view?.axes()||[0,-1],soundUnlock,()=>window.coilBack());
  function resetControls() {touch.reset();}
  function applyControls() {
    play.dataset.layout=prefs.layout;
    play.dataset.stick=prefs.stick;
    play.dataset.controlSize=prefs.controlSize;
  }

  function hudBuild(s) {
    tags=s.avatars.map(f=>f.id+':'+f.team+':'+f.pick+':'+f.kind).join('|');
    $('team0').replaceChildren();$('team1').replaceChildren();$('markers').replaceChildren();
    marks=[];hud=[];
    for(const f of s.avatars) {
      const el=document.createElement('div'), marker=document.createElement('span');
      const label=(f.id===local?'YOU':f.kind==='bot'?'B'+(f.id+1):f.kind==='human'?'P'+(f.id+1):'DUMMY');
      el.className='status'; el.style.setProperty('--team',teamColors[f.team]);
      el.innerHTML='<b>'+label+' · '+roster[f.pick].name+'</b><div class="track"><em></em><i></i></div>';
      marker.className='marker';marker.style.setProperty('--team',teamColors[f.team]);
      marker.innerHTML=label+'<div class="track"><i></i></div>';
      $('team'+f.team).append(el);$('markers').append(marker);hud[f.id]=el;marks[f.id]=marker;
    }
  }
  const gauges={};
  for(const button of play.querySelectorAll('[data-move]')) gauges[button.dataset.move]=button;
  function gauge(move,ratio) {
    const style=gauges[move].style;
    style.setProperty('--meter-opacity',ratio>0?.62:0);
    style.setProperty('--meter-ratio',C.clamp(ratio,0,1).toFixed(2));
  }
  function drawHud(s, now) {
    if(s.avatars.map(f=>f.id+':'+f.team+':'+f.pick+':'+f.kind).join('|')!==tags) hudBuild(s);
    const me=s.avatars.find(f=>f.id===local);
    if(!me) return;
    $('target').hidden=s.avatars.length<=2;
    $('round').textContent=mode==='match'?'ROUND '+s.round:mode==='tutorial'?'TUTORIAL':'TRAINING';
    $('time').textContent=mode==='match'?Math.ceil(s.time):'∞';
    $('score').textContent=mode==='match'?s.wins.join(' : '):'';
    $('clock').classList.toggle('urgent',mode==='match'&&s.phase==='fight'&&s.time<=10);
    const def=roster[me.pick];
    gauge('left',(me.left||0)/(.49*def.tempo+def.range*def.tempo/25*.38));
    gauge('right',(me.right||0)/(.49*def.tempo+def.range*def.tempo/25*.38));
    gauge('dash',(me.dashCd||0)/(def.shape===5?.62:.92));
    gauge('special',me.charge/100);
    gauges.guard.classList.toggle('guarding',me.guard);
    $('meter').textContent=me.charge>=100?'✦':Math.floor(me.charge)+'%';
    $('special').title=roster[me.pick].special;
    $('special').classList.toggle('charged',me.charge>=100);
    if(s.phase==='fight'&&lastPhase==='intro') fightBanner=now+480;
    lastPhase=s.phase;
    const message=s.phase==='intro'?'Round '+s.round:s.phase==='roundEnd'?(s.roundWinner<0?'Round drawn':teamNames[s.roundWinner]+' takes the round'):
      s.phase==='fight'&&now<fightBanner?'Fight':'';
    $('callout').textContent=message;$('callout').hidden=!message;
    const nextTip=mode==='tutorial'?[
      'Move the joystick and take a few steps toward the dummy.',
      'Press L Punch or R Punch to land a hit.',
      'Incoming punches. Hold Guard to block, or use Dash or Jump to evade.',
      'Tutorial complete. Keep practicing or open the match menu.'
    ][progress]:!me.hp&&s.phase==='fight'?'Knocked out · Spectating':mode==='training'?'Training · '+roster[me.pick].special:'';
    $('tip').textContent=nextTip;$('tip').hidden=!nextTip;
    for(const f of s.avatars) {
      const el=marks[f.id], pt=view?.marker(f), factor=f.hp/f.max;
      const health='scaleX('+factor+')';
      hud[f.id].classList.toggle('ko',!f.hp);
      hud[f.id].querySelector('i').style.transform=health;
      hud[f.id].querySelector('em').style.transform=health;
      el.hidden=!pt?.visible||!f.hp;
      if(el.hidden) continue;
      el.style.transform='translate('+pt.x+'px,'+pt.y+'px) translate(-50%,-100%)';
      el.classList.toggle('target',me.target===f.id);
      el.querySelector('i').style.transform='scaleX('+factor+')';
      el.classList.toggle('hit',prefs.effects && el.flash>now);
    }
    for(const e of s.events) {
      if(e.id<=lastEvent) continue;
      lastEvent=e.id;sound(e.type);
      if(e.type==='hit'||e.type==='block'||e.type==='ko') {
        const marker=marks[e.f];
        if(marker&&prefs.effects) marker.flash=now+210;
        if(e.f===local&&prefs.vibration) native?.rumble(e.type==='block'?19:42);
      }
    }
    if(s.phase==='result'&&!showResult) {showResult=true;resetControls();drawResult();}
  }
  function frame(now) {
    const elapsed=Math.min(.1,(now-(priorTime||now))/1000);
    priorTime=now;
    if(mode) {
      const input=touch.input();
      if(match && !(modal==='pause'&&!role)) {
        accumulate+=elapsed;
        const incoming={[local]:input};
        for(const id in remote) if(now-lastRemote[id]<500) incoming[id]={...remote[id],b:remote[id].b|(remotePressed[id]||0)};
        while(accumulate>=1/60) {
          C.step(match,incoming,1/60);accumulate-=1/60;touch.consume();remotePressed={};
          if(mode==='tutorial') {
            const user=match.fighters[0];
            if(progress===0&&Math.hypot(user.x,user.z-2.8)>1.05) progress=1;
            if(progress===1&&match.events.some(e=>e.type==='hit'&&e.other===local)) {progress=2; match.fighters[1].kind='drill';}
            if(progress===2&&(match.events.some(e=>e.type==='block'&&e.f===local)||user.dash||user.y>.1)) {progress=3; match.fighters[1].kind='still';}
          }
        }
        state=C.snapshot(match);
      }
      netClock+=elapsed;
      if(role&&netClock>=.05) {
        netClock=0;
        if(role==='guest'&&state&&state.phase!=='result') {
          send('host',{type:'input',input,match:screenMatch});touch.consume();
        }
        if(role==='host'&&state) send('*',{type:'state',state,match:screenMatch});
      }
    }
    syncVersus(state);
    if(versus.hidden) {
      view?.render(state,local,now/1000,prefs.effects);
      if(state) drawHud(state,now);
    } else lastPhase='intro';
    renderPortraits(now);
    requestAnimationFrame(frame);
  }
  show('home');
  requestAnimationFrame(frame);
})();
