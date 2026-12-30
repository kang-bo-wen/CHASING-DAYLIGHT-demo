import test from "node:test";
import assert from "node:assert/strict";
import {sampleObject,attachPoint} from "../game/project.mjs";
import {newRun,advance} from "../game/level.mjs";
import {previewFlight} from "../game/preview.mjs";
import {paintGame,paintAnchor} from "../game/render.mjs";

// Record the paint operations, including stops in gradients, without a DOM.
function trace(draw) {
  const ops=[],stack=[];
  const gradient=()=>({addColorStop:(...args)=>ops.push(["stop",...args])});
  const ctx=new Proxy({
    globalAlpha:1,createRadialGradient:gradient,createLinearGradient:gradient,
    save(){stack.push(this.globalAlpha);},
    restore(){assert.ok(stack.length);this.globalAlpha=stack.pop();}
  },{get:(target,key)=>target[key]??((...args)=>ops.push([key,...args]))});
  draw(ctx);
  assert.equal(stack.length,0);
  return ops;
}

test("only 汐 gets the four light materials in flight and Pattern previews",()=>{
  for(const material of ["filament","pulse","crystal","drop","plain","dust"]) {
    const point=sampleObject("point",{material,streamLength:0,resonance:"thread",gatherBeats:1},128);
    function preview(character) {
      const flight=previewFlight(point,128,"normal",character);
      const run=newRun(flight.level,flight.start);
      const art=trace(c=>paintGame(c,run,flight.start-.3,true,undefined,true));
      advance(run,flight.chart.end,flight.inputs);
      return {art,score:run.score,results:run.results};
    }
    const old=preview(),xi=preview("汐");
    assert.deepEqual(preview("游隼"),old);
    assert.equal(xi.score,old.score);
    assert.deepEqual(xi.results,old.results);
    if(material==="plain" || material==="dust") assert.deepEqual(xi.art,old.art);
    else assert.notDeepEqual(xi.art,old.art);
    assert.equal("character" in point,false);
  }
});

test("editor orbit anchors follow the level character without changing the attachment",()=>{
  const rail={...sampleObject("rail",{},128),id:"carrier"};
  const point=sampleObject("point",{material:"drop",figure:"circle"},128);
  attachPoint(point,rail,{style:"orbit"});
  const original=structuredClone(point);
  const render=character=>trace(c=>paintAnchor(c,point,rail,t=>t*450,false,character));
  assert.notDeepEqual(render("汐"),render());
  assert.deepEqual(render("游隼"),render());
  assert.deepEqual(point,original);
});
