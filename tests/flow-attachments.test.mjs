import test from "node:test";
import assert from "node:assert/strict";
import {makeChart,sampleObject,attachPoint,detachPoint,syncAttachments,copyGroup,pasteGroup,
  pack,unpack,objectEnd,validateProject,yOn,tick} from "../game/project.mjs";
import {advance,compile,firstMiss,maxScore,newRun,DIVE} from "../game/level.mjs";
import {previewFlight} from "../game/preview.mjs";
import {paintGame} from "../game/render.mjs";

const chart=objects=>({...makeChart({title:"流",duration:4,bpm:128}),objects,startY:370});
function carrier(style="node") {
  const line=sampleObject("rail",{},128);
  const points=[0,.9375,objectEnd(line)].map((at,i)=>{
    const point={...sampleObject("point",{shake:7,timbre:"crystal"},128),id:"p"+i,at,y:543};
    attachPoint(point,line,{style});
    return point;
  });
  return chart([...points,line]);
}

test("all attached styles hit once on the original beat, including both rail endpoints",()=>{
  for(const style of ["node","orbit","hidden"]) {
    const project=carrier(style),level=compile(project);
    const run=newRun(level);
    assert.equal(maxScore(level),600);
    assert.equal(maxScore(level,.1),style==="orbit"?200:0);
    advance(run,.9,()=>0);
    assert.equal(run.score,100);
    advance(run,1,()=>0);
    const hit=run.effects.find(e=>e.item.id==="p1");
    assert.equal(tick(hit.t),tick(.9375));
    assert.equal(hit.strength,7);
    assert.equal(hit.item.timbre,"crystal");
    advance(run,4,()=>0);
    assert.equal(firstMiss(run),null);
    assert.equal(run.score,600);
    const miss=newRun(level,0,150);
    advance(miss,4,()=>1);
    assert.equal(miss.score,0);
  }
});

test("attached notes require the correct rail, even at the same coordinates",()=>{
  const project=carrier();
  project.objects.unshift({...project.objects.at(-1),id:"parallel"});
  const run=newRun(compile(project));
  advance(run,4,()=>0);
  assert.equal(run.score,300);
  assert.equal(run.results.has("p1"),false);
});

function orbitChart(at=0) {
  const rail={...sampleObject("rail",{},128),id:"rail"};
  for(const node of rail.nodes) node.y=370;
  const point={...sampleObject("point",{lyrics:"风",material:"filament"},128),id:"child",at};
  attachPoint(point,rail,{style:"orbit",side:"up",distance:120,lead:1});
  return chart([point,rail]);
}

test("direct orbit contact breaks the tether once without awarding the rail or mutating the chart",()=>{
  for(const fps of [30,60,120]) {
    const level=compile(orbitChart()),run=newRun(level,0,250);
    advance(run,0,()=>0);
    assert.equal(run.rail,null);
    assert.equal(run.score,100);
    assert.equal(run.lyrics.length,1);
    const hit=run.effects.find(e=>e.item.id==="child");
    assert.equal(hit.tetherY,370);
    assert.equal(hit.item.y,250);
    assert.equal(hit.y,250);
    assert.equal(level.targets.find(p=>p.id==="child").y,370);
    for(let f=1;f<=fps/2;f++) advance(run,f/fps,()=>0);
    assert.equal(run.effects.filter(e=>e.tetherY!==undefined).length,1);
    assert.equal(run.rail?.item.id,"rail");
    assert.equal(run.score,100);
    const onboard=newRun(level);
    advance(onboard,0,()=>0);
    assert.equal(onboard.score,100);
    assert.equal(onboard.effects.some(e=>e.tetherY!==undefined),false);
  }
});

test("a missed orbit keeps its own height and cannot be collected by joining later",()=>{
  const run=newRun(compile(orbitChart()),0,165);
  advance(run,.08,()=>0);
  assert.equal(run.results.get("child"),-1);
  assert.equal(run.effects.find(e=>e.type==="miss").y,250);
  advance(run,1,()=>0);
  assert.equal(run.results.get("child"),-1);
  assert.equal(run.effects.some(e=>e.tetherY!==undefined),false);
  const partial=newRun(compile(orbitChart(.5)),.5,250);
  advance(partial,.5,()=>0);
  assert.equal(partial.score,100);
  assert.equal(partial.score,maxScore(partial.level,.5));
  assert.equal(firstMiss(partial),null);
});

