import {PLAYER} from "./project.mjs";
const mod=(x,n)=>x-Math.floor(x/n)*n;
const random=i=>mod(Math.sin(i*27.261+74)*20251,1);
const field=Array.from({length:560},(_,i)=>({x:random(i)*1460,y:random(i+613)*820,z:random(i+1423),p:random(i+2043)}));
function haze(ctx,x,y,w,h,color,a) {
  ctx.save();ctx.translate(x,y);ctx.scale(w,h);
  const g=ctx.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0,color);g.addColorStop(1,"transparent");
  ctx.globalAlpha=a;ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
}
export function paintWeather(ctx,{time:t,distance:d,weather:f,settings},run,near) {
  ctx.save();
  if (!near) {
    if (f.fog) haze(ctx,645,462+14*Math.sin(t*.31),1230,237,"#e2f0ee",f.fog*.52);
    if (f.sun) haze(ctx,392,108,469,488,"#fff0a6",f.sun*(.26+.06*Math.sin(.88*t)));
    if (f.lightning) {
      const {first=4.6,interval=10.9}=settings.lightning;
      const age=mod(t-first,interval), strength=t<first ? 0 : f.lightning*Math.exp(-age*6);
      if (strength>.008) {
        const x=270+random(Math.floor((t-first)/interval))*580;
        haze(ctx,x,274,524,401,"#d5efff",strength*.6);
        ctx.globalAlpha=strength;ctx.strokeStyle="#e4faff";ctx.lineWidth=2.4;
        ctx.beginPath();ctx.moveTo(x,113);
        for(let i=1;i<=14;i++) ctx.lineTo(x-i*10+random(i+x)*49,113+24*i);
        ctx.stroke();
      }
    }
    if (f.cloud) for(const a of field.slice(0,12)) {
      haze(ctx,mod(a.x*2-d*(62+36*a.z),1960)-330,a.y,224+106*a.z,30+63*a.p,"#f8fcfd",.34*f.cloud);
    }
  }
  const fast=run.diveBlend+(t-run.dash<.125 ? 1 : 0);
  const slope=Math.tan((settings.rain.angle ?? 37.6)*Math.PI/180);
  const dropLength=(settings.rain.length ?? 100)/100;
  ctx.fillStyle=ctx.strokeStyle="#d6efff";
  if (f.rain || f.snow || f.dust || f.speed) for(const [i,a] of field.entries()) {
    if (near!==(a.z>.82)) continue;
    const z=.35+a.z, y=mod(a.y+t*608*z,820)-50;
    if (f.rain) {
      const x=mod(a.x-((d-t)*345+t*slope*608)*z,1460)-90;
      const len=(10+26*a.p)*z*dropLength;
      ctx.globalAlpha=f.rain*(near ? .32 : .44);
      ctx.lineWidth=near ? 1.25 : .85;ctx.beginPath();ctx.moveTo(x,y);
      ctx.lineTo(x-len*(slope+.43*run.diveBlend),y+len);ctx.stroke();
    }
    if ((f.snow || f.dust) && i<284) {
      const x=mod(a.x-d*188*z,1460)-90;
      if (f.snow) {
        ctx.globalAlpha=f.snow*.74;ctx.beginPath();
        ctx.arc(x+23*Math.sin(t+a.p*22),mod(a.y+t*78*z,820)-50,2.5*z,0,6.29);ctx.fill();
      }
      if (f.dust) {
        ctx.globalAlpha=f.dust*(.42+.33*Math.sin(a.x+t*2));
        ctx.fillStyle="#ffe7ad";ctx.fillRect(x,a.y+10*Math.sin(a.x+t),3*z,2*z);ctx.fillStyle="#d6efff";
      }
    }
    if (f.speed && i<90 && (a.y<145 || a.y>567)) {
      ctx.globalAlpha=f.speed*(.08+.27*fast);
      ctx.fillRect(mod(a.x-d*985,1460)-90,a.y,68+89*a.p,1.5);
    }
  }
  if (near && f.spray && run.y>524) {
    for(const a of field.slice(0,74)) {
      const age=mod(t+a.p,.56);
      ctx.globalAlpha=(1-age/.56)*f.spray*Math.min(1,(run.y-524)/54);
      ctx.fillRect(PLAYER-12-age*(290+240*a.z),run.y+18-354*a.z*age+620*age*age,2.6,2);
    }
  }
  ctx.restore();
}
