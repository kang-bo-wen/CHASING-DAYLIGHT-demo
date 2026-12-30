import { flightLayout, toChart, unpack } from "./project.mjs";
import { compile, firstMiss, maxScore, newRun } from "./level.mjs";
import { paintGame } from "./render.mjs";
import { $, makePlayer, formatTime, songURL } from "./play.mjs";
import { loadLevelArt, loadBackgrounds } from "./world/stations.mjs";
const artwork = (saved,name) => saved.design ? loadBackgrounds({},undefined,saved.design) : loadLevelArt(name).catch(() => undefined);

const canvas = $("#game"), audio = $("#music");
let project, url, background;
const message = text => { $("#message").textContent = text; };
const preview = () => {
  const run = newRun(compile(project));
  canvas.dataset.flightLayout = flightLayout(run.room);
  paintGame(canvas.getContext("2d"), run, project.start, false, undefined, true, false, background);
};

const player = makePlayer(canvas, audio, {
  begin() { $("#lobby").hidden = true; $("#back").hidden = false; $("#mobile").hidden = false; },
  mode(mode) {
    $("#touchLift").textContent = mode === "top" ? "← 左转" : "↑ 上升";
    $("#touchDive").textContent = mode === "top" ? "→ 右转" : "↓ 速降";
  },
  frame(t, score, max) { $("#score").textContent = formatTime(t) + "  ·  " + score + " / " + max; },
  finish(run, reason) {
    $("#lobby").hidden = false;
    $("#back").hidden = true;
    $("#mobile").hidden = true;
    if (reason === "ended") {
      const miss = firstMiss(run);
      message("飞行完成  " + run.score + " / " + maxScore(run.level) + (miss ? " · 首个 MISS " + formatTime(miss.at) : ""));
      $("#play").textContent = "重新飞行";
    } else preview();
  },
});

function load(next, blob, art) {
  next = toChart(next);
  compile(next);
  player.stop();
  background?.close();
  background = art;
  if (url) URL.revokeObjectURL(url);
  url = blob ? URL.createObjectURL(blob) : null;
  project = next;
  audio.src = url ?? songURL(project.song);
  $("#name").textContent = project.title;
  $("#song").textContent = project.song.title;
  $("#play").disabled = false;
  $("#play").textContent = "开始飞行";
  $("#score").textContent = "";
  message("");
  preview();
}

$("#open").onclick = () => $("#file").click();
$("#file").onchange = async event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    const saved = await unpack(file);
    load(saved.project,saved.audio,await artwork(saved,file.name));
  } catch (error) { message(error.message); }
};
$("#play").onclick = () => player.play(project,project.start,project.startY,undefined,undefined,background).catch(error => message(error.message));
$("#back").onclick = () => player.stop();
for (const [button, hold] of [[$("#touchLift"), player.lift], [$("#touchDive"), player.dive]]) {
  button.onpointerdown = event => {
    button.setPointerCapture(event.pointerId);
    hold(true);
  };
  button.onlostpointercapture = () => hold(false);
}
$("#touchDash").onpointerdown = () => player.dash();
$("#mute").onclick = () => {
  audio.muted = !audio.muted;
  $("#mute").textContent = audio.muted ? "取消静音" : "静音";
  $("#mute").setAttribute("aria-pressed",String(audio.muted));
};
async function loadInitialLevel() {
  let level = new URL(location.href).searchParams.get("level");
  if (!level) {
    const response = await fetch("./levels");
    if (!response.ok) throw new Error("无法读取关卡列表");
    level = (await response.json())[0]?.name;
  }
  if (level) {
    const url = new URL("./levels", location.href);
    url.searchParams.set("name", level);
    const response = await fetch(url);
    if (!response.ok) throw new Error("找不到关卡包 " + level);
    const saved = await unpack(await response.blob());
    const art = await artwork(saved,level);
    if (!project) load(saved.project, saved.audio, art);
    else art?.close();
    return;
  }
  if (!project) message("还没有关卡，请在编辑器中新建，或打开本地关卡包。");
}
loadInitialLevel().catch(error => message(error.message));
