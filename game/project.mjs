import {maxScenes,validateScene,validateEnvironment} from "./atmosphere.mjs";
export const WIDTH = 1280;
export const HEIGHT = 720;
export const TOP = 147;
export const BOTTOM = 595;
export const PLAYER = 282;
export const SPEED = 454.25;
export const STEP = 1 / 120;
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const tick = t => Math.round(t / STEP);
export const id = () => crypto.randomUUID();

export const railBorderDefaults = { borderMode: "none", borderWidth: 1, borderColor: "#569383" };
const releaseDefaults = {
  releaseBeats: 0,
};
const lyricDefaults = { lyrics: "", lyricSize: 20, lyricStyle: "常规", lyricDuration: .82, lyricTiming: "manual" };
const impactDefaults = { size: 48, angle: 0, hitPenalty: 100, hitRate: 85, hitDuration: .25, hitPitch: "bend" };
const body={score:100,shake:3,feedbackPower:100,feedbackBeats:2,timbre:"none",...lyricDefaults};
const area={score:800,shake:0,thickness:160,finishWidth:160,shape:"节点曲线",mode:"play",density:55,
  softness:55,drift:20,recovery:1,entryFx:"none",exitFx:"none",feedbackPower:80,feedbackBeats:1};
const band={material:"plain",trailFx:"tint",entryFx:"classic",exitFx:"classic",feedbackPower:100,feedbackBeats:1,lineWidth:2};
export const cloudDefaults={guide:94,buoyancy:96,barrier:78,guideEnd:73,buoyancyEnd:86,barrierEnd:58,wake:80};
export const pointMaterials={plain:"经典",crystal:"凝晶",filament:"流丝",pulse:"脉冲",drop:"液滴",dust:"星尘"};
export const resonances={off:"关闭",echo:"光感共鸣",thread:"细丝相连"};
export const stringWakes={off:"关闭",silk:"余丝",cloud:"汇入下一朵音云"};
export const pointFinish={material:"plain",skinFlow:60,streamLength:32,wingInk:50,gatherBeats:0,resonance:"off"};
export const tools = {
  point:{label:"图形点",icon:"◆",...body,...pointFinish,color:"#b8f0d4",figure:"diamond",size:20,opacity:100,timbre:"crystal",feedbackBeats:0},
  string:{label:"琴弦",icon:"Ⅱ",...body,stringWake:"off",color:"#ffe3aa",span:162,strands:3,gauge:1.4,tension:5,damping:4,flex:36},
  membrane:{label:"音膜",icon:"◉",...body,color:"#f7b88e",span:108,tension:4,damping:4,flex:35,timbre:"pulse",feedbackBeats:1},
  gate:{label:"穿越环",icon:"◎",...body,color:"#ffdea1",span:156,layers:3,spread:40,layerDelay:.07,timbre:"rays"},
  cloud:{label:"音云",icon:"☁",...area,...cloudDefaults,color:"#83ccec"},
  corridor:{label:"宽轨",icon:"═",...area,color:"#9ae6cc",thickness:122,finishWidth:88},
  cluster:{label:"星群",icon:"⁘",...area,color:"#ffdd9f",division:4,seed:19,entryFx:"dust",attract:78},
  wave:{label:"波场",icon:"∿",...area,color:"#c8bcff",waveform:"sine",cycles:2,amplitude:70,layers:3,phaseOffset:0},
  wind:{label:"风丝 · 氛围",icon:"≋",...area,color:"#b4deec",mode:"ambient",score:0},
  staccato:{label:"断奏轨",icon:"┅",...band,color:"#baded8",slideColor:"#ffedaf",shape:"节点曲线",score:300,shake:2,frequency:3,period:1,duty:65,cutPhase:0,...lyricDefaults},
  strong: { label: "大方块", icon: "■", color: "#ffb187", opacity: 100, shake: 15, score: 100, ...lyricDefaults },
  weak: { label: "小方块", icon: "▪", color: "#f5da9f", opacity: 100, shake: 7, score: 100, ...lyricDefaults },
  melody: { label: "大菱形", icon: "◆", color: "#b8f0d4", score: 100, ...lyricDefaults },
  note: { label: "小菱形", icon: "◇", color: "#b8f0d4", score: 100, ...lyricDefaults },
  rail: { ...band,label: "滑翔线", icon: "━", color: "#9de3cb", slideColor: "#e1fff4", shape: "节点曲线", lineStyle: "clean", shake: 4, frequency: 4, score: 300, ...railBorderDefaults, ...releaseDefaults, ...lyricDefaults },
  rhythm: { ...band,checkFx:"classic",missFx:"classic",markBeats:0,label: "节奏线", icon: "↥", color: "#f2c394", slideColor: "#ff906e", shape: "节点曲线", shake: 4, frequency: 4, checkShake: 12, score: 300, ...railBorderDefaults, ...lyricDefaults },
  board: { boardMode:"single",layers:3,interval:.5,material:"ice",breakFx:"shatter",dashFx:"classic",shake:12,feedbackPower:100,feedbackBeats:1,label: "跳板", icon: "▥", color: "#ff9a6f", direction: "right", score: 400, ...lyricDefaults },
  obstacle: { breakFx:"shatter",shake:14,feedbackPower:100,feedbackBeats:1,label: "障碍物", icon: "◈", color: "#667c83", score: 0, ...impactDefaults },
};
export const isRail = type => ["rail","rhythm","staccato"].includes(type);
export const isArea = type => ["cloud","corridor","wave","cluster","wind"].includes(type);
export const isPath = type => isRail(type) || isArea(type);
export const isBody = type => ["string","membrane","gate"].includes(type);
export const isLegacyPoint = type => ["strong","weak","melody","note"].includes(type);
export const diamondShape = item => isDiamond(item.type) || (item.type==="point" && item.figure==="diamond");
export const figures={diamond:"菱形",square:"方形",circle:"圆形",triangle:"三角形",hex:"六边形"};
export function modernPoint(o) {
  if(!isLegacyPoint(o.type)) return o;
  const diamond=isDiamond(o.type);
  return {...o,type:"point",figure:diamond?"diamond":"square",size:["strong","melody"].includes(o.type)?28:20,
    shake:o.shake??(diamond?11:tools[o.type].shake),timbre:o.timbre??"classic",opacity:o.opacity??100};
}
export function areaWidth(o,t) {
  const u=clamp((t-o.at)/(objectEnd(o)-o.at),0,1);
  return (o.thickness+(o.finishWidth-o.thickness)*u)/2;
}
export const passive=o=>o.mode==="ambient" || o.type==="wind";
export const railMaterials={plain:"经典",bow:"弓弦",water:"水面",wind:"风丝",spectrum:"光谱",dust:"粒子"};
export const boardMaterials={ice:"冰晶",skin:"弹膜",harp:"琴弦",sail:"风帆",light:"光闸"};
export const breakEffects={shatter:"碎裂",pluck:"弹拨",bounce:"回弹",scatter:"随风掀开",fan:"光闸展开"};
export const trails={tint:"仅变色",float:"随风飘散",bow:"弦振",water:"水花",spectrum:"流光",dust:"星尘",none:"无"};
export const boardModes={single:"普通",pierce:"贯穿 · 一次空格",relay:"接力 · 逐板按键"};
export const waves={sine:"正弦波",triangle:"三角波",saw:"锯齿波",square:"方波"};
export const isDiamond = type => type === "melody" || type === "note";
export const isBeat = type => isLegacyPoint(type) || type==="point" || isBody(type);
export const timbres = {
  none:{label:"无扩散"},
  classic: { label:"原版 · 随方块或菱形" },
  crystal: { label:"晶体 · Piano", beats:2 },
  strings: { label:"弦丝 · Strings", beats:4 },
  mist: { label:"云雾 · Pad", beats:8 },
  pulse: { label:"圆环 · Kick", beats:.5 },
  shards: { label:"碎片 · Snare", beats:1 },
  dust: { label:"星尘 · Hi-hat", beats:.25 },
  wave: { label:"波形 · Wobble Bass", beats:2 },
  rays: { label:"光束 · Supersaw", beats:4 },
};
export const DIAMOND_DURATION = .92;
export function feedbackDuration(item, bpm) {
  const beats = item.feedbackBeats || timbres[item.timbre ?? "classic"].beats;
  return beats ? beats * 60 / bpm : diamondShape(item) ? DIAMOND_DURATION : .65;
}
export const hasSlideColor = isRail;
export const isLyricCarrier = type=>isBeat(type) || isRail(type) || type==="board";
export const midpoint = (TOP + BOTTOM) / 2;
export const FLIGHT_SCALE = HEIGHT * (.86 - .17) / 490;
export const CLIMB_SPEED = 340 * FLIGHT_SCALE;
export const MAX_ROOM_ANGLE = Math.floor(Math.atan2(CLIMB_SPEED, SPEED) * 1800 / Math.PI) / 10;
export const DEFAULT_VIEW_PITCH = 65;
export const MIN_VIEW_PITCH = 45;
export const MAX_VIEW_PITCH = 90;
export const flightMode = scene => scene?.flightMode ?? "side";
export const flightLayout = room => room?.mode === "top" || Math.abs(room?.angle ?? 0) > .0001 ? "room" : "side";

