import { $, makePlayer, motion } from "../../game/play.mjs";
import { unpack } from "../../game/project.mjs";
import { maxScore } from "../../game/level.mjs";
import { drawCover } from "./cover.mjs";

const cover = $("#cover"), flight = $("#flight"), music = $("#music");
const start = $("#start"), label = $("#start span"), status = $("#status");
const guide = $("dialog"), score = $("#score");
let project, animation;
const format = value => value.toLocaleString("en-US");

function animate() {
  drawCover(cover, motion ? performance.now() / 1000 : 0);
  if (motion && !cover.hidden && !document.hidden) animation = setTimeout(animate, 50);
}

function showGame(active) {
  clearTimeout(animation);
  for (const node of [cover, $("#menu"), $("#signature"), $("footer")]) node.hidden = active;
  for (const node of [flight, $("#back"), score, $("#touch")]) node.hidden = !active;
  if (!active) animate();
}

function refreshCover() {
  clearTimeout(animation);
  if (!cover.hidden && !document.hidden) animate();
}
window.addEventListener("resize", refreshCover);
document.addEventListener("visibilitychange", refreshCover);
animate();

const player = makePlayer(flight, music, {
  begin() {
    score.textContent = "";
    showGame(true);
  },
  frame(time, points) {
    score.textContent = format(points);
  },
  finish(run, reason) {
    const ended = reason === "ended";
    $("#result").hidden = !ended;
    if (ended) $("#total").textContent = format(run.score) + " / " + format(maxScore(run.level));
    label.textContent = ended ? "再次飞行" : "开始飞行";
    showGame(false);
  },
});

async function load() {
  start.disabled = true;
  status.textContent = "";
  label.textContent = "加载中";
  try {
    const response = await fetch(new URL("./sea-level.notedash", import.meta.url));
    if (!response.ok) throw new Error("关卡加载失败");
    const size = Number(response.headers.get("Content-Length"));
    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      if (size) label.textContent = "加载 " + Math.min(100, Math.floor(received / size * 100)) + "%";
    }
    const saved = await unpack(new Blob(chunks));
    music.src = URL.createObjectURL(saved.audio);
    project = saved.project;
    label.textContent = "开始飞行";
  } catch (error) {
    label.textContent = "重新加载";
    status.textContent = "关卡加载失败，请检查网络后重试。";
    console.error(error);
  } finally {
    start.disabled = false;
  }
}

start.onclick = async () => {
  if (!project) return load();
  status.textContent = "";
  try {
    await player.play(project,project.start,project.startY);
  } catch (error) {
    player.stop();
    status.textContent = "播放失败，请重试或更换浏览器。";
    console.error(error);
  }
};
$("#help").onclick = () => guide.showModal();
$("#back").onclick = () => player.stop();
$("#sound").onclick = event => {
  music.muted = !music.muted;
  const button = event.currentTarget;
  button.title = music.muted ? "开启声音" : "静音";
  button.setAttribute("aria-label",button.title);
  button.setAttribute("aria-pressed",String(music.muted));
};
const full = $("#full");
full.hidden = !document.fullscreenEnabled;
full.onclick = () => {
  const action = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  action.catch(() => { full.hidden = true; });
};
document.addEventListener("fullscreenchange", () => {
  full.title = document.fullscreenElement ? "退出全屏" : "全屏";
  full.setAttribute("aria-label",full.title);
});
$("#lift").onpointerdown = event => {
  event.currentTarget.setPointerCapture(event.pointerId);
  player.lift(true);
};
$("#lift").onlostpointercapture = () => player.lift(false);
$("#dash").onpointerdown = () => player.dash();
load();
