(function(global) {
  'use strict';
  const C=global.Coil;
  const colors={team:['#58f4dc','#ff9576']};
  const armor=[
    {shade:'#a96537',trim:'#fff0b5',fist:1,head:1},
    {shade:'#954360',trim:'#ffd7e7',fist:.88,head:.92},
    {shade:'#843f44',trim:'#ffd59b',fist:1.21,head:1.11},
    {shade:'#287165',trim:'#c5ffe7',fist:1.12,head:1.07},
    {shade:'#684da1',trim:'#f1ddff',fist:.96,head:.93},
    {shade:'#305dc6',trim:'#c6ffff',fist:.90,head:.91}
  ];
  function rgb(hex) {return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);}
  const unit=v=>{const n=Math.hypot(...v)||1;return v.map(x=>x/n);};
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0);
  function matrix(a,b) {
    const c=new Float32Array(16);
    for(let j=0;j<4;j++) for(let i=0;i<4;i++)
      for(let k=0;k<4;k++) c[j*4+i]+=a[k*4+i]*b[j*4+k];
    return c;
  }
  function camera(eye,at,ratio,zoom) {
    const z=unit(eye.map((n,i)=>n-at[i])), x=unit(cross([0,1,0],z)), y=cross(z,x);
    const view=[x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1];
    const f=1/Math.tan(zoom/2);
    return matrix([f/ratio,0,0,0,0,f,0,0,0,0,-1.004,-1,0,0,-.25,0],view);
  }
  function shape(sides,bevel) {
    const vertices=[], rings=bevel?[[-.5,.70],[-.30,1],[.30,1],[.5,.70]]:[[-.5,1],[.5,1]];
    const vertex=(r,i)=>{
      const a=(i+.5)*Math.PI*2/sides;
      const radial=sides===4?Math.SQRT1_2:0.5;
      return [Math.cos(a)*r[1]*radial,r[0],Math.sin(a)*r[1]*radial];
    };
    function triangle(a,b,c) {
      const n=unit(cross(b.map((v,i)=>v-a[i]),c.map((v,i)=>v-a[i])));
      const light=.44+.46*Math.max(0,dot(n,unit([-.52,1,.44])))+.18*Math.max(0,dot(n,unit([.75,.32,-.56])));
      vertices.push(...a,light,...b,light,...c,light);
    }
    for(let i=0;i<sides;i++) {
      const j=i+1;
      for(let k=1;k<rings.length;k++) {
        const a=vertex(rings[k-1],i), b=vertex(rings[k],i), c=vertex(rings[k],j), d=vertex(rings[k-1],j);
        triangle(a,b,c); triangle(a,c,d);
      }
      const lo=rings[0],hi=rings[rings.length-1];
      triangle([0,hi[0],0],vertex(hi,j),vertex(hi,i));
      triangle([0,lo[0],0],vertex(lo,i),vertex(lo,j));
    }
    return vertices;
  }
  function create(canvas) {
    const gl=canvas.getContext('webgl',{antialias:true,alpha:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
    if(!gl) throw new Error('3D graphics are unavailable on this device.');
    const program=gl.createProgram();
    const vert='attribute vec3 v,c; uniform mat4 vp; uniform bool sky; varying vec3 tint; void main(){ gl_Position=sky?vec4(v,1.0):vp*vec4(v,1.0); tint=c; }';
    const frag='precision mediump float; uniform bool sky; uniform vec3 haze,halo; uniform vec2 size; varying vec3 tint; void main(){ if(sky){ vec2 p=(gl_FragCoord.xy/size-vec2(.57,.62))*vec2(1.0,.85); gl_FragColor=vec4(mix(haze*.47,halo,1.0-smoothstep(.04,.71,length(p))),1.0); } else { float fog=smoothstep(15.0,56.0,1.0/gl_FragCoord.w); gl_FragColor=vec4(mix(tint,haze,fog*.86),1.0); } }';
    for(const [type,source] of [[gl.VERTEX_SHADER,vert],[gl.FRAGMENT_SHADER,frag]]) {
      const sh=gl.createShader(type);
      gl.shaderSource(sh,source); gl.compileShader(sh);
      if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(program,sh);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const vertex=gl.getAttribLocation(program,'v'), color=gl.getAttribLocation(program,'c'), projection=gl.getUniformLocation(program,'vp');
    const haze=gl.getUniformLocation(program,'haze'), sky=gl.getUniformLocation(program,'sky');
    const glow=gl.getUniformLocation(program,'halo'), screen=gl.getUniformLocation(program,'size');
    const meshes=[shape(4,false),shape(12,false),shape(8,true),shape(4,true)];
    const arenaBuffers=new Map(), fightersBuffer=gl.createBuffer(), skyBuffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,skyBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,.99,0,0,0,3,-1,.99,0,0,0,-1,3,.99,0,0,0]),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(vertex); gl.enableVertexAttribArray(color);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(.10,.16,.24,1);
    let vp, angle, direction=[0,-1], width,height,lastLocal=null, time=0, round, lastEvent=0, atmosphere=-1;
    const poses=new Map(), fists=new Map(), bursts=[];
    let shake=0;
    let data=new Float32Array(96000), count=0, streamCapacity=0;
    const palette=new Map();
    function draw(kind,pos,x,y,z,hex) {
      const mesh=meshes[kind];
      if(!palette.has(hex)) palette.set(hex,rgb(hex));
      const tint=palette.get(hex);
      if(count+mesh.length*1.5>data.length) {
        const expanded=new Float32Array(data.length*2);
        expanded.set(data); data=expanded;
      }
      for(let i=0;i<mesh.length;i+=4) {
        for(let axis=0;axis<3;axis++) data[count++]=pos[axis]+x[axis]*mesh[i]+y[axis]*mesh[i+1]+z[axis]*mesh[i+2];
        for(let channel=0;channel<3;channel++) data[count++]=tint[channel]*mesh[i+3];
      }
    }
    function flush(buffer,usage,vertices) {
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      if(usage===gl.DYNAMIC_DRAW) {
        if(streamCapacity!==data.byteLength) {
          streamCapacity=data.byteLength;
          gl.bufferData(gl.ARRAY_BUFFER,streamCapacity,gl.DYNAMIC_DRAW);
        }
        gl.bufferSubData(gl.ARRAY_BUFFER,0,data.subarray(0,count));
      } else if(usage) gl.bufferData(gl.ARRAY_BUFFER,data.subarray(0,count),usage);
      gl.vertexAttribPointer(vertex,3,gl.FLOAT,false,24,0);
      gl.vertexAttribPointer(color,3,gl.FLOAT,false,24,12);
      gl.drawArrays(gl.TRIANGLES,0,vertices);
    }
    function primitive(kind,x,y,z,w,h,d,color,yaw=0) {
      const c=Math.cos(yaw),s=Math.sin(yaw);
      draw(kind,[x,y,z],[w*c,0,-w*s],[0,h,0],[d*s,0,d*c],color);
    }
    const box=(...args)=>primitive(0,...args);
    const ring=(...args)=>primitive(1,...args);
    const bevel=(...args)=>primitive(2,...args);
    function cable(a,b,girth,color,kind=1) {
      const axis=b.map((v,i)=>v-a[i]), y=unit(axis);
      const x=unit(cross(Math.abs(y[1])>.9?[1,0,0]:[0,1,0],y));
      const z=cross(x,y);
      draw(kind,a.map((v,i)=>(v+b[i])/2),x.map(n=>n*girth),axis,z.map(n=>n*girth),color);
    }
    function arena(a) {
      const warm=a.blocks.length>0, deck=warm?'#45313e':'#244456';
      const metal=warm?'#322735':'#192d43', lane=warm?'#d27559':'#6b98c0';
      const accent=warm?'#ff9c5c':'#64f4dc';
      box(0,-.50,0,a.x*2+.86,.90,a.z*2+.80,metal);
      box(0,-.104,0,a.x*2+.38,.19,a.z*2+.38,lane);
      box(0,-.050,0,a.x*2,.097,a.z*2,deck);
      for(let x=-8;x<=8;x+=2) for(let z=-6;z<=6;z+=2)
        box(x,.001,z,1.96,.012,1.96,(x+z)%4===0?(warm?'#503945':'#2b4c60'):deck);
      ring(0,.020,0,5.0,.018,5.0,lane,Math.PI/12);
      ring(0,.036,0,4.82,.018,4.82,metal,Math.PI/12);
      ring(0,.050,0,4.19,.018,4.19,'#526475',Math.PI/12);
      ring(0,.064,0,4.03,.018,4.03,deck,Math.PI/12);
      for(const sign of [-1,1]) {
        box(sign*.36,.083,-sign*.22,.18,.018,1.12,accent,Math.PI/4);
        box(sign*.60,.082,sign*.28,.18,.018,.72,accent,-Math.PI/4);
        box(sign*8.55,.016,0,.065,.012,13.1,lane);
        box(0,.017,sign*5.88,16.7,.012,.061,lane);
        box(sign*a.x,.115,0,.23,.23,a.z*2+.25,metal);
        box(0,.115,sign*a.z,a.x*2+.25,.23,.23,metal);
        box(sign*a.x,.252,0,.12,.04,a.z*2+.20,accent);
        box(0,.252,sign*a.z,a.x*2+.20,.04,.12,accent);
        for(let j=-8;j<=8;j+=2) {
          box(j,.018,sign*6.35,.38,.016,.19,accent,Math.PI/5);
          box(sign*9.10,.019,j*.72,.38,.016,.19,accent,Math.PI/5);
        }
        for(const x of [-a.x,-a.x/2,0,a.x/2,a.x]) {
          box(x,.64,sign*(a.z+.13),.25,1.20,.29,metal);
          box(x,1.24,sign*(a.z+.13),.37,.09,.33,accent);
        }
        for(const z of [-a.z/2,0,a.z/2]) {
          box(sign*(a.x+.13),.64,z,.29,1.20,.25,metal);
          box(sign*(a.x+.13),1.24,z,.33,.09,.37,accent);
        }
      }
      for(const b of a.blocks) {
        ring(b.x,.09,b.z,b.r*2.37,.16,b.r*2.37,lane,Math.PI/12);
        bevel(b.x,b.h/2,b.z,b.r*2.11,b.h,b.r*2.11,'#665268',Math.PI/8);
        for(let i=0;i<8;i++) {
          const n=i*Math.PI/4, x=b.x+Math.sin(n)*.97,z=b.z+Math.cos(n)*.97;
          box(x,1.36,z,.23,1.66,.12,'#3b303e',n);
          box(x,1.58,z,.075,.89,.15,accent,n);
        }
        ring(b.x,b.h*.82,b.z,b.r*2.19,.14,b.r*2.19,accent,Math.PI/12);
        ring(b.x,b.h-.02,b.z,b.r*1.50,.14,b.r*1.50,metal,Math.PI/12);
      }
      const outer=warm?'#50354b':'#2c4c66', inset=warm?'#302940':'#233b55';
      const distant=warm?'#ee986c':'#96d9ef';
      for(let i=0;i<20;i++) {
        const n=i*Math.PI/10, radius=22+(i%3)*1.8;
        const x=Math.sin(n)*radius,z=Math.cos(n)*radius, h=3.2+(i*13%9)*.65;
        const at=(r,y,w,height,d,color)=>box(x-Math.sin(n)*r,y,z-Math.cos(n)*r,w,height,d,color,n);
        at(0,h/2-2.6,4.6,h,3.4,outer);
        at(.15,h-2.57,4.75,.11,3.5,lane);
        at(1.74,h-3.56,3.8,.60,.15,inset);
        at(1.85,h-3.38,3.2,.075,.09,distant);
        at(1.85,h-3.64,3.2,.045,.09,lane);
        if(i%2===0) {
          at(0,h-1.83,.29,1.50,.28,outer);
          at(0,h-1.02,1.36,.14,.25,distant);
        }
      }
    }
    function avatar(f,t,attacks,target) {
      const def=C.fighters[f.pick], kit=armor[f.pick], team=colors.team[f.team], dark='#23334b', silver='#8ba3b1';
      const body=[1,.82,1.28,1.18,.85,.9][def.shape];
      const yaw=Math.atan2(f.fx,f.fz);
      const motions=f.pose||{stride:t*4,move:.12,side:0,forward:0,guard:f.guard?1:0,recoil:0,land:0,down:0,dash:0};
      const {move,side,forward,guard,recoil,land,down,dash}=motions;
      const crouch=guard*.23+land*.15+dash*.28+down*.51;
      const hip=1.08-crouch+Math.sin(motions.stride*2)*move*.048+Math.sin(t*5+f.id)*.027;
      const owned=attacks.filter(a=>a.owner===f.id);
      const active=owned.find(a=>Math.hypot(a.x-f.x,a.z-f.z)>1.2), twist=active?(active.hand==='left'?.18:-.18):0;
      const lean=.20*forward+.27*dash-.32*recoil-.98*down;
      const sway=.16*side+twist;
      const point=(right,up,front)=>[f.x+right*f.fz+front*f.fx,f.y+up,f.z-right*f.fx+front*f.fz];
      const upper=(right,up,front)=>point(right+sway*up,hip+up*Math.cos(lean)-front*Math.sin(lean),front*Math.cos(lean)+up*Math.sin(lean));
      const part=(kind,right,up,front,w,h,d,color)=>primitive(kind,...upper(right,up,front),w,h,d,color,yaw+twist);
      const size=1.62+Math.max(0,body-1)*.42;
      ring(f.x,.089,f.z,size+.38,.008,size*.76,'#182b3b');
      ring(f.x,.097,f.z,size+.16,.008,size*.67,'#1c2e40');
      ring(f.x,.106,f.z,target?size+.56:size+.05,.018,size+.05,f.hp?team:'#596271');
      ring(f.x,.119,f.z,size-.09,.012,size-.09,'#26394a');
      if(target && f.hp) for(const r of [-1,1]) {
        box(f.x+r*.89,.123,f.z,.10,.023,.49,team);
      }
      for(const foot of [-1,1]) {
        const phase=motions.stride+(foot<0?Math.PI:0);
        const step=Math.cos(phase)*move;
        const lift=Math.max(0,Math.sin(phase))*move*.24+Math.min(f.y,.55)*.24;
        const r=foot*.33*body+side*step*.22, z=step*.44+foot*.055+dash*foot*.35;
        const toe=point(r,.205+lift,z+.11), knee=point(r*.96,.51-crouch*.4+lift*.75,z*.52+.17);
        const joint=point(foot*.30*body,.87-crouch,-.04);
        if(down<.98) {
          cable(joint,knee,.35,dark,3);
          cable(knee,toe,.32,silver,3);
        }
        bevel(...knee,.40,.27,.37,def.color,yaw);
        primitive(3,...point(r*.96,.54-crouch*.4+lift*.75,z*.52+.33),.29,.13,.08,kit.shade,yaw);
        bevel(...toe,.45*body,.26,.67,dark,yaw);
        box(...point(r,.217+lift,z+.35),.39*body,.075,.18,team,yaw);
      }
      part(3,0,.07,0,1.06*body,.70,.69,dark);
      part(2,0,.27,.037,1.24*body,.82,.77,def.color);
      part(0,0,.20,.407,.61*body,.25,.085,dark);
      part(0,0,.25,.456,.45*body,.065,.068,team);
      part(0,0,.34,-.375,.78*body,.34,.19,dark);
      part(0,0,.32,-.492,.53*body,.105,.035,team);
      part(3,0,.28,.411,.57*body,.31,.088,kit.shade);
      part(0,0,.295,.471,.32*body,.058,.026,kit.trim);
      for(const side of [-1,1]) {
        part(3,side*.36*body,.34,.376,.20,.29,.15,kit.shade);
        part(0,side*.39*body,.42,.458,.105,.052,.03,team);
      }
      const head=.83;
      part(3,0,head,0,.78*body*kit.head,.58,.65,def.color);
      part(3,0,head+.20,.15,.61*body,.16,.32,kit.shade);
      part(3,0,head+.045,.30,.69*body,.25,.16,'#19273b');
      for(const i of [-1,1]) {
        part(0,i*.118*body,head+.046,.386,.15*body,.061,.038,kit.trim);
        part(2,i*.38*body,head-.06,-.045,.13,.23,.27,kit.shade);
      }
      if(def.shape===0||def.shape===4) {
        part(1,def.shape===0?.25:-.21,1.16,0,.075,.34,.078,silver);
        part(2,def.shape===0?.25:-.21,1.33,0,.18,.16,.18,team);
      }
      if(def.shape===1||def.shape===5) part(3,0,1.01,-.31,.72,.14,.62,team);
      if(def.shape===2||def.shape===3) part(3,0,.59,-.38,1.24,.23,.27,team);
      switch(def.shape) {
        case 0:
          part(3,.26,.38,-.57,.24,.46,.21,def.color);
          part(0,.26,.43,-.69,.12,.19,.018,kit.trim);
          part(3,-.22,.61,.10,.39,.15,.31,kit.shade);
          break;
        case 1:
          for(const s of [-1,1]) {
            cable(upper(s*.29,.99,-.04),upper(s*.49,1.18,-.44),.19,def.color,3);
            cable(upper(s*.29,.47,-.24),upper(s*.42,.70,-.65),.21,kit.shade,3);
          }
          break;
        case 2:
          for(const s of [-1,1]) {
            part(3,s*.73,.53,.01,.57,.28,.59,kit.shade);
            part(0,s*.73,.65,.285,.31,.07,.035,kit.trim);
            part(1,s*.42,.95,-.075,.18,.31,.23,silver);
          }
          break;
        case 3:
          for(const s of [-1,1]) {
            part(3,s*.48,.12,.38,.49,.55,.23,kit.shade);
            part(0,s*.48,.255,.496,.28,.06,.032,kit.trim);
            part(3,s*.43,1.01,-.13,.25,.30,.42,def.color);
          }
          break;
        case 4:
          part(1,-.22,.70,-.55,.23,.94,.23,kit.shade);
          part(1,.22,.67,-.55,.23,.84,.23,silver);
          part(1,.22,1.13,-.55,.23,.085,.23,kit.trim);
          part(3,0,head+.06,.41,.31,.20,.19,kit.shade);
          part(0,0,head+.08,.51,.17,.055,.02,kit.trim);
          break;
        case 5:
          for(const s of [-1,1]) {
            cable(upper(s*.27,.91,.04),upper(s*.40,.82,-.44),.19,kit.shade,3);
            cable(upper(s*.40,.37,-.16),upper(s*.57,.12,-.41),.22,def.color,3);
          }
          part(3,0,head-.16,.27,.54,.15,.28,kit.shade);
          break;
      }
      for(const s of [-1,1]) {
        const hand=s===1?'left':'right', a=owned.find(a=>a.hand===hand);
        const base=upper(s*.57*body,.43,0);
        const idle=upper(s*(.72-.20*guard)*body,.31+.29*guard,.24+.48*guard+s*move*.08);
        const end=a?[a.x,a.y,a.z]:idle;
        const axis=end.map((v,i)=>v-base[i]), d=Math.hypot(...axis);
        part(2,s*.57*body,.45,0,.50,.43,.53,def.color);
        part(0,s*.64*body,.51,-.27,.30,.10,.06,team);
        cable(base,end,a?.variant ? .145 : .12,dark);
        if(d>.65) {
          const along=unit(axis), across=unit(cross(Math.abs(along[1])>.91?[1,0,0]:[0,1,0],along));
          const vertical=cross(along,across);
          const loops=Math.min(9,Math.max(2,Math.round(d*1.25))), segments=loops*4;
          let previous=base;
          for(let i=1;i<segments;i++) {
            const phase=i*Math.PI/2, q=i/segments;
            const next=base.map((v,k)=>v+axis[k]*q+.17*(across[k]*Math.cos(phase)+vertical[k]*Math.sin(phase)));
            cable(previous,next,.075,i%4===0?team:silver,0);
            previous=next;
          }
        }
        const fistYaw=a?Math.atan2(axis[0],axis[2]):yaw;
        const fist=(a?.variant===2?.85:.62)*Math.sqrt(body)*kit.fist;
        primitive(3,...end,fist,.53,.70,def.color,fistYaw);
        const tip=[end[0]+Math.sin(fistYaw)*.28,end[1],end[2]+Math.cos(fistYaw)*.28];
        primitive(3,...tip,fist*.79,.32,.17,kit.shade,fistYaw);
        for(const ridge of [-.19,0,.19]) {
          box(end[0]+Math.cos(fistYaw)*ridge*fist,end[1]+.208,end[2]-Math.sin(fistYaw)*ridge*fist,
            fist*.11,.06,.32,a?.variant?'#fcf4c2':kit.trim,fistYaw);
        }
      }
      if(guard>.06||f.ward||f.counter) {
        const size=f.ward?1.64:1.14+guard*.25, raised=f.ward?.27:0, front=.76;
        const corners=[[-.30,.58],[.30,.58],[.55,.20],[.30,-.26],[-.30,-.26],[-.55,.20]];
        for(let i=0;i<corners.length;i++) {
          const a=corners[i], b=corners[(i+1)%corners.length];
          cable(upper(a[0]*size,a[1]+raised,front),upper(b[0]*size,b[1]+raised,front),.053,f.counter?'#e5c0ff':team);
        }
      }
    }
    function project(x,y,z) {
      if(!vp) return null;
      const w=vp[3]*x+vp[7]*y+vp[11]*z+vp[15];
      if(w<=0) return null;
      const px=(vp[0]*x+vp[4]*y+vp[8]*z+vp[12])/w, py=(vp[1]*x+vp[5]*y+vp[9]*z+vp[13])/w;
      return {x:(px*.5+.5)*width,y:(.5-py*.5)*height,visible:Math.abs(px)<1.06&&Math.abs(py)<1};
    }
    function reset() {
      poses.clear(); fists.clear(); bursts.length=0; round=undefined; lastEvent=0;
      angle=undefined; lastLocal=null; shake=0;
    }
    const mix=(a,b,t)=>a+(b-a)*t;
    const turn=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
    const damp=(rate,dt)=>1-Math.exp(-rate*dt);
    function animate(state,dt,local,effects) {
      if(state.round!==round) {
        poses.clear(); fists.clear(); bursts.length=0; round=state.round;
        angle=undefined; shake=0;
      }
      const step=damp(22,dt), chill=damp(13,dt);
      for(const f of state.avatars) {
        const yaw=Math.atan2(f.fx,f.fz);
        let p=poses.get(f.id);
        if(!p) {
          p={x:f.x,y:f.y,z:f.z,yaw,move:0,stride:f.id,side:0,forward:0,guard:0,recoil:0,land:0,down:0,dash:0,rawY:f.y};
          poses.set(f.id,p);
        }
        const dx=(f.x-p.x)*step,dz=(f.z-p.z)*step;
        p.x+=dx; p.z+=dz; p.y=mix(p.y,f.y,damp(31,dt)); p.yaw=turn(p.yaw,yaw,damp(21,dt));
        const speed=Math.hypot(dx,dz)/Math.max(.001,dt);
        const stride=C.clamp(speed/4.4,0,1);
        p.move=mix(p.move,f.y>.08?stride*.35:stride,chill);
        p.stride+=dt*(4+speed*2.2);
        p.side=mix(p.side,C.clamp((dx*f.fz-dz*f.fx)/(dt*4||1),-1,1),chill);
        p.forward=mix(p.forward,C.clamp((dx*f.fx+dz*f.fz)/(dt*4||1),-1,1),chill);
        p.guard=mix(p.guard,Number(f.guard),damp(24,dt));
        p.dash=mix(p.dash,Number(f.dash>0),damp(20,dt));
        p.down=mix(p.down,Number(f.hp===0),damp(7,dt));
        if(p.rawY>.045 && f.y===0) p.land=1;
        p.rawY=f.y;
        p.land*=Math.exp(-dt*9);
        p.recoil*=Math.exp(-dt*11);
      }
      for(const e of state.events) {
        if(e.id<=lastEvent) continue;
        lastEvent=e.id;
        if(e.type==='hit' || e.type==='block' || e.type==='ko') {
          const p=poses.get(e.f);
          if(p) p.recoil=e.type==='block'?.36:1;
          if(effects&&e.f===local && e.type!=='block') shake=.75;
        }
        if(effects && ['hit','block','dash','special','ko'].includes(e.type)) {
          bursts.push({...e,age:0});
          if(bursts.length>20) bursts.shift();
        }
      }
      const attacks=state.attacks.map(a=>{
        const recent=fists.get(a.id)||{x:a.x,y:a.y,z:a.z};
        recent.x=mix(recent.x,a.x,damp(49,dt));
        recent.y=mix(recent.y,a.y,damp(49,dt));
        recent.z=mix(recent.z,a.z,damp(49,dt));
        return {...a,...recent};
      });
      fists.clear();
      for(const a of attacks) fists.set(a.id,a);
      return {...state,attacks,avatars:state.avatars.map(f=>{
        const pose=poses.get(f.id);
        return {...f,pose,x:pose.x,y:pose.y,z:pose.z,fx:Math.sin(pose.yaw),fz:Math.cos(pose.yaw)};
      })};
    }
    function particles(dt) {
      for(let index=bursts.length-1;index>=0;index--) {
        const e=bursts[index];
        e.age+=dt;
        const life=e.type==='special'?.5:e.type==='ko'?.42:.26, p=e.age/life;
        if(p>=1) {bursts.splice(index,1);continue;}
        const floor=e.type==='dash'||e.type==='special', spread=floor?1.44:.86;
        const color=e.type==='block'?'#8ff8ff':e.type==='special'?'#c9a0ff':'#ffbc70';
        for(let i=0;i<(e.type==='dash'?5:8);i++) {
          const n=i*2.399+e.id*.65, arc=(.27+p)*spread*(.67+i%3*.19);
          const x=e.x+Math.sin(n)*arc,z=e.z+Math.cos(n)*arc;
          const y=e.y+(floor?.11+Math.sin(p*Math.PI)*.22:1.44+(i%4-1.3)*p);
          const tail=.32*(1-p);
          cable([x,y,z],[x-Math.sin(n)*tail,y+.074*(1-p),z-Math.cos(n)*tail],.08*(1-p)+.025,color,0);
        }
      }
    }
    function render(state,local,t,effects=true) {
      if(!state && t-time<1/32) return;
      const dt=Math.min(.05,t-(time||t));
      time=t;
      width=canvas.clientWidth; height=canvas.clientHeight;
      if(!width || !height) return;
      const scale=Math.min(global.devicePixelRatio||1,1.5,1280/width);
      const w=Math.round(width*scale), h=Math.round(height*scale);
      if(canvas.width!==w || canvas.height!==h) {canvas.width=w;canvas.height=h;gl.viewport(0,0,w,h);}
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      if(state) state=animate(state,dt,local,effects);
      const self=state?.avatars.find(f=>f.id===local);
      const focus=self?.hp?self:state?.avatars.find(f=>f.hp && f.team===self?.team)||self;
      const target=focus&&state.avatars.find(f=>f.id===focus.target);
      const index=state?.arena||0, a=C.arenas[index];
      if(atmosphere!==index) {
        canvas.classList.toggle('foundry',index===1);
        atmosphere=index;
      }
      gl.uniform3fv(haze,index?[.31,.19,.25]:[.17,.28,.40]);
      gl.uniform3fv(glow,index?[.60,.38,.37]:[.33,.45,.57]);
      gl.uniform2f(screen,w,h);
      gl.uniform1i(sky,1);
      gl.disable(gl.DEPTH_TEST);
      flush(skyBuffer,0,3);
      gl.enable(gl.DEPTH_TEST);
      gl.uniform1i(sky,0);
      if(focus) {
        const desired=Math.atan2(target?target.x-focus.x:focus.fx,target?target.z-focus.z:focus.fz);
        if(angle===undefined || lastLocal!==focus.id) angle=desired;
        angle=turn(angle,desired,damp(7,dt));
        lastLocal=focus.id;
        direction=[Math.sin(angle),Math.cos(angle)];
        const d=target?Math.hypot(target.x-focus.x,target.z-focus.z):5;
        const viewDist=7.4+C.clamp(d*.11,0,1.7);
        shake*=Math.exp(-dt*15);
        const drift=effects?Math.sin(t*94)*shake*.16:0;
        vp=camera([focus.x-direction[0]*viewDist+drift,4.95+focus.y*.38,focus.z-direction[1]*viewDist],
          [focus.x+direction[0]*Math.min(5.5,d*.61),1.16+focus.y*.30+drift,focus.z+direction[1]*Math.min(5.5,d*.61)],w/h,.81);
      } else {
        angle=undefined; lastLocal=null;
        const sway=Math.sin(t*.44)*.62;
        vp=camera([7.7+sway,3.45,6.6],[-3.1,1.23,1.75],w/h,.90);
      }
      gl.uniformMatrix4fv(projection,false,vp);
      count=0;
      if(!arenaBuffers.has(a.name)) {
        arena(a);
        const buffer=gl.createBuffer(), vertices=count/6;
        flush(buffer,gl.STATIC_DRAW,vertices);
        arenaBuffers.set(a.name,{buffer,vertices});
        count=0;
      } else {
        const {buffer,vertices}=arenaBuffers.get(a.name);
        flush(buffer,0,vertices);
      }
      if(state) for(const f of state.avatars) avatar(f,t,state.attacks,f.id===focus?.target);
      else {
        const stretch=Math.pow(Math.max(0,Math.sin(t*2.15)),.60);
        avatar({id:0,team:0,pick:0,x:2.7,y:0,z:1.1,fx:-.86,fz:-.51,hp:1,guard:false},t,
          stretch>.10?[{owner:0,hand:'right',x:2.7-5.1*stretch,y:1.5,z:1.45-3.1*stretch,variant:1}]:[],false);
        avatar({id:1,team:1,pick:4,x:-3.3,y:0,z:-2.0,fx:.89,fz:.45,hp:1,guard:stretch>.4},t,[],true);
      }
      if(effects && state) particles(dt);
      flush(fightersBuffer,gl.DYNAMIC_DRAW,count/6);
    }
    function marker(f) {
      const p=poses.get(f.id)||f;
      return project(p.x,p.y+2.54,p.z);
    }
    function portrait(pick,team,angle,t) {
      const w=canvas.width, h=canvas.height, accent=rgb(C.fighters[pick].color);
      gl.viewport(0,0,w,h);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform3f(haze,.06,.09,.15);
      gl.uniform3fv(glow,accent.map(v=>v*.42+.09));
      gl.uniform2f(screen,w,h);
      gl.uniform1i(sky,1);
      gl.disable(gl.DEPTH_TEST);
      flush(skyBuffer,0,3);
      gl.enable(gl.DEPTH_TEST);
      gl.uniform1i(sky,0);
      const shot=camera([0,1.68,5.35],[0,1.23,0],w/h,.62);
      gl.uniformMatrix4fv(projection,false,shot);
      count=0;
      avatar({id:pick,pick,team,x:0,y:0,z:0,fx:Math.sin(angle),fz:Math.cos(angle),hp:1},t,[],false);
      flush(fightersBuffer,gl.DYNAMIC_DRAW,count/6);
    }
    return {render,portrait,marker,reset,axes:()=>direction};
  }
  global.View={create,colors};
})(window);
