import { backgroundTypes, maxBackgroundSize, validateBackgrounds } from "./world/stations.mjs";
import { paintGame, paintStaticStage, artFrame } from "./render.mjs";
import {animations,maxScenes,layerMatches} from "./atmosphere.mjs";
import {createCurves} from "./curves.mjs";
import { compile, newRun, previewBeats } from "./level.mjs";
import { tick } from "./project.mjs";
import { $, makePlayer, motion } from "./play.mjs";

export function createArtwork({status,changed}) {
  const canvas = $("#backgroundPreview"), ctx = canvas.getContext("2d"), audio = new Audio();
  const seek = $("#artSeek"), strip = $("#strip"), file = $("#file");
  const pad = n => String(n).padStart(2,"0");
  const stamp = t => pad(Math.floor(t/60)) + ":" + pad(Math.floor(t%60));
  const end = () => level.project.end;
  let level, cues, background, index = 0, cursor = 0, mode = "raw", busy = false;
  const curves=createCurves({redraw:draw,pause,changed,status});
  const previewOptions=()=>({...background,hideWeather:!$("#showFx").checked});
  let previewFrame, until, replacing, queue = [];
  function lock(value) {
    busy = value;
    for (const el of [$(".bar"),$("#tabs"),$(".desk"),$("#artTabs"),$("#automation"),strip,$("#modes")]) el.inert = value;
    $("#listen").disabled = seek.disabled = value;
    $("#fly").disabled = value && !player.active;
  }

  function position(time) {
    cursor = Math.max(level.project.start, Math.min(end(),time));
    seek.value = cursor;
    curves.draw(cursor);
    $("#clock").textContent = stamp(cursor) + "." + Math.floor(cursor*10)%10;
    const active = mode==="animated" ? index : cues.findLastIndex(c => c.time <= cursor);
    for (const [i,node] of Array.from(strip.children).entries()) {
      node.classList.toggle("current", i === active);
    }
  }
  function draw(time = cursor) {
    position(time);
    $("#empty").hidden = !!cues.length || mode==="overlay";
    if (mode==="raw") paintStaticStage(ctx,{cues:cues.map(c=>({...c,duration:0}))},cursor,true);
    else if (mode==="animated") {
      const cue=cues[index];
      const frame=motion ? artFrame(background,cursor,{level}) : null;
      paintStaticStage(ctx,{cues:cue ? [{...cue,time:Math.min(cue.time,cursor),duration:0}] : []},cursor,true,frame);
    }
    else {
      const run = newRun(level);
      run.frame = tick(cursor);
      previewBeats(run,cursor);
      paintGame(ctx,run,cursor,motion,undefined,true,false,previewOptions());
    }
  }

  function setMode(value) {
    mode=value;
    for(const key of ["raw","animated","overlay"]) $("#"+key).ariaPressed=String(key===mode);
    if (mode!=="overlay") panels(false);
    if (mode==="animated" && cues[index] && (cursor<cues[index].time || cursor>=(cues[index+1]?.time ?? end()))) {
      pause();
      cursor=cues[index].time;
    }
    draw();
  }
  function panels(fx) {
    $("#weatherTab").ariaPressed=String(fx);
    $("#backgroundTab").ariaPressed=String(!fx);
    $("#automation").hidden=$("#weatherPanel").hidden=!fx;
    strip.hidden=$("#artPanel").hidden=fx;
  }
  $("#weatherTab").onclick=()=>{panels(true);setMode("overlay");};
  $("#backgroundTab").onclick=()=>{panels(false);draw();};
  $("#showFx").onchange=()=>draw();
  for (const key of ["raw","animated","overlay"]) $("#"+key).onclick=()=>setMode(key);
  function pause() {
    queue = [];
    cancelAnimationFrame(previewFrame);
    audio.pause();
    $("#listen").textContent = "▶";
  }
  function preview() {
    if (audio.ended || audio.currentTime >= until) {
      if (queue.length) {
        const [next,...rest] = queue;
        listen(next.from,next.to,rest);
        return;
      }
      pause();
      draw(until);
      return;
    }
    draw(audio.currentTime);
    previewFrame = requestAnimationFrame(preview);
  }
  async function listen(from, to = end(), rest = []) {
    pause();
    queue = rest;
    until = Math.min(end(),to);
    audio.currentTime = from;
    draw(from);
    $("#listen").textContent = "Ⅱ";
    try { await audio.play(); if (!audio.paused && !player.active) preview(); }
    catch (error) { if (error.name !== "AbortError") { pause(); status(error.message); } }
  }
  $("#listen").onclick = () => {
    if (!audio.paused) return pause();
    if (mode==="raw" && cues.some(c=>c.animation && c.animation!=="still")) setMode("overlay");
    const solo=mode==="animated" && cues[index];
    const from=solo ? Math.max(level.project.start,solo.time) : level.project.start;
    const to=solo ? cues[index+1]?.time ?? end() : end();
    listen(cursor>=to || cursor<from ? from : cursor,to);
  };
  seek.oninput = () => {
    const t = Number(seek.value);
    const current=Math.max(0,cues.findLastIndex(c=>c.time<=t));
    if (cues.length && index!==current) edit(current);
    if (!audio.paused) { audio.currentTime = t; until = mode==="animated" ? cues[index+1]?.time ?? end() : end(); queue = []; }
    draw(t);
  };
  $("#cueListen").onclick = () => {
    const cue = cues[index];
    setMode("overlay");
    listen(Math.max(level.project.start,cue.time-3),Math.max(cue.time,level.project.start)+cue.duration+3);
  };
  $("#review").onclick = () => {
    setMode("overlay");
    const segments = [];
    for (const cue of cues.slice(1)) {
      const from = Math.max(level.project.start,cue.time-3), to = cue.time+cue.duration+3;
      if (from >= end()) continue;
      if (segments.at(-1)?.to >= from) segments.at(-1).to = to;
      else segments.push({from,to});
    }
    const [first,...rest] = segments;
    if (first) listen(first.from,first.to,rest);
  };
  const player = makePlayer(canvas,audio,{
    begin() {
      lock(true);
      $("#fly").textContent = "停止试飞";
      status("↑ 上升　↓ 俯冲　空格冲刺　Esc 停止");
    },
    frame:position,
    finish() {
      lock(false);
      $("#fly").textContent = "从此试飞";
      status("");
      draw();
    },
  });
  $("#fly").onclick = async () => {
    if (player.active) { player.stop(); return; }
    pause();
    setMode("overlay");
    const p = level.project;
    lock(true);
    try { await player.play(p,cursor >= p.end ? p.start : Math.max(p.start,cursor),p.startY,undefined,undefined,previewOptions()); }
    catch (error) { lock(false); status(error.message); }
  };
  window.addEventListener("keydown",event => {
    if ($("#artPage").hidden || document.querySelector("dialog[open]")) return;
    if (event.code === "Escape") { player.stop(); pause(); }
    if (!busy && level && event.code === "Space" && !event.target.closest("button,input,select,textarea,a,summary")) {
      event.preventDefault();
      if (!event.repeat) $("#listen").click();
    }
  });

  function edit(i) {
    index = i;
    const cue = cues[i];
    $("#part").textContent = cue ? "场景 " + pad(i+1) : "背景场景";
    $("#artCount").textContent = cues.length + " / "+maxScenes;
    $("#editCue").hidden = !cue;
    $("#add").hidden = cues.length >= maxScenes;
    $("#add").textContent = cues.length ? "＋ 在游标处添加图片" : "＋ 添加第一幅画";
    if (!cue) return;
    $("#label").value = cue.label ?? "";
    $("#at").value = cue.time;
    $("#mode").value = cue.duration ? cue.transition==="mist" ? "mist" : "fade" : "cut";
    $("#animation").replaceChildren(...Object.entries(animations).map(([id,label])=>{
      const option=new Option(label,id);
      option.disabled=!layerMatches(id,cue.atlas);
      return option;
    }));
    $("#animation").value=cue.animation ?? "still";
    $("#layerInfo").textContent=cue.atlas ? "已载入图层" : cue.layer ? "图层无效，已回退" : "专属动画需分层图";
    $("#motionControl").hidden=$("#animation").value==="still";
    $("#motionAmount").value=Math.round((cue.amount ?? 1)*100);
    $("#motionValue").textContent=$("#motionAmount").value+"%";
    $("#duration").value = cue.duration;
    $("#fade").hidden = !cue.duration;
    $("#mode").closest(".pair").hidden = !i;
    $("#stamp").hidden = !i;
    $("#cueListen").disabled = !level;
    $("#cueListen").textContent = i ? "预览衔接" : "预览开头";
    for (const [j,node] of Array.from(strip.children).entries()) node.ariaPressed = String(i === j);
  }

  function renderStrip(i = index) {
    strip.replaceChildren();
    $("#review").hidden = !level || cues.length < 2;
    seek.max = end();
    $("#total").textContent = stamp(end());
    $("#markers").replaceChildren();
    cues.forEach((cue,j) => {
      const button = document.createElement("button"), thumb = document.createElement("canvas");
      thumb.width = 416;
      thumb.height = 234;
      if (cue.bitmap) thumb.getContext("2d").drawImage(cue.bitmap,0,0,416,234);
      const label = document.createElement("b"), meta = document.createElement("small");
      label.textContent = cue.bitmap ? cue.label || "画面 " + pad(j+1) : "图片缺失";
      meta.textContent = stamp(j ? cue.time : level.project.start) + " · " + (j ? cue.duration ? (cue.transition==="mist" ? "雾幕 " : "叠化 ") + cue.duration + " 秒" : "直切" : "开场");
      button.append(thumb,label,meta);
      button.onclick = () => {
        pause();
  
        edit(j);
        draw(mode==="overlay" ? cue.time+cue.duration : cue.time);
      };
      strip.append(button);
      if (j && cue.time>=level.project.start && cue.time<=end()) {
        const marker = document.createElement("i");
        marker.style.left = 100 * (cue.time-level.project.start) / (end()-level.project.start) + "%";
        marker.style.width = 100 * cue.duration / (end()-level.project.start) + "%";
        $("#markers").append(marker);
      }
    });
    edit(i);
    draw();
  }

  function updateCue(patch) {
    const next = {...cues[index], ...patch};
    try {
      validateBackgrounds(cues.with(index,next),level?.project.end);
      Object.assign(cues[index],patch);
      changed();
      renderStrip();
    } catch (error) { status(error.message); edit(index); }
  }
  $("#label").oninput = event => {
    cues[index].label = event.target.value;
    strip.children[index].querySelector("b").textContent = event.target.value || "画面 " + pad(index+1);
    changed();
  };
  $("#at").onchange = event => updateCue({ time:event.target.valueAsNumber });
  $("#duration").onchange = event => updateCue({ duration:event.target.valueAsNumber });
  $("#mode").onchange = event => {
    const available = (cues[index+1]?.time ?? end()) - cues[index].time;
    updateCue({transition:event.target.value,duration:event.target.value === "cut" ? 0 : cues[index].duration || Math.min(3,available)});
  };
  $("#animation").onchange=e=>{updateCue({animation:e.target.value});setMode("animated");};
  $("#motionAmount").oninput=e=>{
    cues[index].amount=+e.target.value/100;
    $("#motionValue").textContent=e.target.value+"%";
    changed();setMode("animated");
  };
  $("#loadLayer").onclick=()=>$("#layerFile").click();
  $("#layerFile").onchange=async e=>{
    const layer=e.target.files[0];e.target.value="";
    if(!layer) return;
    pause();lock(true);
    try {
      if(layer.type!=="image/webp" || layer.size>maxBackgroundSize) throw new Error("请选择 10 MB 以内的 WebP 分层图");
      const atlas=await createImageBitmap(layer);
      if(!layerMatches("overcast",atlas) && !layerMatches("icewall",atlas)) {atlas.close();throw new Error("分层图应为 1920 × 1600 或 3200 × 2000");}
      const id=cues[index].animation ?? "still";
      cues[index].atlas?.close();
      updateCue({atlas,layer,animation:layerMatches(id,atlas) ? id : "still"});
    } catch(error) { status(error.message); }
    finally {lock(false);}
  };
  $("#stamp").onclick = () => updateCue({ time:+cursor.toFixed(3) });
  $("#removeArt").onclick = () => {
    if (!confirm("移除这幅画？")) return;
    const [removed] = cues.splice(index,1);
    removed.bitmap?.close();
    removed.atlas?.close();
    if (cues.length) Object.assign(cues[0],{time:0,duration:0});
    changed();
    renderStrip(Math.max(0,index-1));
  };
  $("#add").onclick = () => { pause(); replacing = false; file.click(); };
  $("#replace").onclick = () => { pause(); replacing = true; file.click(); };
  file.onchange = async () => {
    const image = file.files[0];
    if (!image) return;
    file.value = "";
    lock(true);
    try {
      if (!Object.hasOwn(backgroundTypes,image.type) || image.size > maxBackgroundSize) throw new Error("请选择 10 MB 以内的 JPEG、PNG、WebP 或 AVIF 图片");
      const next = replacing ? {...cues[index]} : { time:cues.length ? +cursor.toFixed(3) : 0, duration:0, label:"" };
      delete next.image;
      delete next.layer;delete next.atlas;delete next.animation;delete next.amount;
      next.file = image;
      if (!replacing && cues.some(c=>c.time===next.time)) throw new Error("这里已有画面，请移动时间游标或选择「替换图片」");
      const sorted = replacing ? cues.with(index,next) : [...cues,next].sort((a,b) => a.time-b.time);
      validateBackgrounds(sorted,level?.project.end);
      next.bitmap = await createImageBitmap(image);
      if (replacing) { cues[index].bitmap?.close();cues[index].atlas?.close(); }
      cues.splice(0,cues.length,...sorted);
      changed();
      renderStrip(cues.indexOf(next));
    } catch (error) { status(error.message); }
    finally { lock(false); }
  };
  return {
    get busy() { return busy; },
    get cursor() { return cursor; },
    enter(project,source,series,time) {
      level = compile(project);
      if (audio.src !== source) audio.src = source;
      cues = series.cues;
      background=series;
      curves.enter(project,series,time);
      seek.min = project.start;
      cursor = time;
      renderStrip(Math.max(0,cues.findLastIndex(c=>c.time<=time)));
      setMode(mode);
    },
    leave() { pause(); },
    reset() { pause(); audio.removeAttribute("src"); audio.load(); mode="raw";panels(false);$("#showFx").checked=true;level=cues=background=undefined; }
  };
}
