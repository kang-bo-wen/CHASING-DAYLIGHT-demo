import { $, makePlayer } from "../../game/play.mjs";
import { toChart, unpack } from "../../game/project.mjs";
import { maxScore } from "../../game/level.mjs";
import { loadBackgrounds } from "../../game/world/stations.mjs";

const canvas=$("#flight"), music=$("#music"), primary=$("#start");
const host=window.chrome?.webview;
const format=n=>n.toLocaleString("en-US");
let project, background, state;

function screen(next, title, message, action) {
  state=document.body.dataset.state=next;
  const playing=next==="playing";
  $("header").hidden=$("#touch").hidden=!playing;
  $("section").hidden=playing;
  if(playing) return canvas.focus();
  $("h1").textContent=title;
  $("#status").textContent=message;
  primary.hidden=!action;
  primary.textContent=action??"";
  $("#again").hidden=next!=="paused";
  if(action) primary.focus();
}

const player=makePlayer(canvas,music,{
  frame(time,points) { $("#score").textContent=format(points); },
  finish(run,reason) {
    if(reason==="ended") screen("ended","飞行完成",format(run.score)+" / "+format(maxScore(run.level))+" 分","再飞一次");
  }
},{playToAudioEnd:true});

async function start() {
  screen("starting","离乡","正在起飞…");
  $("#score").textContent="0";
  try {
    await player.play(project,project.start,project.startY,undefined,undefined,background);
    screen("playing");
  } catch(error) {
    player.stop();
    const blocked=error.name==="NotAllowedError";
    screen("ready","离乡",blocked?"汐 · 北极燕鸥":"音频播放失败，请重试。",blocked?"开始飞行":"重新播放");
  }
}

async function load() {
  screen("loading","离乡","正在准备飞行…");
  try {
    const response=await fetch("./departure.notedash",{cache:"no-store"});
    if(!response.ok) throw new Error("关卡缺失");
    const saved=await unpack(await response.blob());
    project=toChart(saved.project);
    background=await loadBackgrounds({},undefined,saved.design);
    if(background.cues.some(c=>!c.bitmap || (c.layer && !c.atlas))) throw new Error("组画加载失败");
    music.src=URL.createObjectURL(saved.audio);
    await start();
  } catch(error) {
    background?.close();
    screen("failed","离乡","关卡加载失败，请重试或重新安装。","重新加载");
    console.error(error);
  }
}

function pause() {
  if(state!=="playing") return;
  music.pause();
  screen("paused","暂停","离乡　·　"+$("#score").textContent+" 分","继续飞行");
}
async function resume() {
  if(state!=="paused") return;
  try {
    await music.play();
    screen("playing");
  } catch { $("#status").textContent="播放失败，请重新开始。"; }
}
primary.onclick=()=>state==="paused"?resume():state==="failed"?load():start();
$("#pause").onclick=pause;
$("#again").onclick=start;
$("#sound").onclick=event=>{
  const button=event.currentTarget;
  music.muted=!music.muted;
  button.title=music.muted?"开启声音":"静音";
  button.setAttribute("aria-label",button.title);
  button.setAttribute("aria-pressed",String(music.muted));
  canvas.focus();
};
function fullscreen() {
  if(host) host.postMessage("fullscreen");
  else if(document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(()=>{ $("#full").hidden=true; });
  canvas.focus();
}
$("#full").onclick=fullscreen;
for(const [button,hold] of [[$("#lift"),player.lift],[$("#dive"),player.dive]]) {
  button.onpointerdown=e=>{button.setPointerCapture(e.pointerId);hold(true);};
  button.onlostpointercapture=()=>hold(false);
}
$("#dash").onpointerdown=player.dash;
window.addEventListener("keydown",event=>{
  if(event.code==="F11" || event.code==="Escape" || event.code==="KeyP") {
    event.preventDefault();
    if(event.repeat) return;
    if(event.code==="F11") fullscreen();
    else if(state==="paused") resume();
    else pause();
  } else if(state!=="playing" && state!=="starting") {
    event.stopImmediatePropagation();
    if(!event.repeat && event.code==="Space" && !primary.hidden && document.activeElement!==$("#again")) {
      event.preventDefault();
      primary.click();
    }
  }
},true);
document.addEventListener("visibilitychange",()=>{ if(document.hidden) pause(); });
host?.addEventListener("message",e=>{if(e.data==="pause") pause();});
load();
