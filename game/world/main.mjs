import { $, makePlayer, motion } from "../play.mjs";
import { toChart, unpack } from "../project.mjs";
import { maxScore } from "../level.mjs";
import { mountWorld } from "./map.mjs";
import { getStations, levelURL, loadBackgrounds } from "./stations.mjs";

const flight = $("#flight"), music = $("#music"), score = $("#score");
const format = value => value.toLocaleString("en-US");
let world, prepared, pending, activeStation;
let routeChanged = false, refreshing = false;

const character = $("#world-character");
let allStations = [];
const selectedRoute = () => allStations.filter(stop => stop.character === character.value);
function selectRoute(stations) {
  allStations = stations;
  const previous = character.value || new URL(location.href).searchParams.get("character");
  const names = [...new Set(stations.map(stop => stop.character))];
  character.replaceChildren(...names.map(name => new Option(name,name)));
  character.hidden = !names.length;
  if (names.includes(previous)) character.value = previous;
  return selectedRoute();
}
character.onchange = () => prepare(world.updateStations(selectedRoute()));

async function refreshRoute() {
  if (!routeChanged || refreshing || activeStation || !world) return;
  refreshing = true;
  routeChanged = false;
  try {
    const stations = await getStations();
    if (activeStation) { routeChanged = true; return; }
    await prepare(world.updateStations(selectRoute(stations)));
  } catch {
    world.setMessage("航线更新失败，请刷新地图。");
  } finally {
    refreshing = false;
    if (routeChanged && !activeStation) refreshRoute();
  }
}
window.addEventListener("storage",event=>{
  if (event.key !== "notedash-route-change") return;
  routeChanged = true;
  refreshRoute();
});

function showScreen(screen, focus = false) {
  document.body.dataset.screen = screen;
  $("#menu").inert = screen !== "title";
  $("#signature").hidden = screen !== "title";
  for (const node of [flight, $("#back"), score, $("#touch")]) node.hidden = screen !== "flight";
  if (screen === "title") world?.showTitle();
  else if (screen === "map") world.show({ focus });
  else world.hide();
}

const player = makePlayer(flight, music, {
  begin() { score.textContent = ""; showScreen("flight"); },
  frame(time, points) { score.textContent = format(points); },
  finish(run, reason) {
    world.setLaunching(false);
    if (reason === "ended" && activeStation) {
      world.setResult(activeStation, "飞行完成 · " + format(run.score) + " / " + format(maxScore(run.level)));
    }
    activeStation = undefined;
    showScreen("map", true);
    refreshRoute();
  },
});

async function prepare(station) {
  pending?.abort();
  if (prepared) {
    music.removeAttribute("src");
    music.load();
    URL.revokeObjectURL(prepared.audioURL);
    prepared.background?.close();
    prepared = undefined;
  }
  if (!station?.level) return;
  const controller = pending = new AbortController();
  world.setLoadState("loading");
  let background, missingBackground;
  try {
    const response = await fetch(levelURL(station.level), { signal: controller.signal, cache: "no-cache" });
    if (!response.ok) throw new Error("关卡加载失败");
    const saved = await unpack(await response.blob());
    const project = toChart(saved.project);
    background = await loadBackgrounds(station,controller.signal,saved.design);
    missingBackground = background.cues.some(cue => !cue.bitmap);
    if (controller.signal.aborted) { background?.close(); return; }
    const audioURL = URL.createObjectURL(saved.audio);
    prepared = { id: station.id, project, audioURL, background };
    music.src = audioURL;
    world.setLoadState("ready");
    if (missingBackground) world.setMessage("有背景图未能加载，缺失部分沿用上一幅画或默认底色。");
  } catch (error) {
    background?.close();
    if (!controller.signal.aborted) {
      world.setLoadState("failed");
      console.error(error);
    }
  }
}

async function fly(station) {
  if (prepared?.id !== station.id) return prepare(station);
  const { project, background } = prepared;
  world.setLaunching(true);
  activeStation = station.id;
  try {
    await player.play(project,project.start,project.startY,undefined,undefined,background);
  } catch (error) {
    player.stop();
    activeStation = undefined;
    world.setLaunching(false);
    world.setMessage("播放失败，请重试。");
    console.error(error);
  }
}

$("#start").onclick = () => showScreen("map");
$("#help").onclick = () => $("#guide-dialog").showModal();
$("#back").onclick = () => player.stop();
$("#back").setAttribute("aria-label","返回迁徙地图");
$("#back").title = "返回迁徙地图";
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
for (const [button, hold] of [[$("#lift"), player.lift], [$("#dive"), player.dive]]) {
  button.onpointerdown = event => { button.setPointerCapture(event.pointerId); hold(true); };
  button.onlostpointercapture = () => hold(false);
}
$("#dash").onpointerdown = () => player.dash();

try {
  const stations = selectRoute(await getStations());
  world = mountWorld($("#world"), { stations, motion, onFly: fly, onSelect: prepare,
    onExit() { showScreen("title"); $("#start").focus({preventScroll:true}); } });
  showScreen("title");
  $("#start").disabled = false;
  if (stations.length) prepare(stations[0]);
  refreshRoute();
} catch (error) {
  $("#title-status").textContent = error.message + "。请刷新后重试。";
  console.error(error);
}
