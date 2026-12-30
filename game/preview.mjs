import {makeChart, tools, tick, STEP, SPEED, isArea, isBody, passive, areaWidth, yOn, placeBoards, isBeat, objectEnd, feedbackDuration, timbres, clamp, TOP, BOTTOM} from "./project.mjs";
import {DIVE, compile, newRun, step, dashDuration, dashTravel, advance, impactRate, isVerticalDash} from "./level.mjs";
import {paintBeatPreview, paintGame} from "./render.mjs";

// A short approach lets the player see the object before input. The preview
// then advances the same simulation and draws the same frame as a trial.
export function previewFlight(source,bpm,mode="normal",character) {
  const chart=makeChart({title:"试演",duration:1,bpm});
  if(character) chart.character=character;
  const item=structuredClone(source);
  const surface=item.type==="point" && item.material && item.material!=="plain";
  const approach=surface?Math.max(.75,Math.min(1.65,(item.gatherBeats??0)*60/bpm)+.21):.6;
  const shift=approach-item.at;
  const companions=item.companions??[];
  delete item.companions;
  delete item.attachment;
  if (item.nodes) for(const node of item.nodes) node.t=node.t-item.at+.6;
  item.at=approach;
  chart.objects=item.type==="board"?placeBoards(item,bpm):[item];
  for(const child of companions) {
    child.at=clamp(child.at+shift,item.at,objectEnd(item));
    chart.objects.push(child);
  }
  if(surface && item.resonance && item.resonance!=="off")
    chart.objects.push({...item,id:item.id+"/echo",at:item.at+Math.min(.32,45/bpm),gatherBeats:0,lyrics:""});
  if(item.type==="string" && item.stringWake==="cloud") {
    const at=item.at+Math.min(.58,90/bpm);
    chart.objects.push({...tools.cloud,id:item.id+"/cloud",type:"cloud",at,y:item.y,mode:"ambient",
      marks:[],nodes:[{t:at,y:item.y},{t:at+.95,y:clamp(item.y-75,TOP,BOTTOM)}]});
  }
  const board=item.type==="board", vertical=board && isVerticalDash(item);
  chart.startY=clamp(item.y+(vertical?(item.direction==="up"?55:-55):0),TOP,BOTTOM);
  const side=item.y>371?-1:1;
  const offset=t=>{
    if(item.type==="point") return mode==="skip"?side*85:mode==="upper"?-24:mode==="lower"?24:0;
    if(isBody(item.type)) return mode==="skip"?side*(item.span/2+14):
      mode==="upper"?-.44*item.span:mode==="lower" ? .44*item.span:0;
    if(item.type==="obstacle" && mode==="skip") return side*((item.radius??item.size)+16);
    if(!isArea(item.type)) return 0;
    const u=(t-item.at)/(objectEnd(item)-item.at);
    return mode==="skip"?side*(areaWidth(item,t)+55):
      mode==="edge"?side*areaWidth(item,t)*.86:
      mode==="return" && u>.2 && u<.58?side*(areaWidth(item,t)+86):0;
  };
  if(!board) chart.startY=clamp(item.y+offset(item.at),TOP,BOTTOM);
  const delay=mode==="early" ? -.14 : mode==="late" ? .09 : vertical ? -.1 : -.075;
  const start=board ? .6+delay : approach;
  const echoes=item.boardMode==="pierce"?(item.layers-1)*item.interval*60/bpm:0;
  const tail=Math.max(item.type==="obstacle"?item.hitDuration+.5:.74,feedbackDuration(item,bpm));
  chart.song.duration=chart.end=Math.max(objectEnd(item),objectEnd(chart.objects.at(-1)))+tail+echoes;
  const level=compile(chart), checks=new Set(level.targets[0].marks.map(m=>m.frame));
  const presses=new Set(level.boards.map(o=>tick(o.at+delay)));
  // Compute real flight inputs lazily so editing long paths stays responsive.
  const pilot=newRun(level,start), keys=[];
  function inputs(f) {
    while(pilot.frame<f) {
      const frame=pilot.frame+1,t=frame*STEP;
      let key=checks.has(frame) && mode!=="skip"?4:0;
      if(presses.has(frame) && mode!=="skip") key|=2;
      if(surface || isArea(item.type) || item.type==="staccato" || level.boards.length>1) {
        const at=Math.min(t+.075,objectEnd(item));
        const target=yOn(item,at)+offset(at)+(vertical?(item.direction==="up"?55:-55):0);
        if(pilot.y+pilot.vy*.075>target && mode!=="drift") key|=1;
        const fraction=(t-item.at)/(objectEnd(item)-item.at);
        if(item.type==="cloud" && mode==="return" && side>0 && fraction>.23 && fraction<.43) key=DIVE;
      }
      step(pilot,key);
      keys[frame]=key;
    }
    return keys[f]??0;
  }
  return {chart,level,start,inputs};
}

export function boardGuide(item,bpm) {
  const {level,start,inputs}=previewFlight({...item,boardMode:"single"},bpm);
  const flight=newRun(level,start), path=[[item.at+start-.6,flight.y]];
  let contact;
  for(let i=0;i<tick(dashDuration(item));i++){
    step(flight,inputs(flight.frame+1));
    const point=[path[0][0]+dashTravel((i+1)*STEP,item),flight.y];
    path.push(point);
    if(!contact && flight.results.has(item.id)) {
      const offset=flight.effects.find(e=>e.type==="boardBreak").contact;
      contact=isVerticalDash(item)?[item.at+offset*(item.direction==="up"?1:-1)/SPEED,item.y]:[item.at,item.y+offset];
    }
  }
  return {path,contact};
}

function button(text) {
  return Object.assign(document.createElement("button"),{type:"button",textContent:text});
}

