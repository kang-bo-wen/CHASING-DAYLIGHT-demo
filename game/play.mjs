import { advance, compile, DIVE, STEER_LEFT, STEER_RIGHT, impactRate, maxScore, newRun } from "./level.mjs";
import { paintGame } from "./render.mjs";
import { WIDTH, HEIGHT, STEP, tick, sceneAt, flightMode, flightLayout } from "./project.mjs";

export const $ = selector => document.querySelector(selector);
export const motion = !matchMedia("(prefers-reduced-motion: reduce)").matches;
export const formatTime = time => `${Math.floor(time / 60)}:${(time % 60).toFixed(3).padStart(6, "0")}`;
export const songURL = song => new URL("../" + song.source.split("/").map(encodeURIComponent).join("/"), location.href);

function detectVocalOnsets(buffer) {
  const data = buffer.getChannelData(0);
  const hop = Math.max(1, Math.floor(buffer.sampleRate / 100));
  const frame = Math.max(hop, Math.floor(buffer.sampleRate / 45));
  const energy = [];
  let previous = 0;
  for (let start = 0; start < data.length; start += hop) {
    let sum = 0;
    const end = Math.min(data.length, start + frame);
    for (let index = start; index < end; index++) {
      const sample = data[index];
      sum += Math.abs(sample - previous);
      previous = sample;
    }
    energy.push(sum / Math.max(1, end - start));
  }
  const sorted = [...energy].sort((a, b) => a - b);
  const percentile = value => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * value))] ?? 0;
  const threshold = Math.max(percentile(.58) * 1.55, percentile(.84) * .52, .0025);
  const onsets = [];
  let last = -Infinity;
  for (let index = 1; index < energy.length - 1; index++) {
    const value = energy[index];
    if (value < threshold || value < energy[index - 1] || value < energy[index + 1]) continue;
    const time = index * hop / buffer.sampleRate;
    if (time - last < .1) continue;
    onsets.push(time);
    last = time;
  }
  return onsets;
}

async function analyzeLyricTiming(source) {
  if (!source || !globalThis.AudioContext) return {};
  try {
    const response = await fetch(source);
    if (!response.ok) return {};
    const decoder = new AudioContext();
    const buffer = await decoder.decodeAudioData(await response.arrayBuffer());
    const onsets = detectVocalOnsets(buffer);
    await decoder.close();
    return { onsets };
  } catch {
    return {};
  }
}

