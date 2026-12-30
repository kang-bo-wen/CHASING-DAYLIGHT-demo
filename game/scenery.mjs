import {paintIce} from "./ice.mjs";
import {layerMatches} from "./atmosphere.mjs";
// Side-on tracking camera. World distances are metres, projection is in 1280×720 units.
const horizon=488, focal=830, altitude=9, speed=12;
const {sin,cos,PI}=Math;
const mod=(x,w)=>x-w*Math.floor(x/w);
const rand=n=>mod(sin(n*74.231)*48413,1);
const palette={
  overcast:["#15364b","#275c70","#589095","#d6e0ce","#0f2a40"],
  storm:["#0e213c","#1a425e","#376c80","#b5d4df","#0b1932"],
  sunset:["#283353","#63506b","#aa696d","#ffcc96","#1d2948"]
};
export const parallax=(distance,depth)=>distance*speed*focal/depth;
export const shoreOffset=distance=>parallax(distance,7400);
function glow(ctx,x,y,r,color,a) {
  const g=ctx.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color);g.addColorStop(1,"transparent");
  ctx.globalAlpha=a;ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);ctx.globalAlpha=1;
}
function light(ctx,{time,amount}) {
  const x=590+390*sin(time*.13), g=ctx.createLinearGradient(x-340,0,x+240,200);
  g.addColorStop(0,"transparent");g.addColorStop(.48,"#fff2bd");g.addColorStop(1,"transparent");
  ctx.globalAlpha=.12*amount;ctx.fillStyle=g;ctx.fillRect(0,0,1280,720);
}
function beacon(ctx,x,t,amount) {
  const turn=cos(t*1.09), peak=Math.exp(-50*turn*turn), span=turn*540;
  const g=ctx.createLinearGradient(x,230,x+span,230);
  g.addColorStop(0,"#fff4ae");g.addColorStop(1,"#ffeab800");
  ctx.globalAlpha=.32*amount*Math.abs(turn);ctx.fillStyle=g;
  ctx.beginPath();ctx.moveTo(x,230);ctx.lineTo(x+span,208);ctx.lineTo(x+span,306);ctx.fill();
  glow(ctx,x,230,39+64*peak,"#ffd382",.57+.38*peak*amount);
  ctx.fillStyle="#fffcd9";ctx.fillRect(x-4,226,8,7);
}