export function flightRoomAt(project, time) {
  if (project.version === 2) return { mode: "side", angle: 0, pitch: 0 };
  const scene = sceneAt(project, time);
  const mode = flightMode(scene);
  const previous = project.scenes[project.scenes.indexOf(scene) - 1];
  const sameMode = previous && flightMode(previous) === mode;
  const mixAngle = (old, next) => {
    const u = sameMode ? clamp((time - scene.at) / .55, 0, 1) : 1;
    return old + (next - old) * u * u * (3 - 2 * u);
  };
  return {
    mode,
    angle: mode === "side" ? mixAngle(previous?.roomAngle ?? 0, scene.roomAngle ?? 0) : 0,
    pitch: mode === "top" ? mixAngle(previous?.viewPitch ?? DEFAULT_VIEW_PITCH, scene.viewPitch ?? DEFAULT_VIEW_PITCH) : 0,
  };
}

export function makeLegacyProject(song) {
  return {
    version: 1, title: song.title, song: { ...song }, start: 0, end: song.duration,
    bpm: song.bpm ?? 128, phase: song.phase ?? 0, startY: midpoint,
    scenes: [{ id: id(), at: 0, name: "场景 1", brief: "", theme: "black", bird: "arctic-tern", flightMode: "side", roomAngle: 0, transition: { duration: 0, mode: "background", brief: "" } }],
    objects: [], events: [],
  };
}

