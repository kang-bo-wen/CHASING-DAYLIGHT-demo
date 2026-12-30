import test from "node:test";
import assert from "node:assert/strict";
import {makeChart,modernChart,sampleObject,pack,unpack,families,tools,tick,STEP,placeBoards,generateMarks} from "../game/project.mjs";
import {advance,compile,newRun,maxScore,firstMiss,step} from "../game/level.mjs";
import {previewFlight,boardGuide} from "../game/preview.mjs";
import {search} from "../game/pilot.mjs";

function cloudScore() {
  const bpm=128,b=60/bpm,chart=makeChart({title:"云里拨弦",duration:16*b,bpm});
  function add(type,at,y,props={},end) {
    const o={...sampleObject(type,props,bpm),id:type+at,at:at*b,y};
    if(end) o.nodes=[{t:o.at,y},{t:end*b,y:props.finalY??y}];
    chart.objects.push(o);
  }
  add("string",1,355,{span:220});
  add("string",2,408,{span:185});
  add("string",3,357,{span:88,strands:1,gauge:2.2});
  add("cloud",4,370,{thickness:235,finishWidth:138,density:84,entryFx:"mist",feedbackBeats:3},12);
  add("point",5,400);
  add("point",6.5,325);
  add("string",8.5,325,{timbre:"strings",span:132});
  add("string",10.5,409,{timbre:"strings",span:130});
  add("rail",12,380,{finalY:325,trailFx:"float",exitFx:"dust"},14);
  add("board",15,338,{material:"harp",breakFx:"pluck",feedbackBeats:2});
  return chart;
}

test("云里拨弦 · 16 beats with simultaneous zones, contact, rail and dash replay at 30, 60, 120 fps",()=>{
  const chart=cloudScore(),level=compile(chart);
  const plan=search(chart,0,chart.startY,32);
  assert.equal(plan.max,2200);
  assert.equal(plan.score,plan.max);
  for(const fps of [30,60,120]) {
    const run=newRun(level);
    for(let i=0;i<=fps*chart.end;i++) advance(run,i/fps,f=>plan.inputs[f]);
    assert.equal(run.score,plan.max);
    assert.equal(firstMiss(run),null);
    assert.equal(run.results.get("cloud4"),800);
  }
});

test("legacy points, lyrics, preset identities and old effects survive the editor conversion",async()=>{
  const chart=makeChart({title:"旧谱",duration:3});
  chart.objects=["note","melody","weak","strong"].map(type=>({...sampleObject(type,{lyrics:"hello"},128),id:type}));
  chart.patterns=[{name:"旧点",type:"note",id:"q",settings:{timbre:"dust"}}];
  const original=compile(chart);
  modernChart(chart);
  const reread=(await unpack(pack(chart,new Blob(["a"])))).project;
  assert.deepEqual(reread.objects.map(o=>o.size),[20,28,20,28]);
  assert.deepEqual(reread.objects.map(o=>o.figure),["diamond","diamond","square","square"]);
  assert.equal(reread.patterns[0].settings.timbre,"dust");
  assert.equal(reread.patterns[0].type,"point");
  assert.ok(reread.objects.every(o=>o.lyrics==="hello"));
  assert.deepEqual(compile(reread).targets.map(o=>o.feedbackSeconds),original.targets.map(o=>o.feedbackSeconds));
});

test("all six families and unused independent presets round-trip and reject invalid effects",async()=>{
  const chart=makeChart({title:"templates",duration:4});
  assert.equal(families.length,6);
  chart.patterns=families.flatMap(([,types])=>types.map(type=>({type,id:type,name:type,settings:{feedbackPower:37}})));
  const saved=(await unpack(pack(chart,new Blob(["a"])))).project;
  assert.deepEqual(chart,saved);
  for(const [type,settings] of [["rail",{trailFx:"bad"}],["board",{breakFx:"bad"}],["wave",{cycles:0}],["point",{size:4}],["string",{strands:2.5}],["cluster",{division:0}]]) {
    assert.throws(()=>compile({...chart,objects:[sampleObject(type,settings,128)]}));
  }
});

