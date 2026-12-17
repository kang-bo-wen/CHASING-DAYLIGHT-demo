import { WIDTH, HEIGHT, PLAYER, SPEED, sceneAt, objectEnd, isDiamond, yOn } from "../../game/project.mjs";
import { seaExitTiming } from "./sea.mjs";

const TAU = Math.PI*2;
const clamp = x => Math.max(0,Math.min(1,x));
const mix = (a,b,t) => a+(b-a)*t;
const mod = (x,n) => (x%n+n)%n;
const noise = n => mod(Math.sin(n*78.233+13.37)*43758.5453,1);
const blend = (a,b,t) => {
  const from=Number.parseInt(a.slice(1),16);
  const to=Number.parseInt(b.slice(1),16);
  const channels=[16,8,0].map(shift=>Math.round(mix((from>>shift)&255,(to>>shift)&255,t)));
  return "rgb("+channels.join(",")+")";
};
function polygon(ctx, points, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for(let i=2;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);
  ctx.closePath();
  ctx.fill();
}
function stroke(ctx,x,y,x2,y2,color,width=1) {
  ctx.strokeStyle=color;
  ctx.lineWidth=width;
  ctx.beginPath();
  ctx.moveTo(x,y);
  ctx.lineTo(x2,y2);
  ctx.stroke();
}
const dashAngle = board => board.direction==="up" ? -Math.PI/2 : board.direction==="down" ? Math.PI/2 : 0;

// Song-specific art is opt-in per scene. The clock comes from the audio, so jumps
// in the editor reconstruct all layers without running a particle simulation.
const ease = (a,b,t) => {
  const k = clamp((t-a)/(b-a));
  return k*k*(3-2*k);
};
const span = (t,a,b,c,d) => ease(a,b,t)*(1-ease(c,d,t));
const bell = (t,c,w) => Math.exp(-(((t-c)/w)**2));
// Time and proximity of the hand-placed lightning strikes.
const strikes = [[23.12,.21],[33.44,.32],[45.45,.42],[48.5,.57],[52.06,.58],
  [54.8,.79],[57.62,.88],[60.06,1],[62.86,.67],[67.55,.81],[72.21,.53],
  [75.08,.86],[79.31,.59],[85.38,.72],[90.06,1],[94.7,.61],[97.56,.69],
  [102.84,.51],[106.12,.79],[113.05,.97],[117.34,.61],[120.07,.74],
  [125.3,.59],[131.35,.96],[134.22,.64],[139.8,.79],[144.48,.89],[148.35,.72]];
export function seaThunderAt(project, previousTime, time) {
  if (time <= previousTime || time-previousTime > .3) return 0;
  const art=sceneAt(project,time).art;
  if (art!=="squall-coast" && art!=="squall-sea") return 0;
  const strike=strikes.findLast(([at, proximity])=>{
    const arrival=at+.11+(1-proximity)*.58;
    return arrival>previousTime && arrival<=time;
  });
  return strike?.[1] ?? 0;
}
function gradient(ctx, x, y, x2, y2, stops) {
  const g = ctx.createLinearGradient(x,y,x2,y2);
  for (const [s,c] of stops) g.addColorStop(s,c);
  return g;
}
function glow(ctx,x,y,r,color,amount) {
  if (amount < .002) return;
  ctx.save();
  ctx.globalAlpha *= clamp(amount);
  const g = ctx.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color);
  g.addColorStop(1,color+"00");
  ctx.fillStyle = g;
  ctx.fillRect(x-r,y-r,r*2,r*2);
  ctx.restore();
}
const waveCuesByProject = new WeakMap();
function waveCues(project) {
  if (waveCuesByProject.has(project)) return waveCuesByProject.get(project);
  const warning = project.events.find(event => event.type === "dialogue" && /前面有巨浪/u.test(event.text));
  let cues = null;
  if (warning) {
    const sunset = project.scenes.find(scene => scene.art === "squall-dusk");
    const end = sunset ? sunset.at - sunset.transition.duration : warning.at + 30;
    const items = project.objects.filter(item => item.at >= warning.at && item.at < end)
      .sort((a,b) => a.at - b.at);
    const crests = [];
    for (const board of items) {
      if (board.type !== "board" || board.direction !== "right") continue;
      const rail = items.find(item => item.type === "rail" && item.at >= board.at
        && item.at - board.at < .42 && Math.abs(item.y - board.y) < 72
        && yOn(item,objectEnd(item)) - item.y > 130);
      if (rail) {
        const previous = crests.at(-1);
        const start = previous ? objectEnd(previous.rail) : warning.at;
        const climb = items.filter(item => item.at >= start && item.at < board.at
          && (isDiamond(item.type) || (item.type === "board" && item.direction === "up")));
        const nodes = climb.map(item => ({ t:item.at, y:item.y }));
        if (previous && nodes[0]?.t !== start) nodes.unshift({t:start,y:yOn(previous.rail,start)});
        nodes.push({ t:board.at, y:board.y });
        crests.push({ board, rail, face:{ shape:"节点曲线", nodes } });
      }
      if (crests.length === 2) break;
    }
    if (crests.length === 2) {
      const secondEnd = objectEnd(crests[1].rail);
      const turn = items.findLast(item => item.type === "board" && item.direction === "up"
        && item.at >= secondEnd && item.at <= secondEnd + 2.5);
      const beat = 60 / project.bpm;
      const turnAt = (turn?.at ?? secondEnd + .9) + beat * .5;
      cues = { warning: warning.at, crests, turnAt, end, beat };
    }
  }
  waveCuesByProject.set(project,cues);
  return cues;
}

function stormExit(project, t, dusk, beat) {
  if (!dusk) return;
  const {start,end,turnEnd,load,lunge,push,breach,peak} = seaExitTiming(dusk,project.bpm,project.phase);
  const take = end>start && dusk.transition.mode==="takeover";
  const turnSpan = turnEnd-start;
  const phase = take ? (t-start)/turnSpan : 0;
  const turn = ease(0,.94,phase);
  const heading = .4*clamp(phase)+.6*ease(.045,1.04,phase);
  const roll = span(phase,0,.28,.36,.81)-.57*span(phase,.56,.88,.91,1.13);
  const jolt = span(phase,0,.18,.75,1.14)*(.65+.35*Math.cos(TAU*(t-start)/beat));
  const brace = take ? span(t,load,push,push,push+beat*.32) : 0;
  const strike = take ? span(t,lunge,breach,breach,peak+.44) : 0;
  const chase = take ? heading*(1-ease(breach,end,t)) : 0;
  const climb = take ? span(t,push,breach,peak-.04,end) : 0;
  const reveal = take ? span(t,breach, end+.06,end+.54,end+2.6) : 0;
  const breakup = ease(breach,end+3.9,t);
  return {
    end, start, lunge, push, breach, peak, take, turn, heading, roll, jolt, chase, brace, strike, climb, reveal,
    passing:take ? breakup : ease(start-.8,end+4.3,t),
    lift:take ? span(t,push+.13,peak,end+.32,end+1.9) : 0,
    clearing:.66*ease(start+Math.min(1,(end-start)*.32),end+.7,t)+.34*ease(breach,end+8,t),
    clouds:ease(load-.7,end+13,t),
    rays:span(t,start-.85,load-.2,end+5,end+21),
    moon:ease(end+3,end+15,t),
    light:ease(end+2,end+24,t),
    haze:span(t,load-.7,peak,end+2.2,end+10),
  };
}

function seaClock(project,t,run,motion,preview=false) {
  const current=sceneAt(project,t);
  if (!["squall-coast","squall-sea","squall-dusk"].includes(current.art)) return;
  const index=project.scenes.indexOf(current);
  const next=project.scenes[index+1];
  const storm=current.art==="squall-sea" ? current
    : current.art==="squall-dusk" ? project.scenes[index-1]
    : next?.art==="squall-sea" ? next : null;
  const duration=storm?.transition.duration ?? 0;
  const u=storm && duration ? clamp(1+(t-storm.at)/duration) : Number(current===storm);
  const take=storm?.transition.mode==="takeover" && t>=storm.at-duration && t<storm.at && duration>0;
  const cue=(key,base)=>project.events.find(e=>e.id===project.cues?.[key])?.at ?? base;
  const gust=t-cue("wind",5.956), ask=t-cue("help",cue("flock",9.185));
  const hurry=t-cue("hurry",45.623), ready=t-cue("ready",52.235);
  const beat=60/project.bpm;
  const dusk=project.scenes.find(scene=>scene.art==="squall-dusk");
  const escape=stormExit(project,t,dusk,beat);
  const clearing=escape?.clearing ?? 0;
  const release=escape?.light ?? 0;
  const squall=ease(.15,.97,u)*(1-clearing);
  const rain=(.04+.13*ease(-.2,.8,gust)+.22*ease(21,40,t)+.61*ease(.02,.87,u))*(1-clearing);
  const dark=(.39+.13*ease(-.2,1,gust)+.16*ease(15,39,t)+.19*ease(-1,5,hurry)+.13*ease(.08,.73,u))
    *(1-clearing*.44)*(1-release);
  const pulse=Math.exp(-mod(t-project.phase,beat)*9);
  const strike=strikes.findLastIndex(([at])=>at<=t);
  const [strikeAt, proximity]=strikes[strike]??[-8,0];
  const age=t-strikeAt;
  const flash=proximity*(Math.exp(-age*7)+.46*bell(age,.14,.046))*(motion?1:.34)*(1-clearing);
  const gustBeat=(.56+.44*Math.sin(t*1.37+1.86*Math.sin(t*.4)))**2;
  const stormAir=span(t,82,102,113,127);
  const waves=waveCues(project);
  const approach=waves ? span(t,waves.warning-5,waves.warning+.08,waves.turnAt-.2,waves.turnAt+1.2) : 0;
  const turnBeat=waves ? (t-waves.turnAt)/waves.beat : 0;
  const yaw=waves ? ease(.24,3.86,turnBeat) : 0;
  const turning=waves ? Math.sin(Math.PI*yaw) : 0;
  const surfing=waves ? yaw*(1-(escape?.passing ?? ease(waves.end-3.6,waves.end-.5,t))) : 0;
  const banking=motion && waves ? span(turnBeat,-.35,.7,1.58,3.47) : 0;
  const firstRoll=waves ? span(turnBeat,0,1.2,1.76,3.43)-.43*span(turnBeat,2.5,3.8,4,5.2) : 0;
  const cameraRoll=(escape?.roll ?? 0)-firstRoll;
  const cameraJolt=(escape?.jolt ?? 0)+turning+.55*Math.abs(firstRoll);
  const mist=.98*span(u,.48,.72,.86,1.06);
  const horizon=438+stormAir*116+29*ease(.08,.5,u)-29*clearing-38*release
    + (motion ? 74*(escape?.reveal ?? 0) : 0);
  const push=motion ? -15*bell(gust,.16,.13)+6*bell(gust,.38,.15)
    -25*bell(u,.398,.056)+9*bell(u,.47,.045) : 0;
  const shake=motion ? squall*(5+12*gustBeat+26*proximity*Math.exp(-age*4.6))
    + (escape?.strike ?? 0)*31 + cameraJolt*24 + approach*3 : 0;
  const tick=take?u:0;
  const bank=.24*bell(gust,.24,.17)-.15*bell(ask,.52,.36)
    -.21*bell(ready,.7,.34)+.49*bell(tick,.405,.055)-.42*bell(tick,.603,.07);
  const actorX=take ? -42*span(tick,.29,.43,.43,.6)+137*span(tick,.5,.72,.8,1) : 0;
  const actionEnvelope=span(u,0,.21,.83,1);
  const actorY=take ? (60*bell(tick,.425,.064)-81*bell(tick,.66,.103))*actionEnvelope : 0;
  const sea = {t,u,dark,release,rain,pulse,gust,ask,flash,strike,age,escape,cameraRoll,cameraJolt,
    horizon,stormAir,waves,approach,yaw,turning,banking,surfing,preview,mist,push,shake,squall,gustBeat,bank,actorX,actorY,motion,
    sun:892+27*Math.sin(t*.016),moon:306+32*Math.sin(t*.023),run};
  sea.breakers = waves ? waves.crests.map((cue,index)=>breaker(sea,cue,index)).filter(Boolean).reverse() : [];
  sea.longshore = longshoreWaves(sea);
  return sea;
}

