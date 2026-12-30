import { pointMaterials, resonances, stringWakes, orbitHeight, attachPoint, detachPoint, attachDefaults, attachModes, covers, canCarry,
  syncAttachments, copyGroup, pasteGroup, cloudDefaults, WIDTH, HEIGHT, TOP, BOTTOM, PLAYER, SPEED, tools, isRail, isLyricCarrier, isArea, isPath, isBody, areaWidth, modernChart, families, ranges, figures, railMaterials, boardMaterials, breakEffects, trails, boardModes, waves, generateMarks, placeBoards, yOn, objectEnd, id, clamp,
  makeChart, toChart, validateProject, pack, unpack, railRelease, isBeat, timbres, sampleObject } from "./project.mjs";
import { zone, BOARD_HALF_LENGTH, isVerticalDash, maxScore, firstMiss } from "./level.mjs";
import { paintAnchor, paintObject, paintStaticStage } from "./render.mjs";
import { chartView } from "./chart-view.mjs";
import { $, songURL, formatTime, makePlayer, motion } from "./play.mjs";
import { getStations,loadBackgrounds,validateBackgrounds,validCharacter } from "./world/stations.mjs";
import { createArtwork } from "./artwork.mjs";
import { objectPreview, boardGuide } from "./preview.mjs";

let activePattern, preset;
const canvas = $("#canvas"), ctx = canvas.getContext("2d"), audio = $("#music"), dialog = $("#dialog");
const levelDialog = $("#levelDialog");

