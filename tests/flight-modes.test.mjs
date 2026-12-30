import test from "node:test";
import assert from "node:assert/strict";
import {
  TOP, BOTTOM, STEP, SPEED, midpoint, CLIMB_SPEED, MAX_ROOM_ANGLE, flightRoomAt,
  makeLegacyProject as makeProject, pack, unpack, tools, validateProject, assignSceneOwners, sceneRange, flightLayout, tick,
} from "../game/project.mjs";
import { compile, newRun, step, DIVE, STEER_LEFT, STEER_RIGHT } from "../game/level.mjs";
import { search } from "../game/pilot.mjs";
import { paintGame } from "../game/render.mjs";
import { topCamera, projectGround, groundDistance } from "../game/top-view.mjs";
import { chartView } from "../game/chart-view.mjs";

function projectWith(...rooms) {
  const project = makeProject({ title:"Flight modes", duration:14, bpm:120, mime:"audio/wav" });
  const first = project.scenes[0];
  project.scenes = rooms.map((room,i) => {
    const scene = { ...first, id:"room-"+i, at:i*3, ...room };
    if (i) delete scene.bird;
    return scene;
  });
  return project;
}

function fly(run, frames, input, inspect) {
  for (let f=0; f<frames; f++) {
    step(run,input);
    assert.ok(run.y >= TOP && run.y <= BOTTOM);
    inspect?.(run);
  }
  return run;
}

test("scene settings survive packing and reject unsupported angles", async () => {
  const project = projectWith({flightMode:"side",roomAngle:MAX_ROOM_ANGLE},{flightMode:"top",viewPitch:90});
  const saved = await unpack(pack(project,new Blob([Uint8Array.of(1)])));
  assert.deepEqual(saved.project.scenes, project.scenes);
  assert.equal(flightRoomAt(project,3.6).pitch,90);
  project.scenes[1].viewPitch = 44;
  assert.throws(() => validateProject(project), /飞行模式/);
  project.scenes[1].viewPitch = 91;
  assert.throws(() => validateProject(project), /飞行模式/);
  project.scenes[1].viewPitch = 45;
  project.scenes[0].roomAngle = MAX_ROOM_ANGLE + .1;
  assert.throws(() => validateProject(project), /飞行模式/);
});

test("old packages open as horizontal side rooms with gradual boundary braking", async () => {
  const project = projectWith({flightMode:undefined,roomAngle:undefined});
  const bytes = new TextEncoder().encode(JSON.stringify(project));
  const size = new DataView(new ArrayBuffer(4));
  size.setUint32(0,bytes.length);
  const migrated = await unpack(new Blob(["NOTEDASH1",size.buffer,bytes,Uint8Array.of(42)]));
  assert.equal(migrated.project.scenes[0].flightMode,"side");
  assert.equal(migrated.project.scenes[0].roomAngle,0);
  assert.equal(new Uint8Array(await migrated.audio.arrayBuffer())[0],42);
  assert.equal((await unpack(pack(project,migrated.audio))).project.scenes[0].flightMode,"side");
  const run = newRun(compile(project));
  assert.equal(flightLayout(run.room),"side");
  let previous = 0, peak = 0;
  fly(run,240,0,state => {
    assert.ok(previous-state.vy < 60);
    assert.ok(state.y < BOTTOM);
    previous = state.vy;
    peak = Math.max(peak,state.vy);
  });
  assert.ok(peak > 200 && run.vy < 1);
  assert.ok(BOTTOM - run.y < 1 && run.wall > .8);
});

test("angled rooms keep normal flight inside the climb limit and settle along either edge", () => {
  for (const [angle,control,edge] of [[25,1,TOP],[-25,DIVE,BOTTOM],[MAX_ROOM_ANGLE,0,BOTTOM]]) {
    const run = newRun(compile(projectWith({flightMode:"side",roomAngle:angle})));
    fly(run,900,control,state => {
      const climbing = angle*Math.PI/180 - Math.atan2(state.vy,SPEED);
      assert.ok(climbing <= Math.atan2(CLIMB_SPEED,SPEED) + 1e-8);
    });
    assert.ok(Math.abs(run.y-edge)<1);
    assert.ok(Math.abs(run.vy)<1);
    assert.ok(Math.abs(run.wall)>.8);
  }
});

