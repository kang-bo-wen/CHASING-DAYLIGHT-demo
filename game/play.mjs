import { advance, compile, maxScore, newRun } from "./level.mjs";
import { paintGame, paintOpening } from "./render.mjs";
import { WIDTH, HEIGHT, tick } from "./project.mjs";
import { seaThunderAt } from "../demo/sea/sea-art.mjs";

export const $ = selector => document.querySelector(selector);
export const motion = !matchMedia("(prefers-reduced-motion: reduce)").matches;
export const formatTime = time => `${Math.floor(time / 60)}:${(time % 60).toFixed(3).padStart(6, "0")}`;
export const songURL = song => new URL("../" + song.source.split("/").map(encodeURIComponent).join("/"), location.href);

export function makePlayer(canvas, audio, updates) {
  const ctx = canvas.getContext("2d");
  const keys = new Set();
  let session, dashFrame = Infinity, check = false, context;
  let thunderBuffer, waterFilter, musicGain;
  const initialVolume = audio.volume;
  function setMusicLevel(value) {
    if (musicGain) musicGain.gain.value = value;
    else audio.volume = initialVolume * value;
  }
  function fadeMusic(level, time) {
    const remaining = level.project.end - time;
    const duration = level.finale ? level.project.end - level.finale.at : 1.18;
    const fraction = Math.max(0, Math.min(1, remaining / duration));
    setMusicLevel(level.finale ? fraction * fraction * (3 - 2 * fraction) : fraction);
  }
  let immersion = 0;
  let view;
  if (canvas.closest(".game-page")) {
    const updateView = () => {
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
  const effect = ({ type, item, strength }) => {
    if (type === "miss" || type === "dash") return;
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
      tone.connect(gain).connect(waterFilter ?? context.destination);
      tone.start(t);
      tone.stop(t + .14);
      return;
    }
    const melodic = item.type === "vocal";
    const heavy = type === "boardBreak";
    const pitch = heavy ? 205 : melodic ? 730 : type === "check" ? 260 : 140;
    const length = heavy ? .13 : .078;
    tone.type = melodic || heavy ? "triangle" : "sine";
    tone.frequency.setValueAtTime(pitch, t);
    if (heavy) tone.frequency.exponentialRampToValueAtTime(54, t + .046);
    tone.frequency.exponentialRampToValueAtTime(pitch * (melodic ? .98 : .42), t + length);
    gain.gain.setValueAtTime(.0001, t);
    gain.gain.exponentialRampToValueAtTime(heavy ? .36 : melodic ? .058 : strength > 9 ? .19 : .095, t + (heavy ? .001 : .005));
    gain.gain.exponentialRampToValueAtTime(.0001, t + length);
    tone.connect(gain).connect(waterFilter ?? context.destination);
    tone.start(t);
    tone.stop(t + length);
  };
  const input = frame => {
    if (session.inputs) return session.inputs.inputs[frame - session.inputs.start] ?? 0;
    const dash = frame >= dashFrame;
    const value = Number(keys.size > 0) | (dash ? 2 : 0) | (check ? 4 : 0);
    if (dash) dashFrame = Infinity;
    check = false;
    return value;
  };
  function setImmersion(depth, immediate = false) {
    if (!waterFilter || (!immediate && Math.abs(depth-immersion) < .025 && depth !== 0)) return;
    if (!immediate && depth === immersion) return;
    immersion = depth;
    const at = context.currentTime;
    const gain = waterFilter.gain;
    gain.cancelScheduledValues(at);
    if (immediate) gain.setValueAtTime(-34*depth,at);
    else gain.setTargetAtTime(-34*depth,at,.052);
  }
  function playThunder(proximity) {
    if (!context || context.state !== "running" || audio.muted || !audio.volume) return;
    if (!thunderBuffer) {
      thunderBuffer = context.createBuffer(1, context.sampleRate * 3, context.sampleRate);
      const samples = thunderBuffer.getChannelData(0);
      let rumble = 0, previous = 0;
      for (let i = 0; i < samples.length; i++) {
        const noise = Math.random()*2-1;
        rumble = rumble*.987 + noise*.013;
        previous = previous*.90 + noise*.10;
        const second = i/context.sampleRate;
        const crack = Math.exp(-second*22) + .48*Math.exp(-Math.abs(second-.16)*29);
        const roll = Math.exp(-second*1.15)*(.63+.37*Math.cos(second*9.6));
        samples[i] = previous*crack*.7 + rumble*4.4*roll;
      }
    }
    const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
    const activeSounds = session.thunder;
    source.buffer = thunderBuffer;
    source.playbackRate.value = .84 + proximity*.17;
    filter.type = "lowpass";
    filter.frequency.value = 165 + proximity*1160;
    gain.gain.value = audio.volume*proximity*.44;
    source.connect(filter).connect(gain).connect(waterFilter ?? context.destination);
    activeSounds.add(source);
    source.onended = () => activeSounds.delete(source);
    source.start();
  }
  function queueDash() {
    if (!session || session.inputs || session.opening) return;
    dashFrame = Math.max(session.run.frame + 1, tick(audio.currentTime));
  }
  function stop(reason = "stop") {
    if (!session) return;
    const previous = session;
    session = null;
    previous.finishOpening?.();
    for (const sound of previous.thunder) sound.stop();
    audio.pause();
    setMusicLevel(1);
    setImmersion(0,true);
    keys.clear();
    dashFrame = Infinity;
    updates.finish?.(previous.run, reason);
  }
  function frame(active) {
    if (session !== active) return;
    const { run, level, maximum, fadeEnding } = active;
    const time = audio.ended ? level.project.end : Math.min(level.project.end, audio.currentTime);
    if (audio.currentTime + .03 >= run.from && !audio.seeking) {
      if (fadeEnding) fadeMusic(level, time);
      advance(run, time, input, effect);
      setImmersion(paintGame(ctx, run, time, motion, view));
      const thunder = seaThunderAt(level.project,session.previousWeatherTime,time);
      session.previousWeatherTime = time;
      if (thunder) playThunder(thunder);
      updates.frame?.(time, run.score, maximum);
      if (time >= level.project.end || audio.ended) {
        stop("ended");
        return;
      }
    }
    requestAnimationFrame(()=>frame(active));
  }
  function openingSound(active,duration) {
    if (!context || context.state !== "running" || audio.muted || !audio.volume) return;
    const rate = context.sampleRate;
    const buffer = context.createBuffer(1,Math.ceil(duration*rate),rate);
    const samples = buffer.getChannelData(0);
    const wings = [.34,.45,.57].map(beat=>beat*duration);
    let surf = 0, wind = 0;
    for(let i=0;i<samples.length;i++) {
      const t = i/rate;
      const noise = 2*Math.random()-1;
      surf = .978*surf+.022*noise;
      wind = .88*wind+.12*noise;
      const flap = wings.reduce((sum,at)=>sum+Math.exp(-((t-at)**2)/.006),0);
      const wash = .42+.25*Math.sin(4*t);
      const fade = Math.min(1,3*t,3*(duration-t));
      samples[i] = fade*(wind*(.045+.19*flap)+surf*wash);
    }
    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = audio.volume*.82;
    source.connect(gain).connect(context.destination);
    active.thunder.add(source);
    source.onended = () => active.thunder.delete(source);
    source.start();
  }
  window.addEventListener("keydown", event => {
    if (!session || session.inputs || !["ArrowUp", "KeyW", "Space"].includes(event.code)) return;
    event.preventDefault();
    if (event.code === "Space") { if (!event.repeat) queueDash(); }
    else {
      keys.add(event.code);
      if (!event.repeat && !session.opening) check = true;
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
      if (pressed) { keys.add("touch"); if (!session?.opening) check = true; }
      else keys.delete("touch");
    },
    dash: queueDash,
    get active() { return Boolean(session); },
    async play(project, time, y, inputs) {
      stop();
      const level = compile(project);
      const run = newRun(level, time, y);
      check = false;
      if (globalThis.AudioContext) {
        if (!context) {
          context = new AudioContext({ latencyHint: "interactive" });
          // A zero-gain shelf leaves the song untouched above the surface.
          waterFilter = context.createBiquadFilter();
          waterFilter.type = "highshelf";
          waterFilter.frequency.value = 610;
          waterFilter.gain.value = 0;
          musicGain = context.createGain();
          context.createMediaElementSource(audio).connect(musicGain).connect(waterFilter).connect(context.destination);
        }
        if (context.state === "suspended") context.resume().catch(() => {});
      }
      audio.currentTime = time;
      if (level.finale) fadeMusic(level, time);
      const first = project.scenes[0];
      const opening = first.art === "squall-coast" && Math.abs(time-project.start)<.002 && project.start===0
        ? first.opening : 0;
      const fadeEnding = project.events.some(event=>event.presentation==="title"
        && event.at<project.end && event.at+event.duration>=project.end);
      const next = { run, level, inputs, opening, fadeEnding, maximum:maxScore(level,time),
        previousWeatherTime:time, thunder:new Set() };
      session = next;
      updates.begin?.();
      canvas.focus();
      if (opening) {
        audio.preload = "auto";
        paintOpening(ctx,run,0,opening,motion);
        const started = performance.now();
        await new Promise(resolve=>{
          next.finishOpening = resolve;
          const draw = now => {
            if (session !== next) return;
            const elapsed = (now-started)/1000;
            if (elapsed>=opening) {
              resolve();
              return;
            }
            paintOpening(ctx,run,elapsed,opening,motion);
            requestAnimationFrame(draw);
          };
          requestAnimationFrame(draw);
          if (context) context.resume().then(()=>{
            if (session===next && next.opening) openingSound(next,opening);
          }).catch(()=>{});
        });
        if (session!==next) return;
        next.finishOpening = null;
        next.opening = 0;
      }
      try { await audio.play(); }
      catch (error) { if (session === next) stop("error"); throw error; }
      if (session === next) requestAnimationFrame(()=>frame(next));
    },
  };
}