let project, audioBlob, audioURL, songs = [], time = 0, height, tool, selection = new Set();
let past = [], future = [], clipboard = [], gesture, worker, dirty = false, audition = false;
let hover, validationTime, savedName;
let auditionFrame, preparing;
let batchSelect = false;
let chart;
const lastLevelKey = "notedash-last-level";
const status = message => { $("#status").textContent = message; };
const fail = error => status(error.message || String(error));
const options = entries => entries.map(entry => Array.isArray(entry) ? entry : [entry, entry]);
const field = (key, title, type = "text", extra = {}) => ({ key, title, type, ...extra });
const number = (key, title, min = 0, max = 7200, step = ".001") => field(key,title,"number",{min,max,step});
const choice = (key,title,values) => field(key,title,"select",{ values: options(values) });
const railShapes = ["节点曲线", "直线", ["曲线","手绘曲线"]];
function control(spec, value) {
  const wrap = document.createElement("label");
  wrap.textContent = spec.title;
  const node = document.createElement(spec.type === "textarea" ? "textarea" : spec.type === "select" ? "select" : "input");
  if (node.tagName === "INPUT") node.type = spec.type;
  node.name = spec.key;
  if (spec.values) for (const [code, label] of spec.values) node.add(new Option(label, code));
  for (const attr of ["min", "max", "step"]) if (spec[attr] !== undefined) node[attr] = spec[attr];
  node.value = value ?? spec.fallback ?? (spec.key === "lyricColor" ? "#f6f5ee" : "");
  if (spec.key==="feedbackBeats") {
    node.oninput=()=>node.setCustomValidity(node.valueAsNumber>0 && node.valueAsNumber<.125
      ? "请输入 0 跟随预设，或填写 0.125 至 16 拍。" : "");
  }
  node.required = spec.type === "number";
  wrap.append(node);
  let hex;
  if (spec.type==="color") {
    hex = document.createElement("input");
    hex.type="text";
    hex.required=true;
    hex.pattern="#?[0-9a-fA-F]{6}";
    hex.value=node.value;
    hex.setAttribute("aria-label",spec.title+"色值");
    hex.title="输入六位色值，如 #B8F0D4";
    node.oninput=()=>{ hex.value=node.value; };
    hex.oninput=()=>{ if (hex.validity.valid) node.value="#"+hex.value.replace(/^#/,""); };
    wrap.className="swatch";
    wrap.append(hex);
  }
  const read = () => spec.type === "number" ? node.valueAsNumber : node.value;
  if (!spec.optIn) return { wrap, node, read, enabled: () => true };
  const row = document.createElement("div"), toggle = document.createElement("input");
  row.className = "batch-field";
  toggle.type = "checkbox";
  toggle.setAttribute("aria-label", "修改" + spec.title);
  toggle.onchange = () => {
    node.disabled = !toggle.checked;
    if (hex) hex.disabled=node.disabled;
  };
  toggle.onchange();
  row.append(toggle,wrap);
  return { wrap:row, node, read, enabled: () => toggle.checked };
}

$('#form [value="cancel"]').onclick=()=>dialog.close();
function ask(title, specs, data, apply, hint = "", previewItem) {
  closeMenu();
  $("#dialogTitle").textContent = title;
  const inputs = specs.map(spec => control(spec, data[spec.key]));
  const fields = $("#fields");
  fields.replaceChildren();
  dialog.classList.toggle("object-settings",!!previewItem || specs.some(spec=>spec.key==="color"));
  const lyrics=document.createElement("details");
  lyrics.append(Object.assign(document.createElement("summary"),{textContent:"歌词设置"}));
  const advanced=document.createElement("details");
  advanced.append(Object.assign(document.createElement("summary"),{textContent:"形变与细节"}));
  const currents=document.createElement("details");
  currents.append(Object.assign(document.createElement("summary"),{textContent:"随流与浮力 · 起点 → 终点"}));
  const finish=document.createElement("details");
  finish.append(Object.assign(document.createElement("summary"),{textContent:"流动与共鸣"}));
  const finishKeys=["skinFlow","streamLength","wingInk","gatherBeats","resonance"];
  const detailKeys=["tension","damping","flex","gauge","strands","drift","softness","recovery","phaseOffset","attract","seed","frequency","lineWidth"];
  for (const input of inputs) {
    const lyric=input.node.name.startsWith("lyric");
    if (input.node.type==="textarea") input.wrap.classList.add("wide");
    (lyric ? lyrics : finishKeys.includes(input.node.name)?finish:Object.hasOwn(cloudDefaults,input.node.name)?currents:detailKeys.includes(input.node.name)?advanced:fields).append(input.wrap);
  }
  if(finish.childElementCount>1) {
    finish.append(Object.assign(document.createElement("small"),{className:"wide",textContent:"显形填 0 直接出现。共鸣只连接同色、同材质、相隔一拍内的相邻图形点。试演用双音示范。"}));
    fields.append(finish);
  }
  if(currents.childElementCount>1) {
    currents.append(Object.assign(document.createElement("small"),{className:"wide",textContent:"三项力度沿时间渐变。氛围模式只产生尾流，不改变飞行。"}));
    fields.append(currents);
  }
  if(advanced.childElementCount>1) fields.append(advanced);
  const mode=inputs.find(i=>i.node.name==="boardMode");
  if(mode && !specs[0].optIn) {
    const update=()=>{
      for(const input of inputs) if(["interval","layers"].includes(input.node.name))
        input.wrap.hidden=mode.read()==="single" || (mode.read()==="relay" && data.id!==undefined);
    };
    mode.node.addEventListener("input",update); update();
  }
  if (lyrics.childElementCount>1) {
    lyrics.open=Boolean(data.lyrics);
    fields.append(lyrics);
  }
  if (previewItem || specs.some(spec=>spec.key==="color")) {
    const cue=series?.cues.findLast(c=>c.time<=(data.at??time) && c.bitmap);
    const getItem=previewItem??(values=>{
      const obj=data.id ? structuredClone(data) : sampleObject(data.type,data,project.bpm);
      const {at,y,...settings}=values;
      if(obj.type==="rhythm" && !data.id && settings.markBeats>0) obj.marks=generateMarks({...obj,...settings},project.bpm);
      if (y!==undefined && obj.nodes) for (const node of obj.nodes) node.y+=y-obj.y;
      applyObjectSettings(obj,{...settings,...(y===undefined?{}:{y})},!data.id);
      if(canCarry(obj)) obj.companions=project.objects.filter(o=>o.attachment?.rail===obj.id);
      if(obj.type==="cloud" && data.id) obj.companions=project.objects.filter(o=>o.type==="point" &&
        !o.attachment && o.at>=obj.at && o.at<objectEnd(obj));
      return obj;
    });
    fields.prepend(objectPreview({dialog,inputs,getItem,bpm:project.bpm,character:project.character,motion,
      background:cue ? {cues:[{time:0,bitmap:cue.bitmap}],hideWeather:true}:null,
      batch:specs[0]?.optIn}));
  }
  if (hint) fields.prepend(Object.assign(document.createElement("p"),{ className:"studio-note", textContent:hint }));
  dialog.returnValue = "";
  $("#form").onsubmit = event => {
    if (event.submitter?.value !== "apply") return;
    event.preventDefault();
    try {
      apply(Object.fromEntries(inputs.filter(input => !input.node.disabled && input.enabled()).map(input => [input.node.name, input.read()])));
      dialog.close();
    } catch (error) { fail(error); $("#dialogError").textContent = error.message; }
  };
  const error = document.createElement("small");
  error.id = "dialogError";
  error.setAttribute("role", "alert");
  $("#fields").append(error);
  dialog.showModal();
}

function commit(edit) {
  const next = structuredClone(project);
  edit(next);
  const released=syncAttachments(next,project);
  validateProject(next);
  past.push(project);
  if (past.length > 70) past.shift();
  future = [];
  project = next;
  changed();
  validationTime = undefined;
  refresh();
  if(released) status(released+" 个音符已离开轨道范围，恢复独立放置。");
}

function undo(redo = false) {
  gesture = undefined;
  const source = redo ? future : past, destination = redo ? past : future;
  if (!source.length) return;
  destination.push(project);
  project = source.pop();
  changed();
  validationTime = undefined;
  refresh();
}

function load(projectData, blob, name) {
  lockedAreas.clear();
  projectData = modernChart(toChart(projectData));
  player.stop();
  worker?.terminate();
  worker = null;
  stopAudition();
  if (audioURL) URL.revokeObjectURL(audioURL);
  audioBlob = blob;
  audioURL = blob ? URL.createObjectURL(blob) : null;
  audio.src = audioURL ?? songURL(projectData.song);
  project = projectData;
  savedName = name;

  if (name) rememberLevel(name);
  const view = project.editorView;
  height = Number.isFinite(view?.height) ? clamp(view.height, TOP, BOTTOM) : project.startY;
  time = Number.isFinite(view?.time) ? clamp(view.time, project.start, project.end) : project.start;
  selection.clear();
  past = [];
  future = [];
  activePattern = tool = gesture = validationTime = undefined;

  batchSelect = false;
  dirty = false;
  refresh();
}

function itemButton(title, suffix, action, active = false) {
  const button = document.createElement("button");
  button.textContent = title;
  button.setAttribute("aria-pressed", active);
  if (suffix) {
    const small = document.createElement("small");
    small.textContent = suffix;
    button.append(small);
  }
  button.onclick = action;
  return button;
}

const editRange = () => ({ start: project.start, last: project.end });
const contained = (item, range = editRange()) => item.at >= range.start && objectEnd(item) <= range.last;

function refresh() {
  if (!project) return;
  const { song } = project;
  $("#title").value = project.title;
  for (const k of ["start","end","bpm","phase"]) $("#"+k).value = project[k];
  songView();
  for (const link of document.querySelectorAll('a[target="_blank"].link')) link.href = "../?character="+encodeURIComponent(project.character);
  $("#levelHeading").textContent = project.character+" / "+(project.title || "未命名关卡");
  $("#levelSummary").textContent = `${song.title} · ${project.bpm} BPM · ${formatTime(project.end-project.start).slice(0,-4)}`;
  $("#undo").disabled = !past.length;
  $("#redo").disabled = !future.length;
  $("#setStartHeight").title = "开局高度 " + Math.round(project.startY) + "。点击采用当前试飞高度";
  $("#chartInfo").textContent = `${project.objects.length} 个道具 · ${formatTime(project.start)}–${formatTime(project.end)}`;
  $("#seek").min = $("#time").min = project.start;
  $("#seek").max = $("#time").max = project.end;
  $("#addEvent").disabled = false;
  refreshEvents();
  for (const item of selected()) if (!contained(item)) selection.delete(item.id);
  refreshSelection();
  moveTime(time);
}

const eventTypes = [["narration","旁白"], ["dialogue","角色对话"], ["title","居中片名"]];
const eventLabels = Object.fromEntries(eventTypes);
const eventKind = event => event.presentation ?? event.type;

function editEvent(event, at = time) {
  const initial = event ? { ...event, type:eventKind(event) } : { type:"narration", at, duration:3, text:"" };
  ask(event ? "编辑飞行文字" : "添加飞行文字", [
    choice("type","文字类型",eventTypes),
    number("at","触发时间（秒）",0,project.song.duration,"any"),
    number("duration","停留时长（秒）",.1,60,"any"),
    field("text","文字","textarea"),
  ],initial, values => commit(p => {
    const entry = event ? p.events.find(item => item.id === event.id) : { id:id() };
    Object.assign(entry,values);
    if (values.type === "title") {
      entry.type = "narration";
      entry.presentation = "title";
    } else delete entry.presentation;
    if (!event) p.events.push(entry);
  }));
}

function refreshEvents() {
  const filter = $("#eventFilter").value;
  const items = filter === "lyrics" ? project.objects.filter(item => item.lyrics?.trim())
    : project.events.filter(event => !filter || eventKind(event) === filter);
  const rows = items.toSorted((a,b) => a.at-b.at).map(event => {
    const row = document.createElement("div");
    row.className = "tool-row";
    const label = (filter === "lyrics" ? "歌词" : eventLabels[eventKind(event)]) + " · " + formatTime(event.at);
    const edit = itemButton("",label,() => {
      stopAudition();
      moveTime(event.at);
      if (filter === "lyrics") editObject(event);
      else editEvent(event);
    });
    const text = document.createElement("span");
    text.textContent = event.lyrics || event.text || "未填写文字";
    edit.prepend(text);
    edit.title = text.textContent;
    if (filter === "lyrics") {
      row.classList.add("lyric");
      row.append(edit);
      return row;
    }
    const remove = itemButton("×","",() => act(() => commit(p => {
      p.events = p.events.filter(item => item.id !== event.id);
    })));
    remove.setAttribute("aria-label","删除" + label);
    row.append(edit,remove);
    return row;
  });
  if (!rows.length) rows.push(Object.assign(document.createElement("p"), {
    className:"studio-note", textContent:"在游标处添加对话、旁白或片名。歌词可在道具设置里填写。"
  }));
  $("#events").replaceChildren(...rows);
}

$("#eventFilter").onchange = () => { if (project) refreshEvents(); };
$("#addEvent").onclick = () => editEvent();

function settingsFor(type,template=false) {
  const fields=[field("color","道具颜色","color")];
  const select=(key,title,dict)=>fields.push(choice(key,title,Object.entries(dict)));
  const num=(key,title)=>{
    const [min,max,int]=ranges[key];
    fields.push(number(key,title,min,max,int?1:"any"));
  };
  const fx=Object.fromEntries(Object.entries(timbres).map(([key,v])=>[key,key==="classic"&&!isBeat(type)?"原版":v.label]));
  if(type==="point") {
    select("figure","形状",figures);
    fields.push(number("size","大小（px）",8,88,"any"));
    num("opacity","不透明度（%）");
    select("material","图形材质",pointMaterials);
    num("skinFlow","流动强度（%）"); num("streamLength","尾迹长度（%）");
    num("wingInk","翼尖染色（%）"); num("gatherBeats","凝聚显形（拍）");
    select("resonance","相邻音符共鸣",resonances);
  }
  if(isBody(type)) num("span",type==="string"?"弦长（px）":"有效直径（px）");
  if(type==="string") { num("strands","并弦数"); num("gauge","弦粗（px）"); select("stringWake","拨弦尾流",stringWakes); }
  if(type==="string" || type==="membrane") {
    num("tension","张力"); num("damping","阻尼"); num("flex","形变幅度（px）");
  }
  if(type==="gate") { num("layers","环层数"); num("spread","展开幅度"); num("layerDelay","逐层延迟（余韵比例）"); }
  if(isBeat(type)) select("timbre","额外扩散",fx);
  if(isPath(type)) fields.push(choice("shape","路径形状",railShapes));
  if(isArea(type)) {
    if(type!=="wind") select("mode","模式",{play:"演奏 · 计分",ambient:"氛围 · 无分"});
    num("thickness","起点宽度（px）"); num("finishWidth","终点宽度（px）");
    num("density","粒子密度（%）"); num("drift","漂移速度（±）");
    if(type==="cloud") num("softness","柔边（%）");
    if(type==="cloud") {
      num("recovery","回填时间（拍）");
      for(const [key,title] of [["guide","顺流引导"],["buoyancy","浮力"],["barrier","边缘阻力"]]) {
        fields.push(number(key,title+" · 起（%）",0,100,"any"),number(key+"End",title+" · 终（%）",0,100,"any"));
      }
      fields.push(number("wake","尾流与扰动（%）",0,100,"any"));
    }
    if(type==="cluster") {
      num("division","每拍采样次数"); num("seed","分布种子"); num("attract","吸附半径（px）");
    }
    if(type==="wave") {
      select("waveform","波形",waves); num("cycles","每拍周期"); num("amplitude","振幅（%）");
      num("phaseOffset","相位（°）"); num("layers","波层数");
    }
  }
  if(isRail(type)) {
    select("material","轨道材质",railMaterials);
    num("lineWidth","线宽（px）");
    if(type==="staccato") { num("period","开合周期（拍）"); num("duty","有轨占比（%）"); num("cutPhase","首段偏移（周期 %）"); }
    fields.push(field("slideColor","滑过颜色","color"));
    select("trailFx","滑过效果",trails);
    fields.push(number("frequency","持续震动（Hz）",0,40,"any"));
    if(type==="rhythm") {
      if(template) num("markBeats","打卡间隔（拍，0 手动）");
      select("checkFx","打卡命中",fx); select("missFx","漏击反馈",fx);
      fields.push(number("checkShake","打卡震动",0,40,"any"));
    }
    if(type==="rail") fields.push(number("releaseBeats","线尾脱离区（拍）",0,8,"any"));
  }
  if(isPath(type)) { select("entryFx","进入效果",fx); select("exitFx","离开效果",fx); }
  if(type==="board") {
    select("direction","穿板方向",{right:"向右（竖板）",up:"向上（横板）",down:"向下（横板）"});
    select("boardMode","冲刺模式",boardModes);
    num("layers",template?"贯穿层数 / 接力块数":"贯穿层数"); num("interval","间隔（拍）");
    select("material","板面材质",boardMaterials);
    select("dashFx","按键效果",fx); select("breakFx","穿板效果",{...breakEffects,...fx});
  }
  if(type==="obstacle") select("breakFx","碰撞效果",{shatter:"碎裂",...fx});
  fields.push({...number("feedbackBeats","余韵拍数（0 自动）",0,16,"any"),fallback:0},
    {...number("feedbackPower","反馈强度（%）",0,100,"any"),fallback:100},
    {...number("shake","震动强度",0,40,"any"),fallback:0});
  if(type!=="obstacle" && type!=="wind") fields.push(number("score",isArea(type)?"区域总分":"得分",0,100000,1));
  if (isLyricCarrier(type)) fields.push(
    field("lyrics","歌词","textarea"), number("lyricSize","歌词字号",12,64,1),
    number("lyricDuration","歌词持续（歌曲秒）",.1,8,"any"),
    field("lyricColor","歌词颜色","color"), choice("lyricStyle","文字样式",["常规","粗体","斜体"]),
    choice("lyricTiming","歌词节奏",[["manual","均匀排布"],["auto","自动识别人声节奏"]]));
  if (type === "obstacle") fields.push(
    number("size","尺寸",12,180,1), number("angle","方向（角度）",-180,180,1),
    number("hitPenalty","撞击扣分",0,100000,1), number("hitRate","撞击时最低播放速度（%）",50,100,1),
    number("hitDuration","失速恢复（歌曲秒）",.05,2,.01),
    choice("hitPitch","失速音高",[["bend","随速度降低"],["keep","保持原音高"]]));
  return fields;
}

function attachmentActions(items) {
  if(!items.length) return [];
  const carriers=items.filter(canCarry);
  let points=items.filter(o=>o.type==="point");
  // Selecting a rail alone offers its existing children and unbound in-range points.
  if(!points.length && carriers.length) points=project.objects.filter(o=>o.type==="point" &&
    carriers.some(r=>covers(r,o.at) && (!o.attachment || o.attachment.rail===r.id)));
  if(!points.length) return [];
  const pool=carriers.length?carriers:project.objects.filter(canCarry);
  const linked=points.filter(p=>p.attachment);
  const candidates=points.filter(p=>pool.some(r=>covers(r,p.at)));
  const entries=[];
  if(candidates.length) entries.push([(linked.length?"附着设置":"附着到轨道")+" · "+candidates.length,
    ()=>editAttachment(candidates,pool)]);
  if(linked.length) entries.push(["解除附着 · "+linked.length,()=>{
    const ids=new Set(linked.map(o=>o.id));
    commit(p=>p.objects.filter(o=>ids.has(o.id)).forEach(detachPoint));
  }]);
  return entries;
}

function editAttachment(points,rails) {
  const first=points[0], settings={...attachDefaults,...first.attachment};
  const choices=rails.filter(r=>points.every(p=>covers(r,p.at)));
  const target=choices.length===1?choices[0]:choices.find(r=>points.every(p=>p.attachment?.rail===r.id));
  const specs=[
    choice("carrier","所属轨道",[["","分别就近匹配"],...choices.map(r=>[r.id,tools[r.type].label+" · "+formatTime(r.at)+" · "+Math.round(r.y)])]),
    choice("style","表现方式",Object.entries(attachModes)),
    choice("side","伴飞方向",[["auto","自动避开上方歌词"],["up","上方"],["down","下方"]]),
    number("distance","伴飞距离（px）",12,180,"any"),number("lead","吸附提前量（拍）",.125,4,"any")
  ];
  const nearest=point=>rails.filter(r=>covers(r,point.at)).sort((a,b)=>
    Math.abs(yOn(a,point.at)-point.y)-Math.abs(yOn(b,point.at)-point.y))[0];
  const matches=new Map(points.map(p=>[p.id,nearest(p)]));
  const railFor=(p,v)=>choices.find(r=>r.id===v.carrier)??matches.get(p.id);
  const data={...settings,carrier:target?.id??"",at:first.at};
  const preview=values=>{
    const v={...data,...values},rail=railFor(first,v);
    const companions=points.filter(p=>railFor(p,v)===rail).map(o=>{
      const point={...o};
      attachPoint(point,rail,v);
      return point;
    });
    return {...rail,companions};
  };
  ask("图形点附着 · "+points.length+" 个",specs,data,values=>commit(p=>{
    for(const point of p.objects) if(matches.has(point.id)) attachPoint(point,railFor(point,values),values);
  }),"跟随所属轨道可自动收集。伴飞音符也可离轨直接碰取，虚线会断开。试演显示第一条轨道。",preview);
  const style=$('#fields [name="style"]');
  const toggle=()=>{
    for(const key of ["side","distance","lead"]) $('#fields [name="'+key+'"]').parentElement.hidden=style.value!=="orbit";
  };
  style.addEventListener("input",toggle); toggle();
  if(motion) $(".preview-bar button:last-child").click();
}

function editObject(item) {
  const range = editRange();
  const eventTimeMax = range.last - (objectEnd(item) - item.at);
  ask(tools[item.type].label, [number("at","时间（秒）",range.start,eventTimeMax,"any"),...(item.attachment?[]:[number("y","高度",TOP,BOTTOM,"any")]),
    ...settingsFor(item.type)], { ...tools[item.type], ...item }, values => commit(p => {
    const object = p.objects.find(o => o.id === item.id);
    if (object.nodes) {
      const dt = values.at-object.at, dy = values.y-object.y;
      object.nodes = object.nodes.map(node => ({ t:node.t+dt,y:node.y+dy }));
      object.nodes[0] = { t:values.at,y:values.y };
    }
    applyObjectSettings(object,values);
  }));
}

function applyObjectSettings(object, values, template=false) {
  if (object.type === "obstacle" && object.radius !== undefined && values.size !== undefined) {
    object.radius = clamp(object.radius * values.size / object.size, 12, 180);
  }
  if (values.shape === "直线") object.nodes = [object.nodes[0],object.nodes.at(-1)];
  Object.assign(object,values);
  if(object.boardMode==="relay" && !template) object.layers=1;
}

function editSelected(items) {
  const ids = new Set(items.map(item => item.id));
  const types = new Set(items.map(item => item.type));
  const fieldsByType = [...types].map(type=>settingsFor(type));
  const fields = fieldsByType[0].filter(spec =>
    fieldsByType.every(fields => fields.some(other => other.key === spec.key && other.min===spec.min && other.max===spec.max && JSON.stringify(other.values)===JSON.stringify(spec.values))));
  const initial = { ...tools[items[0].type], ...items[0] };
  const specs = fields.map(spec => {
    const same = items.every(item => (item[spec.key] ?? tools[item.type][spec.key]) === initial[spec.key]);
    return { ...spec, optIn:true, title:spec.title + (same ? "" : "（当前值不同）") };
  });
  ask("批量编辑 " + items.length + " 个道具",specs,initial, values => {
    if (!Object.keys(values).length) throw new Error("勾选至少一项要修改的属性。");
    commit(p => {
      for (const object of p.objects) {
        if (ids.has(object.id)) applyObjectSettings(object,values);
      }
    });
    status("已更新 " + items.length + " 个道具");
  });
}

function editMark(object, mark) {
  ask("节奏线打卡点", [number("offset","距线起点（秒）",.008,objectEnd(object)-object.at-.008,"any"),
    number("score","得分",0,100000,1)],mark, values => commit(p => {
    Object.assign(p.objects.find(o => o.id===object.id).marks.find(m => m.id===mark.id),values);
  }));
}

const selected = () => project.objects.filter(o => selection.has(o.id));
function refreshSelection() {
  const items = selected();
  const item = items.length===1 ? items[0] : null;
  showPatterns(item);
  $("#batchSelect").setAttribute("aria-pressed",String(batchSelect));
  $("#count").textContent = items.length ? String(items.length) : "";
  $("#remove").disabled = $("#copy").disabled = !items.length;
  $("#paste").disabled = !clipboard.length;
  $("#inspector").replaceChildren(...(item ? [itemButton(tools[item.type].label+"设置",formatTime(item.at),() => editObject(item)),
    ...((item.marks ?? []).map(mark => itemButton("↑ 打卡点",formatTime(item.at+mark.offset),() => editMark(item,mark))))] : []));
  if(isArea(item?.type)||isBody(item?.type)) $("#inspector").append(Object.assign(document.createElement("small"),{
    textContent:isArea(item.type)?"拖蓝点改变两端宽度，右键锁定区域或选择重叠道具。":"拖上下蓝点调整有效范围。"
  }));
  for(const [label,action] of attachmentActions(items)) $("#inspector").append(itemButton(label,"",action));
  if (items.length > 1) $("#inspector").append(itemButton("批量编辑","",() => editSelected(items)));
  if (!items.length && !tool && !batchSelect) $("#inspector").append(Object.assign(document.createElement("small"),{
    textContent:"点击谱面上的道具查看设置。"
  }));
  if (batchSelect && items.length < 2) {
    const hint = document.createElement("small");
    hint.textContent = "点击逐个增减，拖动框选道具。按住 Shift 可追加框选。";
    $("#inspector").append(hint);
  } else if (!batchSelect && (item?.shape === "节点曲线" || (isPath(tool) && preset.shape === "节点曲线"))) {
    const hint = document.createElement("small");
    hint.textContent = (isPath(tool) ? "向右拖出起终点" + "，按住 Ctrl 从节点接新线。" : "")
      + "拖空心点加弯，拖实心点调整，右键增删节点。按住 Alt 可微调。";
    $("#inspector").append(hint);
  }
}

const picker=$("#patternPicker");
function toolIcon(type,color,figure) {
  const icon=document.createElement("span");
  icon.className="pattern-icon";
  icon.textContent=({square:"■",circle:"●",triangle:"▲",hex:"⬢"})[figure]??tools[type].icon;
  icon.style.color=color;
  return icon;
}
function chooseFamily(index) {
  $("#families").replaceChildren(...families.map(([name],i)=>
    itemButton(name,"",()=>chooseFamily(i),i===index)));
  $("#variants").replaceChildren(...families[index][1].map(type=>{
    const button=itemButton(tools[type].label,"",()=>{
      picker.close();
      editPattern(type);
    });
    button.dataset.tool=type;
    button.prepend(toolIcon(type,tools[type].color));
    return button;
  }));
}
$("#newPattern").onclick=()=>{
  closeMenu();
  chooseFamily(0);
  picker.showModal();
};
$("#closePicker").onclick=()=>picker.close();
$("#storePattern").onclick=()=>{
  const items=selected();
  if (items.length===1) editPattern(items[0].type,null,items[0]);
};

function editPattern(type,pattern,source) {
  const base=tools[type], library=project.patterns??[];
  let name=pattern?.name??base.label;
  if (!pattern) for(let i=2;library.some(p=>p.name===name);i++) name=base.label+" "+i;
  const specs=settingsFor(type,true);
  const data={...base,...pattern?.settings,name,type};
  // Pick only reusable settings. Each placement has its own geometry and text.
  if(source) for(const s of specs) {
    if (s.key!=="lyrics" && source[s.key]!==undefined) data[s.key]=source[s.key];
  }
  ask((pattern?"编辑":"新建")+" Pattern · "+base.label,
    [field("name","Pattern 名称"),...specs],data,values=>{
      const {name:raw,...settings}=values, title=raw.trim();
      if(type==="board") placeBoards(settings,project.bpm);
      if(!title || title.length>60) throw new Error("请输入 1 至 60 字的名称");
      if(library.some(p=>p.name===title && p.id!==pattern?.id)) throw new Error("本关已有同名 Pattern");
      const next={name:title,type,id:pattern?.id??id(),settings};
      commit(p=>{
        if(pattern) Object.assign(p.patterns.find(o=>o.id===pattern.id),next);
        else (p.patterns??=[]).push(next);
      });
      if(!pattern) choosePattern(next.id);
      status("已"+(pattern?"更新":"创建")+"「"+title+"」 · 随关卡保存");
    },pattern?"修改只影响之后的放置，已排好的道具保持原样。":"");
  const input=$('#fields [name="name"]');
  input.maxLength=60;
  input.focus();
  input.select();
  if(motion) $(".preview-bar button:last-child").click();
  if(pattern) {
    const remove=document.createElement("button");
    remove.type="button";
    remove.className="delete-pattern";
    remove.textContent="删除 Pattern";
    remove.onclick=()=>{
      if(!confirm("从本关移除「"+pattern.name+"」？已放置的道具会保留。")) return;
      commit(p=>{p.patterns=p.patterns.filter(o=>o.id!==pattern.id);});
      dialog.close();
    };
    $("#fields").append(remove);
  }
}
function choosePattern(key) {
  activePattern=key;
  batchSelect=false;
  gesture=hover=undefined;
  selection.clear();
  refreshSelection();
  draw();
}
function showPatterns(item) {
  const library=project.patterns??[];
  const active=library.find(p=>p.id===activePattern);
  activePattern=active?.id;
  tool=active?.type;
  preset=active && {...tools[tool],...active.settings};
  $("#newPattern").disabled=false;
  $("#storePattern").hidden=!item;
  $("#patternHint").textContent=active
    ? (isPath(tool)?"向右拖绘路径":preset.boardMode==="relay"?"点击放置 "+preset.layers+" 块独立跳板":"点击谱面连续放置")+"，Esc 退出。"
    : library.length?"选择 Pattern 放置，齿轮可预览和编辑。":"创建一个道具，或从谱面选择单个道具存为 Pattern。";
  const list=$("#patternList");
  const scroll=list.scrollTop;
  list.replaceChildren(...library.map(p=>{
    const row=document.createElement("div");
    row.className="tool-row";
    const {type,name,settings}=p;
    const style=type==="point"?pointMaterials[settings.material??"plain"]+" · "+figures[settings.figure]+" "+settings.size:
      isArea(type)?(settings.mode==="ambient"?"氛围":settings.thickness+" → "+settings.finishWidth):
      isBeat(type)?timbres[settings.timbre??"classic"].label.split(" · ")[0]:
      type==="board"?({right:"向右",up:"向上",down:"向下"})[settings.direction]:
      isRail(type)?trails[settings.trailFx??"tint"]:settings.size+" px";
    const label=tools[type].label;
    const pick=itemButton("","",()=>choosePattern(active===p?undefined:p.id),active===p);
    pick.className="pattern-card";
    pick.title=name;
    pick.append(toolIcon(type,settings.color,settings.figure),Object.assign(document.createElement("strong"),{textContent:name}),
      Object.assign(document.createElement("small"),{textContent:[label,style].filter(Boolean).join(" · ")}));
    const settingsButton=itemButton("⚙","",()=>editPattern(type,p));
    settingsButton.title="预览和编辑 "+name;
    settingsButton.setAttribute("aria-label",settingsButton.title);
    row.append(pick,settingsButton);
    return row;
  }));
  list.scrollTop=scroll;
  const row=list.querySelector('[aria-pressed="true"]')?.parentElement;
  if(row) {
    const offset=row.getBoundingClientRect().top-list.getBoundingClientRect().top;
    if(offset<0) list.scrollTop+=offset;
    else if(offset+row.offsetHeight>list.clientHeight) list.scrollTop+=offset+row.offsetHeight-list.clientHeight;
  }
}

function remove() {
  if (!selection.size) return;
  commit(p => { p.objects = p.objects.filter(item => !selection.has(item.id)); });
  selection.clear();
  refreshSelection();
  draw();
}

function copy() {
  clipboard = copyGroup(project.objects,selection);
  refreshSelection();
  if (clipboard.length) status("已复制 "+clipboard.length+" 个道具");
}

function paste() {
  if (!clipboard.length) return;
  const first = Math.min(...clipboard.map(o => o.at)), offset = time-first;
  const items = pasteGroup(clipboard,offset);
  const range = editRange();
  if (items.some(item => !contained(item,range))) throw new Error("粘贴内容超出关卡范围。请调整游标或关卡起止时间。");
  commit(p => { p.objects.push(...items); });
  selection = new Set(items.map(item => item.id));
  refreshSelection();
  draw();
}

function translated(items, dt, dy) {
  return items.map(item=>{
    const nodes = item.nodes?.map(node=>({t:node.t+dt,y:node.y+dy}));
    return {...item,at:nodes?.[0].t ?? item.at+dt,y:nodes?.[0].y ?? item.y+dy,
      ...(nodes?{nodes}:{})};
  });
}

function moveTime(value) {
  if (!Number.isFinite(value) || !project) return;
  time = clamp(value, project.start, project.end);
  $("#seek").value = time;
  $("#time").value = Number(time.toFixed(6));
  $("#position").textContent = formatTime(time);
  $("#height").value = Math.round(height);
  $("#hand").disabled = $("#pilot").disabled = time >= project.end;
  if (audition && Math.abs(audio.currentTime-time)>.14) audio.currentTime = time;
  draw();
}

const scale = () => chart.rate;
const xAt = t => chart.axisAt(t);
const grid = () => 60/project.bpm/Number($("#division").value);
function point(event, snap = true) {
  const rect = canvas.getBoundingClientRect();
  const screenX = (event.clientX-rect.left)*WIDTH/rect.width, screenY = (event.clientY-rect.top)*HEIGHT/rect.height;
  const { axis:x, lane:y } = chart.chart(screenX,screenY);
  const t = chart.timeAt(x);
  const cell = grid();
  const snapped = snap && $("#snap").checked && !event.altKey ? project.phase+Math.round((t-project.phase)/cell)*cell : t;
  const range = editRange();
  return { x,y:clamp(y,TOP,BOTTOM),t:clamp(snapped,range.start,range.last),rawT:t,rawY:y,screenX,screenY };
}

const lockedAreas=new Set();
function overlaps(location) {
  const range=editRange(), dx=12/scale();
  return project.objects.filter(item=>{
    if(!contained(item,range)) return false;
    const x=Math.abs(location.x-xAt(item.at)),y=Math.abs(location.rawY-item.y);
    if(item.attachment?.style==="orbit" && x<=24 &&
      Math.abs(location.rawY-item.y-orbitHeight(item.y,item.attachment))<25) return true;
    if(isPath(item.type)) return location.t>=item.at-dx && location.t<=objectEnd(item)+dx &&
      Math.abs(location.rawY-yOn(item,location.t))<=(isArea(item.type)?areaWidth(item,location.t)+5:20);
    if(item.type==="board") return isVerticalDash(item)?x<=BOARD_HALF_LENGTH/SPEED*scale()+8 && y<=15:x<=23 && y<=65;
    const radius=Math.max(20,(item.type==="obstacle"?item.size:item.size/2)||0);
    return x<=radius+4 && y<=(isBody(item.type)?item.span/2+5:radius+5);
  }).reverse().sort((a,b)=>Number(isPath(a.type))+Number(isArea(a.type))-Number(isPath(b.type))-Number(isArea(b.type)));
}
function hit(location) { return overlaps(location).find(o=>!lockedAreas.has(o.id)); }

// Solid handles are anchors. Hollow handles insert a new anchor on drag.
function railHandles(item) {
  const handles = [];
  if(!item || lockedAreas.has(item.id)) return handles;
  const size=(node,key)=>{
    for(const sign of [-1,1]) handles.push({key,sign,x:xAt(node.t),y:node.y+sign*item[key]/2,t:node.t});
  };
  if(isBody(item.type)) size({t:item.at,y:item.y},"span");
  if(isArea(item.type)) { size(item.nodes[0],"thickness");size(item.nodes.at(-1),"finishWidth"); }
  if(item.shape!=="节点曲线") return handles;
  for (const [index, node] of item.nodes.entries()) {
    const x = xAt(node.t);
    handles.push({ index, x, y:node.y, t:node.t });
    const next = item.nodes[index + 1];
    if (!next || item.nodes.length >= 90 || next.t - node.t < .016) continue;
    if (Math.hypot(xAt(next.t)-x, (next.y-node.y)*chart.laneScale) < 36) continue;
    const t = (node.t + next.t) / 2;
    handles.push({ index:index+1, x:xAt(t), y:yOn(item,t), t, insert:true });
  }
  return handles;
}

function handleAt(item, point) {
  let nearest, distance = 13;
  for (const handle of railHandles(item)) {
    const d = Math.hypot(handle.x-point.x, (handle.y-point.rawY)*chart.laneScale);
    if (d < distance) {
      nearest = handle;
      distance = d;
    }
  }
  return nearest;
}

function drawHandles(item) {
  ctx.save();
  for (const handle of railHandles(item)) {
    const { x, y } = chart.screen(handle.x,handle.y);
    ctx.beginPath();
    ctx.arc(x, y, handle.insert ? 5 : 7, 0, 2*Math.PI);
    ctx.fillStyle = handle.key?"#7ee2f4":handle.insert ? "#16353d" : "#ffda9f";
    ctx.strokeStyle = handle.insert ? "#fff3ce" : "#18343c";
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function adjustNode(work, event) {
  const { item, handle, origin } = work;
  const current = point(event,false);
  if (Math.hypot(current.screenX-origin.screenX,current.screenY-origin.screenY) < 3) return item;
  if(handle.key) {
    const {key,sign}=handle;
    const value=Math.round(item[key]+2*sign*(current.rawY-origin.rawY));
    return {...item,[key]:clamp(value,...ranges[key])};
  }
  const index = handle.index;
  const nodes = item.nodes.slice();
  if (handle.insert) nodes.splice(index,0,{ t:handle.t,y:handle.y });
  const previous = nodes[index-1], next = nodes[index+1];
  const range = editRange();
  let low = previous ? Math.min(handle.t,previous.t + .008) : range.start;
  let high = next ? Math.max(handle.t,next.t - .008) : range.last;
  // Keep rhythm checkpoints fixed to the music when moving either endpoint.
  if (!previous) {
    high = Math.min(high, objectEnd(item)-.08);
    for (const mark of item.marks) high = Math.min(high, item.at + mark.offset - .008001);
  } else if (!next) {
    low = Math.max(low, item.at+.08);
    for (const mark of item.marks) low = Math.max(low, item.at + mark.offset + .008001);
  }
  let t = handle.t;
  if (Math.abs(current.x-origin.x) >= 3 && low <= high) {
    const snapped = point(event).t;
    t = snapped >= low && snapped <= high ? snapped : clamp(current.t,low,high);
  }
  nodes[index] = { t, y:clamp(handle.y+current.y-origin.y,TOP,BOTTOM) };
  const at = nodes[0].t;
  const marks = at === item.at ? item.marks : item.marks.map(mark=>({...mark,offset:mark.offset+(item.at-at)}));
  return { ...item, nodes, at, y:nodes[0].y, marks };
}

function paintChartObjects(from, until, range) {
  const frame={character:project.character};
  const draw=(item,selected=false)=>paintObject(ctx,{...item,beat:60/project.bpm},xAt,selected,
    false,from,until,undefined,undefined,railRelease(item,project.bpm),false,frame);
  const carriers=new Map(project.objects.filter(canCarry).map(o=>[o.id,o]));
  if(canCarry(gesture?.adjusted)) carriers.set(gesture.adjusted.id,gesture.adjusted);
  for(const area of [true,false]) for (const original of project.objects) {
    if(original.attachment) continue;
    if(isArea(original.type)!==area) continue;
    const item = gesture?.adjusted?.id === original.id ? gesture.adjusted : original;
    if (!contained(item,range) || item.at>until+.4 || objectEnd(item)<from) continue;
    ctx.save();
    draw(item,selection.has(item.id));
    ctx.restore();
  }
  for(const point of project.objects) if(point.attachment && point.at>=from && point.at<=until && contained(point,range)) {
    const rail=carriers.get(point.attachment.rail);
    if(covers(rail,point.at)) paintAnchor(ctx,point,rail,xAt,selection.has(point.id),project.character);
  }
  if (tool && !isPath(tool) && hover && !gesture && contained({at:hover.t})) {
    ctx.save();
    ctx.globalAlpha=.55;
    draw({...preset,type:tool,at:hover.t,y:hover.y});
    ctx.restore();
  }
  if (gesture?.moved) {
    ctx.globalAlpha=.6;
    for (const item of gesture.moved) {
      draw(item,true);
    }
    ctx.globalAlpha=1;
  }
  if (gesture?.nodes?.length>1) {
    const nodes = gesture.nodes;
    const item = {...preset,type:tool,at:nodes[0].t,y:nodes[0].y,nodes};
    draw(item,true);
  }
}

function drawGuide(item) {
  const {start,end,near,far,lead}=zone(item);
  const guide=boardGuide(item,project.bpm);
  const next=project.objects.filter(o=>isRail(o.type) && o.at>=item.at).sort((a,b)=>a.at-b.at)[0];
  const others=project.objects.filter(o=>o.id!==item.id && o.type==="board");
  const conflict=others.some(o=>Math.abs(o.at-item.at)<.075-1e-7);
  const overlap=others.some(o=>{
    const z=zone(o);
    return start-lead<z.end && end>z.start-z.lead && Math.min(near,far)<=Math.max(z.near,z.far) &&
      Math.max(near,far)>=Math.min(z.near,z.far);
  });
  ctx.save();
  ctx.fillStyle="#a4e5cb21";
  ctx.fillRect(xAt(start-lead),Math.min(near,far),xAt(end)-xAt(start-lead),Math.abs(near-far));
  ctx.strokeStyle="#bcebd9";ctx.setLineDash([5,5]);ctx.beginPath();
  for(const [t,y] of guide.path)ctx.lineTo(xAt(t),y);
  if(next)ctx.lineTo(xAt(next.at),next.y);
  ctx.stroke();ctx.setLineDash([]);
  ctx.fillStyle=conflict?"#ff9682":"#ffdea1";ctx.font="14px sans-serif";
  for(const [tag,point] of [["空格",guide.path[0]],["接触",guide.contact],["预计落点",guide.path.at(-1)]]) {
    if(!point)continue;
    const [t,y]=point;
    ctx.beginPath();ctx.arc(xAt(t),y,4,0,Math.PI*2);ctx.fill();
    ctx.fillText(tag,xAt(t)-14,y+(tag==="接触"?25:-14));
  }
  ctx.fillText(conflict?"板距过近 · 检查恢复":overlap?"按键窗口重叠 · 先判前板":guide.contact?"可按范围 · 参考入射高度 "+Math.round(guide.path[0][1]):"检查入射高度",xAt(start-lead),Math.min(near,far)-32);
  ctx.restore();
}

function drawChartSelection() {
  if (gesture?.box) {
    const { origin, current } = gesture;
    ctx.strokeStyle="#f4d29c";
    ctx.strokeRect(origin.screenX,origin.screenY,current.screenX-origin.screenX,current.screenY-origin.screenY);
  }
  if (!batchSelect && selection.size === 1) {
    const item = gesture?.adjusted ?? gesture?.moved?.[0] ?? selected()[0];
    drawHandles(item);
    if(item?.type==="board") drawGuide(item);
  }
}

function draw() {
  if (!project || player.active || page!=="chart") return;
  chart = chartView(false,time,Number($("#zoom").value));
  paintStaticStage(ctx);
  const { from, until } = chart;
  const cell=grid();
  ctx.font = "14px Consolas, monospace";
  ctx.textAlign = "left";
  for (let i=Math.ceil((from-project.phase)/cell);i<=(until-project.phase)/cell;i++) {
    const at=project.phase+i*cell, x=xAt(at);
    if (at<0 || at>project.song.duration) continue;
    const beat=i%Number($("#division").value)===0;
    ctx.fillStyle=beat?"#d1edd758":"#d1edd722";
    ctx.fillRect(x,31,beat?1.6:1,HEIGHT-58);
    if (beat) ctx.fillText(formatTime(at).slice(0,-2),x+3,22);
  }
  for (const y of [TOP,BOTTOM]) { ctx.fillStyle="#c4e7e98c"; ctx.fillRect(0,y,WIDTH,1); }
  paintChartObjects(from,until,editRange());
  ctx.save();
  ctx.font = '15px "Microsoft YaHei", sans-serif';
  for (const event of project.events) {
    const left = Math.max(0,xAt(event.at)), right = Math.min(WIDTH,xAt(event.at+event.duration));
    if (right <= left) continue;
    const kind = eventKind(event);
    const y = HEIGHT - ({ title:78, narration:54, dialogue:30 })[kind];
    ctx.save();
    ctx.beginPath();
    ctx.rect(left,y,right-left,21);
    ctx.clip();
    ctx.fillStyle = { title:"#3b415a", narration:"#16434b", dialogue:"#423545" }[kind];
    ctx.fillRect(left,y,right-left,21);
    ctx.fillStyle = { title:"#f4f2e9", narration:"#bcebd5", dialogue:"#ffd7b3" }[kind];
    ctx.fillRect(left,y,2,21);
    ctx.fillText(eventLabels[kind]+"  "+event.text,left+6,y+16);
    ctx.restore();
  }
  ctx.restore();
  if (validationTime!==undefined) {
    ctx.fillStyle="#ffa991";
    ctx.fillRect(xAt(validationTime),40,3,HEIGHT-80);
  }
  ctx.fillStyle="#fff5d1";
  ctx.fillRect(PLAYER,32,2,HEIGHT-66);
  ctx.fillRect(PLAYER-7,height-1,16,3);
  drawChartSelection();
}

function addObject(nodes) {
  const start=nodes[0];
  const item={...preset,type:tool,id:id(),at:start.t,y:start.y};
  delete item.label;
  delete item.icon;
  if (isPath(tool)) {
    item.nodes=nodes.map(({t,y}) => ({t,y}));
    item.marks=item.type==="rhythm"?generateMarks(item,project.bpm):[];
  }
  const placed=tool==="board"?placeBoards(item,project.bpm):[item];
  if(!contained(placed.at(-1))) throw new Error("接力板超出本关范围，请减少块数或缩短间隔");
  commit(p=>p.objects.push(...placed));
  selection=new Set(placed.map(o=>o.id));
  refreshSelection();
  draw();
}

function closeMenu() { $("#menu").hidden=true; }
function menu(event, entries) {
  const node=$("#menu"), rect=$("#screen").getBoundingClientRect();
  node.replaceChildren(...entries.map(([label, action]) => itemButton(label,"",() => {
    closeMenu();
    act(action);
  })));
  node.hidden=false;
  node.style.left=clamp(event.clientX-rect.left,0,Math.max(0,rect.width-node.offsetWidth))+"px";
  node.style.top=clamp(event.clientY-rect.top,0,Math.max(0,rect.height-node.offsetHeight))+"px";
}

canvas.onpointerdown=event=>{
  if (!project || player.active || worker || preparing || event.button!==0) return;
  closeMenu();
  if (!chart) return;
  const location=point(event);
  const range = editRange();
  if (location.rawT < range.start || location.rawT > range.last) return;
  if (!batchSelect && !event.shiftKey && selection.size === 1) {
    const item = selected()[0];
    const origin = point(event,false);
    const handle = handleAt(item,origin);
    if (handle && !handle.key && isPath(tool) && (event.ctrlKey || event.metaKey)) {
      gesture = { nodes:[{ t:handle.t, y:handle.y }] };
      canvas.setPointerCapture(event.pointerId);
      return;
    }
    if (handle && !event.ctrlKey && !event.metaKey && (!tool || tool===item.type)) {
      gesture = { item, handle, origin };
      canvas.setPointerCapture(event.pointerId);
      return;
    }
  }
  if (tool && !batchSelect && !event.shiftKey) {
    if (!isPath(tool)) { act(()=>addObject([location])); return; }
    gesture={nodes:[location]};
  } else {
    const item=hit(point(event,false));
    if (item && !event.shiftKey && !batchSelect) {
      if (event.ctrlKey || event.metaKey) {
        if (selection.has(item.id)) selection.delete(item.id);
        else selection.add(item.id);
      } else {
        if (!selection.has(item.id)) selection=new Set([item.id]);
        gesture={nodes:[],drag:true,origin:point(event,false),item,items:selected()};
        canvas.setPointerCapture(event.pointerId);
      }
      refreshSelection();
      draw();
      return;
    }
    const origin=point(event,false);
    gesture={nodes:[],box:true,origin,current:origin,add:batchSelect && event.shiftKey,
      clickItem:batchSelect && !event.shiftKey ? item : undefined};
  }
  canvas.setPointerCapture(event.pointerId);
};
canvas.onpointermove=event=>{
  if (!project || player.active) return;
  hover=point(event);
  if (gesture?.handle) gesture.adjusted=adjustNode(gesture,event);
  else if (gesture?.box) gesture.current=point(event,false);
  else if (gesture?.drag) {
    const current=point(event,false), {origin,item,items}=gesture;
    if (!gesture.moved && Math.hypot(current.screenX-origin.screenX,current.screenY-origin.screenY)<5) return;
    let dt=current.t-origin.t;
    if ($("#snap").checked && !event.altKey) {
      const cell=grid();
      dt=project.phase+Math.round((item.at+dt-project.phase)/cell)*cell-item.at;
    }
    const samples=items.flatMap(o=>o.nodes ?? [{t:o.at,y:o.y}]);
    const range = editRange();
    dt=clamp(dt,range.start-Math.min(...samples.map(node=>node.t)),range.last-Math.max(...samples.map(node=>node.t)));
    const dy=clamp(current.y-origin.y,TOP-Math.min(...samples.map(node=>node.y)),BOTTOM-Math.max(...samples.map(node=>node.y)));
    gesture.moved=translated(items,dt,dy);
  }
  else if (gesture) {
    const first=gesture.nodes[0], last=gesture.nodes.at(-1);
    if (preset.shape!=="曲线") gesture.nodes=hover.t>first.t ? [first,hover] : [first];
    else if (hover.t>last.t+.025 && gesture.nodes.length<89) gesture.nodes.push(hover);
  }
  if (gesture || tool) draw();
};
canvas.onpointerleave=()=>{if(tool && !gesture){hover=undefined;draw();}};
canvas.onpointerup=event=>{
  if (!gesture) return;
  const work=gesture;
  gesture=undefined;
  if (work.handle) {
    const adjusted = adjustNode(work,event);
    if (adjusted !== work.item) act(()=>commit(p=>{
      Object.assign(p.objects.find(item=>item.id===adjusted.id),adjusted);
    }));
  } else if (work.drag) {
    if (work.moved) act(()=>commit(p=>{
      const moved=new Map(work.moved.map(item=>[item.id,item]));
      p.objects=p.objects.map(item=>moved.get(item.id) ?? item);
    }));
  } else if (work.box) {
    const a=work.origin,b=point(event,false);
    if (work.clickItem && Math.hypot(b.screenX-a.screenX,b.screenY-a.screenY)<5) {
      const { id } = work.clickItem;
      if (selection.has(id)) selection.delete(id);
      else selection.add(id);
      refreshSelection();
      draw();
      return;
    }
    const range = editRange();
    const matched=project.objects.filter(item=>{
      if (!contained(item,range) || lockedAreas.has(item.id)) return false;
      const at=Math.max(item.at,Math.min(a.t,b.t)), end=Math.min(objectEnd(item),Math.max(a.t,b.t));
      const low=Math.min(a.y,b.y),high=Math.max(a.y,b.y);
      if (end < at) return false;
      const sample = [at,...(item.nodes ?? []).map(n=>n.t).filter(t=>t>at && t<end),end].map(t=>yOn(item,t));
      return Math.max(...sample)>=low && Math.min(...sample)<=high;
    }).map(item=>item.id);
    selection=new Set(work.add ? [...selection,...matched] : matched);
    refreshSelection();
  } else {
    const last=point(event);
    if (preset.shape!=="曲线") work.nodes=[work.nodes[0],last];
    else if (last.t>work.nodes.at(-1).t+.005) work.nodes.push(last);
    if (work.nodes.at(-1).t-work.nodes[0].t>=.079999) act(()=>addObject(work.nodes));
    else status("线条需要从左向右绘制，长度至少 0.08 秒。可关闭吸附细调。");
  }
  draw();
};
canvas.onpointercancel=()=>{gesture=undefined;draw();};
canvas.oncontextmenu=event=>{
  event.preventDefault();
  if (!project || player.active || worker) return;
  const location=point(event,false);
  const range = editRange();
  if (location.rawT < range.start || location.rawT > range.last) return;
  const selectedItem=selection.size===1 && selected()[0];
  const onHandle=selectedItem && handleAt(selectedItem,location);
  const stack=overlaps(location);
  const item=onHandle ? selectedItem : stack.find(o=>!lockedAreas.has(o.id))??stack[0];
  if (!item) {
    menu(event,[["添加飞行文字",()=>editEvent(undefined,location.t)]]);
    return;
  }
  if(selection.size>1 && selection.has(item.id)) {
    menu(event,[...attachmentActions(selected()),["批量编辑",()=>editSelected(selected())],["复制",copy],["删除",remove]]);
    return;
  }
  selection=new Set([item.id]);
  refreshSelection();
  const mark=item.marks?.find(m=>Math.abs(xAt(item.at+m.offset)-location.x)<13);
  const actions=[["编辑道具",()=>editObject(item)],...attachmentActions([item]),["存为 Pattern",()=>editPattern(item.type,null,item)],["复制",copy],["删除",remove]];
  for(const other of stack) if(other!==item) actions.push(["选中 "+tools[other.type].label+" · "+formatTime(other.at),()=>{
    selection=new Set([other.id]); refreshSelection(); draw();
  }]);
  for(const area of stack.filter(o=>isArea(o.type))) {
    const locked=lockedAreas.has(area.id);
    actions.push([(locked?"解锁 ":"锁定 ")+tools[area.type].label,()=>{
      if(locked) lockedAreas.delete(area.id); else lockedAreas.add(area.id);
      selection.clear();refreshSelection();draw();
    }]);
  }
  if (item.shape==="节点曲线") {
    const handle=onHandle || handleAt(item,location);
    if (handle && !handle.insert) {
      if (!handle.key && handle.index>0 && handle.index<item.nodes.length-1) {
        actions.unshift(["删除节点",()=>commit(p=>{
          p.objects.find(o=>o.id===item.id).nodes.splice(handle.index,1);
        })]);
      }
    } else if (item.nodes.length<90 && location.t>item.at && location.t<objectEnd(item)) {
      const t=handle?.t ?? location.t;
      const index=item.nodes.findIndex(node=>node.t>t);
      if (t>item.nodes[index-1].t) {
        actions.unshift(["添加节点",()=>commit(p=>{
          p.objects.find(o=>o.id===item.id).nodes.splice(index,0,{t,y:yOn(item,t)});
        })]);
      }
    }
  } else if (isPath(item.type)) {
    actions.unshift(["转为节点曲线",()=>commit(p=>{
      p.objects.find(o=>o.id===item.id).shape="节点曲线";
    })]);
  }
  if(item.type==="rhythm") actions.push(["按拍重排打卡点",()=>ask("按拍重排",[number("markBeats","间隔（拍）",.125,16,"any")],
    {markBeats:item.markBeats||1},values=>commit(p=>{
      const target=p.objects.find(o=>o.id===item.id);
      Object.assign(target,values);
      target.marks=generateMarks(target,p.bpm);
    }),"将替换本条轨道的全部打卡点，可撤销。")]);
  if (item.type==="rhythm" && !mark && location.t-item.at >= .008 && objectEnd(item)-location.t >= .008) {
    actions.unshift(["添加打卡点",()=>commit(p=>{
      p.objects.find(o=>o.id===item.id).marks.push({ id:id(), offset:location.t-item.at, score:100 });
    })]);
  }
  if (item.type==="rhythm" && mark) actions.unshift(["删除打卡点",()=>commit(p=>{
    const rail=p.objects.find(o=>o.id===item.id);
    rail.marks=rail.marks.filter(m=>m.id!==mark.id);
  })]);
  menu(event,actions);
  draw();
};
canvas.addEventListener("wheel",event=>{
  if (!project || player.active || worker) return;
  event.preventDefault();
  height=clamp(height+Math.sign(event.deltaY)*8,TOP,BOTTOM);
  moveTime(time);
},{passive:false});

function act(action) {
  try { Promise.resolve(action()).catch(fail); } catch (error) { fail(error); }
}

const player = makePlayer(canvas,audio,{
  begin(){ audition=false; togglePlayback(true); },
  frame(t,score,max){
    $("#position").textContent = formatTime(t)+" · "+score+"/"+max;
    $("#seek").value=t;
  },
  finish(run,reason){
    togglePlayback(false);
    if (reason==="ended") {
      const missed=firstMiss(run);
      status("试飞结束 "+run.score+" / "+maxScore(run.level,run.from)+
        (missed?" · 首个掉分 "+formatTime(missed.at):""));
    }
    moveTime(time);
  },
});

function togglePlayback(active) {
  $("#stop").disabled=!active && !worker;
  for (const node of document.querySelectorAll(".panel, .bar, .timeline, #tabs, #audition")) node.inert=active||!!worker;
  $("#hand").disabled=$("#pilot").disabled=$("#undo").disabled=$("#redo").disabled=active||!!worker;
  if (!active && !worker) {
    $("#undo").disabled=!past.length;
    $("#redo").disabled=!future.length;
    if (project) $("#hand").disabled = $("#pilot").disabled = time >= project.end;
  }
}

async function trial(inputs) {
  preparing = true;
  togglePlayback(true);
  try { await player.play(project,time,height,inputs,undefined,series); }
  finally { preparing=false; if (!player.active) togglePlayback(false); }
}

function play(auto) {
  if (time<project.start || time>=project.end) throw new Error("请把游标移到关卡可玩的时间范围内");
  stopAudition();
  if (!auto) return trial();
  status("正在搜索可重放的飞行路线…");
  worker=new Worker("./pilot.mjs",{type:"module"});
  togglePlayback(false);
  const cancel=()=>{worker?.terminate();worker=null;togglePlayback(false);};
  worker.onerror=event=>{cancel();status(event.message || "人机搜索失败");};
  worker.onmessage=({data})=>{
    cancel();
    if (data.error) {status(data.error);return;}
    validationTime=data.miss ?? undefined;
    status(data.miss===null ? "找到满分路线 · "+data.score+"/"+data.max
      : "当前搜索未找到满分路线 · "+data.score+"/"+data.max+" · 首个掉分 "+formatTime(data.miss));
    act(()=>trial(data));
  };
  worker.postMessage({project,time,y:height});
}

const fetchAudio=async(song, blob)=> {
  if (blob) return blob;
  const response=await fetch(songURL(song));
  if (!response.ok) throw new Error("无法读取曲库音频");
  return response.blob();
};
async function levelRequest(name, options) {
  const url = new URL("./levels", location.href);
  if (name) url.searchParams.set("name", name);
  const response = await fetch(url, options);
  if (!response.ok) {
    const details = await response.json().catch(() => ({}));
    throw new Error(details.error ?? "无法访问关卡文件，请确认本地 逐昼 服务已更新并启动");
  }
  return response;
}

async function readSavedLevel(name) {
  return unpack(await (await levelRequest(name)).blob());
}

function rememberLevel(name) {
  try { localStorage.setItem(lastLevelKey, name); } catch { /* Files remain available in the Open dialog. */ }
}

const params = new URL(location.href).searchParams;
const createDialog = $("#createDialog");
let series, page, route = [], busy = false, replacing = false, pickedAudio;
const artwork = createArtwork({status,changed});
const saveButton = $("#save");
const canReplace = () => !dirty || confirm("放弃尚未保存的修改，切换关卡？");

function changed() {
  dirty = true;
  $("#dirty").textContent = "未保存";
  status("");
}
function lock(value) {
  busy = value;
  for (const el of document.querySelectorAll(".bar,#tabs,#chartPage,#songPage,#artPage,#stationPage")) el.inert = value;
  saveButton.disabled = value || !project;
}
function updateLink() {
  const url = new URL(location.href);
  url.search = "";
  if (savedName) url.searchParams.set("level",savedName);
  if (page !== "chart") url.searchParams.set("tab",page);
  history.replaceState(null,"",url);
}
function go(next) {
  if (!project || artwork.busy || player.active || worker || preparing) return;
  closeMenu();
  stopAudition();
  if (page==="art") { artwork.leave(); moveTime(artwork.cursor); }
  if (page==="song") {
    const cursor = +$("#songSeek").value;
    moveTime(cursor >= project.end ? project.start : cursor);
  }
  page = next;
  document.body.dataset.tab = next;
  for (const tab of document.querySelectorAll("#tabs button")) {
    tab.ariaPressed = String(tab.dataset.page===next);
    $("#"+tab.dataset.page+"Page").hidden = tab.dataset.page!==next;
  }
  if (next==="art") artwork.enter(project,audio.src,series,time);
  if (next==="song") songCursor(time);
  if (next==="chart") draw();
  updateLink();
  status("");
}
for (const button of document.querySelectorAll("[data-page],[data-go]")) {
  button.onclick = () => go(button.dataset.page ?? button.dataset.go);
}

function markMap() {
  const marker = $("#locator i");
  const lat = $("#lat").valueAsNumber, lon = $("#lon").valueAsNumber;
  marker.hidden = !Number.isFinite(lat+lon) || Math.abs(lat)>90 || Math.abs(lon)>180;
  marker.style.left = ((lon+180)/3.6)+"%";
  marker.style.top = ((90-lat)/1.8)+"%";
  $("#publish").disabled = !$("#enabled").checked;
}
// The globe texture stores land, elevation and ice in separate channels.
const earth = $("#locator img");
earth.decode().then(()=>{
  const map = document.createElement("canvas");
  map.width=1200; map.height=600;
  const c=map.getContext("2d");
  c.drawImage(earth,0,0,map.width,map.height);
  const pixels=c.getImageData(0,0,map.width,map.height), a=pixels.data;
  for (let i=0;i<a.length;i+=4) {
    const land = clamp((a[i]-48)/164,0,1);
    const relief = a[i+1]*.26+a[i+2]*.15;
    a[i]=21+land*(66+relief);
    a[i+1]=51+land*(74+relief);
    a[i+2]=66+land*(51+relief);
  }
  c.putImageData(pixels,0,0);
  earth.src=map.toDataURL();
}).catch(()=>{});
$("#locator").onclick = e => {
  const r = $("#locator").getBoundingClientRect();
  $("#lat").value = (90-(e.clientY-r.top)/r.height*180).toFixed(3);
  $("#lon").value = ((e.clientX-r.left)/r.width*360-180).toFixed(3);
  markMap();
  changed();
};
$("#stationPage").oninput = () => { markMap(); changed(); };
function setStation(s,stop) {
  const stops = route.filter(item => item.character===project.character);
  const others = stops.filter(item => item!==stop);
  $("#order").replaceChildren(...others.map((item,i)=>new Option((i+1)+" · 在"+item.name+"之前",i+1)),
    new Option(others.length ? (others.length+1)+" · 末站" : "1 · 第一站",others.length+1));
  $("#order").value = stop ? stops.indexOf(stop)+1 : Math.min(s?.order || others.length+1,others.length+1);
  for (const key of ["region","lat","lon","description","log"]) $("#"+key).value = s?.[key] ?? "";
  $("#enabled").checked = !!stop;
  $("#publish").checked = !!stop?.publish;
  markMap();
}
function stationData() {
  const enabled = $("#enabled").checked;
  for (const key of ["lat","lon"]) {
    const field = $("#"+key);
    field.required = enabled;
    if (!field.validity.valid) {
      go("station");
      field.reportValidity();
      throw new Error("请在地图上选址，或填写有效经纬度");
    }
  }
  const data = {enabled,publish:enabled && $("#publish").checked,order:+$("#order").value,
    lat:$("#lat").valueAsNumber,lon:$("#lon").valueAsNumber};
  for (const key of ["description","region","log"]) data[key] = $("#"+key).value.trim();
  return data;
}
async function openLevel(saved,name,tab="chart") {
  const p = toChart(saved.project);
  // The selected folder owns a copy even when its package was made for another role.
  p.character = name ? name.split("/")[0] : p.character;
  if (saved.audio && !p.song.filename && typeof p.song.source === "string") {
    p.song.filename = p.song.source.split("/").at(-1);
  }
  lock(true);
  try {
    route = await getStations();
    const stop = route.find(item=>name && item.level===name);
    const art = await loadBackgrounds(stop ?? {},undefined,saved.design);
    artwork.reset();
    series?.close();
    series = art;
    page = undefined;
    $("#emptyEditor").hidden = true;
    load(p,saved.audio,name);
    setStation(stop ?? saved.design?.station,stop);
    $("#eventFilter").value = "";
    refreshEvents();
    $("#dirty").textContent = "";
    go(tab);
    if (!name) changed();
    if (series.cues.some(c=>!c.bitmap)) status("部分图片读取失败，请在美术页替换");
  } finally { lock(false); }
}
function lastSavedLevel() {
  try { return localStorage.getItem(lastLevelKey); } catch { return null; }
}
let characters = [];
async function reloadLibrary() {
  const response = await fetch("./library",{cache:"no-store"});
  if (!response.ok) throw new Error("读取角色曲库失败");
  ({characters,songs} = await response.json());
}
function roleOptions(select,allowNew=false) {
  select.replaceChildren(...characters.map(role=>new Option(role,role)));
  if (allowNew) select.add(new Option("＋ 新角色",""));
  if (characters.includes(project?.character)) select.value=project.character;
}
function refreshSongs() {
  const role = $("#role").value;
  pickedAudio = null;
  $("#newRoleField").hidden = !!role;
  const tracks = songs.filter(item=>item.character===role);
  $("#songs").replaceChildren(new Option("请选择歌曲",""),...tracks.map(item=>new Option(item.title,item.source)));
  $("#songField").hidden = !tracks.length;
  $("#createHint").textContent = replacing ? "保留现有谱面、节拍、画面和站点。" :
    tracks.length ? "" : "从电脑选择音频，保存关卡时自动加入该角色的曲库。";
}
$("#role").onchange=refreshSongs;
async function chooseSong(replace) {
  stopAudition();
  if (page==="art") artwork.leave();
  await reloadLibrary();
  replacing = replace;
  roleOptions($("#role"),true);
  $("#roleField").hidden = replace;
  $("#newRole").value = "";
  if (replace && !characters.includes(project.character)) $("#role").value="";
  $("#newTitle").value = "";
  $("#createName").hidden = replace;
  $("#createHeading").textContent = replace ? "更换音乐" : "新建关卡";
  $("#createLevel").textContent = replace ? "更换并保留关卡内容" : "下一步 · 划定范围";
  refreshSongs();
  if (replace) $("#newRoleField").hidden=true;
  createDialog.showModal();
}
$("#cancelNew").onclick = () => createDialog.close();
$("#new").onclick = $("#createFirst").onclick = () => act(()=>chooseSong(false));
$("#openFirst").onclick = () => $("#open").click();
$("#replaceSong").onclick = () => act(()=>chooseSong(true));
$("#songs").onchange = () => { pickedAudio = null; $("#createHint").textContent = ""; };
$("#audioImport").onclick = () => $("#audioFile").click();
$("#audioFile").onchange = event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  pickedAudio = file;
  $("#songs").value = "";
  $("#createHint").textContent = file.name;
};
async function probeSong(file,track) {
  const source = file ? URL.createObjectURL(file) : songURL(track), probe = new Audio();
  try {
    const duration = await new Promise((resolve,reject)=>{
      probe.onloadedmetadata=()=>resolve(probe.duration);
      probe.onerror=()=>reject(new Error("浏览器无法读取这份音频"));
      probe.src=source;
    });
    return file ? {title:file.name.replace(/\.[^.]+$/,""),duration,mime:file.type,filename:file.name} : {...track,duration};
  } finally { probe.removeAttribute("src"); probe.load(); if(file) URL.revokeObjectURL(source); }
}
$("#createForm").onsubmit = async e => {
  e.preventDefault();
  const file = pickedAudio;
  $("#createLevel").disabled = true;
  try {
    const character = replacing ? project.character : $("#role").value || $("#newRole").value.trim();
    if (!validCharacter(character)) throw new Error("请填写角色名，使用中文、字母、数字、空格、短横线或下划线");
    if (!replacing && !$("#role").value && characters.some(name=>name.toLowerCase()===character.toLowerCase())) {
      throw new Error("这个角色已经存在，请直接从角色列表选择");
    }
    const track = songs.find(s=>s.character===character && s.source===$("#songs").value);
    if (!file && !track) throw new Error("请从曲库选一首歌，或选择本地音频");
    const song = await probeSong(file,track);
    if (!createDialog.open) return;
    if (replacing) {
      const next = {...project,song,end:Math.min(project.end,song.duration)};
      if (next.end<=next.start || next.objects.some(o=>objectEnd(o)>song.duration)
        || next.events.some(e=>e.at>song.duration)) throw new Error("新曲过短，无法保留现有谱面，请换一首或新建关卡");
      validateProject(next);
      validateBackgrounds(series.cues,next.end);
      if (audioURL) URL.revokeObjectURL(audioURL);
      audioBlob = file;
      audioURL = file ? URL.createObjectURL(file) : null;
      audio.src = audioURL ?? songURL(song);
      project = next;
      past = []; future = [];
      refresh();
      songCursor(time);
      changed();
    } else {
      const next = makeChart(song);
      next.character = character;
      next.title = $("#newTitle").value.trim() || song.title.slice(0,80);
      if (!canReplace()) return;
      await openLevel({project:next,audio:file},undefined,"song");
    }
    createDialog.close();
  } catch (error) { $("#createHint").textContent = error.message; }
  finally { $("#createLevel").disabled = false; }
};

function songCursor(t) {
  const slider = $("#songSeek");
  slider.value = t;
  $("#songTime").textContent = formatTime(+slider.value)+" / "+formatTime(project.song.duration);
}
function songView() {
  const {song,start,end} = project;
  $("#songName").textContent = song.title;
  $("#spawn").value = project.startY;
  $("#songSeek").max = $("#start").max = $("#end").max = song.duration;
  $("#length").textContent = "时长 "+formatTime(end-start);
  const seg = $("#segment");
  seg.style.left = 100*start/song.duration+"%";
  seg.style.width = 100*(end-start)/song.duration+"%";
  const outside = project.objects.filter(o=>!contained(o)).length;
  $("#outside").textContent = outside ? outside+" 个道具超出选段，已保留在文件中。" : "";
}
function range(start,end) {
  if (!(start>=0 && end>=start+.05 && end<=project.song.duration+.001)) throw new Error("请确保起点早于终点，且范围在歌曲以内");
  validateBackgrounds(series.cues,end);
  stopAudition();
  commit(p=>Object.assign(p,{start,end}));
}
$("#markStart").onclick=()=>act(()=>range(+$("#songSeek").value,project.end));
$("#markEnd").onclick=()=>act(()=>range(project.start,+$("#songSeek").value));
$("#fullSong").onclick=()=>act(()=>range(0,project.song.duration));
$("#songSeek").oninput=e=>{
  songCursor(e.target.valueAsNumber);
  if (audition) audio.currentTime=e.target.valueAsNumber;
};
$("#open").onclick=()=>act(async()=>{
  if (page==="art") artwork.leave();
  stopAudition();
  const select = $("#savedLevels"), open = $("#openSaved");
  const role = $("#openRole"), browse = $("#browsePackage");
  role.disabled = browse.disabled = true;
  role.replaceChildren();
  select.replaceChildren(new Option("正在读取…", ""));
  open.disabled = true;
  levelDialog.showModal();
  try {
    const [levels] = await Promise.all([levelRequest().then(response=>response.json()),reloadLibrary()]);
    roleOptions(role);
    role.disabled = browse.disabled = false;
    role.onchange = ()=>{
      const choices = levels.filter(item=>item.character===role.value);
      select.replaceChildren(...(choices.length ? choices.map(({name,title})=>new Option(title||name,name))
        : [new Option("这个角色暂无关卡","")]));
      if (choices.some(({name})=>name===savedName)) select.value=savedName;
      open.disabled=!choices.length;
    };
    role.onchange();
  } catch (error) {
    select.replaceChildren(new Option("无法读取关卡文件夹", ""));
    fail(error);
  }
});
$("#levelForm").onsubmit=event=>{
  if (event.submitter?.value !== "open") return;
  event.preventDefault();
  const name = $("#savedLevels").value;
  levelDialog.close();
  act(async()=>{
    if (!canReplace()) return;
    lock(true);
    try { await openLevel(await readSavedLevel(name),name); }
    finally { lock(false); }
    status("已打开 " + name);
  });
};
$("#browsePackage").onclick=()=>{
  levelDialog.close();
  $("#packageFile").click();
};
$("#packageFile").onchange=event=>act(async()=>{
  const file=event.target.files[0];event.target.value="";
  if (!file) return;
  if (!canReplace()) return;
  lock(true);
  try {
    const saved=await unpack(file);
    saved.project=toChart(saved.project);
    saved.project.character=$("#openRole").value;
    await openLevel(saved);
  }
  finally { lock(false); }
  status("已打开关卡包");
});
async function save() {
  if (!project || busy || artwork.busy || player.active || preparing || worker) return;
  if (!project.title.trim()) { go("song"); $("#title").focus(); throw new Error("请输入关卡名称"); }
  const station = stationData();
  validateBackgrounds(series.cues,project.end);
  const cursor = page==="art" ? artwork.cursor : page==="song" ? +$("#songSeek").value : time;
  const editorView = { time:clamp(cursor,project.start,project.end),height };
  lock(true);
  status("正在保存关卡…");
  try {
    const blob = await fetchAudio(project.song,audioBlob);
    const {filename} = project.song;
    const song = filename ? {...project.song,character:project.character,source:"characters/"+project.character+"/music/"+filename} : project.song;
    const response = await levelRequest(savedName,{
      method:savedName ? "PUT" : "POST",
      body:pack({...project,song,editorView},blob,{station,cues:series.cues,environment:series.environment})
    });
    const saved = await response.json();
    savedName = saved.name;
    project.song = song;
    route = saved.stations;
    rememberLevel(savedName);
    updateLink();
    dirty = false;
    $("#dirty").textContent = "";
    setStation(station,route.find(item=>item.level===savedName));
    status("已保存 "+savedName+(station.enabled ? " · 地图已更新" : " · 未在地图显示"));
    try { localStorage.setItem("notedash-route-change",crypto.randomUUID()); } catch {}
  } finally { lock(false); }
}
saveButton.onclick=()=>act(save);
for (const key of ["title","start","end","bpm","phase","spawn"]) $("#"+key).onchange=event=>act(()=>{
  const value = key==="title" ? event.target.value.trim() : event.target.valueAsNumber;
  try {
    if (key==="start") range(value,project.end);
    else if (key==="end") range(project.start,value);
    else {
      if (key==="title" && !value) throw new Error("请输入关卡名称");
      commit(p=>{p[key==="spawn" ? "startY" : key]=value;});
      if (key==="spawn") { height=value; moveTime(time); }
    }
  } catch(error){refresh();throw error;}
});
$("#height").min=TOP;
$("#height").max=BOTTOM;
$("#height").onchange=event=>{height=clamp(event.target.valueAsNumber||project.startY,TOP,BOTTOM);moveTime(time);};
$("#setStartHeight").onclick=()=>act(()=>{
  commit(p=>{p.startY=height;});
  status("开局高度设为 "+Math.round(height));
});
$("#batchSelect").onclick=()=>{
  if (!project) return;
  batchSelect = !batchSelect;
  activePattern = tool = gesture = undefined;
  closeMenu();
  refreshSelection();
  draw();
};
$("#hand").onclick=()=>act(()=>play(false));
$("#pilot").onclick=()=>act(()=>play(true));
$("#stop").onclick=()=>{
  if(worker){worker.terminate();worker=null;status("已停止搜索");togglePlayback(false);}
  player.stop();
};
$("#seek").oninput=event=>moveTime(event.target.valueAsNumber);
$("#time").onchange=event=>moveTime(event.target.valueAsNumber);
$("#back").onclick=()=>moveTime(time-.01);
$("#forward").onclick=()=>moveTime(time+.01);
$("#zoom").onchange=$("#division").onchange=$("#snap").onchange=draw;
$("#undo").onclick=()=>undo();
$("#redo").onclick=()=>undo(true);
$("#copy").onclick=copy;
$("#paste").onclick=()=>act(paste);
$("#remove").onclick=()=>act(remove);
let auditionEnd;
function listen(from,end) {
  if (audition) { stopAudition(); return; }
  auditionEnd = end;
  audio.currentTime=from;
  audition=true;
  $("#audition").textContent=$("#sample").textContent="暂停";
  audio.play().catch(error=>{if(error.name!=="AbortError"){ stopAudition();fail(error); }});
  auditionFrame=requestAnimationFrame(drawAudition);
}
$("#audition").onclick=()=>listen(time>=project.end ? project.start : time,project.end);
$("#sample").onclick=()=>listen(+$("#songSeek").value,project.song.duration);
$("#sampleRange").onclick=()=>{stopAudition();listen(project.start,project.end);};
function stopAudition() {
  cancelAnimationFrame(auditionFrame);
  audio.pause();
  player.resetMusic();
  audition=false;
  $("#audition").textContent=$("#sample").textContent="试听";
}
function drawAudition() {
  if(!audition)return;
  const done = audio.ended || audio.currentTime>=auditionEnd;
  const t = done ? auditionEnd : audio.currentTime;
  if (page==="song") songCursor(t);
  else moveTime(t);
  if(done) stopAudition();
  else auditionFrame=requestAnimationFrame(drawAudition);
}
window.addEventListener("keydown",event=>{
  if (event.code==="Escape" && (worker || player.active)) { $("#stop").click(); return; }
  if(!project||player.active||preparing||worker||dialog.open||picker.open||levelDialog.open||createDialog.open||busy||artwork.busy)return;
  if ((event.ctrlKey || event.metaKey) && event.code==="KeyS") {
    event.preventDefault();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    act(save);
    return;
  }
  if(page!=="chart" || event.target.matches("input,textarea,select"))return;
  if(event.code==="Escape"){batchSelect=false;activePattern=tool=gesture=undefined;closeMenu();refreshSelection();draw();}
  if(event.code==="Delete"){event.preventDefault();act(remove);}
  if(event.ctrlKey||event.metaKey){
    const command={KeyC:copy,KeyV:paste,KeyZ:()=>undo(event.shiftKey),KeyY:()=>undo(true)}[event.code];
    if(command){event.preventDefault();act(command);}
  }
});
document.addEventListener("pointerdown",event=>{if(!event.target.closest("#menu,canvas"))closeMenu();});
window.addEventListener("beforeunload",event=>{if(dirty){event.preventDefault();event.returnValue="";}});

act(async()=>{
  lock(true);
  try {
    route=await getStations();
    const levels=await (await levelRequest()).json();
    const wanted = params.get("level") || route.find(s=>s.id===(params.get("station") ?? params.get("demo")))?.level || lastSavedLevel();
    const name=levels.find(s=>s.name===wanted)?.name ?? route.find(s=>levels.some(l=>l.name===s.level))?.level ?? levels[0]?.name;
    const tab = params.get("tab");
    if (name) {
      await openLevel(await readSavedLevel(name),name,["song","station","art"].includes(tab)?tab:"chart");
      if (tab==="art" && params.has("preview")) {
        const at=Number(params.get("preview"));
        if(Number.isFinite(at)) {
          $("#artSeek").value=at;
          $("#artSeek").dispatchEvent(new Event("input"));
          $("#overlay").click();
        }
      }
    }
    else { $("#emptyEditor").hidden=false; await chooseSong(false); }
  } finally { lock(false); }
});