function zoneLevel(type,settings={},bpm=128,end=3.75) {
  const chart=makeChart({title:"area",duration:end,bpm});
  const item=sampleObject(type,settings,bpm);
  item.nodes=[{t:0,y:370},{t:end,y:370}];
  chart.objects.push(item);
  return compile(chart);
}

function occupy(level,inside,from=0) {
  const run=newRun(level,from);
  while(run.frame<level.end) {
    run.y=inside(run.frame+1)?370:180;
    run.vy=0;
    step(run,0);
  }
  return run;
}

test("8 beats at 128 BPM score 800, 400, 0, with re-entry and mid-zone starts",()=>{
  const level=zoneLevel("cloud");
  assert.equal(occupy(level,()=>true).score,800);
  const half=occupy(level,f=>f<100||f>=325);
  assert.equal(half.score,400);
  assert.equal(firstMiss(half).at,100*STEP);
  assert.equal(occupy(level,()=>false).score,0);
  assert.equal(occupy(level,()=>true,1.875).score,400);
  assert.equal(maxScore(level,1.875),400);
  const ambient=zoneLevel("cloud",{mode:"ambient"});
  assert.equal(maxScore(ambient),0);
  assert.equal(firstMiss(occupy(ambient,()=>false)),null);
});

test("cluster samples at odd boundaries agree with max score and are independent of particle density",()=>{
  for(const bpm of [121,128,367,400]) for(const density of [0,100]) {
    const level=zoneLevel("cluster",{density,division:16},bpm,1.201);
    assert.equal(occupy(level,()=>true).score,800);
    for(const from of [.108,.511,1.184]) assert.equal(occupy(level,()=>true,from).score,maxScore(level,from));
  }
});

function simulate(type,settings,mode,onePress=false) {
  const {level,start,inputs}=previewFlight(sampleObject(type,settings,128),128,mode);
  const run=newRun(level,start);
  advance(run,level.project.end,f=>onePress && f>tick(start)?inputs(f)&~2:inputs(f));
  return run;
}

test("physical touch responds to edge, miss and centre only once",()=>{
  for(const type of ["string","gate","membrane"]) {
    for(const mode of ["normal","upper","lower"]) assert.equal(simulate(type,{},mode).score,100);
    assert.equal(simulate(type,{},"skip").score,0);
  }
  assert.equal(simulate("cloud",{},"skip").score,0);
  const partial=simulate("cloud",{},"return");
  assert.ok(partial.score>0 && partial.score<800);
  assert.equal(partial.areas.get("sample").hits>0,true);
});

test("board materials and responses keep launch identical, relay requires separate presses",()=>{
  for(const direction of ["right","up","down"]) {
    const original=boardGuide(sampleObject("board",{direction},128),128);
    assert.ok(original.contact);
    for(const breakFx of ["pluck","shatter","scatter","fan","bounce","none"]) {
      const settings={breakFx,direction,material:"sail",boardMode:"pierce"};
      assert.equal(simulate("board",settings).score,400);
      assert.deepEqual(boardGuide(sampleObject("board",settings,128),128),original);
    }
  }
  const relay={boardMode:"relay",layers:3};
  assert.equal(simulate("board",relay).score,1200);
  assert.equal(simulate("board",relay,"normal",true).score,400);
  assert.throws(()=>placeBoards({...relay,interval:.0625},128));
});

test("staccato gaps have no rail or penalty, generated marks keep beat offsets",()=>{
  const level=zoneLevel("staccato",{duty:50});
  assert.equal(level.targets.length,8);
  assert.equal(maxScore(level),300);
  const run=newRun(level,0,370);
  advance(run,.34,()=>0);
  assert.equal(run.rail,null);
  assert.equal(run.score,38);
  const o=sampleObject("rhythm",{markBeats:1},128);
  assert.deepEqual(generateMarks(o,128).map(m=>m.offset),[1,2,3].map(i=>i*60/128));
});
