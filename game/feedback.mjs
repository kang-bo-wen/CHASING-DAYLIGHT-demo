import {PLAYER,SPEED,clamp,objectEnd,yOn,areaWidth,passive} from "./project.mjs";
// Local coordinates: the contact is (0,0), unplayed notes are to the right.
const tau = 2 * Math.PI;
const rnd = n => (Math.sin(n * 78.233 + 13.37) * 43758.5453 % 1 + 1) % 1;
const ease = t => 1 - (1 - t) ** 3;

function haze(ctx, x, y, w, h, color, alpha) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(w,h);
  const glow = ctx.createRadialGradient(0,0,0,0,0,1);
  glow.addColorStop(0,color);
  glow.addColorStop(.46,color+"83");
  glow.addColorStop(1,color+"00");
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = glow;
  ctx.fillRect(-1,-1,2,2);
  ctx.restore();
}

function strands(ctx, color, u, phase, wave) {
  const len = 40 + 246 * ease(Math.min(1,u*2));
  const ink = ctx.createLinearGradient(-len,0,8,0);
  ink.addColorStop(0,color+"00");
  ink.addColorStop(.34,color);
  ink.addColorStop(.83,"#f6fff9");
  ink.addColorStop(1,color+"00");
  const strength = ctx.globalAlpha * (1-u*u);
  const amplitude = wave ? 18 + 18*Math.cos(8*tau*u) ** 2 : 13 + Math.sin(u*Math.PI)*30;
  for (let k=-2;k<=2;k++) {
    ctx.beginPath();
    for (let i=0;i<=64;i++) {
      const t=i/64, x=6-len*t;
      const arc = Math.sin(t*Math.PI);
      const y = wave
        ? arc * (amplitude * Math.sin(t*tau*3-phase*3+k*.32) + k*5)
        : arc * (amplitude * Math.sin(t*5.4-phase+k*.38) + k*11) - t*t*22;
      if (i) ctx.lineTo(x,y); else ctx.moveTo(x,y);
    }
    ctx.globalAlpha = strength * (k===0 ? .95 : .64);
    ctx.strokeStyle=ink;
    ctx.lineWidth=k===0 ? 2 : 1;
    ctx.stroke();
    if (!k) { ctx.lineWidth=wave ? 14 : 8; ctx.globalAlpha=strength*.15; ctx.stroke(); }
  }
}

