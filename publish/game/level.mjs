import { STEP, SPEED, TOP, BOTTOM, clamp, tick, validateProject, isRail, isDiamond, hasSlideColor, yOn, objectEnd, sceneTransitions } from "./project.mjs";
import { seaExitTiming, seaExitHeight, seaFinale, firstPianoPhrase } from "../demo/sea/sea.mjs";

const scale = (720 * (.86 - .17)) / 490;
const brake = 1575 * 1.3 * scale;
const RIGHT_DASH_TIME = .125;
const VERTICAL_DASH_TIME = .25;
// Travel is measured in seconds of normal scrolling, as in the board zones.
const DASH_TRAVEL = .32;
const DASH_NOSE = 32;
export const isVerticalDash = board => board.direction === "up" || board.direction === "down";
export const dashDuration = board => board && isVerticalDash(board) ? VERTICAL_DASH_TIME : RIGHT_DASH_TIME;
export function dashTravel(age, board) {
  const duration = dashDuration(board);
  const u = clamp(age / duration, 0, 1);
  if (isVerticalDash(board)) {
    // Hermite curve: enter near flight speed, peak mid-stroke, glide out.
    return DASH_TRAVEL * u * u * (3 - 2*u) + duration*u*(1-u)*(1 - 1.52*u);
  }
  return duration*u + (DASH_TRAVEL-duration)*(1-(1-u)**4);
}
export const POINT_WINDOW = 4;
export const DIAMOND_DURATION = .92;
export const CHECK_WINDOW = 7;
export const BOARD_HALF_LENGTH = 62;
export const BOARD_HALF_THICKNESS = 4;
export const LYRIC_HOLD = .22;
export const LYRIC_FADE = .34;
const DASH_BUFFER = .075;
const DASH_CHAIN_DELAY = .075;
export const isDashing = (flight, t) => t >= flight.dash && t < flight.dash + dashDuration(flight.board) - 1e-9;
const verticalSpeed = board => board.direction === "up" ? -540 : 590;
const wordSegments = new Intl.Segmenter(undefined, { granularity: "word" });
const glyphSegments = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function lyricCues(item) {
  if (item.type !== "vocal" || !item.lyrics.trim()) return [];
  const words = [];
  let prefix = "";
  for (const { segment } of wordSegments.segment(item.lyrics.trim())) {
    if (!segment.trim()) continue;
    if (/^[\p{Pe}\p{Pf}，。！？、；：,.!?;:]+$/u.test(segment) && words.length) words[words.length - 1] += segment;
    else if (/^[\p{Ps}\p{Pi}]+$/u.test(segment)) prefix += segment;
    else {
      words.push(prefix + segment);
      prefix = "";
    }
  }
  if (prefix) words.push(prefix);
  const cues = words.map(text => {
    const glyphs = Array.from(glyphSegments.segment(text), part => part.segment);
    const weight = glyphs.reduce((sum, glyph) => sum + (/^[\x00-\x7f]$/u.test(glyph) ? .56 : 1), .55);
    return { text, glyphs, weight };
  });
  const duration = objectEnd(item) - item.at;
  const total = cues.reduce((sum, cue) => sum + cue.weight, 0);
  let elapsed = 0;
  return cues.map(cue => {
    const time = item.at + elapsed * duration / total;
    elapsed += cue.weight;
    return { ...cue, time, y: yOn(item, time) };
  });
}

export function compile(project) {
  validateProject(project);
  const targets = project.objects.filter(item => item.at >= project.start && objectEnd(item) <= project.end)
    .map(item => ({
      ...item, end: objectEnd(item), first: tick(item.at), last: tick(objectEnd(item)),
      cues: lyricCues(item),
      marks: (item.marks ?? []).map(mark => ({ ...mark, at: item.at + mark.offset, frame: tick(item.at + mark.offset) }))
        .sort((a, b) => a.frame - b.frame),
    })).sort((a, b) => a.first - b.first);
  const transitions = sceneTransitions(project).map(tr=>tr.mode==="takeover" && tr.scene.art==="squall-dusk"
    ? { ...tr, seaExit:seaExitTiming(tr.scene,project.bpm,project.phase) } : tr);
  return { project, targets, boards: targets.filter(item => item.type === "board"), transitions,
    finale: seaFinale(project), pianoPhrase: firstPianoPhrase(project, targets), end: tick(project.end) };
}

