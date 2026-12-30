import { channels, environment, presets, sample, settings } from "./atmosphere.mjs";
import { $, formatTime } from "./play.mjs";
import { clamp } from "./project.mjs";

export function createCurves({redraw,changed,pause,status}) {
  const canvas=$("#curve"), c=canvas.getContext("2d"), bar=$("#fxAmount");
  const checks=new Map(),buttons=new Map();
  let data,project,cues,t=0,key="master",drag,clipboard;
  const track=()=>data[key];
  const width=canvas.width, height=canvas.height, pad=16;
  const x=time=>pad+(time-project.start)/(project.end-project.start)*(width-2*pad);
  const y=value=>height-pad-value*(height-2*pad);
  function select(channel) {
    key=channel;
    for (const [name,button] of buttons) {
      checks.get(name).checked=data[name].enabled;
      button.ariaPressed=String(key===name);
      button.lastChild.textContent=data[name].points.length || "";
    }
    $("#fxLabel").textContent=channels[key];
    $("#curveMode").value=track().mode;
    const options=$("#fxSettings");
    if (options.dataset.key!==key) {
      options.replaceChildren();
      options.dataset.key=key;
      options.hidden=!Object.hasOwn(settings,key);
      for (const [field,[title,min,max,step,initial]] of Object.entries(settings[key] ?? {})) {
        const label=document.createElement("label"), input=document.createElement("input");
        label.textContent=title;
        Object.assign(input,{type:"number",min,max,step,value:track()[field] ?? initial});
        input.onchange=()=>{
          if (!input.value || !input.checkValidity()) {input.value=track()[field] ?? initial;return;}
          track()[field]=input.valueAsNumber;commit();
        };
        label.append(input);options.append(label);
      }
    }
    draw(t);
  }
  function commit(time=t) {
    changed();
    select(key);
    redraw(time);
  }
  function draw(time) {
    t=time;
    if ($("#automation").hidden || !data) return;
    const curve=track(), value=sample(curve,t);
    bar.value=Math.round(value*100);
    $("#fxValue").textContent=bar.value+"%";
    $("#trackName").textContent=channels[key]+" · "+formatTime(time);
    $("#resetCurve").disabled=!curve.points.length;
    c.fillStyle="#0a1720";c.fillRect(0,0,width,height);
    c.fillStyle="#243743";
    for(let i=0;i<=4;i++) c.fillRect(0,y(i/4),width,2);
    for(let i=0;i<=16;i++) c.fillRect(pad+i*(width-2*pad)/16,0,1,height);
    c.fillStyle="#c08a57";
    for(const cue of cues.slice(1)) c.fillRect(x(cue.time),0,2,height);
    c.beginPath();
    for(let i=0;i<=480;i++) {
      const at=project.start+(project.end-project.start)*i/480;
      c.lineTo(x(at),y(sample(curve,at)));
    }
    c.strokeStyle=curve.enabled ? "#8ddbc7" : "#85939d";c.lineWidth=4;c.stroke();
    c.lineTo(width-pad,height);c.lineTo(pad,height);c.closePath();c.fillStyle="#5cbfac28";c.fill();
    c.fillStyle="#ffbf84";c.fillRect(x(time)-1,0,3,height);
    for(const [at,v] of curve.points) {
      c.beginPath();c.arc(x(at),y(v),8,0,Math.PI*2);c.fillStyle="#c0f4df";c.fill();
    }
  }
  function point(event) {
    const r=canvas.getBoundingClientRect();
    const px=(event.clientX-r.left)*width/r.width, py=(event.clientY-r.top)*height/r.height;
    let at=project.start+(px-pad)/(width-2*pad)*(project.end-project.start);
    if ($("#fxSnap").checked) {
      const beat=60/project.bpm;
      at=project.phase+Math.round((at-project.phase)/beat)*beat;
    }
    const hit=track().points.findIndex(([time,v])=>Math.hypot((x(time)-px)*r.width/width,(y(v)-py)*r.height/height)<9);
    return {at:clamp(+at.toFixed(3),project.start,project.end),v:clamp(1-(py-pad)/(height-2*pad),0,1),hit};
  }
  function add(at,v) {
    const curve=track(),existing=curve.points.find(p=>Math.abs(p[0]-at)<.0001);
    if (existing) existing[1]=v;
    else if (curve.points.length<2048) {
      curve.points.push([at,v]);curve.points.sort((a,b)=>a[0]-b[0]);
    } else {status("每条曲线最多 2048 个点");return;}
    curve.enabled=true;
    commit(at);
  }
  canvas.onpointerdown=e=>{
    if (e.button!==0) return;
    pause();
    const {at,hit}=point(e);
    if (hit<0) {redraw(at);return;}
    drag=hit;
    canvas.setPointerCapture(e.pointerId);
    redraw(track().points[drag][0]);
  };
  canvas.onpointermove=e=>{
    if (drag==null) return;
    const {at,v}=point(e), pts=track().points;
    const lo=pts[drag-1]?.[0] ?? -1, hi=pts[drag+1]?.[0] ?? Infinity;
    const next=at>lo && at<hi ? at : pts[drag][0];
    pts[drag]=[next,v];commit(next);
  };
  canvas.onlostpointercapture=()=>{drag=null;};
  canvas.ondblclick=e=>{const {at,v,hit}=point(e);if(hit<0)add(at,v);};
  canvas.oncontextmenu=e=>{
    e.preventDefault();const {hit}=point(e);
    if (hit>=0) {track().points.splice(hit,1);commit();}
  };
  $("#addKey").onclick=()=>{pause();add(t,sample(track(),t));};
  bar.oninput=()=>{
    pause();
    if (track().points.length) add(t,+bar.value/100);
    else {track().strength=+bar.value/100;track().enabled=true;commit();}
  };
  $("#resetCurve").onclick=()=>{track().strength=sample(track(),t);track().points=[];commit();};
  $("#curveMode").onchange=e=>{track().mode=e.target.value;commit();};
  $("#copyCurve").onclick=()=>{clipboard=structuredClone(track());$("#pasteCurve").disabled=false;};
  $("#pasteCurve").onclick=()=>{
    const {points,mode,strength}=structuredClone(clipboard);
    Object.assign(track(),{points,mode,strength,enabled:true});commit();
  };
  for (const name of Object.keys(presets)) $("#preset").add(new Option(name,name));
  $("#preset").onchange=e=>{
    const name=e.target.value;
    e.target.value="";
    if (!name) return;
    if (Object.values(data).some(track=>track.points.length) && !confirm("替换各项特效及其曲线？全局强度曲线会保留。")) return;
    const {master,...others}=environment(presets[name]);
    Object.assign(data,others);key="master";commit();
  };
  for (const [name,title] of Object.entries(channels)) {
    const row=document.createElement("div"),check=document.createElement("input"),button=document.createElement("button");
    check.type="checkbox";check.setAttribute("aria-label","启用"+title);
    check.onchange=()=>{data[name].enabled=check.checked;key=name;commit();};
    button.textContent=title;button.append(document.createElement("span"));
    button.onclick=()=>select(name);
    checks.set(name,check);buttons.set(name,button);
    row.append(check,button);$("#channels").append(row);
  }
  return {draw,enter(p,series,time) {
    delete $("#fxSettings").dataset.key;
    if (data!==series.environment) key="master";
    data=series.environment;cues=series.cues;project=p;t=time;select(key);
  }};
}