test("top view advances without altitude input and held heading needs an opposite turn", () => {
  const run = newRun(compile(projectWith({flightMode:"top",viewPitch:45})));
  fly(run,120,1 | DIVE);
  assert.equal(run.y,midpoint);
  assert.equal(run.heading,0);
  fly(run,34,STEER_LEFT);
  assert.ok(run.heading<-.1 && run.bank<-.6 && run.y<midpoint-9);
  const position=run.y;
  fly(run,25,0);
  assert.ok(run.y<position-12 && run.heading<-.12 && Math.abs(run.bank)<.22);
  fly(run,49,STEER_RIGHT);
  assert.ok(run.heading>0 && run.bank>0);
});

test("top boundary reduces heading gradually under held input and allows turning away", () => {
  for (const control of [STEER_LEFT, STEER_RIGHT]) {
    const sign = control===STEER_LEFT ? -1 : 1;
    const run = newRun(compile(projectWith({flightMode:"top",viewPitch:90})));
    let lastHeading=0, peak=0;
    fly(run,780,control,state=>{
      assert.ok(Math.abs(state.heading-lastHeading)<.06);
      lastHeading=state.heading;
      peak=Math.max(peak,Math.abs(state.heading));
    });
    assert.ok(peak>.25 && Math.abs(run.heading)<.10);
    assert.ok((run.y-midpoint)*sign>155 && Math.abs(run.wall)>.62);
    const position=run.y;
    fly(run,70,sign<0?STEER_RIGHT:STEER_LEFT);
    assert.ok((position-run.y)*sign>25);
  }
});

test("mode handoffs preserve chart position and replay uses the new steering bits", () => {
  const project=projectWith({flightMode:"side",roomAngle:12},{flightMode:"top",viewPitch:63},{flightMode:"side",roomAngle:-16});
  for (const [at,y] of [[3.45,midpoint-30],[4.15,midpoint-83],[4.84,midpoint+43],[5.53,midpoint+100]]) {
    project.objects.push({...tools.weak,type:"weak",id:"point-"+at,at,y});
  }
  const run = newRun(compile(project),2.975,midpoint);
  fly(run,3,1);
  const before=run.y;
  fly(run,1,1);
  assert.equal(run.room.mode,"top");
  assert.equal(run.y,before);
  const replay=search(project,3,midpoint,30);
  assert.ok(replay.inputs.some(input=>input & (STEER_LEFT|STEER_RIGHT)));
  const checked=newRun(compile(project),3,midpoint);
  for (const input of replay.inputs) step(checked,input);
  assert.equal(checked.score,replay.score);
  assert.ok(checked.score>=300);
  assert.equal(checked.room.mode,"side");
});

test("same-mode angle changes interpolate without moving the chart coordinate", () => {
  const project=projectWith({flightMode:"side",roomAngle:22},{flightMode:"side",roomAngle:-22});
  assert.equal(flightRoomAt(project,3).angle,22);
  assert.ok(Math.abs(flightRoomAt(project,3.275).angle) < 1e-10);
  assert.equal(flightRoomAt(project,3.6).angle,-22);
});

test("a scene trial clips to the playable range without changing the song clock", () => {
  const project=projectWith({flightMode:"side"},{flightMode:"top",viewPitch:65},{flightMode:"side"});
  project.start = 1.4;
  project.end = 8.5;
  assert.deepEqual(sceneRange(project,project.scenes[0]),{start:1.4,end:3,includesEnd:false});
  assert.deepEqual(sceneRange(project,project.scenes[1]),{start:3,end:6,includesEnd:false});
  assert.deepEqual(sceneRange(project,project.scenes[2]),{start:6,end:8.5,includesEnd:true});
});

test("a rail across two control modes remains a single scoring target", () => {
  const project=projectWith({flightMode:"side"},{flightMode:"top",viewPitch:65});
  const rail={...tools.rail,type:"rail",id:"crossing",at:2.5,y:midpoint,
    nodes:[{t:2.5,y:midpoint},{t:3.5,y:midpoint}],marks:[]};
  project.objects.push(rail);
  const level=compile(project), run=newRun(level,2.5,midpoint);
  assert.equal(level.targets.length,1);
  fly(run,tick(3.5)-tick(2.5)+1,0);
  assert.equal(run.room.mode,"top");
  assert.equal(run.results.get(rail.id),rail.score);
  assert.equal(run.score,rail.score);
});