export function objectPreview({dialog,inputs,getItem,bpm,character,motion,background,batch=false}) {
  const panel=document.createElement("section"),screen=document.createElement("canvas");
  const caption=document.createElement("small"), replay=button("▶ 预览命中");
  const bar=document.createElement("div"), loop=button("循环"),slow=button("½ 速"),scene=button("背景");
  const timing=document.createElement("select");
  timing.setAttribute("aria-label","试演路线");
  const type=getItem({}).type;
  const modes=isBody(type)||type==="point"?[["normal","居中"],["upper","近上端"],["lower","近下端"],["skip","错过"]]:
    isArea(type)?[["normal","直穿"],...(type==="cloud"?[["drift","松手随流"]]:[]),["edge","沿边"],["return","离开再进入"],["skip","绕过"]]:
    type==="obstacle"?[["normal","撞击"],["skip","避开"]]:
    type==="rhythm"?[["normal","全打卡"],["skip","漏打卡"]]:
    [["normal","准时"],["early","早按"],["late","晚按"],["skip","错过"]];
  for (const [value,label] of modes)
    timing.add(new Option(label,value));
  bar.className="preview-bar";
  bar.append(timing,scene,slow,loop,replay);
  panel.className="beat-preview";
  screen.width=900; screen.height=315;
  panel.append(screen,caption,bar);
  const context=screen.getContext("2d");
  let frame;
  const enabled=b=>b.getAttribute("aria-pressed")==="true";
  for(const b of [loop,slow,scene]) {
    b.setAttribute("aria-pressed","false");
    b.onclick=()=>{ b.setAttribute("aria-pressed",String(!enabled(b))); update(true); };
  }
  scene.hidden=!background;
  timing.onchange=()=>update(true);
  function stop() {
    cancelAnimationFrame(frame);
  }
  function update(play) {
    stop();
    try {
      const values=Object.fromEntries(inputs.filter(i=>i.enabled() && i.node.validity.valid)
        .map(i=>[i.node.name,i.read()]));
      const item=getItem(values);
      const detailed=type==="point" && item.material && item.material!=="plain";
      const beat=isBeat(item.type) && !isBody(item.type) && !enabled(scene) && !detailed;
      timing.hidden=!(detailed || isBody(type)||isArea(type)||type==="board"||type==="obstacle"||type==="rhythm");
      replay.textContent=isBeat(item.type)?"▶ 预览命中":"▶ 试演";
      const prefix=batch?"首个道具 · ":"";
      let flight,run,control,end,t=0,previous;
      if (beat) {
        item.feedbackSeconds=feedbackDuration(item,bpm);
        const beats=item.feedbackBeats || timbres[item.timbre??"classic"].beats;
        caption.textContent=prefix+(beats?beats+" 拍 · ":"")+Number(item.feedbackSeconds.toFixed(3))+" 秒";
        end=.42+item.feedbackSeconds;
      } else {
        flight=previewFlight(item,bpm,timing.value,character);
        end=flight.chart.end;
        control=flight.inputs;
        caption.textContent=prefix+tools[item.type].label+" · "+Number((end-flight.start).toFixed(2))+" 秒";
      }
      function reset() {
        t=0;
        if(flight) run=newRun(flight.level,flight.start);
      }
      function draw() {
        if(beat) {
          paintBeatPreview(context,item,play?t-.42:-.27,motion);
          return;
        }
        if (t>=flight.start) advance(run,t,control);
        context.save();
        const scale=Math.min(detailed && !enabled(scene)?1.23:!enabled(scene) ? .91 : .71,285/Math.max(item.span??0,item.thickness??0,item.finishWidth??0));
        context.fillStyle="#091820";
        context.fillRect(0,0,screen.width,screen.height);
        const center=clamp(run.y,225,495);
        context.setTransform(scale,0,0,scale,Math.max(0,(900-scale*1280)/2),157.5-scale*center);
        const showTime=detailed && !play?flight.start-.32:t;
        paintGame(context,run,showTime,motion,undefined,true,false,enabled(scene)?background:null);
        context.restore();
        if(isArea(type)) {
          const area=flight.level.areas[0],state=run.areas.get(area.id);
          const ratio=(state?.hits??0)/(area.sampleCount||area.last-area.first);
          caption.textContent=prefix+(type==="cluster"?"采样 ":"停留 ")+Math.round(100*ratio)+"% · "+(passive(area)?"氛围":(state?.points??0)+" 分");
        }
        if (item.type==="board" && t>=flight.start) {
          const boards=flight.level.boards;
          caption.textContent=boards.length>1?boards.filter(o=>run.results.get(o.id)>=0).length+" / "+boards.length+" 块":run.results.get(item.id)>=0?"已穿板":t>.8?"错过跳板":"冲刺";
        }
      }
      function render(now) {
        if(!dialog.open) return;
        if(previous!==undefined) t+=Math.min(.08,(now-previous)/1000)*(enabled(slow) ? .5 : 1)*(run?impactRate(run,t):1);
        previous=now;
        if (t>=end) {
          if(!enabled(loop)) { if(detailed) reset(); play=false; draw(); return; }
          reset();
        }
        draw();
        frame=requestAnimationFrame(render);
      }
      reset();
      draw();
      if(play) frame=requestAnimationFrame(render);
    } catch(error) {caption.textContent=error.message;}
  }
  replay.onclick=()=>update(true);
  for(const input of inputs) {
    if (input.node.name==="name") continue;
    input.wrap.addEventListener("input",e=>{if(e.target.type!=="checkbox") update(motion);});
    input.wrap.addEventListener("change",e=>{if(e.target.type==="checkbox") update(false);});
  }
  dialog.addEventListener("close",stop,{once:true});
  update(false);
  return panel;
}
