import test from "node:test";
import assert from "node:assert/strict";
import { makeChart, makeLegacyProject, makeProject, pack, toChart, tools, unpack, validateProject } from "../game/project.mjs";
import { advance, compile, DIVE, firstMiss, maxScore, newRun, step } from "../game/level.mjs";
import { search } from "../game/pilot.mjs";
import { paintStaticStage } from "../game/render.mjs";
import { backgroundsFor, validateBackgrounds, validateStations } from "../game/world/stations.mjs";

const song = { title:"Test track", duration:5, bpm:120, mime:"audio/wav" };
const audio = new Blob([Uint8Array.of(21,34,55)], { type:song.mime });
const obstacle = { id:"obstacle", at:2.5, y:270, size:60, radius:42, angle:0, hitPenalty:100,
  hitRate:80, hitDuration:1, hitPitch:"bend" };

test("flat package round-trips with audio and no scene or background settings", async () => {
  const chart = makeChart(song);
  assert.deepEqual(makeProject(song),chart);
  chart.objects.push({ id:"beat", type:"note", at:1, y:300, color:tools.note.color, score:100 });
  const saved = await unpack(pack(chart,audio));
  assert.deepEqual(saved.project,chart);
  assert.deepEqual(new Uint8Array(await saved.audio.arrayBuffer()),Uint8Array.of(21,34,55));
  for (const props of [{ scenes:[] }, { events:[{sceneId:"old"}] }, { background:"sea.png" }]) {
    assert.throws(() => validateProject({ ...chart, ...props }), /单时间轴/);
  }
  const { events, ...earlyChart } = chart;
  assert.deepEqual(toChart(earlyChart).events, []);
  assert.equal(compile(chart).chart,chart);
  assert.equal(search(chart,0,chart.startY,4).max,100);
});

test("migration preserves rail nodes, dash directions, obstacle geometry and scoring", () => {
  const old = makeLegacyProject(song);
  old.scenes[0].art = "azores-mist";
  old.scenes.push({ ...old.scenes[0], bird:undefined, id:"cliff", at:2, name:"Cliff", cliffRocks:[obstacle],
    transition:{ mode:"takeover", duration:.5, brief:"old transition" } });
  old.events.push({ id:"caption", type:"dialogue", text:"land", at:3, duration:1 });
  const rail = { id:"rail", type:"rail", at:1, y:330, shape:"节点曲线", color:tools.rail.color, score:300,
    slideColor:tools.rail.slideColor, lyrics:"old caption", lineStyle:"vocal", nodes:[{t:1,y:330},{t:2.2,y:260}],
    marks:[], releaseBeats:.5 };
  const dash = { id:"dash", type:"board", at:3, y:320, direction:"up", color:tools.board.color, score:400 };
  old.objects.push(rail,dash);
  const originalLevel = compile(old);
  const chart = toChart(old);
  assert.deepEqual(chart.objects[0].nodes,rail.nodes);
  assert.equal(chart.objects[0].releaseBeats, rail.releaseBeats);
  assert.equal(chart.objects[0].lyrics,rail.lyrics);
  assert.equal(chart.objects[0].lineStyle,"vocal");
  assert.equal(chart.objects[1].direction,"up");
  const level = compile(chart);
  assert.equal(level.transitions.length,0);
  assert.deepEqual(level.project.events,old.events);
  assert.equal(level.project.scenes,undefined);
  assert.equal(maxScore(level),maxScore(originalLevel));
  assert.deepEqual(level.obstacles.map(({radius,rate,duration})=>[radius,rate,duration]),[[42,.8,1]]);
  const run = newRun(level,1.6);
  step(run,1);
  assert.equal(run.room.mode,"side");
  assert.equal(run.room.angle,0);
});

test("flat charts preserve timed text and trigger lyrics on pickup", async () => {
  const original = makeLegacyProject(song);
  const sceneId = original.scenes[0].id;
  original.events.push(
    { id:"caption", type:"dialogue", at:0, duration:2, text:"早上好", sceneId },
    { id:"notice", type:"narration", at:1.25, duration:2, text:"北大西洋", sceneId },
    { id:"title", type:"narration", presentation:"title", at:3, duration:2, text:"逐昼", sceneId },
  );
  original.objects.push({ id:"beat", type:"note", at:1, y:300, color:tools.note.color, score:100,
    sceneId, lyrics:"测试", lyricSize:24, lyricColor:"#f7f7f7", lyricTiming:"auto", lyricDuration:1.5, lyricStyle:"斜体" });
  const saved = await unpack(pack(toChart(original),audio));
  const strip = ({sceneId,...item}) => item;
  assert.deepEqual(saved.project.events,original.events.map(strip));
  assert.deepEqual(saved.project.objects,original.objects.map(strip));
  const level = compile(saved.project,{onsets:[1.1,1.4]});
  const run = newRun(level,1,300);
  step(run,0);
  assert.equal(run.lyrics.length,1);
  assert.equal(run.lyrics[0].item.lyricGlyphs[0].time,1.1);
  assert.equal(run.lyrics[0].end,2.5);
  assert.throws(() => validateProject({...saved.project,events:[{...strip(original.events[0]),duration:0}]}));
});