export function makeChart(song) {
  return {
    version: 2, title: song.title, song: { ...song }, start: 0, end: song.duration,
    bpm: song.bpm ?? 128, phase: song.phase ?? 0, startY: midpoint, objects: [], events: [],
  };
}

export const makeProject = makeChart;

export function toChart(project) {
  project = validateProject(normalizeProject(project));
  if (project.version === 2) return project;
  const { title, song, start, end, bpm, phase, startY, editorView } = project;
  const withoutScene = ({ sceneId, ...entry }) => entry;
  const objects = project.objects.map(withoutScene);
  const events = project.events.map(withoutScene);
  for (const scene of project.scenes) for (const rock of scene.cliffRocks ?? []) {
    const { label, icon, ...defaults } = tools.obstacle;
    objects.push({ ...defaults, ...rock, type: "obstacle" });
  }
  const chart = { version: 2, title, song, start, end, bpm, phase, startY, objects, events };
  if (editorView) chart.editorView = { time: editorView.time, height: editorView.height };
  return validateProject(chart);
}

export const objectEnd = object => object.nodes?.at(-1).t ?? object.at;

// A cut rail remains a single editable curve. Its gaps have no collision or score.
export function railPieces(o,bpm) {
  if(o.type!=="staccato") return [o];
  const end=objectEnd(o), interval=o.period*60/bpm, pieces=[];
  for(let i=0;i<2048;i++) {
    const at=o.at+(i+(o.cutPhase??0)/100)*interval;
    if(at>=end) break;
    const last=Math.min(end,at+interval*o.duty/100);
    if(tick(last)<=tick(at)) continue;
    const nodes=[{t:at,y:yOn(o,at)},{t:last,y:yOn(o,last)}];
    pieces.push({...o,sourcePath:o,type:"rail",id:i?"cut/"+o.id+"/"+i:o.id,at,y:nodes[0].y,nodes,lyrics:i?"":o.lyrics});
  }
  return pieces.map((part,i)=>({...part,score:Math.round(o.score*(i+1)/pieces.length)-Math.round(o.score*i/pieces.length)}));
}

export function railRelease(item, bpm) {
  if (item.type !== "rail") return null;
  const { releaseBeats = releaseDefaults.releaseBeats } = item;
  const legacyObstacle = item.tailObstacle === "rock";
  const beats = releaseBeats || (legacyObstacle ? 1 : 0);
  if (!beats) return null;
  const end = objectEnd(item);
  const start = Math.max(item.at + .04, end - beats * 60 / bpm);
  return { start, obstacle: legacyObstacle, radius: item.obstacleRadius ?? 38,
    penalty: item.hitPenalty ?? 100, rate: (item.hitRate ?? 85) / 100,
    duration: item.hitDuration ?? .25, bend: (item.hitPitch ?? "bend") === "bend" };
}

export function sceneTransitions(project) {
  if (project.version === 2) return [];
  return project.scenes.slice(1).flatMap((scene, index) => {
    const { transition } = scene;
    if (!transition.duration) return [];
    const previous = project.scenes[index];
    return [{ ...transition, start: Math.max(previous.at, scene.at - transition.duration),
      end: scene.at, scene, previous }];
  });
}

export function* takeoverConflicts(project) {
  for (const transition of sceneTransitions(project)) {
    if (transition.mode !== "takeover") continue;
    for (const item of project.objects) {
      const start = Math.max(item.at, transition.start);
      const end = Math.min(objectEnd(item), transition.end);
      const overlaps = isRail(item.type) ? end - start > 1e-9
        : item.at >= transition.start - 1e-9 && item.at < transition.end - 1e-9;
      if (overlaps) yield { transition, item, start, end };
    }
  }
}