// Looking across a horizontal water plane, magnification is (y − horizon)/camera height.
// Each component propagates with deep-water dispersion ω² = gk, independently of camera speed.
const waves=[38,17,8].map((length,i)=>{
  const k=2*PI/length;
  return {k,omega:Math.sqrt(9.81*k),a:[.48,.2,.09][i]};
});
function height(x,t,phase) {
  let y=0;
  for (const w of waves) y+=w.a*sin(w.k*x+w.omega*t+phase*w.k);
  return y;
}
const glints=Array.from({length:1100},(_,i)=>{
  const p=rand(i+80);
  return {p,x:rand(i+19),a:rand(i+71),tone:i%4,l:rand(i+9),phase:i*1.337};
});
function ocean(ctx,{atlas,time,distance,amount,animation,weather},offset) {
  const colors=palette[animation], [deep,mid,bright,foam,shadow]=colors;
  const storm=animation==="storm", gold=animation==="sunset";
  const chop=(storm ? 1.35 : gold ? .48 : .74)*amount*(.85+.22*weather.wind);
  ctx.save();ctx.beginPath();ctx.moveTo(0,horizon);ctx.lineTo(717-offset,horizon);
  ctx.lineTo(920-offset,516);ctx.lineTo(1150-offset,534);ctx.lineTo(1280,534);
  ctx.lineTo(1280,720);ctx.lineTo(0,720);ctx.clip();
  const wash=ctx.createLinearGradient(0,horizon,0,720);
  wash.addColorStop(0,bright);wash.addColorStop(.48,mid);wash.addColorStop(1,deep);
  ctx.fillStyle=wash;ctx.fillRect(0,horizon,1280,235);
  for (const a of glints) {
    const dy=3+185*a.p*a.p, scale=dy/altitude;
    const x=mod(1510*a.x-distance*speed*scale,1510)-125;
    const y=horizon+dy+chop*scale*.16*sin(a.phase+time*1.88);
    const l=3+a.l*(12+scale*3), shine=Math.abs(x-406)<(21+a.p*96)*a.a;
    ctx.fillStyle=shine&&!storm ? gold ? "#fff9b0" : "#f8dbb2" : colors[a.tone];
    ctx.globalAlpha=(.12+.49*a.a)*(1+.4*sin(a.phase+time*2.3));
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+l*.6,y-.6-a.p*3);ctx.lineTo(x+l,y-1);ctx.lineTo(x+l*.45,y+1);ctx.fill();
  }
  if (gold) {
    for(let i=0;i<195;i++) {
      const p=i/195, x=405+(rand(i+71)-.5)*(49+170*p)+9*sin(time*2+i);
      ctx.globalAlpha=.68+.3*cos(time*2.7+i);
      ctx.fillStyle=i%3 ? "#ffe497" : "#fffbc8";ctx.fillRect(x,horizon+164*p,4+rand(i)*51,1+2*p);
    }
  }
  ctx.restore();
  for (let j=0;j<7;j++) {
    const y=579+j*27, scale=(y-horizon)/altitude, phase=j*17.2;
    const surface=x=>y+scale*chop*height(x/scale+distance*speed,time,phase);
    ctx.beginPath();
    for(let x=-4;x<=1290;x+=7) ctx.lineTo(x,surface(x));
    ctx.lineTo(1290,730);ctx.lineTo(-4,730);ctx.closePath();
    ctx.fillStyle=j%2 ? deep : shadow;ctx.globalAlpha=.78;ctx.fill();
    ctx.lineWidth=1.9;ctx.strokeStyle=bright;ctx.stroke();
    for (let i=0;i<68;i++) {
      const x=mod(1430*rand(i+99*j)-distance*speed*scale,1430)-115;
      const y0=surface(x)+5+(i%6)*4;
      ctx.globalAlpha=.17+.23*rand(i+j);ctx.strokeStyle=i%5===0 ? foam : i%2 ? mid : bright;
      ctx.lineWidth=.7+rand(17*i)*1.5;
      ctx.beginPath();ctx.moveTo(x,y0);
      const length=16+rand(i+100)*70;
      for(let d=8;d<length;d+=8) ctx.lineTo(x+d,surface(x+d)+5+(i%6)*4);
      ctx.stroke();
    }
    ctx.globalAlpha=1;
    // Breaking crests form, throw spray and dissipate as successive waves pass.
    if ((j===0 && storm) || j===4 || j===6) {
      const span=1120;
      for(let n=0;n<3;n++) {
        const pos=(n+.3)*span+j*334-(distance*speed+3.4*time)*scale;
        const x=mod(pos,span*3)-630;
        if (x>1280) continue;
        const age=time*.91+j*1.64+n*2;
        const h=(storm ? 115 : 68)*(.76+.24*sin(age))*amount;
        const w=455+j*21, foot=surface(x+w*.6)+14;
        ctx.drawImage(atlas,1320,10,500,200,x,foot-h*1.45,w,h*2);
        ctx.fillStyle=foam;
        for (let s=0;s<36;s++) {
          const u=mod(time*1.57+rand(s),1);
          const px=x+w*(.56+rand(s+5)*.09)-u*(45+65*rand(s+12));
          const py=foot-h*(.92+u*(1-u)*rand(s+11)*1.55)+u*u*27;
          ctx.globalAlpha=(1-u)*.8;ctx.fillRect(px,py,1.8,1.8);
        }
        ctx.globalAlpha=1;
      }
    }
  }
}
function coast(ctx,frame) {
  const {atlas,time,distance,animation,amount}=frame;
  const offset=shoreOffset(distance);
  ctx.drawImage(atlas,0,0,1280,488,0,0,1280,488);
  const drift=parallax(distance,12400)+time*amount*(animation==="storm" ? 3.1 : 1.1);
  const first=Math.floor(drift/1280);
  for (let i=first;i<=first+1;i++) {
    const x=1280*i-drift;
    ctx.save();ctx.translate(x+(i%2 ? 1280 : 0),0);if (i%2) ctx.scale(-1,1);
    ctx.drawImage(atlas,0,500,1280,488,0,0,1281,488);ctx.restore();
  }
  if (animation==="sunset") glow(ctx,405,392,210,"#ffdf85",.22+.07*sin(time*.75)*amount);
  ctx.drawImage(atlas,0,1000,1920,585,-offset,0,1920,585);
  // Extend the far end of the ridge for longer flights, without repeating the tower.
  for(let i=0,x=1920-offset;x<1280;i++,x+=512) {
    if(x< -512) continue;
    ctx.save();ctx.translate(x+(i%2 ? 0 : 512),0);if(!(i%2))ctx.scale(-1,1);
    ctx.drawImage(atlas,1408,1000,512,585,0,0,513,585);ctx.restore();
  }
  if (animation!=="sunset") beacon(ctx,1068-offset,time,amount);
  ocean(ctx,frame,offset);
}
const painters={light,overcast:coast,storm:coast,sunset:coast,icewall:paintIce,sundown:paintIce};
export function paintScene(ctx,cue,frame,base) {
  const {animation,atlas,amount=1}=cue;
  const painter=painters[animation];
  if (!painter || !amount || !frame || !layerMatches(animation,atlas)) {
    base(ctx,cue.bitmap);return;
  }
  ctx.save();
  try {
    if (painter===light) base(ctx,cue.bitmap);
    painter(ctx,{...frame,animation,amount,atlas,localTime:frame.time-cue.time});
  } catch (error) {
    ctx.restore();
    console.warn("场景动画已回退到原画",error);
    base(ctx,cue.bitmap);
    return;
  }
  ctx.restore();
}