// Tileable billows. Shade the cloud edges once, then drift the layers at
// different speeds. A fixed noise field keeps silhouettes stable on seeking.
let cloudSheets;
function cloudSheet(seed, near = false) {
  const w=864,h=240;
  const canvas=document.createElement("canvas");
  canvas.width=w;canvas.height=h;
  const c=canvas.getContext("2d"),im=c.createImageData(w,h);
  const field=Float32Array.from({length:65536},(_,i)=>noise(i+seed*781));
  function value(x,y,period) {
    const a=Math.floor(x),b=Math.floor(y);
    const u=ease(0,1,x-a),v=ease(0,1,y-b);
    const p=(b*256+(a%period))&65535,q=(b*256+((a+1)%period))&65535;
    return mix(mix(field[p],field[q],u),mix(field[(p+256)&65535],field[(q+256)&65535],u),v);
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const sx=x/w,sy=y/h;
    let f=0;
    for(let k=0;k<6;k++){
      const n=4<<k;
      f+=(value(sx*n,sy*n*.58,n)-.5)*.72/(1.82**k);
    }
    const d=near ? .35-Math.abs(sy-.47)*.92+f : .51-sy+f;
    const rim=1-ease(.008,.20,d);
    const light=clamp(.12+sy*.56+rim*.28+f*.57);
    const i=(x+y*w)*4;
    im.data[i]=13+light*(near?97:86);
    im.data[i+1]=19+light*(near?110:94);
    im.data[i+2]=29+light*(near?124:104);
    const edge=near ? ease(0,.18,sy)*(1-ease(.7,1,sy)) : 1;
    im.data[i+3]=255*edge*ease(near?-.13:-.018,near?.21:.05,d);
  }
  c.putImageData(im,0,0);
  return canvas;
}
function billows(ctx,idx,x,y,w,h,alpha) {
  if(alpha<.001)return;
  cloudSheets??=[cloudSheet(3),cloudSheet(9),cloudSheet(17,true),cloudSheet(41,true)];
  ctx.save();ctx.globalAlpha*=clamp(alpha);
  ctx.translate(Math.floor(mod(x,w)-w),y);
  ctx.scale(1,h<0?-1:1);
  for(let i=-1;i<=3;i++)ctx.drawImage(cloudSheets[idx],i*w,0,w+1,Math.abs(h));
  ctx.restore();
}

function eveningMoon(ctx,s) {
  const visible=s.escape?.moon ?? 0;
  if (visible<.002) return;
  const x=s.moon, y=163-47*s.release, radius=51;
  ctx.save();
  glow(ctx,x,y,205,"#8abfea",visible*.34);
  glow(ctx,x,y,82,"#daecff",visible*.47);
  ctx.globalAlpha=visible*.94;
  ctx.beginPath();
  ctx.arc(x,y,radius,0,TAU);
  ctx.clip();
  ctx.fillStyle=gradient(ctx,x-47,y-12,x+51,y+7,[
    [0,"#7092b2"],[.3,"#a9c2d6"],[.61,"#d4e5ee"],[1,"#fff6df"]]);
  ctx.fillRect(x-radius,y-radius,radius*2,radius*2);
  for(let i=0;i<27;i++) {
    const px=x+(noise(i+84)-.54)*93, py=y+(noise(i+63)-.53)*100;
    const r=2+noise(i+41)**2*12;
    ctx.globalAlpha=visible*(.06+.11*noise(i+125));
    polygon(ctx,[px-r,py,px-r*.3,py-r*.65,px+r*.79,py-r*.42,
      px+r,py+r*.28,px+.1*r,py+.6*r],"#5d81a5");
  }
  ctx.globalAlpha=visible*.72;
  ctx.beginPath();
  ctx.moveTo(x-19,y-radius);
  ctx.bezierCurveTo(x-48,y-29,x-32,y+45,x+2,y+radius);
  ctx.lineTo(x-59,y+radius);
  ctx.lineTo(x-59,y-radius);
  ctx.fillStyle="#485d81";
  ctx.fill();
  ctx.restore();
}

function duskBanks(ctx,s) {
  const {release,t,horizon,sun}=s;
  if (release<.002) return;
  ctx.save();
  for (let layer=0;layer<3;layer++) {
    const base=horizon-60-layer*61;
    const drift=t*(4.5+layer*3.7);
    for (let i=0;i<11;i++) {
      const seed=i+layer*51;
      const x=mod(noise(seed+6)*1820-drift,1820)-355;
      const y=base+noise(seed+34)*52;
      const w=110+noise(seed+88)*274;
      const h=6+noise(seed+13)*22;
      const backlit=bell(x+w*.52,sun,314);
      ctx.globalAlpha=release*(.19+.23*noise(seed+10))*(1-backlit*.64);
      polygon(ctx,[x,y,x+w*.18,y-h*.31,x+w*.31,y-h*.26,x+w*.44,y-h,
        x+w*.58,y-h*.71,x+w*.8,y-h*.29,x+w,y-1,x+w*.7,y+4,x+w*.24,y+3],
        layer===2?"#66547d":"#9c5e76");
      ctx.globalAlpha=release*(.26+.52*backlit);
      polygon(ctx,[x,y,x+w*.36,y+1,x+w,y-1,x+w*.67,y+2,x+w*.22,y+4],"#ffe0ad");
    }
  }
  ctx.restore();
}