// Horizontal ends and turning points. The harmonic mean keeps each segment
// between its two anchors even when the time intervals differ substantially.
function nodeSlope(left, node, right) {
  if (!left || !right) return 0;
  const incoming = (node.y - left.y) / (node.t - left.t);
  const outgoing = (right.y - node.y) / (right.t - node.t);
  if (incoming * outgoing <= 0) return 0;
  return 2 * incoming * outgoing / (incoming + outgoing);
}

export function yOn(object, time) {
  if(object.sourcePath && object.type==="rail" && object.sourcePath.type==="staccato") return yOn(object.sourcePath,clamp(time,object.at,objectEnd(object)));
  const nodes = object.nodes;
  if (!nodes) return object.y;
  const last = nodes.findIndex(node => node.t >= time);
  if (last < 0) return nodes.at(-1).y;
  if (!last) return nodes[0].y;
  const a = nodes[last - 1], b = nodes[last];
  const u = (time - a.t) / (b.t - a.t);
  if (object.shape === "直线") return a.y + (b.y - a.y) * u;
  const before = nodes[last - 2] ?? a, after = nodes[last + 1] ?? b;
  const span = b.t - a.t;
  let m0 = span * (b.y - before.y) / (b.t - before.t);
  let m1 = span * (after.y - a.y) / (after.t - a.t);
  if (object.shape === "节点曲线") {
    m0 = span * nodeSlope(nodes[last - 2], a, b);
    m1 = span * nodeSlope(a, b, nodes[last + 1]);
  }
  return clamp((2*u**3 - 3*u**2 + 1)*a.y + (u**3 - 2*u**2 + u)*m0
    + (-2*u**3 + 3*u**2)*b.y + (u**3 - u**2)*m1, TOP, BOTTOM);
}

export function sceneAt(project, time) {
  if (project.version === 2) return undefined;
  let lo = 0, hi = project.scenes.length;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    if (project.scenes[mid].at <= time) lo = mid;
    else hi = mid;
  }
  return project.scenes[lo];
}

export function assignSceneOwners(project) {
  if (!Array.isArray(project?.scenes) || !project.scenes.length
    || !Array.isArray(project.objects) || !Array.isArray(project.events)) return project;
  let changed = false;
  const assign = entries => entries.map(entry => {
    if (!entry || !Number.isFinite(entry.at)) return entry;
    const sceneId = sceneAt(project, entry.at)?.id;
    if (entry.sceneId === sceneId) return entry;
    changed = true;
    return { ...entry, sceneId };
  });
  const objects = assign(project.objects), events = assign(project.events);
  return changed ? { ...project, objects, events } : project;
}

export function sceneRange(project, scene) {
  const next = project.scenes[project.scenes.indexOf(scene) + 1];
  return { start: Math.max(scene.at, project.start), end: Math.min(next?.at ?? project.end, project.end),
    includesEnd: !next || next.at > project.end };
}

export const families=[
  ["触碰",["point","string","membrane","gate"]],
  ["轨道",["rail","rhythm","staccato"]],
  ["区域",["cloud","corridor","cluster","wave"]],
  ["冲刺",["board"]],["环境",["wind"]],["障碍",["obstacle"]]
];
export const attachModes={node:"融入轨道",orbit:"伴飞",hidden:"隐藏"};
export const attachDefaults={style:"node",side:"auto",distance:65,lead:.5};
export const canCarry=o=>o?.type==="rail" || o?.type==="rhythm";
export const covers=(rail,at)=>canCarry(rail) && at>=rail.at && at<=objectEnd(rail);

export function orbitHeight(y,a) {
  const sign=a.side==="auto"?(y+a.distance>BOTTOM?-1:1):a.side==="up"?-1:1;
  return sign*Math.min(a.distance,Math.max(12,sign>0?BOTTOM-y:y-TOP));
}

export function attachPoint(point,rail,options={}) {
  if(point.type!=="point" || !covers(rail,point.at)) throw new Error("图形点的时间须在滑翔线或节奏线内");
  const {style,side,distance,lead}={...attachDefaults,...options};
  point.attachment={rail:rail.id,style,side,distance,lead,originalY:point.attachment?.originalY??point.y};
  point.y=yOn(rail,point.at);
}

export function detachPoint(point) {
  if(!point.attachment) return;
  point.y=point.attachment.originalY;
  delete point.attachment;
}

// Retiming the carrier moves its children. Reshaping it preserves their beat.
export function syncAttachments(chart,previous) {
  const rails=new Map(chart.objects.filter(canCarry).map(o=>[o.id,o]));
  const old=new Map(previous.objects.map(o=>[o.id,o]));
  let released=0;
  for(const point of chart.objects) {
    if(!point.attachment) continue;
    const rail=rails.get(point.attachment.rail),before=old.get(point.attachment.rail);
    if(rail && before && old.get(point.id)?.at===point.at && rail.at!==before.at &&
      Math.abs((objectEnd(rail)-objectEnd(before))-(rail.at-before.at))<1e-7) {
      point.at=clamp(rail.at+(point.at-before.at),rail.at,objectEnd(rail));
    }
    if(!covers(rail,point.at)) { detachPoint(point); released++; }
    else point.y=yOn(rail,point.at);
  }
  return released;
}

