import test from "node:test";
import assert from "node:assert/strict";
import {environment,intensity,sample,validateEnvironment} from "../game/atmosphere.mjs";
import {makeChart,pack,unpack} from "../game/project.mjs";
import {parallax,shoreOffset,paintScene} from "../game/scenery.mjs";
import {advance,compile,newRun,DIVE} from "../game/level.mjs";
import {artFrame} from "../game/render.mjs";
import {validateBackgrounds} from "../game/world/stations.mjs";
import {iceProjection} from "../game/ice.mjs";
import {layerMatches} from "../game/atmosphere.mjs";

const chart=makeChart({title:"海岸",duration:30,mime:"audio/wav"});
test("the ice edge clears the sun continuously at the configured drop",()=>{
  const before=iceProjection(-.01), onset=iceProjection(0), after=iceProjection(.01);
  assert.ok(before.edge>onset.edge && onset.edge>after.edge);
  assert.equal(onset.edge,782+61);
  assert.equal(before.exposure,0);
  assert.ok(after.exposure>0);
  assert.ok(iceProjection(20).edge<782-61);
  assert.ok(iceProjection(67).sunY>468);
  const level=compile(chart);
  const series={cues:[{animation:"icewall",time:4},{animation:"sundown",time:22}]};
  assert.equal(artFrame(series,16,{level}).reveal,22);
  assert.equal(artFrame(series,23,{level}).reveal,22);
  assert.ok(layerMatches("sundown",{width:3200,height:2000}));
  assert.ok(!layerMatches("icewall",{width:1920,height:1600}));
});
test("curves hold their endpoints, interpolate, multiply and mute across cuts",()=>{
  const env=environment({rain:.5});
  env.master.points=[[1,0],[5,1]];
  assert.equal(sample(env.master,0),0);
  assert.equal(sample(env.master,2),.15625);
  assert.equal(intensity(env,3).rain,.25);
  assert.equal(intensity(env,6).rain,.5);
  env.master.mode="linear";
  assert.equal(sample(env.master,2),.25);
  env.master.mode="step";
  assert.equal(sample(env.master,4),0);
  assert.equal(sample(env.master,5),1);
  env.master.enabled=false;
  assert.equal(intensity(env,6).rain,0);
  env.master.points.push([4,.65]);
  assert.throws(()=>validateEnvironment(env));
  assert.throws(()=>validateEnvironment({...environment(),rain:{...env.rain,angle:125}}));
});
test("layer bytes, animation parameters and audio retain separate boundaries",async()=>{
  const data=environment({rain:.5});
  data.rain.angle=42;
  data.rain.points=[[0,0],[5,.7],[10,.4]];
  const cues=Array.from({length:4},(_,i)=>({
    time:i*4,duration:i ? 2 : 0,amount:.52,animation:"storm",transition:i ? "mist":"cut",
    file:new Blob(["original"+i],{type:"image/png"}),layer:new Blob(["layers"+i],{type:"image/webp"})
  }));
  validateBackgrounds(cues,chart.end);
  const saved=await unpack(pack(chart,new Blob(["audio"]),{cues,environment:data}));
  assert.equal(await saved.audio.text(),"audio");
  assert.deepEqual(saved.design.environment,data);
  for(const [i,cue] of saved.design.cues.entries()) {
    assert.equal(await cue.layer.text(),"layers"+i);
    assert.equal(await cue.file.text(),"original"+i);
    assert.equal(cue.amount,.52);
    assert.equal(cue.animation,"storm");
    assert.equal(cue.transition,cues[i].transition);
  }
  assert.throws(()=>validateBackgrounds([{...cues[0],animation:"unknown"}]));
});
test("fixed scenery recedes faster at smaller depth and has no scene clock reset",()=>{
  assert.ok(parallax(1,60)>shoreOffset(1));
  assert.ok(shoreOffset(1)>parallax(1,12400));
  assert.ok(Math.abs(shoreOffset(143)-shoreOffset(142)-shoreOffset(1))<1e-10);
  const level=compile(chart),fast=newRun(level),slow=newRun(level);
  const controls=i=>i<22 ? DIVE : 1;
  for(let i=0;i<=120;i++) advance(fast,i/120,controls);
  advance(slow,1,controls);
  const f=artFrame({},1,fast);
  assert.equal(f.distance,artFrame({},1,slow).distance);
  assert.ok(f.distance>1);
  assert.equal(artFrame({},12,{level}).distance,12);
});
test("a missing layer or disabled scene motion uses the original image",()=>{
  const bitmap={};
  for(const opts of [{animation:"storm"},{animation:"light",amount:0}]) {
    let seen;
    paintScene({}, {...opts,bitmap},{time:1},(_,image)=>{seen=image;});
    assert.equal(seen,bitmap);
  }
});