function skyAndCloud(ctx,s,skyTitle) {
  const {t,sun,horizon:H,dark:D,release:R,flash}=s;
  const sky=gradient(ctx,0,-30,0,H,[
    [0,blend("#293440","#060c15",D)],
    [.53,blend("#4a6070","#152030",D)],
    [.84,blend("#76868a","#303e4b",D)],
    [1,blend("#a3aaa3","#63707a",D)]]);
  ctx.fillStyle=sky;ctx.fillRect(-110,-94,1510,H+96);
  ctx.save();
  ctx.beginPath();ctx.rect(-110,-94,1510,H+94);ctx.clip();
  if (R>.001) {
    ctx.globalAlpha=R;
    ctx.fillStyle=gradient(ctx,0,-40,0,H,[
      [0,"#1c2b51"],[.32,"#565687"],[.59,"#ae7190"],[.78,"#f39678"],[1,"#ffe0a2"]]);
    ctx.fillRect(-110,-94,1510,H+94);
    ctx.fillStyle=gradient(ctx,0,0,WIDTH,0,[
      [0,"#203d63a3"],[.45,"#45578726"],[.69,"#ffb77930"],[1,"#ffae7400"]]);
    ctx.fillRect(-110,-94,1510,H+94);
    ctx.globalAlpha=1;
    for(let i=0;i<62;i++) {
      const x=noise(i+154)*WIDTH, y=noise(i+327)*H*.49;
      const radius=.7+noise(i+11)*1.3;
      ctx.globalAlpha=R*(.25+.43*noise(i))*(1-y/(H*.5));
      ctx.fillStyle="#e3f7ff";
      ctx.fillRect(x,y,radius,radius);
    }
    ctx.globalAlpha=1;
  }
  eveningMoon(ctx,s);
  const y=H-110+R*59;
  const sunlight=ease(.17,.86,R);
  glow(ctx,sun,y,490,"#ffdfa6",sunlight*.83);
  glow(ctx,sun,y,195,"#ffefbd",sunlight*.9);
  ctx.save();
  ctx.globalAlpha=sunlight;
  ctx.beginPath();ctx.arc(sun,y,91+R*13,0,TAU);ctx.clip();
  ctx.fillStyle=gradient(ctx,0,y-105,0,y+105,[[0,"#fffde4"],[1,"#ffd598"]]);
  ctx.fillRect(sun-130,y-130,260,260);
  for(let j=0;j<7;j++)stroke(ctx,sun-130,y+24+j*12,sun+130,y+24+j*12,"#f590693d",j*.6+1);
  ctx.restore();
  skyTitle?.(ctx);
  duskBanks(ctx,s);
  billows(ctx,0,-t*7+321,H+12,1220,-145,.39*(1-D));
  for(let j=0;j<44;j++){
    const x=mod(noise(j+60)*1630-t*(9+noise(j)*19),1630)-249, yy=H*(.18+.77*noise(j+2));
    const w=45+noise(j*7)*237;
    ctx.globalAlpha=1-.73*R;
    polygon(ctx,[x,yy,x+w*.43,yy-2,x+w,yy-4,x+w*.6,yy+noise(j)*3],j%3?"#aebccb24":"#0d182a38");
  }
  ctx.globalAlpha=1;
  const retreat=s.escape?.clouds ?? 0;
  billows(ctx,0,-t*18-485*retreat,-84-108*retreat,1440,335+D*300+s.stormAir*90,.82-.30*retreat);
  billows(ctx,1,-t*34-695*retreat,-166-166*retreat,1660,430+D*251+s.stormAir*85,.92-.48*retreat);
  billows(ctx,2,-t*62,H*.61,1325,210,.68*s.squall);
  ctx.save();ctx.globalAlpha=.26*sunlight;
  for(const [x,w] of [[650,21],[693,88],[808,12],[862,48],[1080,14]]){
    const p=gradient(ctx,x,94,x-170,H,[[0,"#fff8c200"],[.56,"#fff2bb"],[1,"#ffeca100"]]);
    polygon(ctx,[x,94,x+w,94,x+w-140,H,x-205,H],p);
  }
  ctx.restore();
  const clearing=s.escape?.clearing ?? 0;
  glow(ctx,1030,H-30,315,"#a4bac3",clearing*(1-R)*.48);
  glow(ctx,720+330*Math.sin(s.strike*7),138,720,"#aec9ee",flash*.85);
  ctx.restore();
}
function headland(ctx,s) {
  const {t,horizon:h,dark:d} = s;
  if (s.release>.001) {
    ctx.save();
    for (let i=0;i<3;i++) {
      const drift = t*(2+i*1.6);
      const ridge = x => h-(19+14*i)*(1-.87*bell(x,s.sun,210))
        *(.8+.44*Math.sin((x+drift)/171+i*4)+.23*Math.cos((x+drift)/59)+.15*Math.sin(x/31+i));
      ctx.globalAlpha = s.release*(.26+.105*i);
      ctx.beginPath();
      ctx.moveTo(-140,h);
      for (let x=-140;x<WIDTH+176;x+=26) ctx.lineTo(x,ridge(x));
      ctx.lineTo(WIDTH+176,h);
      ctx.closePath();
      ctx.fillStyle = ["#cb8390","#936a85","#5b5576"][i];
      ctx.fill();
    }
    ctx.restore();
  }
  const x=992-7*t+Math.max(0,t-148)*4.5;
  const y=h-1;
  ctx.save();
  ctx.globalAlpha=(1-ease(.67,.97,d))*(1-s.stormAir*.85);
  polygon(ctx,[x-650,y,x-556,y-22,x-491,y-18,x-421,y-48,x-352,y-87,x-274,y-69,
    x-224,y-33,x-122,y-21,x-63,y],blend("#72868b","#45546e",d));
  polygon(ctx,[x-223,y,x-178,y-12,x-129,y-41,x-78,y-54,x-31,y-103,x-4,y-117,
    x+21,y-112,x+36,y-91,x+57,y-88,x+80,y-157,x+107,y-170,x+132,y-164,
    x+146,y-121,x+174,y-104,x+218,y-53,x+343,y-23,x+457,y],
    blend("#384e58","#243349",d));
  polygon(ctx,[x-130,y-39,x-69,y-51,x-31,y-103,x-4,y-117,x+19,y-111,x-1,y-96,
    x-45,y-51,x-63,y,x-144,y],blend("#6d7772","#405067",d));
  polygon(ctx,[x+23,y,x+56,y-87,x+80,y-157,x+107,y-170,x+130,y-164,
    x+113,y-148,x+95,y-142,x+75,y-53,x+65,y],blend("#627877","#43546e",d));
  ctx.restore();
}

function cloudRays(ctx,s) {
  const strength = s.escape?.rays ?? 0;
  if (strength < .002) return;
  const horizon = s.horizon;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  for (const [source,top,bottom,width,alpha] of [
    [899,119,702,126,.44], [1024,86,863,203,.64], [1113,113,994,112,.39],
  ]) {
    const drift = -24*s.escape.clouds;
    const x = source+drift;
    const foot = bottom+drift;
    ctx.save();
    ctx.transform(1,0,(foot-x)/(horizon-top),1,x,top);
    const light = gradient(ctx,0,0,0,horizon-top+24,[
      [0,"#c4dadd00"],[.24,"#c4dadd49"],[.68,"#aacbd43a"],[1,"#a6c8d200"],
    ]);
    ctx.globalAlpha = strength*alpha;
    polygon(ctx,[-4,-12,9,-12,width*.56,horizon-top+22,-width*.45,horizon-top+22],light);
    ctx.globalAlpha *= .62;
    polygon(ctx,[2,5,8,5,width*.32,horizon-top+22,-width*.19,horizon-top+22],light);
    ctx.restore();
    glow(ctx,x,top+19,112,"#b8cdd4",strength*alpha*.32);
  }
  ctx.restore();
}
function weatherFront(ctx,s) {
  const {t,horizon:h,dark:d,u,release:r}=s;
  const presence=(.36*ease(2.4,5.5,t)+.64*ease(30,53,t))*(1-r)*(1-ease(59,63,t));
  const x=1220-695*ease(30,54,t)-690*ease(0,1,u);
  if (presence>.002) {
    ctx.save();ctx.globalAlpha=.92*presence;
    const edge=gradient(ctx,x-105,0,x+280,0,[[0,"#2b415600"],[.25,"#37485d55"],[.64,"#263752de"],[1,"#23334a"]]);
    polygon(ctx,[x-290,-90,1390,-90,1390,h+86,x+250,h+68,x+54,h+44,x+4,h-13,x-106,h-214],edge);
    for(let j=0;j<15;j++) {
      const xx=x+17*j+45*noise(j+71),y=h-132-146*noise(j+37);
      polygon(ctx,[xx+75,y,xx+135,y,xx+51,h+68,xx-4,h+68],gradient(ctx,0,y,0,h+68,
        [[0,"#8da8bd00"],[.58,"#95adba3a"],[1,"#c9d3cb13"]]));
    }
    ctx.restore();
  }
  if(s.flash>.022 && s.strike>=0) lightning(ctx,s);
  // Hairline rain columns remain beyond the route, including during the flashes.
  const amount=ease(.3,.87,d)*(.68+.10*Math.sin(t));
  if(amount>.002) {
    ctx.save();ctx.globalAlpha=amount;
    for(let j=0;j<7;j++){
      const x=mod(j*247-t*(17+8*noise(j+18)),1635)-170;
      polygon(ctx,[x+62,121,x+159,121,x+82,h+26,x-35,h+26],
        gradient(ctx,0,121,0,h+26,[[0,"#b0c1d000"],[.53,"#a3bdcf31"],[1,"#afc4d128"]]));
    }
    ctx.restore();
  }
}

function lightning(ctx,s) {
  const seed=s.strike*89, x=645+420*Math.sin(s.strike*6.7+.94);
  const length=s.horizon*(.55+.71*noise(seed+1));
  const points=Array.from({length:16},(_,i)=>[
    x+i*(noise(seed+48)-.6)*12+(noise(seed+i)-.5)*(47+i*1.8),
    12+i*length/15,
  ]);
  function trace(path) {
    ctx.moveTo(...path[0]);
    for(let i=1;i<path.length;i++)ctx.lineTo(...path[i]);
  }
  ctx.save();
  ctx.lineJoin="round";
  ctx.globalAlpha=clamp(s.flash);
  glow(ctx,x,length*.48,460,"#7097d3",.56);
  ctx.beginPath();
  trace(points);
  for(const i of [3,5,7,9,12]){
    const [xx,yy]=points[i];
    const direction=noise(seed+i+39)<.5?-1:1;
    trace([[xx,yy],...Array.from({length:5},(_,j)=>[
      xx+direction*(j+1)*(15+noise(seed+i*5+j)*19),
      yy+(j+1)*(8+noise(seed+j+49)*16),
    ])]);
  }
  for(const [width,color] of [[17,"#6b90d024"],[7,"#91b7f478"],[2.2,"#e9f3ff"]]){
    ctx.lineWidth=width;
    ctx.strokeStyle=color;
    ctx.stroke();
  }
  ctx.restore();
}