export function copyGroup(objects,selection) {
  return structuredClone(objects.filter(o=>selection.has(o.id)||selection.has(o.attachment?.rail)));
}
export function pasteGroup(items,offset) {
  const ids=new Map(items.map(o=>[o.id,id()]));
  return structuredClone(items).map(o=>{
    o.id=ids.get(o.id);
    o.at+=offset;
    for(const n of o.nodes??[]) n.t+=offset;
    for(const m of o.marks??[]) m.id=id();
    if(o.attachment) {
      const parent=ids.get(o.attachment.rail);
      if(parent) o.attachment.rail=parent;
      else detachPoint(o);
    }
    return o;
  });
}

export function modernChart(chart) {
  chart.objects=chart.objects.map(modernPoint);
  for(const p of chart.patterns??[]) if(isLegacyPoint(p.type)) {
    const {type,...settings}=modernPoint({color:tools[p.type].color,...p.settings,type:p.type});
    Object.assign(p,{type,settings});
  }
  return chart;
}
export function generateMarks(o,bpm) {
  const marks=[],interval=o.markBeats*60/bpm;
  if(interval>0) for(let i=1;i*interval<=objectEnd(o)-o.at-.008;i++) {
    if(marks.length>=1000 || interval<.008) throw new Error("打卡点过密，请增大间隔");
    marks.push({id:id(),offset:i*interval,score:100});
  }
  return marks;
}
// Relay is a placement aid. Each board has a separate identity from this point on.
export function placeBoards(item,bpm) {
  if(item.boardMode!=="relay" || item.layers===1) return [item];
  const interval=item.interval*60/bpm;
  if(interval<.075-1e-7) throw new Error("接力间隔短于冲刺恢复时间，请增加间隔");
  return Array.from({length:item.layers},(_,i)=>({...item,id:i?id():item.id,at:item.at+i*interval,
    layers:1,lyrics:i?"":item.lyrics}));
}
export function sampleObject(type,settings,bpm) {
  const item={...tools[type],...settings,type,id:"sample",at:0,y:370};
  if (isPath(type)) {
    const beat=60/bpm;
    item.nodes=[{t:0,y:370},{t:2*beat,y:285},{t:4*beat,y:360}];
    item.marks=type==="rhythm"?[1,2,3].map(i=>({id:"mark"+i,offset:i*beat,score:100})):[];
  }
  return item;
}

export const ranges={
  skinFlow:[0,100],streamLength:[0,100],wingInk:[0,100],gatherBeats:[0,4],
  span:[32,440],strands:[1,9,1],gauge:[.5,5],tension:[1,14],damping:[.5,12],flex:[5,90],
  cutPhase:[0,99],layerDelay:[0,.125],layers:[1,8,1],spread:[5,90],thickness:[30,440],finishWidth:[30,440],density:[0,100],softness:[0,100],
  drift:[-100,100],recovery:[.125,8],division:[1,16,1],seed:[0,9999,1],attract:[10,240],
  cycles:[.25,12],amplitude:[0,100],phaseOffset:[0,360],period:[.25,8],duty:[20,95],interval:[.0625,4],
  lineWidth:[.5,8],markBeats:[0,16],opacity:[0,100]
};
function validateStyle(o) {
  if(o.type==="cloud") for(const key of Object.keys(cloudDefaults)) {
    const v=o[key];
    if(v!==undefined && (!Number.isFinite(v)||v<0||v>100)) throw new Error("音云参数须为 0 至 100");
  }
  if(isArea(o.type)||isBody(o.type)||o.type==="staccato"||o.boardMode==="pierce"||o.boardMode==="relay") {
    for(const key of Object.keys(ranges)) if(key in tools[o.type] && o[key]===undefined) throw new Error("缺少道具参数 "+key);
  }
  const check=(k,v)=>{if(v!==undefined && (typeof v!=="string" || !Object.hasOwn(k,v))) throw new Error("特效或形态设置无效");};
  for(const k of ["entryFx","exitFx","checkFx","dashFx","missFx"]) check(timbres,o[k]);
  check(trails,o.trailFx);
  check(boardModes,o.boardMode);
  check({...breakEffects,...timbres},o.breakFx);
  check(o.type==="board"?boardMaterials:o.type==="point"?pointMaterials:railMaterials,o.material);
  check(resonances,o.resonance);
  check(stringWakes,o.stringWake);
  check(figures,o.figure);
  check(waves,o.waveform);
  if(o.sourcePath!==undefined || o.attached!==undefined || o.companions!==undefined) throw new Error("谱面内不能保存运行时曲线");
  if(o.type==="wave" && !o.waveform) throw new Error("缺少波形");
  for(const [k,[lo,hi,integer]] of Object.entries(ranges)) {
    const v=o[k];
    if(v!==undefined && (!Number.isFinite(v)||v<lo||v>hi||(integer&&!Number.isInteger(v)))) throw new Error("道具参数超出范围 "+k);
  }
  if(o.type==="point" && (!Number.isFinite(o.size)||o.size<8||o.size>88||!o.figure)) throw new Error("图形点大小或形状无效");
  if(isBody(o.type) && !o.span) throw new Error("触碰范围无效");
  if(isArea(o.type) && (!o.thickness||!o.finishWidth||!["play","ambient"].includes(o.mode))) throw new Error("区域设置无效");
}