export function makePlayer(canvas, audio, updates, {playToAudioEnd=false}={}) {
  const ctx = canvas.getContext("2d");
  const keys = new Set();
  let session, dashFrame = Infinity, check = false, context;
  const lyricTimingCache = new Map();
  let musicGain;
  const initialVolume = audio.volume;
  const initialPitch = audio.preservesPitch ?? true;
  function setImpactRate(rate, bend = false) {
    if (audio.playbackRate !== rate) audio.playbackRate = rate;
    const preserve = rate === 1 || !bend ? initialPitch : false;
    if ("preservesPitch" in audio && audio.preservesPitch !== preserve) audio.preservesPitch = preserve;
  }
  function setMusicLevel(value) {
    if (musicGain) musicGain.gain.value = value;
    else audio.volume = initialVolume * value;
  }
  function fadeMusic(level, time) {
    const remaining = level.project.end - time;
    const duration = 1.18;
    const fraction = Math.max(0, Math.min(1, remaining / duration));
    setMusicLevel(fraction);
  }
  let view, updateView;
  if (canvas.closest(".game-page")) {
    updateView = () => {
      const { clientWidth, clientHeight } = canvas;
      if (!clientWidth || !clientHeight) return;
      const visible = getComputedStyle(canvas).objectFit === "contain" ? WIDTH
        : Math.min(WIDTH, clientWidth / Math.max(clientWidth / WIDTH, clientHeight / HEIGHT));
      // Match the game's horizontal object-position for a cropped canvas.
      const left = (WIDTH - visible) * .23;
      view = { left, right: left + visible };
    };
    new ResizeObserver(updateView).observe(canvas);
    updateView();
  }
  function showFlightLayout(active) {
    const layout = flightLayout(active.run.room);
    if (canvas.dataset.flightLayout === layout) return;
    canvas.dataset.flightLayout = layout;
    updateView?.();
  }
  const effect = ({ type, item, strength }) => {
    if (["miss","dash","enter","exit"].includes(type)) return;
    if (motion && strength > 4 && !session.inputs) navigator.vibrate?.(Math.round(strength * 1.4));
    if (!context || audio.muted || context.state !== "running") return;
    const tone = context.createOscillator(), gain = context.createGain();
    const t = context.currentTime;
    if (type === "diamond") {
      // A soft, short low transient leaves the piano's pitch to the recording.
      tone.type = "sine";
      tone.frequency.setValueAtTime(116, t);
      tone.frequency.exponentialRampToValueAtTime(48, t + .095);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(.105 * audio.volume, t + .007);
      gain.gain.linearRampToValueAtTime(0, t + .135);
      tone.connect(gain).connect(context.destination);
      tone.start(t);
      tone.stop(t + .14);
      return;
    }
    const melodic = item.type === "vocal";
    const heavy = type === "boardBreak" || type === "obstacleHit";
    const pitch = type === "obstacleHit" ? 105 : heavy ? 205 : melodic ? 730 : type === "check" ? 260 : 140;
    const length = heavy ? .13 : .078;
    tone.type = melodic || heavy ? "triangle" : "sine";
    tone.frequency.setValueAtTime(pitch, t);
    if (heavy) tone.frequency.exponentialRampToValueAtTime(54, t + .046);
    tone.frequency.exponentialRampToValueAtTime(pitch * (melodic ? .98 : .42), t + length);
    gain.gain.setValueAtTime(.0001, t);
    gain.gain.exponentialRampToValueAtTime(heavy ? .36 : melodic ? .058 : strength > 9 ? .19 : .095, t + (heavy ? .001 : .005));
    gain.gain.exponentialRampToValueAtTime(.0001, t + length);
    tone.connect(gain).connect(context.destination);
    tone.start(t);
    tone.stop(t + length);
  };
  const input = frame => {
    if (session.inputs) return session.inputs.inputs[frame - session.inputs.start] ?? 0;
    const dash = frame >= dashFrame;
    const overhead = flightMode(sceneAt(session.level.project, frame * STEP + 1e-8)) === "top";
    const up = keys.has("ArrowUp") || keys.has("KeyW") || keys.has("touch");
    const down = keys.has("ArrowDown") || keys.has("KeyS") || keys.has("touchDive");
    const left = keys.has("ArrowLeft") || keys.has("KeyA") || keys.has("touch");
    const right = keys.has("ArrowRight") || keys.has("KeyD") || keys.has("touchDive");
    const direction = overhead ? (left ? STEER_LEFT : right ? STEER_RIGHT : 0) : (down ? DIVE : Number(up));
    const value = direction | (dash ? 2 : 0) | (check ? 4 : 0);
    if (dash) dashFrame = Infinity;
    check = false;
    return value;
  };
  function queueDash() {
    if (!session || session.inputs) return;
    dashFrame = Math.max(session.run.frame + 1, tick(audio.currentTime));
  }
  function stop(reason = "stop") {
    if (!session) return;
    const previous = session;
    session = null;
    audio.pause();
    setImpactRate(1);
    setMusicLevel(1);
    keys.clear();
    dashFrame = Infinity;
    updates.finish?.(previous.run, reason);
  }
  function frame(active) {
    if (session !== active) return;
    const { run, level, maximum, fadeEnding, end, background } = active;
    const time = active.fullTrack ? audio.currentTime : audio.ended ? end : Math.min(end, audio.currentTime);
    if (audio.currentTime + .03 >= run.from && !audio.seeking) {
      if (fadeEnding) fadeMusic(level, time);
      advance(run, time, input, effect);
      showFlightLayout(active);
      const mode = run.room?.mode ?? "side";
      if (active.mode !== mode) {
        active.mode = mode;
        updates.mode?.(mode);
      }
      setImpactRate(impactRate(run, time), run.impact?.bend);
      paintGame(ctx, run, time, motion, view, false, false, background);
      updates.frame?.(time, run.score, maximum);
      if (audio.ended || (!active.fullTrack && time >= end)) {
        stop("ended");
        return;
      }
    }
    requestAnimationFrame(()=>frame(active));
  }
  window.addEventListener("keydown", event => {
    if (!session || session.inputs || event.ctrlKey || event.metaKey ||
        !["ArrowUp", "KeyW", "Space", "ArrowDown", "KeyS", "ArrowLeft", "KeyA", "ArrowRight", "KeyD"].includes(event.code)) return;
    event.preventDefault();
    if (event.repeat) return;
    if (event.code === "Space") { if (!event.repeat) queueDash(); }
    else {
      const up = event.code === "ArrowUp" || event.code === "KeyW";
      const down = event.code === "ArrowDown" || event.code === "KeyS";
      const left = event.code === "ArrowLeft" || event.code === "KeyA";
      const right = event.code === "ArrowRight" || event.code === "KeyD";
      if (up) {
        keys.delete("ArrowDown"); keys.delete("KeyS"); keys.delete("touchDive");
      } else if (down) {
        keys.delete("ArrowUp"); keys.delete("KeyW"); keys.delete("touch");
      }
      if (left) {
        keys.delete("ArrowRight"); keys.delete("KeyD");
        if (session.mode === "top") keys.delete("touchDive");
      } else if (right) {
        keys.delete("ArrowLeft"); keys.delete("KeyA");
        if (session.mode === "top") keys.delete("touch");
      }
      keys.add(event.code);
      if (session.mode === "top" ? left || right : up) check = true;
    }
  });
  window.addEventListener("keyup", event => keys.delete(event.code));
  window.addEventListener("blur", () => {
    keys.clear();
    check = false;
    dashFrame = Infinity;
    if (session && !session.inputs) session.run.dashInputUntil = -Infinity;
  });
  return {
    stop,
    fadeMusic,
    resetMusic() { setMusicLevel(1); },
    lift(pressed) {
      if (pressed) {
        keys.delete("touchDive"); keys.delete("ArrowDown"); keys.delete("KeyS");
        if (session?.mode === "top") { keys.delete("ArrowRight"); keys.delete("KeyD"); }
        keys.add("touch");
        check = true;
      }
      else keys.delete("touch");
    },
    dive(pressed) {
      if (pressed) {
        keys.delete("touch"); keys.delete("ArrowUp"); keys.delete("KeyW");
        if (session?.mode === "top") {
          keys.delete("ArrowLeft"); keys.delete("KeyA");
          check = true;
        }
        keys.add("touchDive");
      }
      else keys.delete("touchDive");
    },
    dash: queueDash,
    get active() { return Boolean(session); },
    async play(project, time, y, inputs, trial, background) {
      stop();
      const needsTiming = project.objects.some(item => item.lyricTiming === "auto" && item.lyrics?.trim());
      let lyricTiming = {};
      if (needsTiming) {
        const source = audio.currentSrc || audio.src;
        if (!lyricTimingCache.has(source)) lyricTimingCache.set(source, analyzeLyricTiming(source));
        lyricTiming = await lyricTimingCache.get(source);
      }
      const level = compile(project, lyricTiming);
      // Limit the simulation window only. The renderer still uses the true song and scene times.
      const end = trial && !trial.includesEnd ? trial.end - 1e-7 : project.end;
      if (trial && !trial.includesEnd) {
        level.end = Math.min(level.end, Math.ceil(trial.end / STEP - 1e-7) - 1);
        const inScene = item => item.at < trial.end;
        level.targets = level.targets.filter(inScene);
        level.boards = level.boards.filter(inScene);
        level.areas = level.areas.filter(inScene);
        level.obstacles = level.obstacles.filter(item => item.obstacleTime < trial.end);
      }
      // Extend free flight only. Chart scoring and scene timing keep their authored range.
      const fullTrack=playToAudioEnd && !trial;
      if(fullTrack) level.end=tick(project.song.duration);
      const run = newRun(level, time, y);
      check = false;
      if (globalThis.AudioContext) {
        if (!context) {
          context = new AudioContext({ latencyHint: "interactive" });
          musicGain = context.createGain();
          context.createMediaElementSource(audio).connect(musicGain).connect(context.destination);
        }
        if (context.state === "suspended") context.resume().catch(() => {});
      }
      audio.currentTime = time;
      const fadeEnding = !fullTrack && (!trial || trial.includesEnd) && level.project.events?.some(event=>event.presentation==="title"
        && event.at<project.end && event.at+event.duration>=project.end);
      const next = { run, level, inputs, end, fullTrack, fadeEnding, background, maximum:maxScore(level,time),
        mode:run.room?.mode ?? "side" };
      session = next;
      showFlightLayout(next);
      updates.mode?.(next.mode);
      updates.begin?.();
      if (level.chart) paintGame(ctx,run,time,motion,view,false,false,background);
      canvas.focus();
      try { await audio.play(); }
      catch (error) { if (session === next) stop("error"); throw error; }
      if (session === next) requestAnimationFrame(()=>frame(next));
    },
  };
}