function ocean(ctx,s,resonance) {
  const {t,dark:d,horizon:h,release:r,squall,flash}=s;
  const base=gradient(ctx,0,h,0,HEIGHT,[
    [0,blend("#6f9796","#455f7b",d)],
    [.36,blend("#426f7e","#1a3c55",d)],[1,blend("#102c42","#091d32",d)]]);
  ctx.fillStyle=base;ctx.fillRect(-110,h,1510,HEIGHT+95-h);
  if (r>.001) {
    ctx.save();
    ctx.globalAlpha=r;
    ctx.fillStyle=gradient(ctx,0,h,0,h+105,[[0,"#eba68b"],[.45,"#ac7483"],[1,"#76648500"]]);
    ctx.fillRect(-110,h,1510,105);
    ctx.restore();
  }
  const pianoReflection = resonance * squall * (s.motion ? 1 : .45);
  const spotlight=.82*r*r;
  const silver = (s.escape?.rays ?? 0)*(1-r);
  for(let j=0;j<132;j++) {
    const v=noise(j*7+95)**1.55,y=h+v*(HEIGHT-h);
    const x=mod(noise(j+337)*1660-t*(13+v*71+d*48),1660)-190;
    const w=10+noise(j*4+9)*(65+v*167);
    const color=j%4===0?"#b8d9db89":"#26465478";
    polygon(ctx,[x,y,x+w*.27,y-1.3-v,x+w,y-1-v,x+w*.67,y+1.5+v],color);
    if (silver>.002 && v<.45 && j%4===0) {
      const xx=845+(noise(j+417)-.5)*(245+v*244)-24*s.escape.clouds;
      ctx.globalAlpha=silver*(.46-v);
      stroke(ctx,xx-w*.42,y,xx+w*.20,y-1,"#c4dbe2",1+v*2);
      ctx.globalAlpha=1;
    }
    if (pianoReflection > .005 && v < .48) {
      const center = pianoLightX(t) + (noise(j+417)-.5)*(96+v*365) + 12*Math.sin(t*3+j);
      ctx.globalAlpha = pianoReflection * (.78 - v) * (.4 + .6*noise(j+31));
      stroke(ctx,center-w*.21,y,center+w*.21,y-1,"#d8ffff",1.1+v);
      ctx.globalAlpha = 1;
    }
    if(j<83 && spotlight>.006){
      const span=40+v*237;
      const xx=s.sun+(noise(j+417)-.5)*span*2+Math.sin(t*.97+j)*13;
      ctx.globalAlpha=spotlight*(.25+.75*noise(j*14));
      stroke(ctx,xx,y-1,xx+7+w*.64,y-2,"#ffdc9b",.5+v*1.55);
      ctx.globalAlpha=1;
    }
  }
  const sw=s.run.level.boards.filter(b=>b.at>=60 && b.at<64);
  const swell=Math.max(0,...sw.map((b,i)=>bell(t,b.at+.085,.23)*[60,23,84,57][i]));
  for(let j=0;j<4;j++){
    const level=h+(HEIGHT-h)*(.22+j*.23);
    const drift=t*(52+j*46)+88*Math.max(0,Math.min(t-12,138))
      +57*Math.max(0,Math.min(t-53,97))+squall*34*Math.sin(t*.9);
    const height=(13+j*9+d*(22+j*17)+squall*(33+j*19+10*s.pulse)
      +swell*(j===1?.96:.5)+s.approach*(31+j*16))*(1-s.stormAir*.48);
    const crest=x=>{
      const advance=x+drift;
      const roll=Math.sin(advance/(129+j*14)+j*15);
      const peak=Math.max(0,roll)**(2+squall*3);
      return level-height*(.47*roll+.49*peak+.25*Math.sin(advance/(55+j*6))+.08*Math.sin(advance/23));
    };
    const gw=gradient(ctx,0,level-height,0,level+68,[
      [0,blend("#739599","#60849b",d)],
      [.17,blend("#466671","#254051",d)],
      [.66,blend("#243c49","#102031",d)],[1,blend("#192e3b","#080f19",d)]]);
    ctx.beginPath();ctx.moveTo(-100,crest(-100));
    for(let x=-80;x<=1400;x+=15)ctx.lineTo(x,crest(x));
    ctx.lineTo(1400,HEIGHT+100);ctx.lineTo(-100,HEIGHT+100);ctx.closePath();
    ctx.fillStyle=gw;ctx.fill();
    const foam=blend("#9db8b7","#b5d1e9",clamp(squall*.4+flash*.6));
    for(let i=0;i<47;i++){
      const x=mod(i*53+noise(i+j*41)*72-drift,1570)-135,y=crest(x);
      const w=10+noise(i*7+j*12)*(31+19*d+12*j);
      if (y>level+height*.23 && i%3) continue;
      polygon(ctx,[x-10,y+2,x+w*.41,crest(x+w*.41)+.3,x+w,crest(x+w)+1,
        x+w*.58,crest(x+w*.58)+4+d*2,x-4,y+5],
        foam);
      if(squall>.12 && y<level-height*.28) {
        ctx.save();
        ctx.globalAlpha=squall*(.26+.29*noise(i+j)+flash*.32);
        for(let k=0;k<5;k++){
          const dx=noise(i*11+k+j*35);
          const xx=x-w*.52*dx, yy=y-(3+dx*14)*k;
          stroke(ctx,xx,yy,xx-8-k*5,yy+1+k*.6,foam,1+k*.21);
        }
        ctx.restore();
      }
    }
  }
  if (s.escape?.moon>.001) eveningReflections(ctx,s);
  const reflection=s.t<13?.18*(1-s.rain):.052*s.release;
  if(reflection>.005) {
    const y=Math.max(HEIGHT-57,s.run.y+53);
    ctx.save();ctx.globalAlpha=reflection;
    for(let i=0;i<9;i++){
      const x=PLAYER-22+(noise(i+9)-.42)*62;
      stroke(ctx,x,y+i*3,x+17+i*1.5,y+i*3,"#122b3c",2);
    }
    ctx.restore();
  }
}