export function paintTimbre(ctx, item, age, u, motion, gain) {
  const {timbre:kind, color} = item;
  const fade = (1-u) ** 1.35, spread = ease(u);
  const phase = u*tau*(motion ? 1 : .12);
  ctx.save();
  ctx.scale(motion ? 1 : .55,motion ? 1 : .55);
  ctx.globalCompositeOperation="screen";
  ctx.globalAlpha = gain;
  // Even the slowest swell acknowledges contact immediately.
  const attack = Math.exp(-age*24)*fade;
  haze(ctx,0,0,60,42,color,attack);
  ctx.globalAlpha = gain*attack;
  ctx.fillStyle="#f6fff8";
  ctx.fillRect(-35,-1,70,2);
  ctx.translate(-u*64,0);
  ctx.globalAlpha=gain;
  if (kind==="strings" || kind==="wave") {
    strands(ctx,color,u,phase,kind==="wave");
  } else if (kind==="mist") {
    const swell = (.21 + .79*Math.sin(u*Math.PI)**.8) * (1-u**3);
    for (let i=0; i<6; i++) {
      const drift = Math.sin(phase + i*1.8);
      const x = -spread*(18+145*rnd(i)) + drift*18;
      const y = (rnd(i+12)-.5)*118*spread + drift*18 - u*29;
      haze(ctx,x,y,52+119*spread,16+(31+rnd(i+21)*50)*spread,color,swell*.26);
    }
    for (let i=0; i<18; i++) {
      ctx.globalAlpha=gain*swell*(.28+.35*rnd(i));
      ctx.fillStyle=i%4 ? color : "#ffffff";
      ctx.fillRect(13-rnd(i+32)*202*spread,(rnd(i+14)-.5)*102-u*52,1.8,1.8);
    }
  } else if (kind==="shards" || kind==="dust") {
    const dust=kind==="dust";
    for (let i=0;i<(dust ? 17 : 12);i++) {
      const angle=i*2.4, reach=(.38+.62*rnd(i+5))*spread;
      const x=dust ? -reach*136 : (Math.cos(angle)*131-54)*reach;
      const y=Math.sin(angle)*reach*(dust?38:112) + (dust?-15:35)*u*u;
      ctx.save();
      ctx.translate(x,y);
      ctx.globalAlpha=gain*fade*(.63+.37*rnd(i+4));
      ctx.fillStyle=i%3 ? color : "#fffcec";
      if (dust) {
        ctx.fillRect(-3,0,3+rnd(i+31)*9,1.8);
        if (!(i%4)) ctx.fillRect(0,-3,1.6,7);
      } else {
        ctx.rotate(angle+phase*(rnd(i)-.5));
        ctx.beginPath();
        ctx.moveTo(-12,-3); ctx.lineTo(9+17*rnd(i),0); ctx.lineTo(-6,6); ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  } else if (kind==="rays") {
    haze(ctx,-50,0,184,92,color,.43*fade);
    for (let i=-4;i<=4;i++) {
      const start = Math.max(0,u-Math.abs(i)*.018);
      const open = ease(Math.min(1,start*3.4));
      const len = open*(184+140*rnd(i+12));
      if (!len) continue;
      ctx.save();
      ctx.rotate(i*.145*open-.09);
      const ink=ctx.createLinearGradient(-len,0,0,0);
      ink.addColorStop(0,color+"00"); ink.addColorStop(.76,color); ink.addColorStop(1,"#fffee3");
      ctx.fillStyle=ink;
      ctx.globalAlpha=gain*(1-u*u)*(.34+.4*rnd(i));
      ctx.beginPath();
      ctx.moveTo(8,0); ctx.lineTo(-len,-4); ctx.lineTo(-len,9+23*rnd(i+3)); ctx.fill();
      ctx.fillRect(-len,-1,len,1.8);
      ctx.restore();
    }
  }
  ctx.restore();
}


function line(c,color,width,alpha,points) {
  c.beginPath();
  for(const [x,y] of points) c.lineTo(x,y);
  c.lineWidth=width;
  c.strokeStyle=color;
  c.globalAlpha=clamp(alpha,0,1);
  c.stroke();
}
function ellipse(c,x,y,w,h,color,opacity,width=1.6) {
  c.globalAlpha=clamp(opacity,0,1);
  c.beginPath();c.ellipse(x,y,w,h,0,0,tau);
  c.strokeStyle=color;c.lineWidth=width;c.stroke();
}

// Fixed ends, struck at a fraction along the span. Sine modes give both
// travelling and reflected waves, with faster damping in the upper modes.
function stringBank(c,r,n,color,gauge,impact,age,tension,damping,flex,alpha) {
  const at=clamp(.5+impact/(2*r),.02,.98);
  for(let k=0;k<n;k++) {
    const path=[], x=(k-(n-1)/2)*5;
    const t=Math.max(0,age-k*.009);
    const modes=[];
    if(age>=0) for(let m=1;m<=10;m++) {
      const v=Math.sin(Math.PI*m*at)/(m*m*at*(1-at));
      modes.push(v*Math.cos(Math.PI*2*t*tension*(1+k*.022)*m)*Math.exp(-t*damping*(1+m*.14)));
    }
    for(let i=0;i<=52;i++) {
      const u=i/52;
      const dx=modes.reduce((sum,f,j)=>sum+f*Math.sin(Math.PI*(j+1)*u),0);
      path.push([x+flex*.204*dx,(2*u-1)*r]);
    }
    line(c,k===0?"#fffbe8":color,gauge,alpha*(k===0 ? .94 : .74),path);
    for(const y of [-r,r]) {
      c.fillStyle=color;
      c.fillRect(x-2,y-2,4,4);
    }
  }
}

export function paintBody(c,o,x,selected=false,age=-1,contact=0,motion=true) {
  const r=o.span*.5,color=selected?"#ffffff":o.color;
  const u=age<0?0:clamp(age/o.feedbackSeconds,0,1);
  const alpha=c.globalAlpha*(1-u*u)*(age<0?1:(o.feedbackPower??100)/100);
  c.save();
  c.globalAlpha=1;
  c.translate(x,o.y);
  if(o.type==="string") {
    stringBank(c,r,o.strands,color,o.gauge,contact,age,o.tension,o.damping,o.flex*(motion?1:.16),alpha);
  } else if(o.type==="membrane") {
    const push=age<0?0:o.flex*Math.exp(-age*o.damping)*Math.cos(age*tau*o.tension)*(motion?1:.15);
    haze(c,push*.5,0,r*.82,r*1.1,color,.38*alpha);
    for(let i=0;i<4;i++) {
      const f=i/4;
      ellipse(c,push*f,contact*f*.55,r*(.58-f*.38),r*(1-f*.71),color,alpha*(1-f),i?1:2.2);
    }
    line(c,"#ffffff",1,alpha*.7,[[0,-r],[push,contact],[0,r]]);
  } else {
    for(let i=o.layers-1;i>=0;i--) {
      const f=i/Math.max(1,o.layers-1);
      const open=age<0?0:ease(clamp((u-i*o.layerDelay)*2.6,0,1))*(motion?1:.25);
      ellipse(c,f*o.spread-open*130*f,0,r*(.36+.08*f+.32*open),r*(1-.14*f+open*(.56+f)),color,alpha*(1-f*.58),i?1.5:3);
      if(age<0) {
        c.fillStyle=color;
        c.fillRect(f*o.spread-3,-r*(1-.14*f)-2,6,5);
      }
    }
  }
  c.restore();
}

// The stream is sampled in song coordinates. Its drawn envelope is independent
// of the scoring hull. Past wing positions advect and relax behind the bird.
function paintCloud(c,o,middle,time,motion,air,hits,selected) {
  const alpha=c.globalAlpha, beat=o.beat??.5, color=o.color;
  const wake=motion ? air?.wake : null;
  const softness=o.softness/100, density=o.density/100;
  const force=motion?(o.wake??80)*.01:0;
  const now=motion?time:0, speed=o.drift*.026;
  const roll=now*speed, recovery=Math.max(.06,o.recovery*beat);
  const shocks=hits.filter(e=>e.t>=o.at && e.t<=objectEnd(o) && time-e.t<.65 &&
    Math.abs(e.y-yOn(o,e.t))<areaWidth(o,e.t)).slice(-5);
  let j=0;
  const samples=middle.map(([x,y,r,t])=>{
    const age=time-t;
    let push=0,cy=y,phase=0,pressure=0;
    if(wake?.length && age>-.13 && age<1.05) {
      while(j<wake.length-1 && wake[j+1].t<t) j++;
      const a=wake[j],b=wake[j+1]??a;
      const u=clamp((t-a.t)/Math.max(.001,b.t-a.t),0,1);
      cy=a.y+(b.y-a.y)*u;
      const z=(cy-y)/r;
      const touch=clamp((1.25-Math.abs(z))*3,0,1);
      const fade=age<0?Math.exp(age*29):Math.exp(-age*2/recovery)*clamp((1.05-age)*5,0,1);
      push=force*touch*fade*(1+.28*a.dive);
      pressure=push*clamp((Math.abs(z)-.37)*2,0,1)*Math.sign(z);
      phase=a.phase+(b.phase-a.phase)*u+age*11;
    }
    let wave=0;
    for(const e of shocks) {
      const dt=time-e.t, d=Math.abs(t-e.t)*SPEED-295*dt;
      const k=e.item.timbre==="shards"?3:e.item.timbre==="pulse"?1:2;
      wave+=force*Math.exp(-dt*4-d*d/2400)*Math.cos(d*k*.046)*18;
    }
    const z=(t-o.at)*4+roll;
    const taper=clamp(Math.min(t-o.at,objectEnd(o)-t)/.2,0,1);
    return {x,y,r,t,cy,push,phase,pressure,wave,z,taper};
  });
  c.save();
  c.lineJoin="round";c.lineCap="round";
  const count=motion?29:19;
  const paths=Array.from({length:count},()=>[]);
  for(const [index,s] of samples.entries()) {
    const {x,y,r,t,cy,push,phase,pressure,wave,z,taper}=s;
    const swell=.075*Math.sin(z)+.06*Math.cos(z*1.8);
    if(index%4===0) {
      const hole=push*Math.exp(-Math.abs(y-cy)/r);
      c.globalAlpha=alpha*taper*(.04+density*.23)*(1-.8*clamp(hole,0,1));
      haze(c,x,y+r*swell,93,r*(1.08+.68*softness),color,1);
      if(push>.01) for(const sign of [-1,1]) {
        c.globalAlpha=alpha*push*.22;
        haze(c,x,cy+sign*32,54,18,color,1);
      }
    }
    for(let i=0;i<count;i++) {
      const k=i/(count-1)*2-1;
      const offset=k*(.93+.1*Math.sin(z*1.22+k*4))+swell+
        .09*Math.sin(z*.76+k*8)+.035*Math.cos(z*2.5+i*.44);
      let h=y+r*offset*(.52+.48*Math.sqrt(taper));
      const dy=h-cy, near=Math.exp(-Math.abs(dy)/36);
      const sign=Math.tanh(dy/8);
      h+=sign*near*push*(46+10*Math.cos(phase+k*3))+wave*Math.sin(k*3+.5);
      h+=pressure*12*(1-k*k);
      paths[i].push([x,h]);
      if(i%3===1 && index%4===0) {
        const glint=.5+.5*Math.cos(12*t+i*7+roll*3);
        c.globalAlpha=alpha*density*glint*taper*.83;
        c.fillStyle="#e5ffff";
        c.fillRect(x,h,1.4+glint*1.4,1.3);
      }
    }
  }
  const left=samples[0].x,right=samples.at(-1).x;
  const ink=c.createLinearGradient(left,0,right,0);
  for(let i=0;i<=24;i++) {
    const t=samples[0].t+(samples.at(-1).t-samples[0].t)*i/24;
    const edge=clamp(Math.min(t-o.at,objectEnd(o)-t)*5,0,1);
    ink.addColorStop(i/24,color+Math.round(edge*255).toString(16).padStart(2,"0"));
  }
  for(const [i,path] of paths.entries()) {
    const edge=Math.abs(i/(count-1)*2-1);
    const strength=alpha*(.3+density)*(.6+.4*Math.sin(i*5.3)**2)*(1-edge**3*.8);
    if(i%3===1) line(c,ink,7+softness*10,strength*.12,path);
    line(c,ink,i%4===2?1.85:.9,strength*(i%4===2 ? .77 : .4),path);
    if(i%5===2) {
      c.setLineDash([45,119,6,76]);c.lineDashOffset=roll*86+i*13;
      line(c,ink,1.4,strength*.85,path);c.setLineDash([]);
    }
  }
  for(const side of [-1,1]) {
    let last;
    for(const s of samples) {
      if(s.push<.035 || s.t>time) {last=null;continue;}
      const r=clamp((time-s.t)*7,0,1);
      const tip=[s.x+Math.cos(s.phase)*r*12,s.cy+side*(19+10*s.push+12*r*Math.sin(s.phase))];
      if(last) line(c,"#bcf7fa",1.2,alpha*.74*s.push,[last,tip]);
      last=tip;
    }
  }
  if(selected) for(const k of [-1,0,1]) {
    c.setLineDash(k?[6,5]:[]);
    line(c,"#fff5d3",1.2,alpha*.85,middle.map(([x,y,r])=>[x,y+k*r]));
  }
  c.restore();
}

export function paintZone(c,o,xpos,lo,hi,selected,time,state,motion=true,air,hits=[]) {
  lo=Math.max(lo,o.at); hi=Math.min(hi,objectEnd(o));
  if(hi<=lo)return;
  const x0=xpos(lo),x1=xpos(hi),count=Math.min(180,Math.max(8,Math.ceil((x1-x0)/8)));
  const color=selected?"#fff5d3":o.color, opacity=c.globalAlpha;
  const now=motion?time:0,beat=o.beat??.5;
  const drift=now*o.drift*.02;
  const upper=[],lower=[],middle=[];
  for(let i=0;i<=count;i++){
    const t=lo+(hi-lo)*i/count,r=areaWidth(o,t),y=yOn(o,t),x=xpos(t);
    middle.push([x,y,r,t]);
    upper.push([x,y-r]);lower.push([x,y+r]);
  }
  if(o.type==="cloud") return paintCloud(c,o,middle,time,motion,air,hits,selected);
  c.save();
  c.beginPath();
  for(const [x,y] of [...upper,...lower.slice().reverse()])c.lineTo(x,y);
  c.closePath();c.fillStyle=color;
  c.globalAlpha=opacity*(selected ? .19 : .045);c.fill();
  c.save();c.clip();
  const density=o.density*.01;
  const phase=t=>tau*((t-o.at)/beat*o.cycles-now/beat+o.phaseOffset/360);
  if(o.type==="wave") for(let i=0;i<o.layers;i++){
    const path=middle.map(([x,y,r,t])=>{
      const a=phase(t)+i*.42;
      const signal=o.waveform==="saw"?2*(a/tau-Math.floor(a/tau+.5)):
        o.waveform==="square"?Math.sign(Math.sin(a)):o.waveform==="triangle"?2/Math.PI*Math.asin(Math.sin(a)):Math.sin(a);
      return [x,y+signal*r*o.amplitude/100*(1-.08*i)];
    });
    line(c,color,7,opacity*.075,path);
    line(c,color,i?1:2,opacity*density*(i ? .85 : 1.5),path);
  }
  if(o.type==="wind" || o.type==="corridor") for(let i=-3;i<=3;i++) {
    const path=middle.map(([x,y,r,t])=>[x,y+r*(i*.24+.08*Math.sin(t*9+i+drift))]);
    c.setLineDash([28+5*i,44,4,27]);c.lineDashOffset=drift*86+37*i;
    line(c,color,1.25,opacity*density*.62,path);
    c.setLineDash([]);
  }
  const seed=o.seed??9;
  const from=Math.floor((lo-o.at)*48),until=Math.ceil((hi-o.at)*48);
  for(let i=from;i<until && i<from+500;i++) {
    if(rnd(i+seed+12)>density) continue;
    const t=o.at+i/48,r=areaWidth(o,t);
    let x=xpos(t),y=yOn(o,t)+(rnd(i+seed)-.5)*r*2+Math.sin(i+drift*3)*5;
    if(motion && state?.inside && o.type==="cluster") {
      const k=clamp(1-Math.hypot(x-PLAYER,y-state.y)/o.attract,0,1);
      y+=(state.y-y)*k*k;x+=(PLAYER-x)*k;
    }
    c.globalAlpha=opacity*(.32+.55*rnd(i+4));
    c.fillStyle=i%5?color:"#ffffff";
    const w=o.type==="cluster"?3:1.7;
    c.fillRect(x,y,w,w);
  }
  if(o.type==="cluster") {
    const step=beat/o.division;
    for(let i=Math.max(0,Math.ceil((lo-o.at)/step));i<Math.ceil((hi-o.at)/step);i++) {
      const t=o.at+i*step,x=xpos(t),y=yOn(o,t);
      line(c,color,2,opacity*.95,[[x-4,y],[x,y-5],[x+4,y],[x,y+5],[x-4,y]]);
    }
  }
  c.restore();
  if(passive(o)) c.setLineDash([5,8]);
  const alpha=opacity*(selected ? 1 : state?.inside ? .85 : o.type==="corridor" ? .78 : .42);
  for(const path of [upper,lower]) line(c,color,o.type==="corridor"?2:1,alpha,path);
  c.setLineDash([]);
  if(selected)line(c,color,1,opacity*.5,middle);
  c.restore();
}

export function railSurface(c,o,xpos,lo,hi,kind,color,time,motion=true,trail=false) {
  if(hi<=lo || !kind || ["plain","none","tint"].includes(kind))return;
  c.save();
  const count=Math.min(220,Math.ceil((xpos(hi)-xpos(lo))/4)+1);
  const alpha=c.globalAlpha*(trail?(o.feedbackPower??100)/100:1);
  const now=motion?time:0;
  for(let k=-2;k<=2;k++) {
    const path=[];
    for(let i=0;i<=count;i++) {
      const t=lo+(hi-lo)*i/count,a=trail?clamp((time-t)/Math.max(.04,o.feedbackSeconds??.5),0,1)*(motion?1:.12):0;
      const q=now*6-t*12+k*.65;
      let x=xpos(t),y=yOn(o,t);
      switch(kind){
        case "float": x-=a*(45+k*14);y-=a*(80+k*18)+Math.sin(q)*a*24;break;
        case "water":y+=k*(5+a*21)+Math.sin(q*2)*(2+a*3);break;
        case "spectrum":y+=k*(3+8*a)+Math.sin(q)*a*4;break;
        case "wind":y+=k*5+Math.sin(q)*5;break;
        case "bow":y+=k*2+Math.sin((now-t)*39+k*.3)*(trail?16*(1-a):3);break;
        case "dust": y+=k*5+Math.sin(q)*5; break;
      }
      path.push([x,y]);
      if(kind==="dust" || (kind==="water" && trail && i%4===0)) {
        c.globalAlpha=alpha*(.2+.8*rnd(i+k))* (1-a*.8);
        c.fillStyle=color;
        if(i%3===0)c.fillRect(x,y+rnd(i)*a*35,2.8,2.8);
      }
    }
    if(kind==="float" && motion) {
      // Fade each piece by its actual age after contact.
      for(let j=1;j<path.length;j++) {
        const age=time-lo-(hi-lo)*j/count;
        const fade=clamp(1-age/(o.feedbackSeconds??.5),0,1);
        if(fade>0) line(c,k?color:"#fffbea",k?1.4:2,alpha*fade,[path[j-1],path[j]]);
      }
    } else if(kind!=="dust") {
      if(kind==="wind") {c.setLineDash([32,22]);c.lineDashOffset=now*76+k*12;}
      line(c,k?color:"#fffbea",k?1.2:1.8,alpha*(trail ? .76 : .38),path);
    }
  }
  c.restore();
}

export function boardSurface(c,o,x,y,angle) {
  if(!o.material && !o.boardMode) return;
  c.save();c.translate(x,y);c.rotate(angle);
  const color=o.color, alpha=c.globalAlpha;
  if(o.boardMode==="pierce")for(let i=1;i<o.layers;i++){
    const d=i*12;
    line(c,color,1,alpha*.6,[[d,-54],[d,54]]);
    line(c,color,1,alpha*.35,[[0,0],[d,0]]);
  }
  if(o.boardMode==="relay")for(const y of [-40,40])line(c,color,2,alpha,[[10,y-5],[15,y],[10,y+5]]);
  if(o.material==="harp")stringBank(c,62,5,color,1,0,-1,0,0,0,alpha);
  if(o.material==="skin")ellipse(c,0,0,12,62,color,alpha);
  if(o.material==="ice")for(const y of [-34,6,29])line(c,color,1,alpha,[[4,y-3],[-4,y+4]]);
  if(o.material==="sail" || o.material==="light")for(const k of [-1,1]) {
    const dx=k*(o.material==="sail"?14:10);
    line(c,color,2,alpha*.8,[[0,-62],[dx,o.material==="sail"?22:-42],[dx,53],[0,62]]);
  }
  c.restore();
}

export function boardResponse(c,o,x,y,angle,contact,age,motion) {
  const u=age/o.feedbackSeconds;
  if(u>=1 || u<0)return;
  c.save();c.translate(x,y);c.rotate(angle);
  const alpha=(1-u*u)*(o.feedbackPower??100)/100;
  const strength=motion?1:.22;
  if(o.breakFx==="pluck")stringBank(c,62,6,o.color,1.7,contact,age,4,3,68*strength,alpha);
  else if(o.breakFx==="bounce"){
    const dx=74*strength*Math.exp(-4*u)*Math.cos(12*u);
    for(let i=1;i<=4;i++)ellipse(c,dx*i/4,contact*.4,8+20*u*i,62-5*i,o.color,alpha*(1-.15*i));
  } else {
    const sail=o.breakFx==="scatter";
    for(let i=-4;i<=4;i++){
      const q=ease(u)*strength;
      const side=Math.sign(i||1),y0=i*13;
      const b=sail?y0+side*q*65:y0*(1+q);
      const dx=q*(90+45*rnd(i));
      c.globalAlpha=alpha*(.5+.45*rnd(i+7));
      c.fillStyle=i%3?o.color:"#fff5d4";
      c.beginPath();c.moveTo(0,y0);
      c.quadraticCurveTo(dx*.55,b+side*q*46,dx,b);
      c.lineTo(dx*.62,b+7);c.lineTo(0,y0+3);c.fill();
    }
  }
  c.restore();
}

// Same silhouettes as the original glyphs. The contour is sampled around
// each edge so the filaments stay pinned to the corners as tension changes.
const sides={diamond:4,square:4,hex:6,triangle:3,circle:12};
function contour(shape,angle,soft) {
  const n=sides[shape],step=tau/n;
  const turn=shape==="square"?step*.5:0;
  const a=(angle-turn+tau*2)%step-step*.5;
  const radius=shape==="diamond" || shape==="square"?Math.SQRT2:1;
  const edge=shape==="circle"?1:Math.cos(step*.5)/Math.cos(a);
  return radius*(edge+soft*(.87-edge));
}
function grain(c,x,y,size,color,alpha) {
  c.globalAlpha=clamp(alpha,0,1);
  c.fillStyle=color;
  c.beginPath();c.arc(x,y,size,0,tau);c.fill();
}
function silk(c,points,width,ink,strength) {
  c.globalAlpha=clamp(strength,0,1);
  c.strokeStyle=ink;c.lineWidth=width;
  c.beginPath();c.moveTo(points[0],points[1]);c.bezierCurveTo(...points.slice(2));c.stroke();
}

// 汐 · Keep the chart colour as the pigment. Warm highlights and cooler
// shadows work with custom colours as well as the two voices in 离乡.
function xiInks(color) {
  const rgb=parseInt(color.slice(1),16);
  function tint(r,g,b,t) {
    const mix=(v,w)=>Math.round(v+(w-v)*t);
    return "rgb("+mix(rgb>>16,r)+","+mix(rgb>>8&255,g)+","+mix(rgb&255,b)+")";
  }
  return [tint(10,21,41,.87),tint(16,31,53,.76),tint(18,53,74,.44),
    tint(232,202,169,.14),tint(255,233,183,.56),tint(255,248,217,.94)];
}

// Draw in units of one note radius. The common silhouette, flow, approach
// and hit timing stay outside this pass, including for orbiting notes.
function xiSurface(c,o,r,rim,value,wave,feel,energy) {
  const ink=xiInks(o.color);
  const width=clamp(r*.085,1.1,2.4);
  line(c,ink[0],width+1.35,value*.78,rim);
  c.save();
  c.clip();
  c.scale(r,r);
  const wash=c.createLinearGradient(-.45,-1,.42,1);
  for(const [t,k] of [[0,4],[.42,3],[.8,1],[1,2]]) wash.addColorStop(t,ink[k]);
  c.fillStyle=wash;
  c.globalAlpha=value*.84;
  c.fillRect(-1.6,-1.6,3.2,3.2);
  function face(k,...points) {
    c.beginPath();
    for(let i=0;i<points.length;i+=2) c.lineTo(points[i],points[i+1]);
    c.fillStyle=ink[k];c.globalAlpha=value;c.fill();
  }
  // Both edges meet at a point, like the sea reflections in the landscape.
  function band(k,x,y,mx,my,ex,ey,w,alpha=1) {
    const dx=ex-x,dy=ey-y,s=w/Math.hypot(dx,dy),u=-dy*s,v=dx*s;
    c.beginPath();c.moveTo(x,y);
    c.bezierCurveTo(mx+u,my+v,mx+.4*u,my+.4*v,ex,ey);
    c.bezierCurveTo(mx-.25*u,my-.25*v,mx-.8*u,my-.8*v,x,y);
    c.fillStyle=ink[k];c.globalAlpha=value*alpha;c.fill();
  }
  if(o.material==="filament") {
    const h=wave*.18;
    band(2,-1.43,.12,-.21,-1.35+h,1.42,.01,.22,.66);
    band(3,-1.47,.12,-.24,-.63+h,1.48,.09,.17,.84);
    band(5,-1.42,.04,-.31,-.38+h,1.43,0,.065);
    band(3,-1.43,0,.04,.99-h,1.42,-.06,.19,.78);
    band(4,-1.47,-.05,.21,.7-h,1.42,-.04,.06,.91);
    band(4,-.75,.72,-.08,1.01-h,1.35,-.04,.043);
    band(4,-1.4,.03,-.37,-1.25+h,.85,-.33,.054);
  } else if(o.material==="pulse") {
    const h=.11*wave+.16*feel;
    band(4,-1.55,-.3,-.43,-.81+h,1.7,-.64,.24,.75);
    band(5,-1.47,-.14,-.3,-.38+h,1.52,-.34,.065);
    band(2,-1.75,.5,.15,.09-h,1.54,.16,.42,.93);
    band(1,-1.67,.92,.12,.43-h,1.52,.56,.32,.82);
    band(3,-1.73,.85,.39,.26-h,1.4,.56,.07);
  } else if(o.material==="crystal") {
    const ridge=.08*wave;
    face(4,-1,.51,.02,-1.06,-.14+ridge,-.05,-.42,.32,-.38,.11);
    face(1,.01,-1,.07+ridge,-.12,.6,.56,-.21,.55);
    face(2,.09,-.73,.49,-.02,.3,-.11,.7,.53,.48,.36);
    face(5,-.86,.5,.04,-1.12,-.29+ridge,-.12,-.35,-.14);
    band(3,-.49,.6,-.05+ridge,.19,0,-.94,.13);
    band(5,-.37,.54,-.01+ridge,.09,.01,-.71,.035);
  } else if(o.material==="drop") {
    const h=.19*wave;
    band(3,-1.21,.33,-.19,.95+h,1.13,-.74,.28);
    band(4,-1.15,-.03,-.14,.57+h,.97,-.78,.16);
    band(5,-1.05,-.03,-.49,.28+h,.68,-.29,.055);
    band(3,-.6,1.16,.24,.55-h,1.14,.39,.18,.92);
    band(4,-.72,.62,.12,.83-h,1.02,-.16,.04);
    band(4,-1,.4,-.51,-.91+h,.52,-.88,.075);
  }
  c.fillStyle=ink[5];c.globalAlpha=value*(.28*energy+.12*feel);
  c.fillRect(-1.6,-1.6,3.2,3.2);
  c.restore();
  const edge=c.createLinearGradient(-r,-r,r,r);
  edge.addColorStop(0,ink[5]);edge.addColorStop(.36,ink[5]);
  edge.addColorStop(.59,ink[3]);edge.addColorStop(1,ink[3]);
  line(c,edge,width,value,rim);
}

export function paintPointSkin(c,o,x,y,selected,frame={}) {
  const {figure:shape,material:kind,color}=o;
  const beat=o.beat??.5,live=frame.motion===true;
  const time=frame.time??0,lead=o.at-time;
  const flow=(o.skinFlow??60)/100;
  const alpha=c.globalAlpha*(o.opacity??100)/100;
  const r=o.size*.5,n=sides[shape];
  const phase=live?time*4.7+o.at*2.3:0;
  const near=live?clamp(1-Math.abs(lead)/beat,0,1):0;
  const feel=near*near*flow;
  const tug=clamp(((frame.y??y)-y)/56,-1,1)*feel;
  const seed=rnd(o.at+23.7);
  const energy=frame.echo??0;
  const gather=live && o.gatherBeats ? clamp((lead-.38*beat)/Math.min(1.65,o.gatherBeats*beat),0,1):0;
  const ink=selected?"#ffe5b1":"#fffef1";
  const value=alpha*(1-gather*gather);
  const softness=kind==="drop" ? .5:kind==="pulse" ? .12:0;
  const theta0=shape==="square"?Math.PI*.25:0;
  const tail=Math.min(o.clearance??140,(o.streamLength??32)*1.35)*(live?1:.35);
  c.save();
  c.translate(x,y);
  c.lineCap="round";c.lineJoin="round";
  if(gather>0) {
    for(let i=0;i<9;i++) {
      const a=tau*(i/9+.18*gather),length=(70+90*rnd(i+seed))*gather;
      const dx=Math.sin(a)*length,dy=Math.cos(a)*length*.7;
      silk(c,[dx,dy,dx*.55-dy*.45,dy*.55+dx*.35,dx*.18,dy*.1,0,0],
        1,i%3?color:ink,alpha*.68*Math.sin(gather*Math.PI));
    }
  }
  if(tail>1 && value>0) {
    const count=kind==="filament"?5:3;
    const fade=c.createLinearGradient(0,0,tail+r*.55,0);
    fade.addColorStop(0,color+"08");fade.addColorStop(.25,color);fade.addColorStop(1,color+"00");
    for(let i=0;i<count;i++){
      const k=i-(count-1)*.5,dy=k*r*.38;
      const bend=flow*(r*.52*Math.sin(phase*.8+k*.64)+k*2)-tug*12;
      silk(c,[r*.45,dy,tail*.28,dy*1.8+bend,tail*.7,dy*.7-bend*.7,tail+r*.55,dy*2+bend],
        1.1,fade,value*(i===1 ? .46:.3));
    }
  }
  const squeeze=kind==="pulse"?1-.19*feel:1;
  c.transform(squeeze,0,-.09*tug,squeeze,0,0);
  const path=(scale,k=0)=>{
    const points=[];
    const steps=n*(shape==="circle"?4:10);
    for(let i=0;i<=steps;i++){
      const a=theta0+tau*i/steps;
      const flex=Math.sin(a*3+phase+k)*flow;
      const bow=Math.sin(Math.PI*(i*n/steps))**2;
      const wobble=kind==="filament"?bow*(.17*k+.1*flex):
        kind==="drop" ? .084*flex:kind==="pulse" ? .055*bow:0;
      const radius=r*scale*(contour(shape,a,softness)+wobble);
      points.push([Math.sin(a)*radius,-Math.cos(a)*radius]);
    }
    return points;
  };
  const rim=path(1);
  c.globalAlpha=value;
  if(frame.character==="汐" && ["filament","pulse","crystal","drop"].includes(kind)) {
    haze(c,0,0,r*2.6,r*2.6,color,.13+.22*feel+.4*energy);
    xiSurface(c,o,r,rim,value,Math.sin(phase)*flow,feel,energy);
    if(selected) line(c,ink,1.4,1,path(1.16));
    c.restore();
    return;
  }
  haze(c,0,0,r*2.6,r*2.6,color,.18+.22*feel+.4*energy);
  c.beginPath();
  for(const p of rim)c.lineTo(...p);
  c.closePath();
  const wash=c.createLinearGradient(-r,-r,r*.65,r*1.15);
  wash.addColorStop(0,color+"c0");wash.addColorStop(.44,color+"26");
  wash.addColorStop(.67,color+"48");wash.addColorStop(1,color+"a0");
  c.fillStyle=wash;c.globalAlpha=value*(kind==="filament" ? .3:.85);c.fill();
  c.save();c.clip();
  if(kind==="crystal") {
    const coreX=r*(-.22+.16*Math.sin(phase)*flow), coreY=r*(.2+tug*.24);
    for(let i=0;i<n;i++) {
      const a=rim[i*(rim.length-1)/n],b=rim[(i+1)*(rim.length-1)/n];
      c.beginPath();c.moveTo(...a);c.lineTo(coreX,coreY);c.lineTo(...b);c.closePath();
      c.fillStyle=i%2?color:ink;
      c.globalAlpha=value*(.19+.16*Math.cos(phase+i*2)*flow);c.fill();
      line(c,ink,.8,value*.54,[a,[coreX,coreY]]);
    }
    const glint=flow*Math.sin(phase)*r;
    line(c,ink,1.4,value*.67,[[glint-r*.67,-r*1.5],[glint+r*.67,r*1.5]]);
  } else if(kind==="pulse") {
    for(let k=0;k<3;k++) {
      const t=k/3+.12*flow*Math.sin(phase+k*1.1);
      line(c,k===1?ink:color,1.15,value*(.77-t*.52),path(.81-.6*t));
    }
  } else if(kind==="drop") {
    const b=Math.cos(phase)*flow;
    ellipse(c,-r*.32,-r*.36,r*.24,r*.14,ink,value*.86,r*.13);
    silk(c,[-r,.09*r,-r*.22,r*(.68+b*.26),r*.51,r*.65,r,-r*.15],r*.14,ink,value*.86);
    silk(c,[-r,.22*r,0,r*(1.1+b*.18),r*.6,r*.72,r,0],r*.08,color,value*.98);
  } else if(kind==="dust") {
    for(let i=0;i<34;i++){
      const a=tau*rnd(i+4)+phase*flow*(.22+rnd(i)*.35),d=r*Math.sqrt(rnd(i+8.4));
      grain(c,d*Math.cos(a),d*Math.sin(a),.5+rnd(i+2.3)*1.05,i%4?color:ink,value*.82);
    }
  }
  c.restore();
  if(kind==="filament") {
    for(const k of [-2,-1,1,2])line(c,k===-1?ink:color,1,value*.57,path(1,k));
  }
  const outline=c.createLinearGradient(-r,-r,r,r);
  outline.addColorStop(0,ink);outline.addColorStop(.38,color);outline.addColorStop(.85,color);outline.addColorStop(1,ink);
  line(c,outline,selected?2.6:1.6,value,rim);
  const core=r*(.1+.07*feel+.08*energy);
  grain(c,0,tug*r*.18,Math.max(1.3,core),ink,value);
  const p=(.18+phase*.053*flow+seed)%1;
  const spark=rim[Math.floor(p*(rim.length-1))];
  grain(c,...spark,1.35,ink,value*.91);
  if(selected) line(c,ink,1.4,1,path(1.16));
  c.restore();
}

// This thread belongs to a pair, not to the whole path. Pull its left end
// toward the bird after contact, then dissolve it before the next attack.
export function pointResonance(c,o,x,y,time,run,motion) {
  const prev=o.predecessor;
  if(!prev || prev.at<run.from) return 0;
  const dt=time-prev.at, span=o.at-prev.at;
  const hit=run.results.get(prev.id)>=0;
  const progress=clamp(dt/span,0,1);
  const echo=hit?Math.sin(progress*Math.PI):0;
  if(o.resonance!=="thread" || (dt>0 && !hit)) return echo;
  const start=hit?PLAYER:x-span*SPEED;
  const sy=hit?run.y:prev.y;
  const length=x-start;
  if(length<10) return echo;
  const wave=motion?Math.sin(time*6+prev.at)*8:0;
  const strength=.34*Math.min(prev.opacity,o.opacity??100)/100*(1-progress);
  c.save();
  silk(c,[start,sy,start+length*.36,sy+wave+11,x-length*.34,y-wave-9,x,y],1.1,o.color,strength);
  c.restore();
  return echo;
}

export function paintRelease(c,e,age,motion,density) {
  const o=e.item;
  if(!motion || o.type!=="point" || !o.material || o.material==="plain" || o.timbre==="none")return;
  const u=age/Math.min(.4,o.feedbackSeconds);
  if(u<0 || u>=1)return;
  const strength=(1-u)**2*density*(o.feedbackPower??100)/100;
  const slip=clamp(((e.contactY??o.y)-o.y)/42,-1,1);
  const speed=clamp((e.incomingVy??0)/500,-1,1.8);
  c.save();
  for(let i=-2;i<=2;i++){
    const side=i*.5, bend=(side-slip)*ease(u)*32;
    const x=-u*(64+30*rnd(i+4)),y=bend+speed*u*26;
    silk(c,[x,y,x*.53,bend*.88+speed*u*16,x*.13,side*7,0,0],1.3,
      i?o.color:"#fffdf4",strength*.88);
  }
  c.restore();
}

export function paintStringWake(c,e,time,position,motion) {
  const o=e.item, age=time-e.t;
  if(!motion || o.type!=="string" || !o.stringWake || o.stringWake==="off" || age<0)return;
  const end=o.outlet;
  const u=age/(end?end.at-e.t+.36:.76);
  if(u>1)return;
  const start=position(e.t),x=end?position(end.at):start+145;
  const power=Math.sin(Math.PI*u)**.6*(o.feedbackPower??100)/100;
  c.save();
  const ink=c.createLinearGradient(start,0,x,0);
  ink.addColorStop(0,o.color+"00");ink.addColorStop(.22,o.color);ink.addColorStop(1,end?.color??o.color+"00");
  for(let i=-4;i<=4;i++){
    const t=i/4;
    const drift=18*Math.sin(age*8+t*2),dy=o.span*t*.42;
    const destY=end?end.y+t*end.radius*.72:e.y+t*42+drift;
    const dx=x-start;
    const f=ease(clamp(u*1.9,0,1));
    const points=[];
    for(let j=0;j<=24;j++){
      const a=f*j/24,b=1-a;
      points.push([start+dx*a,b*b*(e.y+dy)+2*a*b*(e.y+dy+drift+t*24)+a*a*destY]);
    }
    line(c,ink,i%3?1:1.8,power*.8,points);
  }
  c.restore();
}