export function newRun(level, time = level.project.start, y = level.project.startY) {
  const first = level.targets.findIndex(item => item.at + 1e-7 >= time);
  return { level, from: time, frame: tick(time) - 1, y, vy: 0, lift: false, dash: -Infinity, board: null, dashInputUntil: -Infinity,
    rail: null, railTrails: [], lyrics: [], cursor: first < 0 ? level.targets.length : first, score: 0, results: new Map(), effects: [] };
}

export function zone(board) {
  if (!isVerticalDash(board)) {
    const start = board.at - .30, end = board.at + BOARD_HALF_THICKNESS / SPEED;
    const near = clamp(board.y - BOARD_HALF_LENGTH, TOP, BOTTOM);
    const far = clamp(board.y + BOARD_HALF_LENGTH, TOP, BOTTOM);
    return { start, end, near, far, lead: 0 };
  }
  const side = board.direction === "up" ? 1 : -1;
  const boardTime = BOARD_HALF_LENGTH / SPEED;
  const far = clamp(board.y + side * 112, TOP, BOTTOM);
  const lead = (board.y - far) / verticalSpeed(board);
  return { start: board.at - boardTime, end: board.at + boardTime, near: board.y, far, lead };
}

export function availableDash(run, time) {
  const delay = run.board && run.results.get(run.board.id) >= 0 ? DASH_CHAIN_DELAY : dashDuration(run.board);
  if (time < run.dash + delay) return null;
  const y = run.rail ? yOn(run.rail.item, time) : run.y;
  return run.level.boards.find(board => {
    if (board.at < run.from || run.results.has(board.id)) return false;
    const area = zone(board);
    if (time < area.start - area.lead - 1e-7 || time > area.end + 1e-7) return false;
    if (y < Math.min(area.near, area.far) || y > Math.max(area.near, area.far)) return false;
    const contact = time + (isVerticalDash(board) ? (board.y - y) / verticalSpeed(board) : 0);
    return contact >= area.start - 1e-7 && contact <= area.end + 1e-7;
  }) ?? null;
}

export function maxScore(level, from = level.project.start) {
  return level.targets.filter(item => item.at >= from).reduce(
    (sum, item) => sum + item.score + item.marks.reduce((points, mark) => points + mark.score, 0), 0);
}

export function deadline(item) {
  return item.last + (isRail(item.type) ? 0 : item.type === "board" && isVerticalDash(item)
    ? Math.ceil(BOARD_HALF_LENGTH / SPEED / STEP) : POINT_WINDOW);
}

function emit(run, item, type, t, strength, y = run.y) {
  run.effects.push({ item, type, t, strength, y });
}

function award(run, item, score, type, t, strength, y) {
  run.results.set(item.id, score);
  run.score += score;
  emit(run, item, type, t, strength, y);
}

function hitDiamond(run, item, t) {
  award(run, item, item.score, "diamond", t, item.shake ?? 11, item.y);
}

// Rebuild only the visible echoes when scrubbing, without simulating player input.
export function previewDiamonds(run, time) {
  for (const item of run.level.targets) {
    if (item.at > time) break;
    if (time - item.at < DIAMOND_DURATION && isDiamond(item.type)) hitDiamond(run, item, item.at);
  }
}

function move(run, t, lift, board) {
  if (!lift && run.lift) run.vy = Math.max(0, run.vy);
  run.lift = lift;
  if (board) {
    run.board = board;
    run.dash = t;
    run.dashInputUntil = -Infinity;
    emit(run, board, "dash", t, 0);
  }
  const vy = run.vy;
  let distance;
  if (run.board && isDashing(run, t)) {
    const age = t - run.dash;
    const travel = dashTravel(age + STEP,run.board) - dashTravel(age,run.board);
    distance = isVerticalDash(run.board) ? verticalSpeed(run.board) * travel : 0;
    run.vy = distance / STEP;
  } else if (lift) {
    const duration = Math.min(STEP, Math.max(0, vy) / brake);
    const slower = vy - duration * brake;
    run.vy = Math.max(-340 * scale, slower - (STEP - duration) * 1700 * scale * 1.3);
    distance = (vy + slower) * duration / 2 + (slower + run.vy) * (STEP - duration) / 2;
  } else {
    run.vy = Math.min(505 * scale, vy + 1680 * scale * STEP);
    distance = (vy + run.vy) * STEP / 2;
  }
  const y = run.y + distance;
  run.y = clamp(y, TOP, BOTTOM);
  if (run.y !== y) run.vy = 0;
}