function eveningReflections(ctx,s) {
  const {horizon:h,release:r,t,moon,sun} = s;
  ctx.save();
  ctx.globalCompositeOperation="screen";
  ctx.translate(0,h);
  ctx.beginPath();
  ctx.rect(-100,0,WIDTH+200,HEIGHT-h+120);
  ctx.clip();
  glow(ctx,sun,3,306,"#ff9666",.51*r);
  glow(ctx,moon,6,185,"#84b1ef",.24*s.escape.moon);
  for (let i=0;i<184;i++) {
    const cold = i%3===0;
    const depth = noise(i+501)**1.75;
    const y = depth*(HEIGHT-h+55);
    const shimmer = .5+.5*Math.sin(i*16+t*(1.9+noise(i)*3.2));
    const spread = (cold?32:67)+depth*158;
    const x = (cold?moon:sun)+(noise(i+100)-.5)*spread*2+Math.sin(t*1.8+i)*13;
    const w = (9+noise(i+832)*93)*(.52+depth)*(.56+.44*shimmer);
    ctx.globalAlpha = (cold?.45*s.escape.moon:r)*(.2+.76*shimmer)*(1-depth*.79);
    polygon(ctx,[x-w*.55,y+1,x-w*.12,y-1-depth,x+w*.63,y,x-w*.07,y+1.8+depth*1.6],
      cold?"#a4cfea":i%4?"#ffbc78":"#ffedb9");
  }
  ctx.restore();
}
function seabird(ctx,x,y,size,angle,t,color) {
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(size,size);
  const lift=Math.sin(t*TAU*3.1)*9;
  ctx.fillStyle=color;
  ctx.beginPath();ctx.moveTo(-18,0);ctx.quadraticCurveTo(-8,-4,-5,-5);
  ctx.quadraticCurveTo(-2,-12-lift,13,-18-lift);
  ctx.quadraticCurveTo(6,-8,4,-2);
  ctx.quadraticCurveTo(10,-1,20,3);
  ctx.quadraticCurveTo(10,7,2,4);
  ctx.quadraticCurveTo(12,10+lift,10,14+lift);
  ctx.quadraticCurveTo(-2,9,-7,3);ctx.lineTo(-18,0);ctx.fill();
  ctx.restore();
}
function seaWeather(ctx,s,resonance) {
  const {t,u,dark:d,mist,gust,ask}=s;
  const rain=s.rain*(1-.58*resonance);
  if(rain>.001){
    ctx.save();
    const strokeRain=gradient(ctx,0,0,0,HEIGHT,[[0,"#bbdae979"],[.22,"#cfe7f349"],[.67,"#cfe7f32c"],[1,"#a6c7df8e"]]);
    const lean = .92+u*.56+1.1*(s.escape?.strike ?? 0);
    const drift = 135*(s.escape?.clearing ?? 0);
    ctx.strokeStyle=strokeRain;
    for(let depth=0;depth<3;depth++){
      ctx.globalAlpha=clamp(rain*(.62+depth*.20));
      ctx.lineWidth=.7+depth*.55;
      ctx.beginPath();
      for(let i=0;i<(depth===2?74:180);i++){
        const n=i+depth*229;
        const x=mod(noise(n+305)*1630-t*(222+depth*206)-drift,1630)-155;
        const y=mod(noise(n+123)*895+t*(271+depth*143),895)-73;
        const len=12+noise(n+37)*29+13*depth;
        ctx.moveTo(x,y);ctx.lineTo(x-len*lean,y+len*.87);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  const wind=span(gust,-.1,.12,.54,1.08)
    +.6*span(ask,.12,.48,1.45,2.5)
    +.7*span(u,.26,.42,.64,.86)+.42*span(t,46,51,56,59);
  if(wind>.002){
    ctx.save();
    ctx.globalAlpha=clamp(wind)*.63;
    for(let i=0;i<37;i++){
      const x=mod(noise(i+119)*1560-t*(380+noise(i+87)*370),1560)-130;
      const y=s.horizon+23+noise(i*31+9)*(HEIGHT-s.horizon+20);
      const w=18+noise(i+745)*160;
      polygon(ctx,[x,y,x+w*.43,y-2,x+w,y-3,x+w*.24,y+1],"#cef0e8");
    }
    ctx.restore();
  }
  for(const [offset,y,scale,distance] of [[.2,123,2.65,1635],[.54,568,1.65,1550],[1.01,215,.62,1500]]){
    const f=(gust-offset)/1.17;
    if(f>=0 && f<=1){
      const flightY=y+20*Math.sin(TAU*(f*.6+.13))*scale;
      seabird(ctx,1360-f*distance,flightY,scale,-.31+f*.42,t+offset,
        scale>2?"#263b4eee":scale>1?"#293f4ee6":"#556674d9");
      if(scale>1&&scale<2)stroke(ctx,1390-f*distance,flightY+32,1480-f*distance,flightY+41,"#c6e1df8b",1.3);
    }
  }
  if(mist>.002){
    const white=t<100?"#adc2cb":"#eee9df";
    ctx.save();ctx.globalAlpha=mist*.48;
    ctx.fillStyle=gradient(ctx,0,0,0,HEIGHT,[[0,white],[.41,white+"69"],[.61,white+"42"],[1,white]]);
    ctx.fillRect(-106,-90,1500,901);
    ctx.restore();
    billows(ctx,0,-t*85,-75,1227,523,mist*.64);
    billows(ctx,1,-t*89,797,1340,-476,mist*.71);
  }
  if(d>.04) {
    ctx.fillStyle=gradient(ctx,0,0,0,HEIGHT,[[0,"#08142d9c"],[.29,"#08152b00"],[.76,"#07122600"],[1,"#06112695"]]);
    ctx.save();ctx.globalAlpha=d;ctx.fillRect(-110,-94,1510,907);ctx.restore();
  }
}

function seaForeground(ctx,s,resonance=0) {
  const {t, gust, gustBeat, mist, flash}=s;
  const exit = s.escape;
  if (exit?.haze > .002) {
    const drift = 680*exit.clearing + 52*(t-exit.start);
    billows(ctx,2,430-drift,HEIGHT-246,1530,365,exit.haze*.35);
    billows(ctx,3,-drift*1.21,-158,1740,252,exit.haze*.26);
  }
  const squall=s.squall*(1-.7*resonance)*(1-.54*s.surfing-.25*s.approach);
  const gustCloud=span(gust,-.25,.15,.7,1.8);
  const cloud=.21*gustCloud+squall*(.40+.25*gustBeat)+.16*mist;
  if(cloud<.004) return;
  ctx.save();
  // These sheets cross the flight path in front of the actor and targets.
  billows(ctx,2,-t*354,72+103*Math.sin(t*.97),1740,328,cloud*.67);
  billows(ctx,3,260-t*482,314+109*Math.sin(t*.78+1.9),2160,352,cloud*.73);
  billows(ctx,3,196-t*294,-202,1850,278,cloud*.89);
  billows(ctx,2,-t*411,557+44*Math.sin(t*1.83),1630,271,cloud*.95);
  if(squall>.01) {
    const veil=gradient(ctx,0,0,0,HEIGHT,[[0,"#050b15a0"],[.22,"#111c2b38"],
      [.57,"#53677918"],[.83,"#263b544d"],[1,"#091321bc"]]);
    ctx.globalAlpha=.71*squall;
    ctx.fillStyle=veil;
    ctx.fillRect(-120,-100,1520,920);
    ctx.strokeStyle="#c3d9eb";
    for(let layer=0;layer<2;layer++){
      ctx.globalAlpha=squall*(.15+.10*layer+.15*flash);
      ctx.lineWidth=1.3+1.35*layer;
      ctx.beginPath();
      for(let i=0;i<60;i++){
        const n=i+layer*71;
        const x=mod(noise(n+342)*1640-t*(912+layer*355),1640)-147;
        const y=mod(noise(n+19)*955+t*(647+layer*187),955)-155;
        const l=32+noise(n+465)*(81+layer*23);
        ctx.moveTo(x,y);ctx.lineTo(x-l,y+l*.74);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}
const pianoLightX = t => 805 + 37 * Math.sin(t * .53);

function pianoLight(ctx,s,resonance) {
  const light = resonance * s.squall * (s.motion ? 1 : .45);
  if (light < .005) return;
  const x = pianoLightX(s.t);
  const y = s.horizon;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.translate(x,y);
  ctx.globalAlpha = light;
  const beam = gradient(ctx,-160,0,160,0,[[0,"#b4eaff00"],[.4,"#a6deff18"],
    [.57,"#d6ffff45"],[.65,"#bbdeff1a"],[1,"#92dfff00"]]);
  ctx.save();
  ctx.transform(1,0,-.56,1,0,0);
  ctx.fillStyle = beam;
  ctx.fillRect(-160,-y-100,320,y+100);
  ctx.restore();
  ctx.scale(1,.14);
  glow(ctx,0,0,286,"#c3faff",light*.68);
  ctx.restore();
}

function traceCrest(ctx, crest) {
  ctx.moveTo(-144,crest(-144));
  for (let x=-128; x<=WIDTH+144; x+=16) ctx.lineTo(x,crest(x));
}

// Use the same cut silhouettes and broken highlights as the distant sea.
function waveFace(ctx,s,crest,opacity,seed,wall=0,sweep=0,profile=null) {
  if (opacity < .002) return;
  const point = profile ?? ((x,offset=0)=>[x,crest(x)+offset]);
  const flow = s.t*(s.motion ? 335 : 112) + seed*47-sweep;
  const foam = blend("#9db8b7","#b5d1e9",clamp(.4+s.flash*.6));
  const depth = 1 + wall*.68;
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.beginPath();
  ctx.moveTo(...point(-144));
  for (let x=-128;x<=WIDTH+144;x+=16) ctx.lineTo(...point(x));
  ctx.lineTo(WIDTH+144,HEIGHT+160);
  ctx.lineTo(-144,HEIGHT+160);
  ctx.closePath();
  ctx.fillStyle = gradient(ctx,0,80,0,HEIGHT+90,[
    [0,"#365970"],[.46,"#203c50"],[1,"#0b1929"]]);
  ctx.fill();
  ctx.clip();

  // Broad planes move at different rates beneath the lip.
  for (let layer=0; layer<3; layer++) {
    const drift = flow*(.64+layer*.24);
    const color = ["#0a1d31","#416379","#63879b"][layer];
    const size = [208,79,21][layer]*depth;
    const edge = x => {
      const u = x+drift;
      return size*(.76+.26*Math.sin(u/118+seed)+.19*Math.sin(u/44+layer));
    };
    ctx.beginPath();
    ctx.moveTo(-152,-180);
    for (let x=-152-mod(drift,36); x<=WIDTH+190; x+=36) ctx.lineTo(...point(x,edge(x)));
    ctx.lineTo(WIDTH+190,-180);
    ctx.closePath();
    ctx.fillStyle=color;
    ctx.globalAlpha=opacity*(layer===0 ? .38 : .68);
    ctx.fill();
  }

  for (let i=0;i<25;i++) {
    const k = seed+i*7;
    const x = mod(i*91+noise(k)*97-flow*.89,1840)-300;
    const [px,y] = point(x,18);
    const w = 51+noise(k+4)*175;
    const h = (23+noise(k+6)*112)*depth;
    ctx.globalAlpha = opacity*(.13+noise(k+8)*.22);
    polygon(ctx,[px,y,px+w*.38,y+h*.56,px+w,y+h,
      px+w*.29,y+h*.76,px-w*.08,y+h*.14], i%3 ? "#65899d" : "#0a1e30");
  }
  ctx.restore();

  ctx.save();
  for (let i=0;i<46;i++) {
    const k=seed+i*11;
    const x=mod(i*47+noise(k)*82-flow*1.4,1640)-174;
    const w=16+noise(k+1)*92;
    const [px,y]=point(x);
    const [mx,my]=point(x+w*.46);
    const [ex,ey]=point(x+w);
    ctx.globalAlpha = opacity*(.54+.44*noise(k+4));
    polygon(ctx,[px-8,y+2,mx,my-3,ex,ey+1,
      mx-w*.04,my+4+noise(k+2)*6,px,y+5],foam);
    if (i%2) continue;
    const age = mod(s.t*(1.3+noise(k+3)) + noise(k+5),1);
    const dx = age*(39+noise(k+6)*81);
    const dy = age*(70+noise(k+7)*90)-age*age*83;
    ctx.globalAlpha=opacity*(1-age);
    stroke(ctx,px-dx,y-dy,px-dx-9-w*.2,y-dy+4,foam,1.6);
  }
  ctx.restore();
}

function breaker(s,cue,index) {
  const {board,rail,face} = cue;
  const railEnd = objectEnd(rail);
  const enter = index ? board.at-3.4 : s.waves.warning-.1;
  const alpha = span(s.t,enter,enter+.66,railEnd+.04,railEnd+.74);
  if (alpha < .002) return;
  const first = face.nodes[0];
  const approach = ease(enter,first.t,s.t);
  const fullPeak = PLAYER+(board.at-s.t)*SPEED;
  // The shoulder first looms at the horizon, then the travelling crest
  // aligns to the scroll speed as the player reaches the first piano note.
  const early = Math.max(0,first.t-s.t);
  const peak = fullPeak-early*early*146/Math.max(.1,first.t-enter);
  const slide = ease(board.at-.28,board.at+.19,s.t);
  const floor = Math.max(first.y+54,s.horizon+108);
  const nextClimb = face.nodes[1]?.t ?? board.at;
  const crest = x => {
    const time = board.at+(x-peak)/SPEED;
    const before = first.t-time;
    let level;
    if (time < first.t) {
      level = mix(first.y,floor,ease(0,.85,before));
    } else if (time <= board.at) {
      level = yOn(face,time);
    } else if (time < rail.at) {
      level = mix(board.y,rail.y,ease(board.at,rail.at,time));
    } else {
      level = mix(yOn(rail,time),floor,ease(railEnd,railEnd+.69,time));
    }
    const anchor = Math.exp(-(((x-PLAYER)/144)**2));
    const swell = 24*Math.sin(x*.009+s.t*4.6)+10*Math.sin(x*.028+s.t*6.4);
    const ripple = 3*Math.sin(x*.05+s.t*9);
    // Leave a trough between the first rail and the next climb.
    const leadIn = index ? 86*(1-ease(nextClimb-.18,nextClimb+.04,time)) : 0;
    return level+39 + leadIn + (1-anchor)*swell + ripple + (1-approach)*120
      + 250*ease(railEnd+.04,railEnd+.74,s.t);
  };
  return {crest,alpha,peak,slide,index};
}

function breakerLip(ctx,s,{crest,alpha,peak,slide,index}) {
  if (peak < -180 || peak > WIDTH+300) return;

  // The lip pitches forward, tears loose, then collapses down the back.
  const reach = 152+58*Math.sin(s.t*4.2)+slide*86;
  const lipY = crest(peak)+slide*64;
  ctx.save();
  ctx.translate(peak,lipY);
  ctx.globalAlpha = alpha*(1-slide*.77);
  const foam = blend("#9db8b7","#b5d1e9",clamp(.4+s.flash*.6));
  polygon(ctx,[108,59,43,1,-reach*.15,-25,-reach*.52,-18,-reach*.82,3,
    -reach,32,-reach*.74,22,-reach*.55,38,-reach*.4,76,17,93],"#35556a");
  polygon(ctx,[91,43,14,-16,-reach*.28,-29,-reach*.64,-13,-reach,32,
    -reach*.65,9,-reach*.43,12,-reach*.17,44,-6,22],"#5c8094");
  polygon(ctx,[-reach,32,-reach*.6,-12,-reach*.23,-30,16,-19,54,8,
    -reach*.23,-17,-reach*.48,-5,-reach*.33,-4,-reach*.71,10],foam);
  for(let i=0;i<24;i++) {
    const key=i+index*201;
    const u=mod(noise(key)+s.t*(.55+noise(key+75)*.56),1);
    const x=87-u*(reach+169);
    const y=-23+54*(2*u-1)**2-(noise(key+6)*94+14)*Math.sin(Math.PI*u);
    const r=3+noise(key+15)**2*13;
    ctx.globalAlpha=alpha*(1-slide*.8)*Math.sin(Math.PI*u)*.85;
    polygon(ctx,[x-r*1.8,y+2,x+r*.4,y-r*.27,x+r,y,x-r*.4,y+r*.21],foam);
  }
  ctx.restore();
}

// Project the same breaking front as the bird turns down the length of it.
// At first only the steep end is visible on the right. During the pan its
// length fills the view, then the trailing end passes behind the player.
function longshoreWaves(s) {
  const {waves,t,yaw}=s;
  if (!waves) return;
  const elapsed = t-waves.turnAt;
  const exit = s.escape;
  const strength = exit
    ? ease(waves.turnAt-1.04,waves.turnAt-.2,t)
    : span(t,waves.turnAt-1.04,waves.turnAt-.2,waves.end-1.25,waves.end-.37);
  if (strength < .002) return;
  const passing = exit?.passing ?? ease(waves.end-4.3,waves.end-.62,t);
  const angle = yaw*Math.PI/2;
  const width = 335+Math.sin(angle)*1450;
  const left = mix(860-250*elapsed,-720,1-Math.cos(angle));
  const right = mix(left+width+740,-438,passing);
  if (right < -206) return;
  const travel = elapsed*(s.motion ? 370 : 130);
  const heading = exit?.heading ?? 0;
  const barrel = ease(.47,1,yaw)*(1-ease(.01,.69,heading))*(1-passing);
  const rush = .5+.5*Math.sin(elapsed*3.35+.63*Math.sin(elapsed*1.7));
  const charge = exit?.take ? ease(exit.lunge,exit.breach,t) : 0;
  const fall = exit?.take ? ease(exit.breach,exit.end+.92,t) : 0;
  const curl = .70*heading+.30*ease(.06,.89,heading);
  const front = 506+29*Math.sin(t*2.2)+236*charge-655*fall;
  const crest = x => {
    const along = x+travel+heading*415;
    const rim = 96+32*Math.sin(along/232)+16*Math.sin(along/82+t*1.7)
      +7*Math.sin(along/33)-54*bell(elapsed,.46,.72)
      +barrel*(.092*(x-660)-35*rush);
    const tail = ease(right-535,right-14,x+485*heading);
    const exposure = ease(left-190,left+width*.55,x)*(1-tail);
    return mix(798,rim,exposure);
  };
  const trough = x => {
    const ripple = 24*Math.sin((x+travel*1.63)/213)+13*Math.sin((x+travel*1.93)/89)
      +7*Math.sin(x/33+elapsed*12);
    const level = 544+ripple+190*(1-yaw)**2
      +barrel*(24-113*ease(516,1380,x)-(132+87*rush)*(1-ease(32,248,x)))
      +225*ease(right-295,right+175,x)+120*ease(.50,.90,passing);
    if (!exit?.take) return level;
    const foot = bell(x,front-105,297);
    const retreat = 200*fall+132*ease(exit.breach,exit.peak+.16,t);
    return level+retreat-foot*(58*curl+202*charge)*(1-fall);
  };
  const profile = curl>0 ? breakingProfile(s,crest,front,curl,charge,fall) : null;
  return {crest,strength,trough,front,profile,curl,barrel,rush,sweep:charge*620-heading*620};
}

// Looking along the tube, successive cross-sections grow toward the camera.
// The falling edge meets the near trough just behind the bird.
function waveBarrel(ctx,s,wall) {
  const {barrel,rush,crest,trough} = wall;
  if (barrel<.002) return;
  const travel = (s.t-s.waves.turnAt)*(s.motion ? .72 : .27);
  const lip = x => {
    const near = 1-ease(12,371,x);
    const curl = near*near*(221+139*rush);
    return crest(x)+63+curl+14*Math.sin(x*.014+travel*6.7)+near*18*Math.sin(x*.05+travel*10);
  };
  ctx.save();
  ctx.beginPath();
  traceCrest(ctx,crest);
  ctx.lineTo(WIDTH+144,HEIGHT+150);
  ctx.lineTo(-144,HEIGHT+150);
  ctx.closePath();
  ctx.clip();
  ctx.globalAlpha = barrel;
  ctx.fillStyle = gradient(ctx,0,60,0,592,[
    [0,"#86b6c53a"],[.24,"#3b87997c"],[.53,"#0a1c34ba"],[.77,"#152d45aa"],[1,"#71a5b872"]]);
  ctx.fillRect(-144,-100,WIDTH+288,960);
  // Water sheets follow the concave face. Their projected speed increases
  // as they pass the rider and fold into the foreground.
  for (let i=0;i<29;i++) {
    const u = mod(noise(i+401)+travel*(.38+.17*noise(i+47)),1);
    const x = 1470-1770*u*u;
    const top = lip(x)-18+noise(i+232)*91;
    const bottom = trough(x)+52-noise(i+8)*147;
    const reach = (74+u*300)*(.63+.55*noise(i+51));
    const w = (17+noise(i+43)*98)*(.28+u);
    ctx.globalAlpha = barrel*(.06+noise(i+75)*.16)*Math.sin(Math.PI*u);
    ctx.fillStyle = i%4 ? "#87bece" : "#071529";
    ctx.beginPath();
    ctx.moveTo(x,top);
    ctx.bezierCurveTo(x+reach,top+24,x+reach,bottom-54,x-36,bottom);
    ctx.lineTo(x+reach*.48-w,bottom-(bottom-top)*.29);
    ctx.bezierCurveTo(x+reach-w,bottom-65,x+reach-w*.32,top+52,x,top);
    ctx.fill();
  }
  ctx.globalAlpha = barrel*.94;
  ctx.beginPath();
  traceCrest(ctx,lip);
  ctx.lineTo(WIDTH+144,-168);
  ctx.lineTo(-144,-168);
  ctx.closePath();
  ctx.fillStyle = gradient(ctx,0,22,0,382,[
    [0,"#7495a776"],[.26,"#56869d"],[.59,"#34617a"],[1,"#122f4a"]]);
  ctx.fill();
  for (let i=0;i<85;i++) {
    const u=mod(noise(i+17)+travel*.51,1);
    const x=1390-1620*u*u;
    const w=(18+noise(i+111)*82)*(.48+u);
    const y=lip(x), end=lip(x+w);
    ctx.globalAlpha = barrel*(.22+.62*noise(i+3));
    polygon(ctx,[x,y-5,x+w*.56,lip(x+w*.56)-11,x+w,end-2,
      x+w*.4,lip(x+w*.4)+4,x-6,y+3],"#adcad3");
    if (x>435) continue;
    const age=mod(noise(i+7)+travel*2.5,1);
    const fall = age*age*(99+u*154);
    ctx.globalAlpha *= 1-age;
    stroke(ctx,x+age*57,y+fall,x+age*64+8,y+fall+age*46,"#c8e4e9",1.8+noise(i)*3);
  }
  ctx.restore();
}

function barrelSpray(ctx,s) {
  const wall = s.longshore;
  if (!wall || wall.barrel<.002) return;
  const {barrel,rush} = wall;
  const phase = s.t-s.waves.turnAt;
  ctx.save();
  const edge = 92+95*rush;
  const height = wall.trough(edge);
  const top = wall.crest(edge);
  ctx.globalAlpha=barrel*.88;
  ctx.beginPath();
  ctx.moveTo(-155,top-20);
  ctx.bezierCurveTo(edge+85,top+20,edge-110,height-134,edge+4,height+23);
  ctx.lineTo(-155,height+50);
  ctx.closePath();
  ctx.fillStyle=gradient(ctx,0,top,edge-5,height,[
    [0,"#6e94a9"],[.33,"#335c75"],[.73,"#15364e"],[1,"#7797ad"]]);
  ctx.fill();
  for(let i=0;i<22;i++) {
    const u=mod(phase*(.64+noise(i)*.38)+noise(i+37),1);
    const x=edge-69-89*(1-u)**3+13*Math.sin(u*6+i*3)+52*u**4;
    const y=mix(top+46,height+9,u);
    ctx.globalAlpha=barrel*(.16+.6*noise(i+149))*Math.sin(u*Math.PI);
    polygon(ctx,[x-16,y-32,x+5,y-10,x+10,y+31,x-3,y+7],"#a0c1ce");
  }
  ctx.globalAlpha=1;
  glow(ctx,edge-63,height-73,191,"#a2cbd8",.40*barrel);
  for (let i=0;i<70;i++) {
    const age = mod(noise(i+14)+phase*(.84+noise(i+172)),1);
    const radius = 2+noise(i+43)**2*14;
    const x = edge-57+noise(i+61)*62+age*(noise(i+98)*176-113);
    const y = height-31-age*(1-age)*(363+noise(i+47)*604)-noise(i+26)*93;
    ctx.globalAlpha = barrel*Math.sin(age*Math.PI)*(.19+.58*noise(i+73));
    polygon(ctx,[x-radius*1.45,y-3,x,y-radius*.5,x+radius,y+2,x+radius*.33,y+radius*.54],
      i%3?"#bfdde3":"#6895ac");
  }
  ctx.restore();
}

// A single material coordinate follows the lip from the distant wall,
// round the overhang, down the hollow and into the near white water.
function breakingProfile(s,crest,front,curl,charge,fall) {
  const {t,escape} = s;
  const age = t-escape.start;
  const fold = ease(escape.breach,escape.peak+.28,t);
  const plunge = 267*fold+328*fall;
  const shoulder = front-243-65*charge;
  const top = 79+14*Math.sin(age*3.2)-43*charge;
  const tip = 190+23*Math.sin(age*3.9)+159*charge;
  const overhang = ease(.42,.93,curl);
  const hollow = front-347-52*charge;
  const foot = front-50;
  // The leading edge hangs over the trough. Its underside doubles back
  // under gravity while the upper foam keeps moving outwards.
  const segments = [
    [-144,-144,201, -54,155, shoulder-160,top-9, shoulder,top],
    [382,shoulder,top, shoulder+106,top+6, front-67,top+22, front-14,tip-37],
    [612,front-14,tip-37, front+20,tip-4, front+25,tip+24, front+5,tip+65*overhang],
    [698,front+5,tip+65*overhang, front-65,tip+10, front-157,tip-42, front-231,tip-5],
    [842,front-231,tip-5, hollow-22,tip+30, hollow-25,364, hollow+18,411],
    [1032,hollow+18,411, hollow+74,492, foot-70,525, foot+70,493],
    [1240,foot+70,493, foot+225,475, 1030,720, WIDTH+144,785],
  ];
  const points = [];
  for (let x=-320;x<=WIDTH+352;x+=8) {
    let i=0;
    while (i+1<segments.length && x>=segments[i+1][0]) i++;
    const [start,x0,y0,x1,y1,x2,y2,x3,y3] = segments[i];
    const end = segments[i+1]?.[0] ?? WIDTH+144;
    const u = clamp((x-start)/(end-start));
    const v=1-u;
    const a=v*v*v,b=3*v*v*u,c=3*v*u*u,d=u*u*u;
    const foam = Math.sin(x*.058-age*6)*5+Math.sin(x*.139-age*8)*2.5;
    const level = crest(x);
    const chop = .32*(level-96)*(1-ease(420,680,x));
    const px = a*x0+b*x1+c*x2+d*x3+foam*span(x,360,605,770,1032);
    const py = (a*y0+b*y1+c*y2+d*y3+chop+foam)*(1-.35*fold)+plunge;
    // Reveal the slope below the crest before the top begins to fold back.
    const flank = span(x,655,916,1180,1420)*curl*(1-overhang);
    points.push([mix(x,px,curl)+flank*114,mix(level,py,curl)+flank*195]);
  }
  return (x,offset=0) => {
    const i = Math.min(points.length-2,Math.max(1,Math.floor((x+320)/8)));
    const f = clamp((x+320)/8-i);
    const [x0,y0] = points[i], [x1,y1] = points[i+1];
    const dx = x1-points[i-1][0], dy = y1-points[i-1][1];
    const length = Math.max(1,Math.hypot(dx,dy));
    const inset = offset*(1-.82*curl*bell(x,682,194));
    return [mix(x0,x1,f)-inset*curl*dy/length,mix(y0,y1,f)+inset*mix(1,dx/length,curl)];
  };
}

function spillFoam(ctx,s,wall) {
  if (!wall.profile) return;
  const spill = ease(.2,.83,wall.curl)*(1-ease(s.escape.breach,s.escape.end+.34,s.t));
  if (spill < .002) return;
  const time = s.t-s.escape.start;
  ctx.save();
  for (let i=0;i<44;i++) {
    const age = mod(noise(i+53)+time*(.9+noise(i+12)*.86),1);
    const u = 470+noise(i+21)*203;
    const [x,y] = wall.profile(u);
    const drop = ease(510,676,u);
    const speed = .55+noise(i+163)*.85;
    const dx = (47+drop*52)*speed;
    const dy = (drop*124-58)*speed;
    const px = x+age*dx, py = y+age*(dy+92*age);
    const size = 2+noise(i+2)*8;
    ctx.globalAlpha = spill*(1-age)*(.52+.38*noise(i+4));
    const tail = Math.max(0,age-.19);
    polygon(ctx,[x+dx*tail,y+tail*(dy+92*tail),px+size,py-size*.4,
      px+size*.6,py+size,px-size,py],i%4 ? "#bed3dc" : "#7699ab");
  }
  ctx.restore();
}

function waveWake(ctx,s) {
  const exit = s.escape;
  if (!s.waves || !exit) return;
  const strength = span(exit.passing,.12,.48,.81,1)
    + .35*span(s.t,exit.end-.42,exit.end+.64,exit.end+1.7,exit.end+4.9);
  if (strength < .002) return;
  const end = mix(1030,65,exit.passing);
  ctx.save();
  for (let i=0;i<68;i++) {
    const phase = mod(noise(i+22)+(s.t-exit.start)*(.42+noise(i+51)*.45),1);
    const x = mix(-138,end,noise(i+164))-phase*(105+noise(i+131)*155);
    const depth = noise(i+89);
    const y = s.horizon+25+depth*(218-48*exit.passing)+16*Math.sin(x/104+i*.43)+phase*15;
    const width = 13+noise(i+17)*(58+depth*101);
    ctx.globalAlpha = strength*(.20+.56*Math.sin(phase*Math.PI))*(.63+.37*depth);
    polygon(ctx,[x-width,y+3,x-width*.75,y-1,x,y-2,x+width*.17,y-5,
      x+width*.47,y,x-width*.07,y+3],"#a3bfc4");
  }
  ctx.restore();
}

function gatheringSwell(ctx,s) {
  if (!s.waves) return;
  const time = s.t-s.waves.warning;
  const strength = span(time,-5,-2.6,.55,2.65);
  if (strength < .002) return;
  for (let i=0;i<2;i++) {
    const elapsed = Math.max(0,time+5-i*1.2);
    const center = WIDTH+280-elapsed*(196+i*49);
    const width = 570+i*145;
    const rise = (96+i*47)*ease(0,3.1,elapsed);
    const crest = x => {
      const offset = (x-center)/width;
      const shoulder = Math.exp(-(offset**2)*2.4);
      return s.horizon+74+i*77+(x-WIDTH/2)*.062
        - shoulder*(rise+8*Math.sin(x/71+elapsed*2.3));
    };
    waveFace(ctx,s,crest,strength*(.57+i*.24),174+i*83);
  }
}

function waveMist(ctx,s) {
  barrelSpray(ctx,s);
  const strength = Math.max(s.approach*.78,s.turning*.94,s.surfing*.53);
  if (strength < .01) return;
  ctx.save();
  const elapsed = s.t-s.waves.warning;
  const drift = elapsed*(s.motion?515:160) + (s.motion ? 820*s.yaw : 0);
  const incoming = span(elapsed,-4.25,-.45,.25,2.05);
  const front = mix(WIDTH+94,WIDTH*.27,ease(-4.25,.4,elapsed));
  if (incoming > .002) {
    ctx.save();
    ctx.globalAlpha = incoming*.86;
    ctx.fillStyle = gradient(ctx,front,0,WIDTH+90,164,[
      [0,"#adc9cc00"],[.33,"#8ba9b640"],[.7,"#6b8b9b94"],[1,"#7296a4d1"]]);
    ctx.fillRect(front-100,-100,WIDTH-front+220,HEIGHT+200);
    ctx.restore();
    billows(ctx,3,WIDTH-drift,HEIGHT-394,1910,430,incoming*.79);
    billows(ctx,2,-drift*1.2,HEIGHT-220,1700,343,incoming*.64);
  }
  billows(ctx,2,-drift,HEIGHT-224,1440,330,strength*.76);
  billows(ctx,3,-drift*1.26,-108,1570,239,strength*.42);
  ctx.globalAlpha = strength*.47;
  ctx.fillStyle = gradient(ctx,0,0,WIDTH,0,
    [[0,"#a6bdc53b"],[.38,"#bacfd600"],[.74,"#b1c8ce13"],[1,"#c0d5da84"]]);
  ctx.fillRect(-100,-100,WIDTH+200,HEIGHT+200);
  for(let i=0;i<52;i++){
    const x=mod(i*92+noise(i+91)*194-drift*(.76+noise(i+11)*.54),WIDTH+220)-110;
    const y=mod(i*71+noise(i+100)*90+elapsed*85,HEIGHT+110)-55;
    const length=8+noise(i+91)*(45+34*incoming);
    ctx.globalAlpha = strength*(.12+noise(i+30)*.39);
    stroke(ctx,x,y,x-length,y+length*.19,"#d4e7e8",.8+noise(i+62)*1.6);
  }
  ctx.restore();
}

function seaImmersion(ctx,s,x,y) {
  const surfaces = s.breakers.map(wave=>wave.crest);
  if (s.longshore) surfaces.push(s.longshore.trough);
  if (!surfaces.length) return 0;
  const surface = Math.min(...surfaces.map(crest=>crest(x)));
  const depth = ease(-10,33,y-surface);
  if (depth > 0) {
    ctx.save();
    for (let i=0;i<18;i++) {
      const age = mod(s.t*(1.5+noise(i+26)) + noise(i+17),1);
      const px = x + (noise(i+89)-.47)*112 - age*81;
      const edge = Math.min(...surfaces.map(crest=>crest(px)));
      const py = edge + (1-age)*(12+noise(i+57)*95)*depth;
      const size = 1 + noise(i+14)*4;
      ctx.globalAlpha = depth*Math.sin(age*Math.PI)*.8;
      polygon(ctx,[px-size,py,px,py-size*.8,px+size,py,px+.6,py+size],"#91b8bf");
      if (i%3===0 && y-surface<35) {
        const foamX = x+29-age*112;
        const foamY = Math.min(...surfaces.map(crest=>crest(foamX))) - age*26;
        stroke(ctx,foamX,foamY,foamX-7-size,foamY+3,"#d1e6e4",1.6);
      }
    }
    ctx.restore();
  }
  // Clip the bird against the same edge drawn in the playfield. The
  // foreground water can cover a wing before it reaches the body.
  for (const crest of surfaces) {
    let lowestClearance = Infinity;
    for (let sample=x-56; sample<=x+56; sample+=16) {
      lowestClearance = Math.min(lowestClearance,crest(sample)-y);
    }
    if (lowestClearance > 62) continue;
    ctx.beginPath();
    traceCrest(ctx,crest);
    ctx.lineTo(WIDTH+144,-160);
    ctx.lineTo(-144,-160);
    ctx.closePath();
    ctx.clip();
  }
  return depth;
}

function paintWaveSplash(ctx,s,x,y,age,strength) {
  if (age < 0 || age >= .64) return;
  const fade = (1-age/.64)**1.32;
  const travel = s.motion ? 1 : .55;
  const originX = x-age*175*travel;
  ctx.save();
  const foam=blend("#adcbd5","#d6e9ef",s.flash);
  if (strength === 1) {
    const extent = (1-Math.exp(-age*10))*travel;
    for(let side=-1;side<=1;side+=2) {
      for(let i=0;i<8;i++) {
        const dx=(noise(i+2)*460-250)*extent;
        const dy=side*(60+noise(i+15)*205)*extent+age*age*350;
        ctx.globalAlpha=.8*fade;
        polygon(ctx,[originX-16,y,originX+dx*.36-10,y+dy*.57,originX+dx,y+dy,
          originX+dx*.48+5,y+dy*.58,originX+15,y],i%3 ? foam : "#7598aa");
      }
    }
  }
  for (let i=0;i<(strength === 1 ? 64 : 10);i++) {
    const angle = (noise(i+49)-.5)*Math.PI*1.8;
    const speed = 170+noise(i+52)*990;
    const dx = Math.cos(angle)*speed*age*travel*(i%4 ? -1 : 1);
    const dy = Math.sin(angle)*speed*age*travel*.72 + age*age*260;
    const size = (1+noise(i+61)**2*8)*(1-age/.64*.5);
    ctx.globalAlpha = strength*fade*(.33+noise(i+29)*.65);
    const px=originX+dx, py=y+dy;
    const length=3*size;
    polygon(ctx,[px-length,py+size*.33,px,py-size*.46,px+size,py,
      px-size*.7,py+size*.42],i%4 ? foam : "#e2eee9");
  }
  ctx.restore();
}

function crestSpray(ctx,s,run,actorOffset) {
  if (!s.waves) return;
  for (const {board,rail} of s.waves.crests) {
    const impact = run.effects.findLast(effect => effect.type==="boardBreak" && effect.item.id===board.id);
    if (impact) paintWaveSplash(ctx,s,PLAYER+26+actorOffset,impact.y,s.t-impact.t,1);
    else if (s.preview) paintWaveSplash(ctx,s,PLAYER+26,board.y,s.t-board.at,1);
    const onRail = run.rail?.item.id===rail.id;
    if (!onRail && !(s.preview && s.t>=rail.at && s.t<=objectEnd(rail))) continue;
    for(let i=0;i<5;i++){
      const age=mod(s.t+i*.102,.51);
      const contact=yOn(rail,s.t-age)+24;
      if (s.t-age>=rail.at) paintWaveSplash(ctx,s,PLAYER-27-age*250,contact,age,.2);
    }
  }
}

function seaLandscape(ctx,s,resonance=0,skyTitle,light=0) {
  const {push,u,motion}=s;
  const exit = s.escape;
  const exitTurn = motion ? exit?.roll ?? 0 : 0;
  const strike = motion ? exit?.strike ?? 0 : 0;
  const reveal = motion ? exit?.reveal ?? 0 : 0;
  ctx.save();
  const frame=motion?Math.abs(push)*.0018:0;
  ctx.translate(WIDTH/2+push-31*s.turning*Number(motion)-96*exitTurn+38*reveal,HEIGHT/2+19*s.turning*Number(motion)+37*exitTurn);
  ctx.rotate(motion ? push*.00096+.21*s.turning-.023*s.surfing-.20*exitTurn+.047*strike : 0);
  // Open out at the wall, then settle before the next playable approach.
  const pull=motion?.055*span(u,.4,.54,.67,.86):0;
  const bankZoom = motion ? .20*s.turning+.025*s.surfing+.075*strike+.24*Math.abs(exitTurn) : 0;
  ctx.scale(1+frame-pull+bankZoom,1+frame-pull+bankZoom);
  ctx.translate(-WIDTH/2,-HEIGHT/2);
  skyAndCloud(ctx,s,skyTitle);
  cloudRays(ctx,s);
  headland(ctx,s);
  weatherFront(ctx,s);
  ocean(ctx,s,light);
  gatheringSwell(ctx,s);
  const wall = s.longshore;
  if (wall) {
    waveFace(ctx,s,wall.crest,wall.strength,529,s.yaw,wall.sweep*.35,wall.profile);
    waveBarrel(ctx,s,wall);
    spillFoam(ctx,s,wall);
  }
  ctx.restore();
  for (const wave of s.breakers) {
    waveFace(ctx,s,wave.crest,wave.alpha,45+wave.index*181);
    breakerLip(ctx,s,wave);
  }
  if (wall) {
    waveFace(ctx,s,wall.trough,s.yaw*.98,317,0,wall.sweep);
  }
  waveWake(ctx,s);
  pianoLight(ctx,s,light);
  seaWeather(ctx,s,resonance);
}

function seaActor(s){
  if(!s)return;
  const finale = s.run.level.finale;
  if (finale && s.t >= finale.at) {
    const progress = clamp((s.t-finale.at)/Math.min(1.85,finale.duration*.8));
    const travel = progress*(.28+.72*progress);
    return {
      x: (WIDTH-PLAYER+160)*travel,
      y: -Math.min(95,s.run.y-70)*travel,
      bank: -.09*ease(0,.25,progress),
      glide: 1,
      downstroke: .65*span(progress,0,.12,.16,.32),
    };
  }
  const greeting=.43*span(s.t,.17,.39,.68,1.07)+.28*span(s.ask,.14,.51,1.04,1.41);
  const exit = s.escape;
  const brace = exit?.brace ?? 0;
  const climb = exit?.climb ?? 0;
  const turn = exit && exit.turn<1 ? Math.sin(Math.PI*exit.turn) : 0;
  const lead = 275*(exit?.chase ?? 0);
  const strokeTime = exit?.take ? (s.t-exit.push)/Math.max(.002,exit.peak-exit.push) : -1;
  const downstroke = span(strokeTime,-.12,.13,.36,.62);
  const wingLift = span(strokeTime,.48,.70,1.07,1.31);
  const coast = exit ? span(s.t,exit.end-.52,exit.end+.32,exit.end+2.4,exit.end+5.1) : 0;
  return {
    x:s.actorX+lead+(s.motion?s.push*.8+98*turn-20*brace+34*climb:0),
    y:s.actorY,
    bank:s.bank-.66*s.banking-.82*turn-.28*(exit?.roll ?? 0)+.17*brace-.96*climb-.28*downstroke+.13*wingLift,
    turn:Math.max(s.banking,turn),
    tuck:.75*brace*(1-downstroke),
    downstroke,
    wingLift,
    spread:greeting,
    glide:Math.max(s.surfing*.92*(1-brace),s.release,coast),
    rim:s.mist*.74+s.flash*.3+.3*(exit?.haze ?? 0),
  };
}

function seaSpray(ctx,s,run,actorOffset){
  crestSpray(ctx,s,run,actorOffset);
  const exit = s.escape;
  if (exit?.take && s.longshore && s.t>=exit.breach && s.t<exit.breach+.82) {
    const age = s.t-exit.breach;
    const x = PLAYER+275+(s.motion ? 34 : 0);
    const y = 311;
    paintWaveSplash(ctx,s,x,y,age,.76);
    // Drops rise in the bird's wake and then fall back into the breaking wave.
    ctx.save();
    for (let i=0;i<34;i++) {
      const px = x+(noise(i+82)-.51)*(32+age*350);
      const py = y-age*(180+noise(i+197)*380)+age*age*425;
      const length = 5+noise(i+8)*18;
      ctx.globalAlpha = (1-age/.82)**1.3*(.6+.4*noise(i+94));
      stroke(ctx,px,py,px+(noise(i+11)-.50)*length,py+length,"#d6e9ef",1.3+noise(i+39)*2.1);
    }
    ctx.restore();
  }
  for(const effect of run.effects){
    if(!["boardBreak","point","perfect","line"].includes(effect.type) || !effect.item)continue;
    const age=(s.t-effect.t)/.54;
    if(age<0||age>=1)continue;
    const board=effect.type==="boardBreak";
    const direction=board?dashAngle(effect.item):0;
    ctx.save();ctx.translate(PLAYER+actorOffset-age*160,effect.y);
    ctx.rotate(direction);
    ctx.globalAlpha=(1-age)**2*(.52+.35*s.dark);
    for(let i=0;i<(board?24:6);i++) {
      const dx=(26+noise(i+143)*170)*age,dy=(noise(i*3+53)-.5)*(21+age*154);
      const p=2.2+noise(i+32)*(board?19:6)*(1-age);
      polygon(ctx,[-dx,dy,-dx+p,dy-p*.26,-dx+p*1.42,dy-p*.12,-dx+p*.55,dy+p*.16],"#bdedeb");
    }
    ctx.restore();
  }
}

export function paintSunset(ctx, time) {
  const scene = {
    t: 186 + time, horizon: 452, sun: 960, moon: 625, dark: .22, release: 1,
    stormAir: 0, squall: 0, flash: 0, strike: 0, pulse: 0, approach: 0,
    escape: { moon: .5, clouds: 1, clearing: 1 },
    run: { level: { boards: [] }, y: 360 },
  };
  skyAndCloud(ctx, scene);
  headland(ctx, scene);
  ocean(ctx, scene, 0);
}

export { seaClock, seaLandscape, seaActor, seaForeground, seaSpray, waveMist, seaImmersion };

