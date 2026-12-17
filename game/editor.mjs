import { WIDTH, HEIGHT, TOP, BOTTOM, PLAYER, SPEED, tools, isRail, hasSlideColor, yOn, objectEnd, id, clamp,
  makeProject, validateProject, pack, unpack, draft, sceneTransitions, takeoverConflicts } from "./project.mjs";
import { seaExitHeight, seaPalette } from "../demo/sea/sea.mjs";
import { BOARD_HALF_LENGTH, compile, isVerticalDash, newRun, maxScore, firstMiss, previewDiamonds } from "./level.mjs";
import { paintGame, paintObject } from "./render.mjs";
import { $, songURL, formatTime, makePlayer, motion } from "./play.mjs";

const canvas = $("#canvas"), ctx = canvas.getContext("2d"), audio = $("#music"), dialog = $("#dialog");
const levelDialog = $("#levelDialog");
const defaultPresets = structuredClone(tools);
const seaPresets = structuredClone(tools);
for (const [type, colors] of Object.entries(seaPalette)) Object.assign(seaPresets[type], colors);
let defaults = defaultPresets;
let project, audioBlob, audioURL, songs = [], time = 0, height, sceneId, tool, selection = new Set();
let past = [], future = [], clipboard = [], gesture, pendingMark, worker, dirty = false, audition = false;
let hover, validationTime, savedName, documentVersion = 0;
let previewArt = false, previewLevel, auditionFrame;
let batchSelect = false;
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
  node.value = value ?? "";
  node.required = spec.type === "number";
  wrap.append(node);
  const read = () => spec.type === "number" ? node.valueAsNumber : node.value;
  if (!spec.optIn) return { wrap, node, read, enabled: () => true };
  const row = document.createElement("div"), toggle = document.createElement("input");
  row.className = "batch-field";
  toggle.type = "checkbox";
  toggle.setAttribute("aria-label", "修改" + spec.title);
  toggle.onchange = () => { node.disabled = !toggle.checked; };
  node.disabled = true;
  row.append(toggle,wrap);
  return { wrap:row, node, read, enabled: () => toggle.checked };
}