function leaveRail(run, end) {
  if (run.rail && hasSlideColor(run.rail.item.type)) {
    run.railTrails = [...run.railTrails.filter(trail => trail.end >= end - .8), { ...run.rail, end }];
  }
  run.rail = null;
}

function finishRail(run, frame, t) {
  const { item, start } = run.rail;
  const score = Math.round(item.score * (frame - start) / (item.last - item.first));
  run.results.set(item.id, score);
  run.score += score;
  if (frame === item.last) emit(run, item, "lineEnd", t, 0);
  leaveRail(run, t);
}

function followRail(run, t, input) {
  const { item } = run.rail;
  run.y = yOn(item, t);
  run.vy = clamp((run.y - yOn(item, t - STEP)) / STEP, -340 * scale, 505 * scale);
  if (input & 4) {
    let best;
    for (const mark of item.marks) {
      if (run.results.has(mark.id) || Math.abs(mark.frame - run.frame) > CHECK_WINDOW) continue;
      if (!best || Math.abs(mark.frame - run.frame) < Math.abs(best.frame - run.frame)) best = mark;
    }
    if (best) award(run, best, best.score, "check", t, item.checkShake);
  }
  if (item.frequency > 0 && Math.floor((t - item.at) * item.frequency) > Math.floor((t - STEP - item.at) * item.frequency)) {
    emit(run, item, "pulse", t, item.shake);
  }
  if (run.frame >= item.last) {
    finishRail(run, item.last, item.end);
  }
}

function endLyrics(run, t) {
  const line = run.lyrics.at(-1);
  if (line && run.rail?.item === line.item) {
    run.lyrics = [...run.lyrics.slice(0, -1), { ...line, end: t }];
  }
}

// Impact point along the board in its local coordinates, measured from the centre.
function boardContact(run, board, before, time) {
  if (run.board !== board || !isDashing(run, time)) return null;
  const age = time - run.dash;
  const start = run.dash + dashTravel(age,board);
  const end = run.dash + dashTravel(age + STEP,board);
  if (!isVerticalDash(board)) {
    if ((board.at - end) * SPEED > DASH_NOSE + BOARD_HALF_THICKNESS
      || Math.abs(run.y - board.y) > BOARD_HALF_LENGTH) return null;
    return run.y - board.y;
  }
  // Sweep the entire step, including the case where we cross in the first frame.
  const speed = verticalSpeed(board);
  const centre = start + (board.y - before) / speed;
  const contact = Math.max(start, centre - (DASH_NOSE + BOARD_HALF_THICKNESS) / Math.abs(speed),
    board.at - BOARD_HALF_LENGTH / SPEED);
  if (contact > end + 1e-7 || centre < start - 1e-7) return null;
  const offset = (contact - board.at) * SPEED;
  if (Math.abs(offset) > BOARD_HALF_LENGTH + 1e-7) return null;
  return board.direction === "up" ? offset : -offset;
}

