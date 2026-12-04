(function(global) {
  'use strict';
  const C=global.Coil, B=C.buttons;
  const attackKeys={KeyJ:'left',KeyK:'right',KeyL:'guard',ShiftLeft:'dash',ShiftRight:'dash',Space:'jump',KeyI:'special',Tab:'target'};
  const moveKeys={KeyW:[0,-1],ArrowUp:[0,-1],KeyS:[0,1],ArrowDown:[0,1],KeyA:[-1,0],ArrowLeft:[-1,0],KeyD:[1,0],ArrowRight:[1,0]};
  function create(root,settings,active,axes,unlock,back) {
    const zone=root.querySelector('#joystick-zone'), base=zone.querySelector('#joystick'), knob=base.querySelector('#stick');
    const buttons=[...root.querySelectorAll('[data-move]')];
    const keys=new Set(), pointers=new Map();
    let stick=null, x=0,z=0, pending=0, heading=null;

    function resetStick() {
      stick=null; x=0;z=0;heading=null;
      knob.style.transform='';
      base.style.removeProperty('--touch-x');
      base.style.removeProperty('--touch-y');
      base.classList.remove('engaged','floating');
    }
    function reset() {
      const held=stick?.id;
      resetStick();
      if(held!==undefined && zone.hasPointerCapture(held)) zone.releasePointerCapture(held);
      const captured=[...pointers];
      pointers.clear(); keys.clear(); pending=0;
      for(const [id,button] of captured) if(button.hasPointerCapture(id)) button.releasePointerCapture(id);
      for(const button of buttons) button.classList.remove('down');
    }
    function steer(event) {
      const dx=(event.clientX-stick.cx)/stick.radius, dz=(event.clientY-stick.cy)/stick.radius;
      const distance=Math.hypot(dx,dz), limit=Math.max(1,distance);
      knob.style.transform='translate('+dx/limit*stick.radius+'px,'+dz/limit*stick.radius+'px)';
      // Keep world direction steady while lock-on turns the camera under a held thumb.
      if(distance<=.12) {x=0;z=0;heading=null;return;}
      if(!heading) heading=axes().slice();
      const strength=Math.pow(C.clamp((distance-.12)/.88,0,1),1.12);
      const [fx,fz]=heading;
      x=(-fz*dx-fx*dz)/distance*strength;
      z=(fx*dx-fz*dz)/distance*strength;
    }
    zone.addEventListener('pointerdown',event=>{
      if(stick || !active() || event.button!==0) return;
      const floating=settings.stick==='floating';
      if(!floating && !base.contains(event.target)) return;
      const rect=base.getBoundingClientRect(), bounds=zone.getBoundingClientRect();
      const cx=floating?event.clientX:rect.left+rect.width/2, cy=floating?event.clientY:rect.top+rect.height/2;
      if(floating) {
        const pad=rect.width*.50;
        base.style.setProperty('--touch-x',C.clamp(cx-bounds.left,pad,bounds.width-pad)+'px');
        base.style.setProperty('--touch-y',C.clamp(cy-bounds.top,pad,bounds.height-pad)+'px');
      }
      stick={id:event.pointerId,cx,cy,radius:rect.width*.32};
      base.classList.toggle('floating',floating);
      base.classList.add('engaged');
      zone.setPointerCapture(event.pointerId);
      steer(event);unlock();event.preventDefault();
    });
    zone.addEventListener('pointermove',event=>{if(stick?.id===event.pointerId) steer(event);});
    function releaseStick(event) {if(stick?.id===event.pointerId) resetStick();}
    function press(bit) {if(bit!==B.guard) pending|=bit;}
    for(const event of ['pointerup','pointercancel','lostpointercapture']) zone.addEventListener(event,releaseStick);
    for(const button of buttons) {
      button.addEventListener('pointerdown',event=>{
        if(!active() || event.button!==0) return;
        button.setPointerCapture(event.pointerId);
        pointers.set(event.pointerId,button);
        press(B[button.dataset.move]);button.classList.add('down');unlock();event.preventDefault();
      });
      function release(event) {
        if(pointers.get(event.pointerId)!==button) return;
        pointers.delete(event.pointerId);
        if(![...pointers.values()].includes(button)) button.classList.remove('down');
      }
      for(const event of ['pointerup','pointercancel','lostpointercapture']) button.addEventListener(event,release);
      button.addEventListener('click',event=>{
        if(event.detail===0 && active()) {press(B[button.dataset.move]);unlock();}
      });
    }
    global.addEventListener('keydown',event=>{
      if(event.code==='Escape' && !event.repeat) {back();return;}
      if(!active() || !(moveKeys[event.code] || attackKeys[event.code])) return;
      event.preventDefault();unlock();keys.add(event.code);
      if(!event.repeat && attackKeys[event.code]) press(B[attackKeys[event.code]]);
    });
    global.addEventListener('keyup',event=>keys.delete(event.code));
    global.addEventListener('blur',reset);
    document.addEventListener('visibilitychange',()=>{if(document.hidden) reset();});
    function input() {
      if(!active()) return C.neutral;
      let screenX=0,screenZ=0,b=pending;
      for(const button of pointers.values()) b|=B[button.dataset.move];
      for(const key of keys) {
        if(moveKeys[key]) {screenX+=moveKeys[key][0];screenZ+=moveKeys[key][1];}
        if(attackKeys[key]) b|=B[attackKeys[key]];
      }
      const [fx,fz]=axes();
      const worldX=x-fz*screenX-fx*screenZ, worldZ=z+fx*screenX-fz*screenZ;
      const strength=Math.max(1,Math.hypot(worldX,worldZ));
      return {x:worldX/strength,z:worldZ/strength,b};
    }
    return {reset,input,consume:()=>{pending=0;}};
  }
  global.TouchControls={create};
})(window);
