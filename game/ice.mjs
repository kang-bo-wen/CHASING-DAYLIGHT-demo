// 离乡 · two print passes of the same glacier. Geometry is locked to the musical reveal.
// The camera travels along the shore. Its near field follows the player's actual motion.
const {sin,cos,PI}=Math;
const mod=(x,n)=>x-n*Math.floor(x/n);
const random=i=>mod(sin(64.13*i+2.61)*61673,1);
const clamp=x=>Math.max(0,Math.min(1,x));
const ease=x=>clamp(x)**2*(3-2*clamp(x));
const mix=(a,b,u)=>a+(b-a)*u;
const rgb=(a,b,t)=>"rgb("+a.map((v,i)=>Math.round(mix(v,b[i],t))).join(",")+")";
const horizon=468,sunX=782,radius=61;
export function iceProjection(age) {
  // The last edge is at u=1425 on the sheet. Its silhouette grazes the disc at the drop.
  const edge=sunX+radius-6.8*age;
  return {x:edge-1425,edge,sunY:401+age*.35+58*ease((age-13)/57),
    exposure:ease(age/4.8), warm:ease((age+58)/64), late:ease((age-33)/39)};
}
function path(c,points,ink,alpha=1) {
  c.globalAlpha=alpha;c.fillStyle=ink;c.beginPath();
  for(const p of points)c.lineTo(...p);
  c.closePath();c.fill();c.globalAlpha=1;
}
function gradient(c,y,b,colors) {
  const g=c.createLinearGradient(0,y,0,b);
  colors.forEach((s,i)=>g.addColorStop(i/(colors.length-1),s));return g;
}
function light(c,x,y,w,h,color,alpha) {
  c.save();c.translate(x,y);c.scale(w,h);
  const g=c.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0,color);g.addColorStop(1,color+"00");
  c.fillStyle=g;c.globalAlpha=alpha;c.fillRect(-1,-1,2,2);c.restore();
}
function canvas(w,h) {
  const b=document.createElement("canvas");b.width=w;b.height=h;
  return b.getContext("2d");
}
let texture,upper;
function paper(c) {
  if(!texture){
    const p=canvas(512,512), image=p.createImageData(512,512);
    for(let i=0;i<512*512;i++){
      const v=128+152*(random(i)-.5)+19*cos(i%512*1.7+(i>>9)*.83);
      image.data.set([v,v,v,255],4*i);
    }
    p.putImageData(image,0,0);texture=p.canvas;
  }
  c.save();c.globalCompositeOperation="overlay";c.globalAlpha=.19;
  c.fillStyle=c.createPattern(texture,"repeat");c.fillRect(0,0,1280,720);c.restore();
}
function sky(c,s,f) {
  const {sunY,warm,late}=s, t=f.time;
  const air=gradient(c,0,horizon,[
    rgb([17,51,85],[48,39,86],warm),rgb([47,102,134],[135,66,111],warm),
    rgb([114,168,181],[221,86,93],warm),rgb([255,190,139],[255,111,49],warm),rgb([255,227,161],[255,165,64],warm)]);
  c.fillStyle=air;c.fillRect(0,0,1280,horizon);
  light(c,sunX,sunY,619,425,"#ffc762",.63);
  light(c,sunX,sunY,297,252,"#ffdd79",.62);
  for(let i=0;i<23;i++){
    const a=PI*(1.01+random(i)*.97)+.035*sin(t*.061+i), b=a+.014+random(i+64)*.083;
    path(c,[[sunX,sunY],[sunX+1100*cos(a),sunY+1100*sin(a)],[sunX+1100*cos(b),sunY+1100*sin(b)]],"#ffedab",.025+.055*random(i+4));
  }
  if (s.age>=0) {
    c.fillStyle="#fffde0";c.beginPath();c.arc(sunX,sunY,radius,0,2*PI);c.fill();
  }
  const drift=26+Math.min(288,t*.81);
  c.drawImage(f.atlas,0,960,3200,936,-drift,0,1600,468);
  for(let i=0;i<63;i++){
    const x=mod(random(i+90)*1550-t*(1+random(i)*1.34),1550)-245;
    const y=305+random(i+17)*159, w=22+random(i+26)*195;
    path(c,[[x,y],[x+w*.45,y-1-random(i)*4],[x+w,y-2],[x+w*.65,y+1]],i%3 ? "#fff1a9":"#eb694c",.21+.44*random(i+2));
  }
  // Haze-separated ridges share the horizon, leaving an open channel to the west.
  for(let j=0;j<2;j++) {
    const pts=[[0,horizon]];
    for(let x=-10;x<=1300;x+=9) {
      const k=x+t*(.52+.44*j);
      const h=clamp((Math.abs(x-sunX)-100)/290)*(14+12*j+10*sin(.034*k)+9*cos(.012*k)+6*sin(.07*k)+7*random(x));
      pts.push([x,horizon-h]);
    }
    path(c,[...pts,[1300,horizon]],j ? "#4d6389":"#a26980",.31);
  }
  c.globalAlpha=.63;
  c.drawImage(f.atlas,0,0,2870,938,1290-1.82*(t-120),horizon-137,421,138);
  c.globalAlpha=1;
  c.drawImage(f.atlas,0,0,2870,938,s.x,3,1435,469);
  if (late) {c.globalAlpha=late*.28;c.fillStyle="#36184f";c.fillRect(0,0,1280,horizon);c.globalAlpha=1;}
  light(c,620,465,1160,67,"#ffc895",.21);
  if(s.exposure>0){
    const flare=Math.exp(-s.age*.42);
    const x=Math.max(sunX,s.edge);
    light(c,x,sunY,228+flare*260,174+flare*179,"#ffbd54",.14*s.exposure+.41*flare);
    light(c,x,sunY,475,26,"#ffe5a3",.39*flare);
    light(c,x,sunY,97,90,"#fffab6",.74*flare);
  }
}
const scratches=Array.from({length:1590},(_,i)=>({
  x:random(i+50),p:random(i+88),z:random(i+111),w:random(i+515),phi:random(i+400)*6.28
}));
function ocean(c,s,f) {
  const {time,distance,amount}=f, t=time*amount;
  c.save();c.beginPath();c.rect(0,horizon,1280,720-horizon);c.clip();
  c.fillStyle=gradient(c,horizon,720,[rgb([120,181,181],[255,169,95],s.warm),
    rgb([30,100,131],[132,72,107],s.warm),rgb([14,45,77],[42,39,79],s.warm),"#0b1e3d"]);
  c.fillRect(0,horizon,1280,252);
  // Reflect the actual visible sky and occluders in short, independently sloped wave facets.
  const scale=upper.canvas.width/1280;
  for(let i=0;i<180;i++){
    const p=i/180, h=1+Math.ceil(p*2), y=i*(.55+.86*p);
    const dx=(1+34*p)*(sin(i*4.8+t*2.2)+.55*sin(i*.46-t*2));
    const sy=horizon-2-y*(.67+.28*sin(i*2.1+t*.95));
    c.globalAlpha=.82*(1-p*.78);
    c.drawImage(upper.canvas,0,sy*scale,1280*scale,h*scale,dx,horizon+y,1280,h+1);
  }
  c.globalAlpha=1;
  const glint=s.exposure*(1-.44*s.late);
  if(glint) light(c,782,490,165,323,"#ff962b",.78*glint);
  const ink=["#092044","#367994","#ffb078","#95c8d0","#191f45","#ffd496"];
  for(const [i,a] of scratches.entries()){
    const y=2+249*a.p*a.p, mag=y/10;
    const x=mod(1510*a.x-distance*12*mag,1510)-150;
    const z=horizon+y+mag*.16*sin(a.phi+t*1.54), w=(6+36*a.w)*(1+mag*.11);
    c.fillStyle=ink[i%ink.length];
    c.globalAlpha=(.1+.45*a.z)*(.74+.25*sin(a.phi+time*2.7));
    c.beginPath();c.moveTo(x,z);c.lineTo(x+w*.5,z-1-a.p*2.7);c.lineTo(x+w,z-1);c.lineTo(x+w*.36,z+.7);c.fill();
  }
  if(glint)for(let i=0;i<420;i++){
    const p=random(i+12), k=2.3*t+i*72.6;
    const x=782+(random(i+32)-.5)*(59+p*214)+sin(k*.42)*p*17;
    const y=horizon+p*258+sin(k*.67)*p*3;
    const w=3+(13+p*59)*random(i+9);
    c.globalAlpha=glint*(.6+.4*cos(k));
    c.fillStyle=i%4===0 ? "#ffad45" : i%3 ? "#fffab6" : "#ffda72";
    c.fillRect(x-w*.5,y,w,1+p*3.5);
  }
  c.globalAlpha=1;
  for(let j=0;j<5;j++){
    const depth=100+j*34, u=depth/11;
    const surface=x=>horizon+depth+u*(.38*sin(x/u*.44+distance*5.28+t*2.08+j*2)+.15*sin(x/u*.97+distance*11.64+t*3.08));
    const pts=[];
    for(let x=0;x<=1280;x+=8)pts.push([x,surface(x)]);
    path(c,[...pts,[1280,730],[0,730]],"#131939",.16);
    for(let i=0;i<40;i++) {
      const x=mod(random(i+61*j)*1470-distance*12*u,1470)-140,w=24+random(6*i)*93;
      c.beginPath();
      for(let x1=x;x1<=x+w;x1+=6)c.lineTo(x1,surface(x1));
      c.strokeStyle=s.exposure && Math.abs(x-760)<130 ? "#ffbd7377" : "#80bfcb5c";c.lineWidth=1.5;c.stroke();
    }
  }
  // Rafts are small compared with the berg, magnified at the same rate as the water under them.
  for(let i=0;i<22;i++){
    const dy=12+random(i+97)**3*206;
    const x=mod(2130*random(i+16)-distance*12*dy/10,2130)-405;
    const y=horizon+dy+dy*.013*sin(t*1.4+i), w=(.67+random(i+19))*dy;
    if(x+w<0 || x>1280)continue;
    c.save();c.translate(x,y);c.scale(w/200,w/200);
    path(c,[[0,0],[58,-5],[190,1],[210,9],[157,12],[60,10]],"#08263f",.56);
    path(c,[[0,0],[37,-11],[127,-13],[164,-8],[200,-2],[137,4],[31,3]],rgb([163,215,228],[251,160,135],s.warm));
    path(c,[[0,0],[76,2],[128,-3],[185,0],[200,-2],[149,8],[53,6]],"#286080");
    path(c,[[54,-10],[73,-13],[90,-23],[143,-10],[117,-3]],"#5e93b0");
    path(c,[[90,-23],[137,-13],[173,-7],[144,-6],[126,-9]],"#ffedb3");
    c.restore();
  }
  c.restore();
}
export function paintIce(ctx,f) {
  const age=f.time-f.reveal, s={...iceProjection(age),age};
  const scale=ctx.canvas.width>=2560 ? 2 : 1;
  if(upper?.canvas.width!==1280*scale) {
    upper=canvas(1280*scale,horizon*scale);upper.scale(scale,scale);
  }
  sky(upper,s,f);
  ctx.save();
  const shock=f.localTime>=0 && f.animation==="icewall" ? Math.exp(-4.4*f.localTime)*f.amount : 0;
  const zoom=1+.038*shock;
  ctx.translate(640,360);ctx.scale(zoom,zoom);
  ctx.translate(-640+shock*3*sin(f.localTime*42),-360+shock*4*sin(f.localTime*33));
  ctx.drawImage(upper.canvas,0,0,1280,horizon);
  ocean(ctx,s,f);
  if(shock>.001) {
    ctx.fillStyle="#fff3ce";ctx.globalAlpha=.31*shock;ctx.fillRect(0,0,1280,720);ctx.globalAlpha=1;
  }
  ctx.restore();
  paper(ctx);
}
