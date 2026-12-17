import { STEP, TOP, BOTTOM, clamp, midpoint, isDiamond } from "../../game/project.mjs";

export function seaFinale(project) {
  const dusk = project.scenes.at(-1);
  if (dusk.art !== "squall-dusk") return;
  return project.events.find(event => event.presentation === "title" && event.text.trim()
    && event.at >= dusk.at && event.at < project.end && event.at + event.duration >= project.end);
}

// Only the opening piano phrase lights the sky. Later diamonds guide the wave climb.
export function firstPianoPhrase(project, targets) {
  if (project.scenes[0].art !== "squall-coast") return;
  const phrase = new Set();
  let previous;
  for (const item of targets) {
    if (!isDiamond(item.type)) continue;
    if (previous !== undefined && item.at - previous > 120 / project.bpm) break;
    phrase.add(item.id);
    previous = item.at;
  }
  return phrase;
}

export const seaPalette = {
  strong: { color: "#93ecd0", opacity: 92 },
  weak: { color: "#75bba9", opacity: 76 },
  rail: { color: "#71bdb8", slideColor: "#c5fff1" },
  rhythm: { color: "#a7a3e7", slideColor: "#e3d8ff" },
  vocal: { color: "#f2beca" },
  note: { color: "#d3ecec" },
  melody: { color: "#eefbf9" },
  board: { color: "#ffc178" },
};

export function seaExitTiming(scene, bpm, phase) {
  const end = scene.at;
  const duration = scene.transition.duration;
  const start = end-duration;
  const beat = 60/bpm;
  const load = Math.max(start, end-beat*4.8);
  const lastBeat = phase+Math.floor((end-phase-.08)/beat)*beat;
  const peak = clamp(lastBeat+beat*.08, load+(end-load)*.64, end-(end-load)*.10);
  const push = peak-Math.min(beat*1.24,(peak-load)*.64);
  const turnEnd = start+Math.min(beat*9,duration*.61);
  const lunge = push-Math.min(beat*.82,(push-load)*.55);
  const breach = push+(peak-push)*.53;
  return { start, end, turnEnd, load, lunge, push, breach, peak };
}

export function seaExitHeight(times, time, entryY, entryTime = times.start) {
  const ease = (a,b,t) => {
    const u = clamp((t-a)/Math.max(STEP,b-a),0,1);
    return u*u*(3-2*u);
  };
  const {start,turnEnd,load,push,peak,end} = times;
  const path = t => midpoint-57*ease(start,turnEnd,t)*(1-ease(turnEnd,load,t))
    +58*ease(load,push,t)-250*ease(push,peak,t)+66*ease(peak,end,t);
  const settled = Math.max(turnEnd,entryTime+Math.min(.35,end-entryTime));
  return clamp(path(time)+(entryY-path(entryTime))*(1-ease(entryTime,settled,time)),TOP,BOTTOM);
}