test("flying past an obstacle does not count as a missed beat", () => {
  const chart = makeChart(song);
  chart.objects.push({ ...obstacle, type:"obstacle", score:0, color:tools.obstacle.color });
  const level = compile(chart);
  const run = newRun(level,2.5,500);
  for (let i=0;i<12;i++) step(run,0);
  assert.equal(firstMiss(run),null);
  assert.equal(run.effects.length,0);
  const hit = newRun(level,2.5,270);
  step(hit,0);
  assert.equal(firstMiss(hit).type,"obstacle");
});

test("static stage centers and darkens its still image", () => {
  const calls = [];
  const ctx = { fillRect:(...args) => calls.push(["fill", ...args]), drawImage:(...args) => calls.push(["image", ...args]) };
  const image = { width:1440, height:1440 };
  paintStaticStage(ctx,image);
  assert.deepEqual(calls,[["fill",0,0,1280,720],["image",image,0,-280,1280,1280],["fill",0,0,1280,720]]);
});

test("airflow follows the simulated flight at any frame rate without changing the flight", () => {
  const level = compile(makeChart(song));
  const normal = newRun(level), fast = newRun(level), lowFPS = newRun(level), control = newRun(level);
  const input = frame => frame < 18 ? DIVE : 1;
  advance(normal,.5,() => 0);
  advance(lowFPS,.5,input);
  for (let i=0;i<=60;i++) {
    advance(fast,i/120,input);
    step(control,input(i));
  }
  assert.ok(fast.air.distance > normal.air.distance);
  assert.deepEqual(fast.air,lowFPS.air);
  assert.equal(fast.air.path.at(-1).y,control.y);
  assert.equal(fast.score,control.score);
  assert.ok(fast.air.path.length < 45);
  const snapshot = structuredClone(fast.air);
  advance(fast,.5,input);
  assert.deepEqual(fast.air,snapshot);
});

test("station art supports old stills and rejects broken sequences", () => {
  const first = { time:0, duration:0, image:"a.webp" };
  const second = { time:2, duration:3, image:"b.webp" };
  const last = { time:5, duration:0, image:"c.webp" };
  assert.deepEqual(backgroundsFor({ background:"a.webp" }), [first]);
  validateBackgrounds([first,second,last],6);
  for (const cues of [[second],[first,first],[first,{...second,duration:-1}],
    [first,{...second,time:NaN}],[first,{...second,image:"../b.webp"}],
    [first,second,{...last,time:4}],Array.from({length:13},(_,time)=>({...first,time}))]) {
    assert.throws(() => validateBackgrounds(cues));
  }
  assert.throws(() => validateBackgrounds([first,second],4));
  const station = { id:"art", name:"海上", lat:0, lon:0, region:"", backgrounds:[first,second] };
  validateStations([station]);
  assert.throws(() => validateStations([{...station,background:"c.webp"}]));
});

test("painting cuts and fades uses absolute song time even after seeking backward", () => {
  const bitmap = id => ({width:1280,height:720,id});
  const cues = [{time:0,duration:0,bitmap:bitmap(1)}, {time:59,duration:0,bitmap:bitmap(2)},
    {time:143,duration:7,bitmap:bitmap(3)}];
  function frame(time) {
    const calls = [];
    const ctx = { globalAlpha:1, save(){}, restore(){this.globalAlpha=1;},
      fillRect(){}, drawImage(image){calls.push([image.id,this.globalAlpha]);} };
    paintStaticStage(ctx,{cues},time,true);
    assert.equal(ctx.globalAlpha,1);
    return calls;
  }
  assert.deepEqual(frame(150),[[3,1]]);
  assert.deepEqual(frame(146.5),[[2,1],[3,.5]]);
  assert.deepEqual(frame(59),[[2,1]]);
  assert.deepEqual(frame(58.99),[[1,1]]);
  cues[1].bitmap = null;
  assert.deepEqual(frame(100),[[1,1]]);
});

test("an empty route has no default stations and can accept a first stop", () => {
  const stations = validateStations([]);
  assert.deepEqual(stations,[]);
  stations.push({ id:"first", name:"第一站", region:"", lat:0, lon:0 });
  assert.equal(validateStations(stations).length,1);
  assert.equal(stations[0].level,undefined);
  assert.throws(() => validateStations(null));
});

test("standalone route manifest accepts planned stops and rejects invalid links", () => {
  const stop = { id:"sea", name:"海上", region:"北大西洋", lat:44, lon:-39, level:"海上.notedash",
    background:"sea.webp", log:"抵达。", via:[[68,-33]] };
  assert.deepEqual(validateStations([stop]),[stop]);
  assert.throws(() => validateStations([stop,stop]));
  assert.throws(() => validateStations([{...stop, level:"../海上.notedash"}]));
  assert.throws(() => validateStations([{...stop, background:"https://example.com/sea.webp"}]));
});
