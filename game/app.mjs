import { makeProject, unpack } from "./project.mjs";
import { compile, firstMiss, maxScore, newRun } from "./level.mjs";
import { paintGame } from "./render.mjs";
import { $, makePlayer, formatTime, songURL } from "./play.mjs";

const canvas = $("#game"), audio = $("#music");
let project, url;
const message = text => { $("#message").textContent = text; };
const preview = () => paintGame(canvas.getContext("2d"), newRun(compile(project)), project.start, false);

const player = makePlayer(canvas, audio, {
  begin() { $("#lobby").hidden = true; $("#back").hidden = false; $("#mobile").hidden = false; },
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

function load(next, blob) {
  compile(next);
  player.stop();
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
    load(saved.project,saved.audio);
  } catch (error) { message(error.message); }
};
$("#play").onclick = () => player.play(project,project.start,project.startY).catch(error => message(error.message));
$("#back").onclick = () => player.stop();
$("#touchLift").onpointerdown = event => {
  event.currentTarget.setPointerCapture(event.pointerId);
  player.lift(true);
};
$("#touchLift").onlostpointercapture = () => player.lift(false);
$("#touchDash").onpointerdown = () => player.dash();
$("#mute").onclick = () => {
  audio.muted = !audio.muted;
  $("#mute").textContent = audio.muted ? "取消静音" : "静音";
  $("#mute").setAttribute("aria-pressed",String(audio.muted));
};
fetch("./songs.json").then(response => response.json()).then(songs => {
  if (!project && songs[0]) load(makeProject(songs[0]));
}).catch(error => message(error.message));
