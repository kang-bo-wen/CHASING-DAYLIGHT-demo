import test from "node:test";
import assert from "node:assert/strict";
import {makeChart,pack,unpack,validateProject,sampleObject,tools} from "../game/project.mjs";
import {advance,newRun} from "../game/level.mjs";
import {previewFlight} from "../game/preview.mjs";

test("single-object patterns persist independently of chart objects, including unused presets",async()=>{
  const chart=makeChart({title:"Patterns",duration:4,bpm:128});
  chart.patterns=[
    {id:"a",name:"星尘",type:"note",settings:{color:"#91ebfe",timbre:"dust"}},
    {id:"b",name:"弦轨",type:"rhythm",settings:{shape:"节点曲线",frequency:2}},
    {id:"c",name:"向上",type:"board",settings:{direction:"up"}}
  ];
  const saved=await unpack(pack(chart,new Blob(["audio"])));
  assert.deepEqual(saved.project,chart);
  assert.equal(saved.project.objects.length,0);
  const [a]=chart.patterns;
  for(const extra of [{...a,id:"d"},{...a,name:"新"},{...a,name:" "},{...a,type:"group"},
    {...a,settings:{nodes:[]}},{...a,settings:{timbre:"unknown"}}]) {
    assert.throws(()=>validateProject({...chart,patterns:extra.id==="d" || extra.name==="新"?[a,extra]:[extra]}));
  }
});

function preview(item,mode) {
  const before=structuredClone(item);
  const {level,start,inputs}=previewFlight(item,128,mode);
  const run=newRun(level,start);
  advance(run,level.project.end,inputs);
  assert.deepEqual(item,before);
  return run;
}

test("all tool previews use valid samples, including rhythm checkpoints and an obstacle collision",()=>{
  for (const type of Object.keys(tools)) {
    const item=sampleObject(type,{},128);
    const run=preview(item);
    if(type==="obstacle") assert.equal(run.score,-item.hitPenalty);
    else assert.equal(run.score,item.score+(type==="rhythm"?300:0));
  }
});

test("board preview demonstrates early, on-time, late and missed dashes in every direction",()=>{
  for(const direction of ["up","down","right"]) {
    const item=sampleObject("board",{direction},128);
    for(const mode of ["normal","early","late","skip"]) {
      const run=preview(item,mode);
      assert.equal(run.score,["normal","early"].includes(mode)?item.score:0);
    }
  }
});