test("the player sees a dashed guide and only the current carrier attracts the orbit",t=>{
  const original=globalThis.Path2D;
  globalThis.Path2D=class { moveTo(){} lineTo(){} };
  t.after(()=>{if(original) globalThis.Path2D=original; else delete globalThis.Path2D;});
  const level=compile(orbitChart(.5)),rail=level.targets[0];
  function guide(ride) {
    const run=newRun(level);
    run.rail=ride;
    const segments=[];
    let segment;
    const gradient=()=>({addColorStop(){}});
    const ctx=new Proxy({
      globalAlpha:1,createLinearGradient:gradient,createRadialGradient:gradient,
      moveTo(x,y){segment=[x,y];},lineTo(x,y){segment?.push(x,y);},
      setLineDash(d){if(d.join()==="3,4") segments.push(segment.slice());}
    },{get:(o,k)=>o[k]??(()=>{})});
    paintGame(ctx,run,.32,true,undefined,true);
    return segments.find(s=>s[1]===370)?.[3];
  }
  assert.equal(guide(null),250);
  assert.equal(guide({item:{...rail,id:"other"},start:0}),250);
  assert.ok(guide({item:rail,start:0})>300);
  assert.ok(guide({item:rail,start:38})<252);
});

test("rail reshaping, moving, duplication, deletion and round trip preserve note data",async()=>{
  const original=carrier("orbit");
  const project=structuredClone(original);
  const line=project.objects.at(-1);
  line.nodes[1].y=222;
  syncAttachments(project,original);
  assert.equal(project.objects[1].y,222);
  const before=structuredClone(project);
  line.at+=.5;
  for(const node of line.nodes) node.t+=.5;
  syncAttachments(project,before);
  assert.equal(project.objects[1].at,1.4375);
  const copy=pasteGroup(copyGroup(original.objects,new Set([line.id])),2);
  assert.equal(copy.length,4);
  assert.equal(copy[0].attachment.rail,copy[3].id);
  assert.notEqual(copy[3].id,line.id);
  const pasted=chart(copy);
  const saved=await unpack(pack(pasted,new Blob(["audio"])));
  assert.deepEqual(saved.project,pasted);
  detachPoint(copy[1]);
  assert.equal(copy[1].y,543);
  project.objects.pop();
  assert.equal(syncAttachments(project,before),3);
  assert.ok(project.objects.every(p=>!p.attachment && p.y===543));
  const invalid=carrier();
  invalid.objects[0].attachment.rail="missing";
  assert.throws(()=>validateProject(invalid));
});

test("current carries, yields to controls, has no effect in ambient mode and is frame-rate independent",()=>{
  const cloud=sampleObject("cloud",{},128);
  const simulate=(settings,control,fps)=>{
    const run=newRun(compile(chart([{...cloud,...settings}])));
    for(let f=0;f<=fps;f++) advance(run,f/fps,()=>control);
    return run;
  };
  const drift=simulate({},0,30);
  assert.ok(Math.abs(drift.y-yOn(cloud,1))<50);
  assert.equal(drift.y,simulate({},0,120).y);
  assert.ok(simulate({},1,30).y<drift.y-65);
  assert.ok(simulate({},DIVE,30).y>drift.y+100);
  const free=newRun(compile(chart([])));
  advance(free,1,()=>0);
  assert.equal(simulate({mode:"ambient"},0,30).y,free.y);
  assert.equal(simulate({guide:0,guideEnd:0,barrier:0,barrierEnd:0,buoyancy:0,buoyancyEnd:0},0,30).y,free.y);
  assert.throws(()=>compile(chart([{...cloud,guide:105}])));
});

test("attachment preview preserves timing and score on a carrier shifted into the song",()=>{
  const [a,b,c,line]=carrier().objects;
  const moved=pasteGroup([a,b,c,line],2);
  const flight=previewFlight({...moved[3],companions:moved.slice(0,3)},128);
  const run=newRun(flight.level,flight.start);
  advance(run,flight.chart.end,flight.inputs);
  assert.equal(run.score,600);
});
