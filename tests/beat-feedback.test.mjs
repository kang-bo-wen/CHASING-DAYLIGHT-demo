import test from "node:test";
import assert from "node:assert/strict";
import { makeChart, pack, unpack, timbres, validateProject } from "../game/project.mjs";
import { advance, compile, newRun, previewBeats } from "../game/level.mjs";

function chartWith(props, bpm=120) {
  const chart=makeChart({title:"Feedback",duration:12,mime:"audio/wav",bpm});
  chart.objects.push({id:"beat",type:"note",at:1,y:350,color:"#52cdf0",score:100,...props});
  return chart;
}

test("every timbre preserves one hit, score and independent colors through a package round trip",async()=>{
  const audio=new Blob([Uint8Array.of(1,2)]);
  for (const timbre of Object.keys(timbres)) {
    const chart=chartWith({timbre,feedbackPower:68,feedbackBeats:3,lyrics:"飞",lyricColor:"#ffbb77"});
    const saved=await unpack(pack(chart,audio));
    assert.deepEqual(saved.project,chart);
    const run=newRun(compile(saved.project),1,350);
    const hits=[];
    advance(run,1,()=>0,e=>hits.push(e));
    assert.equal(hits.length,1);
    assert.equal(run.score,100);
    assert.equal(run.lyrics.length,1);
    advance(run,2.49,()=>0);
    assert.equal(run.effects.length,1);
    advance(run,2.5,()=>0);
    assert.equal(run.effects.length,0);
  }
});

test("default feedback retains legacy durations and presets follow song tempo in preview",()=>{
  for (const [props,seconds] of [
    [{type:"strong"},.65], [{type:"melody"},.92],
    [{type:"weak",timbre:"mist",feedbackBeats:0},3.75],
    [{type:"note",timbre:"dust"},.25*60/128],
    [{type:"strong",timbre:"strings",feedbackBeats:2},2*60/128],
  ]) {
    const level=compile(chartWith(props,128));
    assert.equal(level.targets[0].feedbackSeconds,seconds);
    for (const [offset,count] of [[-.01,0],[seconds-.001,1],[seconds+.001,0]]) {
      const run=newRun(level);
      previewBeats(run,1+offset);
      assert.equal(run.effects.length,count);
      assert.equal(run.y,level.project.startY);
      if (count) assert.equal(run.effects[0].y,350);
    }
  }
});

test("long visual tails do not extend a missed note or its judgment window",()=>{
  const run=newRun(compile(chartWith({timbre:"mist",feedbackBeats:16})),1,500);
  advance(run,1.1,()=>0);
  assert.equal(run.score,0);
  assert.equal(run.effects[0].type,"miss");
  advance(run,2,()=>0);
  assert.equal(run.effects.length,0);
});

test("invalid timbres, powers and beat lengths cannot enter the runtime",()=>{
  for (const props of [{timbre:"constructor"},{feedbackPower:110},{feedbackBeats:.01},{feedbackBeats:17}]) {
    assert.throws(()=>validateProject(chartWith(props)),/音色|强度|余韵/);
  }
});