export function validateProject(project) {
  const number = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
  const require = (valid, message) => { if (!valid) throw new Error(message); };
  const string = (value, max = 8000) => typeof value === "string" && value.length <= max;
  if (project?.version === 2) {
    require(!["scenes", "palette", "cues", "staticStage", "background"].some(key => Object.hasOwn(project, key))
      && Array.isArray(project.objects)
      && project.objects.every(item => item && !Object.hasOwn(item, "sceneId"))
      && (project.events === undefined || (Array.isArray(project.events)
        && project.events.every(item => item && !Object.hasOwn(item, "sceneId")))), "新版关卡使用单时间轴，不接受场景和背景设置");
  }
  require([1,2].includes(project?.version) && string(project.title, 200), "关卡文件格式或版本无效");
  const { song, start, end, objects } = project;
  const scenes = project.version === 2 ? [] : project.scenes;
  const events = project.version === 2 && project.events === undefined ? [] : project.events;
  require(project.palette === undefined || project.palette === "sea", "道具配色无效");
  require(song && string(song.title, 300) && number(song.duration, .1, 7200), "音乐资料无效");
  require(number(start, 0, song.duration - .05) && number(end, start + .05, song.duration + .001), "歌曲起止时间无效");
  require(number(project.bpm, 30, 400) && number(project.phase, -7200, 7200) && number(project.startY, TOP, BOTTOM), "节拍网格或出生高度无效");
  if (project.version === 1) require(Array.isArray(scenes) && scenes.length && scenes.length <= 500 && scenes[0].at === 0, "场景列表无效");
  require(Array.isArray(objects) && objects.length <= 20000 && Array.isArray(events) && events.length <= 20000, "谱面列表无效");
  const ids = new Set();
  let segments=0;
  if (project.version===2 && project.patterns!==undefined) {
    require(Array.isArray(project.patterns),"Pattern 列表无效");
    const names=new Set(), keys=new Set();
    for (const p of project.patterns) {
      require(p && string(p.name,60) && p.name.trim() && !names.has(p.name.trim()) &&
        string(p.id,100) && p.id && !keys.has(p.id) && Object.hasOwn(tools,p.type) &&
        p.settings && typeof p.settings==="object" && !Array.isArray(p.settings) &&
        !["at","y","id","nodes","marks","type","sceneId","attachment"].some(k=>Object.hasOwn(p.settings,k)),
        "Pattern 名称重复或设置无效");
      names.add(p.name.trim());
      keys.add(p.id);
      const sample=makeChart({title:p.name,bpm:project.bpm,duration:10});
      sample.objects.push(sampleObject(p.type,p.settings,project.bpm));
      validateProject(sample);
    }
  }
  const unique = value => {
    require(string(value, 100) && value.length && !ids.has(value), "对象标识重复或无效");
    ids.add(value);
  };
  scenes.forEach((scene, index) => {
    unique(scene.id);
    require(number(scene.at, 0, song.duration) && (!index || scene.at > scenes[index-1].at)
      && string(scene.name, 200) && string(scene.brief) && ["black", "coast", "storm", "cloud", "dusk"].includes(scene.theme), "场景参数无效");
    require((scene.opening === undefined || (index === 0 && number(scene.opening, 0, 8)))
      && (scene.bird === undefined || (index === 0 && ["default","arctic-tern"].includes(scene.bird))), "开场参数无效");
    require((scene.flightMode === undefined || ["side", "top"].includes(scene.flightMode))
      && (scene.roomAngle === undefined || number(scene.roomAngle, -MAX_ROOM_ANGLE, MAX_ROOM_ANGLE))
      && (scene.viewPitch === undefined || number(scene.viewPitch, MIN_VIEW_PITCH, MAX_VIEW_PITCH)), "飞行模式或视角无效");
    const tr = scene.transition;
    require(tr && ["background", "takeover"].includes(tr.mode) && number(tr.duration, 0, scene.at - (scenes[index-1]?.at ?? 0)) && string(tr.brief), "转场时长超过上一场景");
    if (scene.cliffRocks !== undefined) {
      require(Array.isArray(scene.cliffRocks) && scene.cliffRocks.length <= 100, "崖壁岩突列表无效");
      for (const rock of scene.cliffRocks) {
        unique(rock.id);
        require(number(rock.at, scene.at, song.duration) && number(rock.y, TOP, BOTTOM)
          && number(rock.size, 12, 180) && number(rock.radius ?? rock.size, 12, 180)
          && number(rock.angle ?? 0, -180, 180), "崖壁岩突参数无效");
      }
    }
  });
  for (const object of objects) {
    unique(object.id);
    require(Object.hasOwn(tools, object.type) && number(object.at, 0, song.duration) && number(object.y, TOP, BOTTOM)
      && number(object.score, 0, 100000) && /^#[0-9a-f]{6}$/i.test(object.color), "道具参数无效");
    validateStyle(object);

    require(object.timbre === undefined || (typeof object.timbre === "string" && Object.hasOwn(timbres,object.timbre)), "音色预设无效");
    require(object.feedbackBeats === undefined || object.feedbackBeats === 0 || number(object.feedbackBeats,.125,16), "余韵拍数无效");
    require(object.feedbackPower === undefined || number(object.feedbackPower,0,100), "反馈强度无效");
    if ((object.type === "strong" || object.type === "weak") && object.opacity !== undefined) {
      require(number(object.opacity, 0, 100), "方块不透明度无效");
    }
    if (hasSlideColor(object.type) && object.slideColor !== undefined) {
      require(typeof object.slideColor === "string" && /^#[0-9a-f]{6}$/i.test(object.slideColor), "滑过颜色无效");
    }
    for (const key of ["shake", "frequency", "checkShake"]) {
      require(object[key] === undefined || number(object[key], 0, 40), "震动参数无效");
    }
    if (object.type === "board") require(["right", "up", "down"].includes(object.direction), "跳板方向无效");
    if (isLyricCarrier(object.type)) require((object.lyrics === undefined || string(object.lyrics))
      && (object.lyricSize === undefined || number(object.lyricSize, 12, 64))
      && (object.lyricDuration === undefined || number(object.lyricDuration, .1, 8))
      && (object.lyricStyle === undefined || ["常规", "粗体", "斜体"].includes(object.lyricStyle))
      && (object.lyricTiming === undefined || ["manual", "auto"].includes(object.lyricTiming)), "歌词参数无效");
    if (object.type === "obstacle") {
      require(number(object.size, 12, 180) && number(object.angle, -180, 180)
        && (object.radius === undefined || number(object.radius, 12, 180))
        && number(object.hitPenalty, 0, 100000) && number(object.hitRate, 50, 100)
        && number(object.hitDuration, .05, 2) && ["bend", "keep"].includes(object.hitPitch), "障碍物参数无效");
      continue;
    }
    if (!isPath(object.type)) continue;
    require(object.releaseBeats === undefined || number(object.releaseBeats, 0, 8), "线尾脱离参数无效");
    require(object.lineStyle === undefined || ["clean", "dashed", "glow", "vocal"].includes(object.lineStyle), "线条款式无效");
    const { borderMode, borderWidth, borderColor } = object;
    require((borderMode === undefined || ["none","solid"].includes(borderMode))
      && (borderWidth === undefined || number(borderWidth,.5,12))
      && (borderColor === undefined || (typeof borderColor === "string" && /^#[0-9a-f]{6}$/i.test(borderColor))),
      "线条边框参数无效");
    const { nodes } = object;
    require(["直线", "曲线", "节点曲线"].includes(object.shape) && Array.isArray(nodes) && nodes.length >= 2 && nodes.length <= 90
      && nodes[0].t === object.at && nodes[0].y === object.y && nodes.at(-1).t - object.at >= .079999, "线段形状或长度无效");
    nodes.forEach((node, i) => require(number(node.t, 0, song.duration) && number(node.y, TOP, BOTTOM)
      && (!i || node.t > nodes[i-1].t), "线条必须沿歌曲时间向前"));
    if(object.type==="staccato") {
      const periods=(objectEnd(object)-object.at)*project.bpm/60/object.period;
      segments+=Math.ceil(periods);
      require(segments<=50000,"断奏轨总段数超过 50000");
      require(periods<=2048,"断奏段数超过 2048，请分段绘制");
      require(tick(object.at+object.cutPhase/100*object.period*60/project.bpm)<tick(objectEnd(object)),"断奏起始空拍超出轨道，请减小偏移");
    }
    require(Array.isArray(object.marks) && object.marks.length <= 1000, "打卡点列表无效");
    for (const mark of object.marks) {
      unique(mark.id);
      require(object.type === "rhythm" && number(mark.offset, .008, objectEnd(object) - object.at - .008)
        && number(mark.score, 0, 100000), "打卡点必须在线条范围内");
    }
  }
  const carriers=new Map(objects.filter(canCarry).map(o=>[o.id,o]));
  for(const point of objects) if(point.attachment!==undefined) {
    const a=point.attachment;
    require(point.type==="point" && a && covers(carriers.get(a.rail),point.at)
      && typeof a.style==="string" && Object.hasOwn(attachModes,a.style) && ["up","down","auto"].includes(a.side)
      && number(a.distance,12,180) && number(a.lead,.125,4) && number(a.originalY,TOP,BOTTOM),
      "音符附着设置无效，请检查轨道和时间范围");
  }
  for (const event of events) {
    unique(event.id);
    require(["narration", "dialogue"].includes(event.type) && number(event.at, 0, song.duration)
      && number(event.duration, .1, 60) && string(event.text), "特殊事件无效");
    require(event.presentation === undefined || (event.type === "narration" && event.presentation === "title"), "片名事件无效");
  }
  return project;
}

export function normalizeProject(project) {
  if (project?.version === 2) return project.events === undefined ? { ...project, events: [] } : project;
  if (!Array.isArray(project?.objects)) return project;
  let changed = false;
  const objects = project.objects.map(object => {
    if (object.type !== "vocal") return object;
    changed = true;
    return { ...object, type: "rail", lineStyle: "vocal" };
  });
  const scenes = Array.isArray(project.scenes) ? project.scenes.map(scene => {
    if (scene.flightMode !== undefined) return scene;
    changed = true;
    return { ...scene, flightMode: "side", roomAngle: 0 };
  }) : project.scenes;
  return assignSceneOwners(changed ? { ...project, objects, scenes } : project);
}

const signature = new TextEncoder().encode("NOTEDASH1");

// Images are stored as binary slices before the audio. Keep them out of the
// chart and its undo history. Packages without presentation still load.
export function pack(project, audio, design) {
  project = validateProject(normalizeProject(project));
  if (!audio?.size) throw new Error("请选择关卡音乐");
  const images = [];
  let presentation;
  if (design) {
    validateEnvironment(design.environment);
    if (design.cues.length>maxScenes) throw new Error("场景数量过多");
    const art = design.cues.map(cue => {
      validateScene(cue);
      const {label,time,duration,file,animation,amount,transition,layer} = cue;
      if (!file?.size) throw new Error("背景图缺失，请替换后保存");
      images.push(file);
      if (layer) images.push(layer);
      return {label,time,duration,type:file.type,size:file.size,animation,amount,transition,layerSize:layer?.size};
    });
    const station = {...design.station};
    delete station.name;
    presentation = {station,art,environment:design.environment};
  }
  const data = new TextEncoder().encode(JSON.stringify({...project,presentation}));
  const size = new DataView(new ArrayBuffer(4));
  size.setUint32(0, data.length);
  return new Blob([signature, size.buffer, data, ...images, audio], { type: "application/octet-stream" });
}

export async function unpack(file) {
  const prefix = await file.slice(0, 13).arrayBuffer();
  if (prefix.byteLength !== 13 || !signature.every((byte, index) => new Uint8Array(prefix)[index] === byte)) {
    throw new Error("请选择 .notedash 关卡包");
  }
  const size = new DataView(prefix).getUint32(9);
  if (!size || size > 30_000_000 || file.size <= 13 + size) throw new Error("关卡包不完整");
  let offset = 13+size;
  const {presentation,...chart} = JSON.parse(await file.slice(13,offset).text());
  const project = validateProject(normalizeProject(chart));
  let design;
  if (presentation) {
    const {art,station} = presentation;
    validateEnvironment(presentation.environment);
    if (!Array.isArray(art) || art.length>maxScenes) throw new Error("组画数量无效");
    const cues = art.map(({time,duration,label,type,size,animation,amount,transition,layerSize}) => {
      if (!Number.isSafeInteger(size) || size<=0 || size>10485760 || offset+size>=file.size
        || typeof type!=="string" || !/^image\/(jpeg|png|webp|avif)$/.test(type)) throw new Error("关卡图片无效或文件不完整");
      const image = file.slice(offset,offset+size,type);
      offset+=size;
      const cue = {time,duration,label,file:image};
      if (animation!==undefined) cue.animation=animation;
      if (amount!==undefined) cue.amount=amount;
      if (transition!==undefined) cue.transition=transition;
      if (layerSize!==undefined) {
        if (!Number.isSafeInteger(layerSize) || layerSize<=0 || layerSize>10485760 || offset+layerSize>=file.size) throw new Error("动画图层不完整");
        cue.layer=file.slice(offset,offset+layerSize,"image/webp");
        offset+=layerSize;
      }
      validateScene(cue);
      return cue;
    });
    // Earlier packages had a second editable name. Always use project.title.
    if (station) delete station.name;
    design = {cues,station};
    if (presentation.environment) design.environment=presentation.environment;
  }
  const type = project.song.mime;
  return { project, ...(design && {design}), audio: file.slice(offset, file.size, typeof type === "string" && type.startsWith("audio/") ? type : "") };
}