function ask(title, specs, data, apply) {
  closeMenu();
  $("#dialogTitle").textContent = title;
  const inputs = specs.map(spec => control(spec, data[spec.key]));
  $("#fields").replaceChildren(...inputs.map(input => input.wrap));
  dialog.returnValue = "";
  $("#form").onsubmit = event => {
    if (event.submitter?.value !== "apply") return;
    event.preventDefault();
    try {
      apply(Object.fromEntries(inputs.filter(input => input.enabled()).map(input => [input.node.name, input.read()])));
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
  validateProject(next);
  let existing;
  for (const { transition, item, start, end } of takeoverConflicts(next)) {
    existing ??= new Map(Array.from(takeoverConflicts(project), conflict =>
      [JSON.stringify([conflict.transition.scene.id, conflict.item.id]), conflict]));
    const old = existing.get(JSON.stringify([transition.scene.id, item.id]));
    if (old && start >= old.start - 1e-9 && end <= old.end + 1e-9) continue;
    throw new Error(`「${transition.previous.name}」的接管区（${formatTime(transition.start)}–${formatTime(transition.end)}）与${tools[item.type].label}重叠。请调整道具位置或过渡时长。`);
  }
  past.push(project);
  if (past.length > 70) past.shift();
  future = [];
  project = next;
  dirty = true;
  validationTime = undefined;
  refresh();
}

function undo(redo = false) {
  gesture = undefined;
  const source = redo ? future : past, destination = redo ? past : future;
  if (!source.length) return;
  destination.push(project);
  project = source.pop();
  dirty = true;
  validationTime = undefined;
  refresh();
}

function load(projectData, blob, name) {
  validateProject(projectData);
  player.stop();
  worker?.terminate();
  worker = null;
  stopAudition();
  if (audioURL) URL.revokeObjectURL(audioURL);
  audioBlob = blob;
  audioURL = blob ? URL.createObjectURL(blob) : null;
  audio.src = audioURL ?? songURL(projectData.song);
  project = projectData;
  defaults = project.palette === "sea" ? seaPresets : defaultPresets;
  savedName = name;
  documentVersion++;
  if (name) rememberLevel(name);
  const view = project.editorView;
  height = Number.isFinite(view?.height) ? clamp(view.height, TOP, BOTTOM) : project.startY;
  time = Number.isFinite(view?.time) ? clamp(view.time, project.start, project.end) : project.start;
  sceneId = view?.sceneId ?? project.scenes[0].id;
  selection.clear();
  past = [];
  future = [];
  tool = gesture = pendingMark = validationTime = undefined;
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

function refresh() {
  if (!project) return;
  const { song } = project;
  $("#title").value = project.title;
  for (const k of ["start","end","bpm","phase"]) $("#"+k).value = project[k];
  if (!songs.some(item => item.source === song.source)) {
    if (!$("#songs option[value=local]")) $("#songs").add(new Option(song.title,"local"));
    $("#songs option[value=local]").textContent = song.title;
    $("#songs").value = "local";
  } else $("#songs").value = song.source;
  $("#seek").min = $("#time").min = project.start;
  $("#seek").max = $("#time").max = project.end;
  $("#undo").disabled = !past.length;
  $("#redo").disabled = !future.length;
  $("#setStartHeight").title = "当前开局高度 " + Math.round(project.startY) + "。点击采用当前试飞高度";
  sceneId = project.scenes.find(scene => scene.id === sceneId)?.id ?? project.scenes[0].id;
  const transitions = new Map(sceneTransitions(project).map(transition => [transition.previous.id, transition]));
  $("#scenes").replaceChildren(...project.scenes.map((scene, index) => {
    const next = project.scenes[index + 1];
    const transition = transitions.get(scene.id);
    const end = next?.at ?? Math.max(scene.at, project.end);
    const button = itemButton(scene.name, `${formatTime(scene.at)}–${formatTime(end)}`, () => {
      sceneId = scene.id;
      moveTime(scene.at);
      refresh();
    }, scene.id === sceneId);
    if (!transition) return button;
    const detail = document.createElement("small");
    detail.className = "scene-transition";
    detail.dataset.takeover = transition.mode === "takeover";
    detail.textContent = `${transitionLabel(transition)} ${formatTime(transition.start)}–${formatTime(transition.end)}`;
    button.append(detail);
    return button;
  }));
  const sceneIndex = project.scenes.findIndex(scene => scene.id === sceneId);
  const scene = project.scenes[sceneIndex], next = project.scenes[sceneIndex + 1];
  const outgoing = transitions.get(scene.id);
  $("#sceneFields").replaceChildren(
    itemButton("编辑场景", "", () => editScene(scene)),
    ...(next ? [itemButton("编辑尾部转场", outgoing ? outgoing.duration + " 秒" : "", () => editTransition(scene, next))] : []),
    ...(scene.at ? [itemButton("删除场景", "", () => act(() => commit(p => { p.scenes = p.scenes.filter(s => s.id !== scene.id); })))] : []),
  );
  $("#events").replaceChildren(...project.events.toSorted((a,b) => a.at-b.at).map(eventRow));
  refreshSelection();
  moveTime(time);
}

function palette() {
  $("#palette").replaceChildren(...Object.entries(defaults).map(([type, preset]) => {
    const row = document.createElement("div");
    row.className = "tool-row";
    const button = itemButton(preset.label, "", () => {
      batchSelect = false;
      tool = tool === type ? undefined : type;
      pendingMark = undefined;
      selection.clear();
      refreshSelection();
      draw();
    }, tool === type);
    button.className = "tool";
    button.dataset.tool = type;
    const icon = document.createElement("span");
    icon.textContent = preset.icon;
    icon.style.color = preset.color;
    button.prepend(icon);
    const settings = itemButton("⚙", "", () => ask(preset.label + "的下次放置", settingsFor(type), preset, values => {
      Object.assign(preset, values);
      refreshSelection();
    }));
    settings.title = preset.label + "设置";
    settings.setAttribute("aria-label", settings.title);
    row.append(button, settings);
    return row;
  }));
}

function settingsFor(type) {
  const fields = [field("color","颜色","color"),number("score","得分",0,100000,1)];
  if (type === "strong" || type === "weak") fields.push(number("opacity","不透明度（%）",0,100,"any"));
  if (["strong","weak","rail","rhythm"].includes(type)) fields.push(number("shake","震动强度",0,40,1));
  if (hasSlideColor(type)) fields.push(field("slideColor","滑过颜色","color"),number("frequency","持续震动（Hz）",0,40,.1));
  if (isRail(type)) fields.push(choice("shape","线条形状",railShapes),
    choice("borderMode","边框",[["none","无边框"],["solid","有边框"]]),
    number("borderWidth","边框粗细（像素）",.5,12,.5),field("borderColor","边框颜色","color"));
  if (type === "rhythm") fields.push(number("checkShake","打卡震动强度",0,40,1));
  if (type === "vocal") fields.push(field("lyrics","歌词","textarea"),number("lyricSize","字号",12,64,1),
    choice("lyricStyle","文字样式",["常规","粗体","斜体"]));
  if (type === "board") fields.push(choice("direction","穿板方向",[["right","向右（竖板）"],["up","向上（横板）"],["down","向下（横板）"]]));
  return fields;
}

function editScene(scene, insert = false) {
  const index = project.scenes.indexOf(scene);
  const next = project.scenes[index+1];
  const proposed = insert ? { at: time > scene.at && time < (next?.at ?? project.end) ? time :
    (scene.at+(next?.at ?? project.end))/2, name: "场景 " + (project.scenes.length+1), brief: "", theme: "black" } : { ...scene };
  const specs = [field("name","场景名称"),
    field("brief","美术与特效需求","textarea")];
  if (!insert && index === 0 && scene.art === "squall-coast") {
    Object.assign(proposed,{ opening:scene.opening ?? 0,bird:scene.bird ?? "default" });
    specs.push(number("opening","音乐前登场动画（秒）",0,8,.1),
      choice("bird","主角外观",[["default","原版"],["arctic-tern","汐 · 北极燕鸥"]]));
  }
  if (insert || scene.at) {
    proposed.at = Number(proposed.at.toFixed(4));
    specs.unshift(number("at","场景开始（秒）",(project.scenes[index-(insert?0:1)]?.at ?? 0)+.001,(next?.at ?? project.song.duration)-.001,"any"));
  }
  ask(insert ? "插入场景" : "编辑场景",specs,proposed, values => {
    const newId = insert ? id() : scene.id;
    commit(p => {
    if (insert) p.scenes.splice(index+1,0,{ ...values,id:newId,theme:"black",transition:{duration:0,mode:"background",brief:""} });
      else Object.assign(p.scenes[index],values);
      for (let i=1;i<p.scenes.length;i++) p.scenes[i].transition.duration = Math.min(
        p.scenes[i].transition.duration, p.scenes[i].at-p.scenes[i-1].at);
    });
    sceneId = newId;
    refresh();
  });
}

function transitionLabel(transition) {
  return transition.mode === "takeover" ? "接管过渡" : "背景过渡";
}

function editTransition(scene, next) {
  const index = project.scenes.indexOf(next);
  ask(`「${scene.name}」尾部 → 「${next.name}」`, [
    number("duration","从当前场景尾部扣除（秒）",0,next.at-scene.at,"any"),
    choice("mode","过渡方式",[["background","背景过渡 · 保持操控"],["takeover","动画接管 · 暂停操控"]]),
    field("brief","转场效果需求","textarea"),
  ],next.transition, values => commit(p => { p.scenes[index].transition = values; }));
}

function editEvent(event) {
  ask(event ? "编辑特殊事件" : "新建特殊事件", [
    choice("type","事件类型",[["narration","旁白"],["dialogue","角色对话"],["title","居中片名"]]),
    number("at","触发时间（秒）",0,project.song.duration,"any"),number("duration","停留时长（秒）",.1,60,"any"),
    field("text","文字","textarea"),
  ],event ? { ...event,type:event.presentation ?? event.type } : { type:"narration",at:time,duration:3,text:"" }, values => commit(p => {
    const entry = event ? p.events.find(item => item.id === event.id) : { id:id() };
    Object.assign(entry,values);
    if (values.type === "title") {
      entry.type = "narration";
      entry.presentation = "title";
    } else delete entry.presentation;
    if (!event) p.events.push(entry);
  }));
}

function eventRow(event) {
  const row = document.createElement("div");
  row.className = "tool-row";
  const label = event.presentation === "title" ? "居中片名" : event.type === "dialogue" ? "角色对话" : "旁白";
  const edit = itemButton(event.text.slice(0,20) || label,label + " " + formatTime(event.at),() => {
    moveTime(event.at);
    editEvent(event);
  });
  const remove = itemButton("×","",() => act(() => commit(p => {
    p.events = p.events.filter(candidate => candidate.id !== event.id);
  })));
  remove.title = "删除事件";
  remove.setAttribute("aria-label",remove.title);
  row.append(edit,remove);
  return row;
}

function editObject(item) {
  ask(tools[item.type].label, [number("at","时间（秒）",0,project.song.duration,"any"),number("y","高度",TOP,BOTTOM,"any"),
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

function applyObjectSettings(object, values) {
  if (values.shape === "直线") object.nodes = [object.nodes[0],object.nodes.at(-1)];
  Object.assign(object,values);
}

function editSelected(items) {
  const ids = new Set(items.map(item => item.id));
  const types = new Set(items.map(item => item.type));
  const fieldsByType = [...types].map(settingsFor);
  const fields = fieldsByType[0].filter(spec =>
    fieldsByType.every(fields => fields.some(other => other.key === spec.key)));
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
  $("#batchSelect").setAttribute("aria-pressed",String(batchSelect));
  $("#count").textContent = items.length ? String(items.length) : "";
  $("#remove").disabled = $("#copy").disabled = !items.length;
  $("#paste").disabled = !clipboard.length;
  const item = items.length===1 ? items[0] : null;
  $("#inspector").replaceChildren(...(item ? [itemButton(tools[item.type].label+"设置",formatTime(item.at),() => editObject(item)),
    ...((item.marks ?? []).map(mark => itemButton("↑ 打卡点",formatTime(item.at+mark.offset),() => editMark(item,mark))))] : []));
  if (items.length > 1) $("#inspector").append(itemButton("批量编辑","",() => editSelected(items)));
  if (isRail(tool) && !batchSelect) {
    const shape = control(choice("nextShape","新线画法",railShapes),defaults[tool].shape);
    shape.node.onchange = () => {
      defaults[tool].shape = shape.read();
      refreshSelection();
    };
    $("#inspector").prepend(shape.wrap);
  }
  if (batchSelect && items.length < 2) {
    const hint = document.createElement("small");
    hint.textContent = "点击逐个增减，拖动框选道具。按住 Shift 可追加框选。";
    $("#inspector").append(hint);
  } else if (!batchSelect && (item?.shape === "节点曲线" || (isRail(tool) && defaults[tool].shape === "节点曲线"))) {
    const hint = document.createElement("small");
    hint.textContent = (isRail(tool) ? "向右拖出起终点，按住 Ctrl 从节点接新线。" : "")
      + "拖空心点加弯，拖实心点调整，右键增删节点。按住 Alt 可微调。";
    $("#inspector").append(hint);
  }
  palette();
}

function remove() {
  if (!selection.size) return;
  commit(p => { p.objects = p.objects.filter(item => !selection.has(item.id)); });
  selection.clear();
  refreshSelection();
  draw();
}

function copy() {
  clipboard = structuredClone(selected());
  refreshSelection();
  if (clipboard.length) status("已复制 "+clipboard.length+" 个道具");
}

function paste() {
  if (!clipboard.length) return;
  const first = Math.min(...clipboard.map(o => o.at)), offset = time-first;
  const items = clipboard.map(item => ({ ...structuredClone(item), id:id(), at:item.at+offset,
    ...(item.nodes ? { nodes:item.nodes.map(node => ({ ...node,t:node.t+offset })),
      marks:item.marks.map(mark => ({ ...mark,id:id() })) } : {}) }));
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
  time = clamp(value,project.start,project.end);
  $("#seek").value = $("#time").value = time.toFixed(3);
  $("#position").textContent = formatTime(time);
  $("#height").value = Math.round(height);
  if (audition && Math.abs(audio.currentTime-time)>.14) audio.currentTime = time;
  draw();
}

const scale = () => WIDTH / Number($("#zoom").value);
const xAt = t => PLAYER+(t-time)*scale();
const grid = () => 60/project.bpm/Number($("#division").value);
function point(event, snap = true) {
  const rect = canvas.getBoundingClientRect();
  const x = (event.clientX-rect.left)*WIDTH/rect.width, y = (event.clientY-rect.top)*HEIGHT/rect.height;
  const t = time+(x-PLAYER)/scale();
  const cell = grid();
  const snapped = snap && $("#snap").checked && !event.altKey ? project.phase+Math.round((t-project.phase)/cell)*cell : t;
  return { x,y:clamp(y,TOP,BOTTOM),t:clamp(snapped,0,project.song.duration) };
}

function hit(location) {
  return project.objects.findLast(item => isRail(item.type)
    ? location.t >= item.at-12/scale() && location.t <= objectEnd(item)+12/scale() && Math.abs(location.y-yOn(item,location.t))<=24
    : item.type === "board" && isVerticalDash(item)
      ? Math.abs(location.x-xAt(item.at)) <= BOARD_HALF_LENGTH / SPEED * scale() + 8 &&
        Math.abs(location.y-item.y) <= 15
      : Math.abs(location.x-xAt(item.at))<=23 && Math.abs(location.y-item.y)<=(item.type==="board"?65:25));
}

// Solid handles are anchors. Hollow handles insert a new anchor on drag.
function railHandles(item) {
  const handles = [];
  for (const [index, node] of item.nodes.entries()) {
    const x = xAt(node.t);
    handles.push({ index, x, y:node.y, t:node.t });
    const next = item.nodes[index + 1];
    if (!next || item.nodes.length >= 90 || next.t - node.t < .016) continue;
    if (Math.hypot(xAt(next.t)-x, next.y-node.y) < 36) continue;
    const t = (node.t + next.t) / 2;
    handles.push({ index:index+1, x:xAt(t), y:yOn(item,t), t, insert:true });
  }
  return handles;
}

function handleAt(item, point) {
  let nearest, distance = 13;
  for (const handle of railHandles(item)) {
    const d = Math.hypot(handle.x-point.x, handle.y-point.y);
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
    ctx.beginPath();
    ctx.arc(handle.x, handle.y, handle.insert ? 5 : 7, 0, 2*Math.PI);
    ctx.fillStyle = handle.insert ? "#16353d" : "#ffda9f";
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
  if (Math.hypot(current.x-origin.x,current.y-origin.y) < 3) return item;
  const index = handle.index;
  const nodes = item.nodes.slice();
  if (handle.insert) nodes.splice(index,0,{ t:handle.t,y:handle.y });
  const previous = nodes[index-1], next = nodes[index+1];
  let low = previous ? Math.min(handle.t,previous.t + .008) : 0;
  let high = next ? Math.max(handle.t,next.t - .008) : project.song.duration;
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

function draw() {
  if (!project || player.active) return;
  if (previewLevel?.project !== project) previewLevel = compile(project);
  const level = previewArt ? previewLevel : { ...previewLevel, targets: [] };
  const takeover = previewLevel.transitions.find(tr => tr.mode === "takeover" && time >= tr.start && time < tr.end);
  let y = height;
  if (takeover && previewArt) {
    y = takeover.seaExit ? seaExitHeight(takeover.seaExit,time,height)
      : (TOP+BOTTOM)/2+(height-(TOP+BOTTOM)/2)*Math.exp(-2.9*(time-takeover.start));
  }
  const run = newRun(level,project.start,y);
  if (previewArt) previewDiamonds(run,time);
  paintGame(ctx,run,time,previewArt && motion,undefined,previewArt);
  if (previewArt) return;
  const from=time-PLAYER/scale(), until=from+WIDTH/scale(), cell=grid();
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
  for (const transition of sceneTransitions(project)) {
    const left = Math.max(0, xAt(transition.start)), right = Math.min(WIDTH, xAt(transition.end));
    if (right <= left) continue;
    const takeover = transition.mode === "takeover";
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, 31, right - left, HEIGHT - 60);
    ctx.clip();
    ctx.fillStyle = takeover ? "#ab545148" : "#f2be9733";
    ctx.fillRect(left, 31, right - left, HEIGHT - 60);
    if (takeover) {
      ctx.strokeStyle = "#ffa18c35";
      ctx.beginPath();
      for (let x = left - HEIGHT; x < right; x += 26) {
        ctx.moveTo(x, HEIGHT - 29);
        ctx.lineTo(x + HEIGHT, 31);
      }
      ctx.stroke();
    }
    ctx.fillStyle = takeover ? "#ffb6a4" : "#ffd7b3";
    ctx.fillRect(xAt(transition.start), 31, 1, HEIGHT - 60);
    ctx.fillText(takeover ? "接管过渡 · 禁止放置赛道" : "背景过渡", left + 6, 70);
    ctx.restore();
  }
  for (const scene of project.scenes) {
    const x=xAt(scene.at);
    if (x<0 || x>WIDTH) continue;
    ctx.fillStyle="#ffd7b3";
    ctx.fillRect(x,33,2,HEIGHT-62);
    ctx.fillText(scene.name,x+6,48);
  }
  for (const original of project.objects) {
    const item = gesture?.adjusted?.id === original.id ? gesture.adjusted : original;
    if (item.at>until+.4 || objectEnd(item)<from) continue;
    paintObject(ctx,item,xAt,selection.has(item.id),false,from,until);
  }
  if (gesture?.moved) {
    ctx.globalAlpha=.6;
    for (const item of gesture.moved) paintObject(ctx,item,xAt,true,false,from,until);
    ctx.globalAlpha=1;
  }
  for (const event of project.events) {
    const start=xAt(event.at), end=xAt(event.at+event.duration);
    if (end<=0 || start>=WIDTH) continue;
    const x=Math.max(0,start), w=Math.min(WIDTH,end)-x;
    const title=event.presentation==="title", dialogue=event.type==="dialogue";
    const y=HEIGHT-(title ? 71 : dialogue ? 27 : 49);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x,y,w,19);
    ctx.clip();
    ctx.fillStyle=title ? "#3b415aed" : dialogue ? "#423545ed" : "#16434bed";
    ctx.fillRect(x,y,w,19);
    ctx.fillStyle=title ? "#f4f2e9" : dialogue ? "#ffd7b3" : "#bcebd5";
    ctx.fillRect(x,y,2,19);
    ctx.fillText((title ? "片名 " : dialogue ? "对话 " : "旁白 ") + event.text,x+6,y+14);
    ctx.restore();
  }
  if (gesture?.nodes?.length>1) {
    const nodes = gesture.nodes;
    paintObject(ctx,{...defaults[tool],type:tool,at:nodes[0].t,y:nodes[0].y,nodes},xAt,true);
  }
  if (gesture?.box) {
    const { origin, current } = gesture;
    ctx.strokeStyle="#f4d29c";
    ctx.strokeRect(origin.x,origin.y,current.x-origin.x,current.y-origin.y);
  }
  if (pendingMark && hover) {
    const t=clamp(hover.t,pendingMark.at,objectEnd(pendingMark));
    ctx.fillStyle="#fff1c7";
    ctx.fillText("↑",xAt(t)-4,yOn(pendingMark,t)-5);
  }
  if (validationTime!==undefined) {
    ctx.fillStyle="#ffa991";
    ctx.fillRect(xAt(validationTime),40,3,HEIGHT-80);
  }
  ctx.fillStyle="#fff5d1";
  ctx.fillRect(PLAYER,32,2,HEIGHT-66);
  ctx.fillRect(PLAYER-7,height-1,16,3);
  if (!batchSelect && !pendingMark && selection.size === 1) {
    const item = gesture?.adjusted ?? gesture?.moved?.[0] ?? selected()[0];
    if (item?.shape === "节点曲线") drawHandles(item);
  }
}

function addObject(nodes) {
  const start=nodes[0];
  const item={...defaults[tool],type:tool,id:id(),at:start.t,y:start.y};
  delete item.label;
  delete item.icon;
  if (isRail(tool)) {
    item.nodes=nodes.map(({t,y}) => ({t,y}));
    item.marks=[];
  }
  commit(p => { p.objects.push(item); });
  selection=new Set([item.id]);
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
  if (!project || previewArt || player.active || worker || event.button!==0) return;
  closeMenu();
  const location=point(event);
  if (pendingMark) {
    const item=pendingMark;
    pendingMark=undefined;
    const offset=clamp(location.t-item.at,.008,objectEnd(item)-item.at-.008);
    act(()=>commit(p=>p.objects.find(o=>o.id===item.id).marks.push({id:id(),offset,score:100})));
    return;
  }
  if (!batchSelect && !event.shiftKey && selection.size === 1) {
    const item = selected()[0];
    const origin = point(event,false);
    const handle = item?.shape === "节点曲线" && handleAt(item,origin);
    if (handle && isRail(tool) && (event.ctrlKey || event.metaKey)) {
      gesture = { nodes:[{ t:handle.t, y:handle.y }] };
      canvas.setPointerCapture(event.pointerId);
      return;
    }
    if (handle && !event.ctrlKey && !event.metaKey) {
      gesture = { item, handle, origin };
      canvas.setPointerCapture(event.pointerId);
      return;
    }
  }
  if (tool && !batchSelect && !event.shiftKey) {
    if (!isRail(tool)) { act(()=>addObject([location])); return; }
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
  if (!project || previewArt || player.active) return;
  hover=point(event);
  if (gesture?.handle) gesture.adjusted=adjustNode(gesture,event);
  else if (gesture?.box) gesture.current=point(event,false);
  else if (gesture?.drag) {
    const current=point(event,false), {origin,item,items}=gesture;
    if (!gesture.moved && Math.hypot(current.x-origin.x,current.y-origin.y)<5) return;
    let dt=current.t-origin.t;
    if ($("#snap").checked && !event.altKey) {
      const cell=grid();
      dt=project.phase+Math.round((item.at+dt-project.phase)/cell)*cell-item.at;
    }
    const samples=items.flatMap(o=>o.nodes ?? [{t:o.at,y:o.y}]);
    dt=clamp(dt,-Math.min(...samples.map(node=>node.t)),project.song.duration-Math.max(...samples.map(node=>node.t)));
    const dy=clamp(current.y-origin.y,TOP-Math.min(...samples.map(node=>node.y)),BOTTOM-Math.max(...samples.map(node=>node.y)));
    gesture.moved=translated(items,dt,dy);
  }
  else if (gesture) {
    const first=gesture.nodes[0], last=gesture.nodes.at(-1);
    if (defaults[tool].shape!=="曲线") gesture.nodes=hover.t>first.t ? [first,hover] : [first];
    else if (hover.t>last.t+.025 && gesture.nodes.length<89) gesture.nodes.push(hover);
  }
  if (gesture || pendingMark) draw();
};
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
    if (work.clickItem && Math.hypot(b.x-a.x,b.y-a.y)<5) {
      const { id } = work.clickItem;
      if (selection.has(id)) selection.delete(id);
      else selection.add(id);
      refreshSelection();
      draw();
      return;
    }
    const matched=project.objects.filter(item=>{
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
    if (defaults[tool].shape!=="曲线") work.nodes=[work.nodes[0],last];
    else if (last.t>work.nodes.at(-1).t+.005) work.nodes.push(last);
    if (work.nodes.at(-1).t-work.nodes[0].t>=.079999) act(()=>addObject(work.nodes));
    else status("线条需要从左向右绘制，长度至少 0.08 秒。可关闭吸附细调。");
  }
  draw();
};
canvas.onpointercancel=()=>{gesture=undefined;draw();};
canvas.oncontextmenu=event=>{
  event.preventDefault();
  if (!project || previewArt || player.active || worker) return;
  const location=point(event,false);
  const selectedItem=selection.size===1 && selected()[0];
  const onHandle=selectedItem?.shape==="节点曲线" && handleAt(selectedItem,location);
  const item=onHandle ? selectedItem : hit(location);
  if (!item) {
    menu(event,[["新建特殊事件",()=>editEvent()]]);
    return;
  }
  selection=new Set([item.id]);
  refreshSelection();
  const mark=item.marks?.find(m=>Math.abs(xAt(item.at+m.offset)-location.x)<13);
  const actions=[["编辑道具",()=>editObject(item)],["复制",copy],["删除",remove]];
  if (item.shape==="节点曲线") {
    const handle=onHandle || handleAt(item,location);
    if (handle && !handle.insert) {
      if (handle.index>0 && handle.index<item.nodes.length-1) {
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
  } else if (isRail(item.type)) {
    actions.unshift(["转为节点曲线",()=>commit(p=>{
      p.objects.find(o=>o.id===item.id).shape="节点曲线";
    })]);
  }
  if (item.type==="rhythm") actions.unshift(mark ? ["删除打卡点",()=>commit(p=>{
    const rail=p.objects.find(o=>o.id===item.id);
    rail.marks=rail.marks.filter(m=>m.id!==mark.id);
  })] : ["新建打卡点",()=>{pendingMark=item;hover=location;draw();}]);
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
  frame(t,score,max){$("#position").textContent=formatTime(t)+" · "+score+"/"+max;$("#seek").value=t;},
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
  for (const node of document.querySelectorAll(".panel, .bar, .timeline")) node.inert=active||!!worker;
  $("#hand").disabled=$("#pilot").disabled=$("#undo").disabled=$("#redo").disabled=active||!!worker;
  $("#previewArt").disabled=active||!!worker;
  if (!active && !worker) {$("#undo").disabled=!past.length;$("#redo").disabled=!future.length;}
}

function play(auto) {
  if (time>=project.end) throw new Error("请把游标移到关卡终点之前");
  stopAudition();
  if (!auto) return player.play(project,time,height);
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
    act(()=>player.play(project,time,height,data));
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

function lastSavedLevel() {
  try { return localStorage.getItem(lastLevelKey); } catch { return null; }
}

const canReplace=()=>!dirty || confirm("当前改动尚未保存。打开新关卡？");
$("#new").onclick=()=>{if(canReplace()) load(makeProject(songs[0]));};
$("#open").onclick=()=>act(async()=>{
  const select = $("#savedLevels"), open = $("#openSaved");
  select.replaceChildren(new Option("正在读取…", ""));
  open.disabled = true;
  levelDialog.showModal();
  try {
    const levels = await (await levelRequest()).json();
    select.replaceChildren(...(levels.length ? levels.map(({ name }) => new Option(name, name))
      : [new Option("还没有已保存的关卡", "")]));
    if (levels.some(({ name }) => name === savedName)) select.value = savedName;
    open.disabled = !levels.length;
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
    const saved = await readSavedLevel(name);
    if (!canReplace()) return;
    load(saved.project, saved.audio, name);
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
  const saved=await unpack(file);
  if (!canReplace()) return;
  load(saved.project,saved.audio);
  status("已打开关卡包");
});
$("#audioImport").onclick=()=>{if(canReplace()) $("#audioFile").click();};
$("#audioFile").onchange=event=>act(async()=>{
  const file=event.target.files[0];event.target.value="";
  if (!file) return;
  const url=URL.createObjectURL(file);
  const probe=new Audio();
  try {
    const duration=await new Promise((resolve,reject)=>{
      probe.onloadedmetadata=()=>resolve(probe.duration);
      probe.onerror=()=>reject(new Error("浏览器无法读取这份音频"));
      probe.src=url;
    });
    load(makeProject({title:file.name.replace(/\.[^.]+$/,""),duration,mime:file.type}),file);
  } finally {probe.removeAttribute("src");probe.load();URL.revokeObjectURL(url);}
});
$("#songs").onchange=event=>{
  const song=songs.find(item=>item.source===event.target.value);
  if (song && canReplace()) load(makeProject(song));
  else refresh();
};
const saveButton = $("#save");
async function save() {
  if (!project || saveButton.disabled) return;
  const current = project, version = documentVersion, name = savedName;
  const editorView = { time, height, sceneId };
  saveButton.disabled = true;
  status("正在保存关卡…");
  try {
    const blob = await fetchAudio(current.song, audioBlob);
    const response = await levelRequest(name, {
      method: name ? "PUT" : "POST",
      body: pack({ ...current, editorView }, blob),
    });
    const saved = await response.json();
    if (version !== documentVersion) return;
    savedName = saved.name;
    rememberLevel(savedName);
    if (project === current) dirty = false;
    status("已保存到 " + saved.folder + "/" + savedName);
  } finally {
    saveButton.disabled = false;
  }
}
saveButton.onclick=()=>act(save);
for (const k of ["title","start","end","bpm","phase"]) $("#"+k).onchange=event=>act(()=>{
  try {commit(p=>{p[k]=k==="title"?event.target.value:event.target.valueAsNumber;});}
  catch(error){refresh();throw error;}
});
$("#height").min=TOP;
$("#height").max=BOTTOM;
$("#height").onchange=event=>{height=clamp(event.target.valueAsNumber||project.startY,TOP,BOTTOM);moveTime(time);};
$("#setStartHeight").onclick=()=>act(()=>{
  commit(p=>{p.startY=height;});
  status("开局高度设为 "+Math.round(height));
});
$("#previewArt").onclick=()=>{
  if (!project) return;
  previewArt = !previewArt;
  gesture = pendingMark = undefined;
  closeMenu();
  $("#previewArt").setAttribute("aria-pressed",String(previewArt));
  $("#previewArt").textContent = previewArt ? "返回编辑" : "画面预览";
  $("#batchSelect").disabled = previewArt;
  canvas.style.cursor = previewArt ? "default" : "";
  draw();
};
$("#batchSelect").onclick=()=>{
  if (!project || previewArt) return;
  batchSelect = !batchSelect;
  tool = gesture = pendingMark = undefined;
  closeMenu();
  refreshSelection();
  draw();
};
$("#addScene").onclick=()=>editScene(project.scenes.find(s=>s.id===sceneId),true);
$("#addEvent").onclick=()=>editEvent();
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
$("#audition").onclick=()=>act(async()=>{
  if(audition){stopAudition();return;}
  const version = documentVersion;
  audio.currentTime=time;
  if (previewLevel?.finale) player.fadeMusic(previewLevel,time);
  await audio.play();
  if (version !== documentVersion || player.active) return;
  audition=true;
  $("#audition").textContent="停止试听";
  auditionFrame=requestAnimationFrame(drawAudition);
});
function stopAudition() {
  cancelAnimationFrame(auditionFrame);
  audio.pause();
  player.resetMusic();
  audition=false;
  $("#audition").textContent="试听";
}
function drawAudition() {
  if(!audition)return;
  moveTime(audio.currentTime);
  if (previewLevel?.finale) player.fadeMusic(previewLevel,audio.currentTime);
  if(audio.ended || audio.currentTime>=project.end) stopAudition();
  else auditionFrame=requestAnimationFrame(drawAudition);
}
window.addEventListener("keydown",event=>{
  if(!project||player.active||worker||dialog.open||levelDialog.open)return;
  if ((event.ctrlKey || event.metaKey) && event.code==="KeyS") {
    event.preventDefault();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    act(save);
    return;
  }
  if(previewArt || event.target.matches("input,textarea,select"))return;
  if(event.code==="Escape"){batchSelect=false;tool=gesture=pendingMark=undefined;closeMenu();refreshSelection();draw();}
  if(event.code==="Delete"){event.preventDefault();act(remove);}
  if(event.ctrlKey||event.metaKey){
    const command={KeyC:copy,KeyV:paste,KeyZ:()=>undo(event.shiftKey),KeyY:()=>undo(true)}[event.code];
    if(command){event.preventDefault();act(command);}
  }
});
document.addEventListener("pointerdown",event=>{if(!event.target.closest("#menu,canvas"))closeMenu();});
window.addEventListener("beforeunload",event=>{if(dirty){event.preventDefault();event.returnValue="";}});

act(async()=>{
  const response=await fetch("./songs.json");
  if(!response.ok)throw new Error("无法读取曲库");
  songs=await response.json();
  $("#songs").replaceChildren(...songs.map(song=>new Option(song.title,song.source)));
  const name = lastSavedLevel();
  const previous = name ? await readSavedLevel(name).catch(() => null) : null;
  if (project) return;
  if (previous) {
    load(previous.project, previous.audio, name);
    status("已恢复 " + name);
    return;
  }
  const saved=await draft().catch(()=>null);
  if (project) return;
  if (saved) {
    load(saved.project,saved.audio);
    if (Number.isFinite(saved.height)) height=clamp(saved.height,TOP,BOTTOM);
    sceneId=saved.sceneId ?? sceneId;
    time=saved.time ?? time;
    refresh();
    status("已恢复浏览器草稿，点「保存」即可写入 levels 文件夹");
  } else if (songs[0]) load(makeProject(songs[0]));
  else throw new Error("曲库为空，可通过「选择本地音频」开始");
});