test("top previews and playback paint their water and tern with a balanced transform", () => {
  let saves=0, gradientCount=0;
  const ctx = new Proxy({
    save(){ saves++; },
    restore(){ assert.ok(saves>0); saves--; },
    createLinearGradient(){
      gradientCount++;
      return { addColorStop(){} };
    },
  },{ get:(target,member)=>target[member] ?? (()=>{}) });
  for (const pitch of [45,90]) {
    const project=projectWith({flightMode:"top",viewPitch:pitch});
    const run=newRun(compile(project));
    fly(run,40,STEER_RIGHT);
    paintGame(ctx,run,run.frame*STEP,true);
    assert.equal(saves,0);
    paintGame(ctx,run,run.frame*STEP,true,undefined,true);
    assert.equal(saves,0);
  }
  assert.ok(gradientCount>=12);
});

test("camera pitch does not change overhead heading, banking, or lateral movement", () => {
  const create = viewPitch => newRun(compile(projectWith({flightMode:"top",viewPitch})));
  const shallow=create(45), vertical=create(90);
  for (const [frames,input] of [[57,STEER_LEFT],[140,0],[42,STEER_RIGHT],[125,0]]) {
    fly(shallow,frames,input);
    fly(vertical,frames,input);
    for (const key of ["y","vy","heading","bank","wall"]) assert.equal(shallow[key],vertical[key]);
  }
});

test("an oblique camera makes distant lanes converge without rotating the forward axis", () => {
  const oblique=topCamera(45), vertical=topCamera(90);
  assert.ok(oblique.y+oblique.b/oblique.depth>0);
  assert.equal(vertical.depth,0);
  for (const camera of [oblique,vertical]) {
    const near=projectGround(camera,0,0), far=projectGround(camera,791,0);
    assert.equal(far.x,near.x);
    assert.ok(far.y<near.y);
    assert.ok(Math.abs(groundDistance(camera,far.y)-791)<1e-8);
  }
  assert.ok(projectGround(oblique,791,200).x-oblique.x < (projectGround(oblique,0,200).x-oblique.x)/2);
  assert.equal(projectGround(vertical,791,200).x,projectGround(vertical,0,200).x);
});

test("top editing maps forward to later beats and maps right to higher lane coordinates", () => {
  const view=chartView(true,11,8), origin=view.screen(view.axisAt(11),midpoint);
  const future=view.screen(view.axisAt(12.5),midpoint+45);
  assert.ok(future.y<origin.y);
  assert.ok(future.x>origin.x);
  const chart=view.chart(future.x,future.y);
  assert.equal(view.timeAt(chart.axis),12.5);
  assert.ok(Math.abs(chart.lane-midpoint-45)<1e-9);
  const side=chartView(false,11,8);
  assert.ok(side.screen(side.axisAt(12.5),midpoint).x>side.screen(side.axisAt(11),midpoint).x);
});

test("scene ownership follows the timeline cut without changing one shared rail", async () => {
  const project=projectWith({flightMode:"side"},{flightMode:"top"});
  const rail={...tools.rail,type:"rail",id:"crossing",at:2.5,y:midpoint,
    nodes:[{t:2.5,y:midpoint},{t:3.5,y:midpoint}],marks:[]};
  project.objects.push(rail,{...tools.note,type:"note",id:"next",at:3,y:midpoint});
  project.events.push({id:"caption",at:3,type:"narration",duration:1,text:"下一段"});
  const owned=assignSceneOwners(project);
  assert.deepEqual(owned.objects.map(item=>item.sceneId),["room-0","room-1"]);
  assert.equal(owned.events[0].sceneId,"room-1");
  assert.equal(owned.objects[0].nodes,rail.nodes);
  assert.equal(assignSceneOwners(owned),owned);
  owned.scenes[1].at=3.1;
  const saved=await unpack(pack(owned,new Blob([Uint8Array.of(1)])));
  assert.deepEqual(saved.project.objects.map(item=>item.sceneId),["room-0","room-0"]);
  assert.equal(saved.project.events[0].sceneId,"room-0");
});