export function step(run, input) {
  const frame = ++run.frame;
  const t = frame * STEP;
  let before = run.y;
  const { targets, transitions } = run.level;
  if (run.level.finale && t >= run.level.finale.at) {
    run.lift = false;
    run.vy = 0;
    run.dash = run.dashInputUntil = -Infinity;
    run.board = run.rail = null;
    return;
  }
  const takeover = transitions.find(tr => tr.mode === "takeover" && frame >= tick(tr.start) && frame < tick(tr.end));
  if (takeover) {
    if (run.rail?.item.last === frame) followRail(run, t, input);
    endLyrics(run, t);
    leaveRail(run, t - STEP);
    run.dash = -Infinity;
    run.dashInputUntil = -Infinity;
    run.board = null;
    if (takeover.seaExit) {
      if (run.seaExitEntry?.transition !== takeover) run.seaExitEntry = { transition:takeover, t, y:run.y };
      const entry = run.seaExitEntry;
      run.y = seaExitHeight(takeover.seaExit,t,entry.y,entry.t);
    } else {
      run.y += ((TOP + BOTTOM) / 2 - run.y) * .024;
    }
    run.vy = 0;
    run.lift = false;
  } else {
    if (input & 2) run.dashInputUntil = t + DASH_BUFFER;
    const board = t <= run.dashInputUntil ? availableDash(run, t) : null;
    const onRail = Boolean(run.rail);
    if (onRail) followRail(run, t, input);
    if (board && run.rail) {
      endLyrics(run, t);
      finishRail(run, frame, t);
    }
    if (board || !onRail) {
      before = run.y;
      move(run, t, Boolean(input & 1), board);
    }
  }

  while (run.cursor < targets.length && deadline(targets[run.cursor]) < frame) {
    const item = targets[run.cursor++];
    let missed = false;
    for (const mark of [item, ...item.marks]) {
      if (run.results.has(mark.id)) continue;
      run.results.set(mark.id, -1);
      missed = true;
    }
    // Missed checkpoints settle together when the end of the rail passes.
    if (missed) emit(run, item, "miss", t, 0, yOn(item, item.end));
  }
  if (takeover) return;
  // A dash can reach a board before the normal scrolling lookahead.
  const lookahead = Math.ceil((BOARD_HALF_LENGTH / SPEED + (isDashing(run,t) ? DASH_TRAVEL : 0)) / STEP);
  for (let i = run.cursor; i < targets.length && targets[i].first <= frame + lookahead; i++) {
    const item = targets[i];
    if (run.results.has(item.id) || deadline(item) < frame) continue;
    if (item.type === "board") {
      const contact = boardContact(run, item, before, t);
      if (contact !== null) {
        award(run, item, item.score, "boardBreak", t, 12);
        const impact = run.effects.at(-1);
        impact.dash = run.dash;
        impact.contact = contact;
      }
      continue;
    }
    if (item.first > frame) continue;
    if (isRail(item.type)) {
      if (isDashing(run, t) && !run.results.has(run.board.id)) continue;
      if (!run.rail && frame < item.last && Math.abs(run.y - yOn(item, t)) <= 46) {
        run.rail = { item, start: frame };
        if (item.cues.length) {
          const start = frame === item.first ? item.at : t;
          run.lyrics = [...run.lyrics, { item, start, end: item.end }];
        }
        run.y = yOn(item, t);
        run.vy = 0;
        const perfect = hasSlideColor(item.type) && frame === item.first;
        emit(run, item, perfect ? "perfect" : "line", t, 7, perfect ? item.y : run.y);
      }
    } else if (Math.abs(run.y - item.y) <= 42) {
      if (isDiamond(item.type)) hitDiamond(run, item, t);
      else award(run, item, item.score, "point", t, item.shake ?? 0);
    }
  }
}

function wingResponse(elapsed, duration) {
  const u = clamp((elapsed-.07)/(duration-.07),0,1);
  return u*u*(3-2*u);
}

// Keep the stroke continuous across taps. Only sustained pressure drives a full beat.
function advanceWings(run) {
  const wing = run.wing ??= { phase:(run.frame-1)*STEP*12.4, held:0, released:0, effort:0, sweep:0 };
  const flying = !run.rail && !isDashing(run,run.frame*STEP);
  const rising = flying && run.lift;
  const trailing = flying && !rising && run.vy > 0;
  wing.held = clamp(wing.held + STEP*(rising ? 1 : -1.65),0,.48);
  wing.released = clamp(wing.released + STEP*(trailing ? 1 : -1.8),0,.32);
  // Ease both directions so a quick correction mid-glide doesn't snap the wings open.
  wing.effort += (wingResponse(wing.held,.48)-wing.effort)*.11;
  wing.sweep += (wingResponse(wing.released,.32)-wing.sweep)*.11;
  wing.phase += STEP*(12.4+13.7*wing.effort-5.6*wing.sweep);
}

export function advance(run, time, controls, feedback) {
  const target = Math.min(run.level.end, tick(time));
  const first = run.effects.length;
  // Integrate the wingbeat on the input clock, independently of physics and display FPS.
  const tern = run.level.project.scenes[0].bird === "arctic-tern";
  while (run.frame < target) {
    step(run, controls(run.frame + 1));
    if (tern) advanceWings(run);
  }
  for (let i = first; i < run.effects.length; i++) {
    const effect = run.effects[i];
    if (time - effect.t < .12) feedback?.(effect);
  }
  run.effects = run.effects.filter(effect => time - effect.t < (effect.type === "diamond" ? DIAMOND_DURATION : .65));
  run.lyrics = run.lyrics.filter(line => time - line.end < LYRIC_HOLD + LYRIC_FADE);
}

export function firstMiss(run) {
  for (const item of run.level.targets) {
    if (item.at < run.from) continue;
    if (run.results.get(item.id) !== item.score) return item;
    for (const mark of item.marks) if (run.results.get(mark.id) !== mark.score) return mark;
  }
  return null;
}
