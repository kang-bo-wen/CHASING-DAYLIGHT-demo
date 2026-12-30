import { STEP, SPEED, TOP, BOTTOM, clamp, tick, validateProject, isRail, diamondShape, isLyricCarrier, hasSlideColor, yOn, objectEnd, sceneTransitions, railRelease, midpoint, FLIGHT_SCALE, CLIMB_SPEED, flightRoomAt, normalizeProject } from "./project.mjs";

import { pointFinish, cloudDefaults, isBeat, feedbackDuration, areaWidth, isArea, passive, railPieces, isBody, orbitHeight } from "./project.mjs";
export { DIAMOND_DURATION } from "./project.mjs";
const scale = FLIGHT_SCALE;
const brake = 1575 * 1.3 * scale;
export const DIVE = 8;
export const STEER_LEFT = 16, STEER_RIGHT = 32;
const DIVE_SPEED = 960;
const DIVE_ACCELERATION = 3600;
const DIVE_RECOVERY = .14;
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
const POINT_REACH = 42;
export const CHECK_WINDOW = 7;
export const BOARD_HALF_LENGTH = 62;
export const BOARD_HALF_THICKNESS = 4;
export const LYRIC_HOLD = .14;
export const LYRIC_FADE = .84;
const DASH_BUFFER = .075;
const DASH_CHAIN_DELAY = .075;
export const isDashing = (flight, t) => t >= flight.dash && t < flight.dash + dashDuration(flight.board) - 1e-9;
const verticalSpeed = board => board.direction === "up" ? -540 : 590;
const wordSegments = new Intl.Segmenter(undefined, { granularity: "word" });
const glyphSegments = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function lyricGlyphs(item, end, onsets = []) {
  if (!isLyricCarrier(item.type) || !item.lyrics?.trim() || end <= item.at) return [];
  const words = [];
  let prefix = "";
  for (const { segment } of wordSegments.segment(item.lyrics.trim().replace(/\s+/gu, " "))) {
    if (segment === " " || /^[\p{Ps}\p{Pi}]+$/u.test(segment)) prefix += segment;
    else if (!prefix && /^[\p{Pe}\p{Pf}，。！？、；：,.!?;:]+$/u.test(segment) && words.length) words[words.length - 1] += segment;
    else {
      words.push(prefix + segment);
      prefix = "";
    }
  }
  if (prefix) words.push(prefix);
  const cues = words.map(text => {
    const glyphs = Array.from(glyphSegments.segment(text), part => part.segment);
    const weight = glyphs.reduce((sum, glyph) => sum + (glyph === " " ? 0 : /^[\x00-\x7f]$/u.test(glyph) ? .56 : 1), .55);
    return { glyphs, weight };
  });
  const duration = end - item.at;
  const total = cues.reduce((sum, cue) => sum + cue.weight, 0);
  const vocalOnsets = item.lyricTiming === "auto"
    ? onsets.filter(time => time >= item.at && time < end) : [];
  let elapsed = 0;
  const starts = cues.map((cue, index) => {
    const time = vocalOnsets.length >= Math.min(2, cues.length)
      ? vocalOnsets[Math.round(index * (vocalOnsets.length - 1) / Math.max(1, cues.length - 1))]
      : item.at + elapsed * duration / total;
    elapsed += cue.weight;
    return time;
  });
  return cues.flatMap(({ glyphs }, index) => {
    const start = starts[index], stop = starts[index + 1] ?? end;
    const count = glyphs.filter(text => text !== " ").length;
    const interval = Math.min((stop - start) / count, .105);
    let position = 0;
    return glyphs.map(text => ({ text, time: start + (text === " " ? position : position++) * interval }));
  });
}

export function compile(project, lyricTiming = {}) {
  project = validateProject(normalizeProject(project));
  const chart = project.version === 2 ? project : undefined;
  const targets = project.objects.filter(item => item.at >= project.start && objectEnd(item) <= project.end)
    .flatMap(item=>railPieces(item,project.bpm))
    .map(item => {
      const end = objectEnd(item);
      const release = railRelease(item, project.bpm);
      const lyricEnd = isRail(item.type) ? release?.start ?? end
        : Math.min(project.end, item.at + (item.lyricDuration ?? .82));
      return {
        ...(item.type==="cloud"?cloudDefaults:item.type==="point"?pointFinish:{}), ...item, end, release, first: tick(item.at), last: tick(end),
        beat:60/project.bpm,
        feedbackSeconds: feedbackDuration(item,project.bpm),
        sampleCount:item.type==="cluster"?Math.max(1,Math.ceil((end-item.at)*project.bpm/60*item.division-1e-8)):0,
        lyricEnd, lyricGlyphs: lyricGlyphs(item, lyricEnd, lyricTiming.onsets),
        marks: (item.marks ?? []).map(mark => ({ ...mark, at: item.at + mark.offset, frame: tick(item.at + mark.offset) }))
          .sort((a, b) => a.frame - b.frame),
      };
    }).sort((a, b) => a.first - b.first);
  // Keep internal section identifiers distinct from user-defined object and mark IDs.
  const ids=new Set(project.objects.flatMap(item=>[item.id,...(item.marks??[]).map(m=>m.id)]));
  for(const part of targets) if(part.sourcePath && part.id!==part.sourcePath.id) {
    while(ids.has(part.id)) part.id+="/";
    ids.add(part.id);
  }
  const byId=new Map(targets.map(o=>[o.id,o]));
  for(const point of targets) if(point.attachment) {
    const rail=byId.get(point.attachment.rail);
    if(!rail) { delete point.attachment; continue; }
    point.y=yOn(rail,point.at);
    (rail.attached??=[]).push(point);
  }
  // Derive visual relationships at compile time. No extra playable targets.
  let nextCloud, nextPoint;
  for(let i=targets.length-1;i>=0;i--) {
    const o=targets[i];
    if(o.type==="cloud") nextCloud=o;
    if(o.type==="string" && o.stringWake==="cloud" && nextCloud && nextCloud.at-o.at<=2*o.beat) {
      o.outlet={at:nextCloud.at,y:nextCloud.y,color:nextCloud.color,radius:nextCloud.thickness/2};
    }
    if(o.type!=="point") continue;
    if(o.attachment) { nextPoint=undefined; continue; }
    const gap=nextPoint?nextPoint.at-o.at:Infinity;
    o.clearance=clamp(gap*SPEED*.67,10,140);
    if(nextPoint && gap>0 && gap<=o.beat+1e-6 && o.material===nextPoint.material &&
      o.color===nextPoint.color && o.resonance!=="off" && o.resonance===nextPoint.resonance &&
      Math.abs(o.y-nextPoint.y)<=145 && o.sceneId===nextPoint.sceneId) {
      nextPoint.predecessor={id:o.id,at:o.at,y:o.y,opacity:o.opacity??100};
    }
    nextPoint=o;
  }
  const transitions = sceneTransitions(project);
  const cliffObstacles = chart ? [] : project.scenes.flatMap(scene => (scene.cliffRocks ?? []).map(rock => ({
    ...rock,
    type: "obstacle",
    sceneId: scene.id,
    color: rock.color ?? "#667c83",
    score: 0,
    size: rock.size ?? 56,
    angle: rock.angle ?? 0,
    hitPenalty: rock.hitPenalty ?? 100,
    hitRate: rock.hitRate ?? 85,
    hitDuration: rock.hitDuration ?? .25,
    hitPitch: rock.hitPitch ?? "bend",
    first: tick(rock.at),
    last: tick(rock.at),
  })));
  const obstacles = [...targets.filter(item => item.type === "obstacle" || item.release?.obstacle), ...cliffObstacles]
    .map(item => item.type === "obstacle" ? {
      ...item, obstacleTime: item.at, obstacleY: item.y, radius: item.radius ?? item.size,
      penalty: item.hitPenalty, rate: item.hitRate / 100, duration: item.hitDuration, bend: item.hitPitch === "bend",
    } : {
      ...item, obstacleTime: item.end, obstacleY: yOn(item, item.end), radius: item.release.radius,
      penalty: item.release.penalty, rate: item.release.rate, duration: item.release.duration, bend: item.release.bend,
    }).sort((a, b) => a.obstacleTime - b.obstacleTime);
  return { project, chart, targets, areas:targets.filter(o=>isArea(o.type)), obstacles, boards: targets.filter(item => item.type === "board"), transitions,
    end: tick(project.end) };
}

export function newRun(level, time = level.project.start, y = level.project.startY) {
  const targets=level.targets.filter(o=>!isArea(o.type) && !o.attachment);
  const orbits=level.targets.filter(o=>o.attachment?.style==="orbit" && o.at>=time);
  const first = targets.findIndex(item => item.at + 1e-7 >= time);
  const obstacle = level.obstacles.findIndex(item => tick(item.obstacleTime) >= tick(time));
  return { level, targets, orbits, orbitCursor:0, areaCursor:0, from: time, frame: tick(time) - 1, y, vy: 0, lift: false, diving: false, diveBlend: 0, diveRecovery: 0, dash: -Infinity, board: null, dashInputUntil: -Infinity,
    areas:new Map(), rail: null, railTrails: [], lyrics: [], direction: 0, impact: null, firstCollision: null,
    room: flightRoomAt(level.project, time), heading: 0, bank: 0, wall: 0,
    obstacleCursor: obstacle < 0 ? level.obstacles.length : obstacle,
    cursor: first < 0 ? targets.length : first, score: 0, results: new Map(), effects: [] };
}

export function impactRate(run, time) {
  const impact = run.impact;
  if (!impact || time >= impact.t + impact.duration) return 1;
  const progress = clamp((time - impact.t) / impact.duration, 0, 1);
  const ease = progress * progress * (3 - 2 * progress);
  return impact.rate + (1 - impact.rate) * ease;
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

// Count samples in [first, frame). A fractional last beat can round to the
// end boundary, so include it on the last playable tick.
function samplesBefore(o,frame) {
  if(frame<=o.first) return 0;
  if(frame>=o.last) return o.sampleCount;
  return clamp(Math.ceil(((frame-.5)*STEP-o.at)*o.division/o.beat-1e-8),0,o.sampleCount);
}
function areaUnits(o,from) {
  const first=tick(from);
  return o.sampleCount ? o.sampleCount-samplesBefore(o,first) : Math.max(0,o.last-Math.max(first,o.first));
}
export function areaScore(o,from) {
  if(passive(o)) return 0;
  return Math.round(o.score*areaUnits(o,from)/(o.sampleCount||o.last-o.first));
}

export function maxScore(level, from = level.project.start) {
  return level.targets.reduce((sum,item)=>{
    if(isArea(item.type)) return sum+areaScore(item,from);
    if(item.at<from) return sum;
    if(item.attachment) return item.attachment.style==="orbit"?sum+item.score:sum;
    const notes=(item.attached??[]).reduce((n,p)=>n+(p.attachment.style==="orbit"?0:p.score),0);
    return sum+item.score+notes+item.marks.reduce((points,mark)=>points+mark.score,0);
  },0);
}

// Store integer occupied ticks. Entering again never resets the accumulator.
function updateAreas(run,frame,t) {
  const areas=run.level.areas;
  while(run.areaCursor<areas.length && areas[run.areaCursor].last<frame) run.areaCursor++;
  for(let i=run.areaCursor;i<areas.length;i++) {
    const o=areas[i];
    if(o.first>frame) break;
    if(frame>o.last || o.last<=tick(run.from)) continue;
    const prev=run.areas.get(o.id);
    const inside=frame<o.last && Math.abs(run.y-yOn(o,t))<=areaWidth(o,t);
    if(inside!==!!prev?.inside) emit(run,o,inside?"enter":"exit",t,o.shake??0);
    const samples=o.sampleCount?samplesBefore(o,frame+1)-samplesBefore(o,frame):1;
    const hits=(prev?.hits??0)+(inside?samples:0);
    const total=areaUnits(o,run.from);
    const points=total?Math.round(areaScore(o,run.from)*hits/total):0;
    run.score+=points-(prev?.points??0);
    const miss=prev?.miss??(!inside && frame<o.last && samples && !passive(o) && o.score>0?t:undefined);
    run.areas.set(o.id,{hits,points,inside,miss,contact:inside?t:prev?.contact,y:inside?run.y:prev?.y});
    if(frame===o.last) run.results.set(o.id,points);
  }
}

export function deadline(item) {
  return item.last + (isArea(item.type) || isRail(item.type) ? 0 : item.type === "board" && isVerticalDash(item)
    ? Math.ceil(BOARD_HALF_LENGTH / SPEED / STEP) : POINT_WINDOW);
}

function emit(run, item, type, t, strength, y = run.y) {
  run.effects.push({ item, type, t, strength, y });
}

function award(run, item, score, type, t, strength, y) {
  run.results.set(item.id, score);
  run.score += score;
  emit(run, item, type, t, strength, y);
  if (item.lyricGlyphs?.length) {
    const offset = item.lyricTiming === "auto" ? 0 : t - item.at;
    run.lyrics = [...run.lyrics, { item, start: t, end: item.lyricEnd + offset, offset }];
  }
}

function hitBeat(run, item, t, y = run.y) {
  if (diamondShape(item)) award(run, item, item.score, "diamond", t, item.shake ?? 11, item.y);
  else award(run, item, item.score, "point", t, item.shake ?? 0, y);
  if(item.type==="point") {
    const hit=run.effects.at(-1);
    hit.contactY=y;
    hit.incomingVy=run.vy;
  }
}

// Rebuild only the visible echoes when scrubbing, without simulating player input.
export function previewBeats(run, time) {
  for (const item of run.level.targets) {
    if (item.at > time) break;
    if (isBeat(item.type) && time - item.at < item.feedbackSeconds) {
      hitBeat(run, item, item.at, item.y);
    }
  }
}

function softenWall(run, distance, velocity = distance / STEP) {
  if (!distance) return velocity;
  const sign = Math.sign(distance);
  const gap = sign < 0 ? run.y - TOP : BOTTOM - run.y;
  const u = clamp(1 - gap / 106, 0, 1);
  const pressure = u * u * (3 - 2 * u);
  const drag = Math.exp(-10 * pressure * STEP);
  const limit = Math.max(0, gap) * 6.8;
  const safe = sign * Math.min(Math.abs(distance) * drag, limit * STEP);
  run.y = clamp(run.y + safe, TOP, BOTTOM);
  if (pressure > .02) run.wall = sign * Math.max(Math.abs(run.wall), pressure);
  return velocity * sign <= 0 ? velocity : sign * Math.min(Math.abs(velocity) * drag, limit);
}

export function flightInputDirection(input, mode) {
  if (mode === "top") return input & STEER_LEFT ? STEER_LEFT : input & STEER_RIGHT;
  return input & DIVE ? DIVE : input & 1;
}

function startDash(run, t, board) {
  if (!board) return;
  run.board = board;
  run.dash = t;
  run.dashInputUntil = -Infinity;
  emit(run, board, "dash", t, 0);
}

function steerFromAbove(run, t, input, board) {
  run.lift = run.diving = false;
  run.diveBlend = run.diveRecovery = 0;
  startDash(run, t, board);
  if (run.board && isDashing(run, t)) {
    const age = t - run.dash;
    const lateral = isVerticalDash(run.board)
      ? verticalSpeed(run.board) * (dashTravel(age + STEP, run.board) - dashTravel(age, run.board)) : 0;
    run.vy = softenWall(run, lateral);
    run.heading += (Math.atan2(run.vy, SPEED) - run.heading) * (1 - Math.exp(-STEP * 9));
    run.bank *= Math.exp(-STEP * 7);
    return;
  }
  const direction = flightInputDirection(input, "top");
  const steering = direction === STEER_LEFT ? -1 : direction === STEER_RIGHT ? 1 : 0;
  const side = run.y < midpoint ? -1 : 1;
  const gap = side < 0 ? run.y - TOP : BOTTOM - run.y;
  const u = clamp(1 - gap / 123, 0, 1);
  const assist = u * u * (3 - 2 * u);
  const correcting = side * run.heading > 0 || side * steering > 0;
  const requestedBank = steering * (side * steering > 0 ? 1 - assist : 1);
  run.bank += (requestedBank - run.bank) * (1 - Math.exp(-STEP * (correcting ? 8 + assist * 6 : 8)));
  run.heading = clamp(run.heading + run.bank * STEP * 1.54, -.62, .62);
  if (run.heading * side > 0) run.heading *= Math.exp(-STEP * 10 * assist);
  run.vy = softenWall(run, Math.tan(run.heading) * SPEED * STEP);
}

// A bounded current acts on velocity, never directly on position. Blend overlapping
// clouds instead of summing forces, and leave the player's dive authoritative.
function current(run,t) {
  let total=0,guide=0,buoyancy=0,restore=0,transport=0;
  const areas=run.level.areas;
  for(let i=run.areaCursor;i<areas.length;i++) {
    const o=areas[i];
    if(o.at>t) break;
    if(o.type!=="cloud" || passive(o) || o.end<=t) continue;
    const radius=areaWidth(o,t),d=run.y-yOn(o,t),r=Math.abs(d)/radius;
    if(r>=1.18) continue;
    const u=(t-o.at)/(o.end-o.at);
    const ramp=Math.min(.13,(o.end-o.at)*.17);
    const weight=clamp(Math.min((1.18-r)*4,(t-o.at)/ramp,(o.end-t)/ramp),0,1);
    const g=(o.guide+(o.guideEnd-o.guide)*u)*.01;
    const b=(o.buoyancy+(o.buoyancyEnd-o.buoyancy)*u)*.01;
    const edge=(o.barrier+(o.barrierEnd-o.barrier)*u)*.01;
    if(!weight || !(g || b || edge)) continue;
    const h=Math.min(.14,o.beat*.27);
    // Look slightly ahead of the bend to compensate for the bird's inertia.
    const flow=(yOn(o,t+h*1.4)-yOn(o,t-h*.6))/(2*h);
    const pressure=clamp((r-.48)/.52,0,1)**2;
    total+=weight;
    guide+=weight*g;
    buoyancy+=weight*b;
    transport+=weight*g*clamp(flow-4.6*d,-420,480);
    restore-=weight*edge*pressure*Math.sign(d)*1370;
  }
  if(!total) return null;
  const norm=Math.max(1,total);
  return {guide:guide/norm, buoyancy:buoyancy/norm, restore:restore/norm, transport:transport/norm};
}

function move(run, t, input, board) {
  if (run.room?.mode === "top") return steerFromAbove(run, t, input, board);
  const lift = Boolean(input & 1) && !(input & DIVE);
  const diving = Boolean(input & DIVE);
  const wasDiving = run.diving;
  run.diving = diving;
  run.diveBlend = clamp(run.diveBlend + STEP * (diving ? 6 : -3.5), 0, 1);
  if (wasDiving && !diving) run.diveRecovery = DIVE_RECOVERY;
  run.diveRecovery = Math.max(0, run.diveRecovery - STEP);
  const flow=diving || isDashing(run,t) || board || !run.level.areas.length ? null : current(run,t);
  if (!lift && run.lift && !flow) run.vy = Math.max(0, run.vy);
  run.lift = lift;
  startDash(run, t, board);
  const vy = run.vy;
  let distance;
  if (run.board && isDashing(run, t)) {
    const age = t - run.dash;
    const travel = dashTravel(age + STEP,run.board) - dashTravel(age,run.board);
    distance = isVerticalDash(run.board) ? verticalSpeed(run.board) * travel : 0;
    run.vy = distance / STEP;
  } else if (diving) {
    const next = vy + (DIVE_SPEED - vy) * Math.min(1, DIVE_ACCELERATION * STEP / DIVE_SPEED);
    run.vy = next;
    distance = (vy + next) * STEP / 2;
  } else if(flow) {
    const gravity=1680*scale*(1-flow.buoyancy);
    const drive=lift?-1980*scale:gravity;
    const drag=flow.guide*(lift?4.5:11);
    const acceleration=drive+flow.restore+(lift?4.5:11)*flow.transport-drag*vy;
    run.vy=clamp(vy+STEP*clamp(acceleration,-3500,3500),-CLIMB_SPEED,505*scale);
    distance=(vy+run.vy)*STEP/2;
  } else if (lift) {
    const duration = Math.min(STEP, Math.max(0, vy) / brake);
    const slower = vy - duration * brake;
    run.vy = Math.max(-340 * scale, slower - (STEP - duration) * 1700 * scale * 1.3);
    distance = (vy + slower) * duration / 2 + (slower + run.vy) * (STEP - duration) / 2;
  } else if (run.diveRecovery > 0) {
    const terminal = 505 * scale;
    run.vy = vy + (terminal - vy) * .12;
    distance = (vy + run.vy) * STEP / 2;
  } else {
    run.vy = Math.min(505 * scale, vy + 1680 * scale * STEP);
    distance = (vy + run.vy) * STEP / 2;
  }
  const angle = run.room.angle * Math.PI / 180;
  const climb = Math.atan2(CLIMB_SPEED, SPEED), dive = Math.atan2(DIVE_SPEED, SPEED);
  const min = -SPEED * Math.tan(Math.min(climb, climb - angle));
  const max = SPEED * Math.tan(Math.min(dive, dive + angle));
  const dash = isDashing(run, t);
  const speed = dash ? run.vy : clamp(run.vy, min, max);
  run.vy = softenWall(run, dash ? distance : clamp(distance, min*STEP, max*STEP), speed);
}

function leaveRail(run, end) {
  if (run.rail && hasSlideColor(run.rail.item.type)) {
    run.railTrails = [...run.railTrails.filter(trail => trail.end >= end - .8), { ...run.rail, end }];
  }
  run.rail = null;
}

function settleRailScore(run, frame) {
  const { item, start } = run.rail;
  if (run.results.has(item.id)) return;
  const scoreEnd = item.release ? tick(item.release.start) : item.last;
  const fraction = clamp((Math.min(frame, scoreEnd) - start) / (scoreEnd - item.first), 0, 1);
  const score = Math.round(item.score * fraction);
  run.results.set(item.id, score);
  run.score += score;
}

function finishRail(run, frame, t) {
  const { item } = run.rail;
  settleRailScore(run, frame);
  if (frame === item.last) emit(run, item, "lineEnd", t, 0);
  leaveRail(run, t);
}

function collectAttached(run,rail,t) {
  for(const point of rail.attached??[]) {
    if(point.first>run.frame) break;
    if(point.first===run.frame && !run.results.has(point.id)) hitBeat(run,point,t,point.y);
  }
}

// Resolve rail entry first, even when the chart lists the child before its
// carrier. An independent hit uses the floating height and normal beat window.
function collectOrbits(run,t) {
  const {orbits,frame}=run;
  for(let i=run.orbitCursor;i<orbits.length && orbits[i].first<=frame;i++) {
    const point=orbits[i];
    const expired=frame>deadline(point);
    if(!run.results.has(point.id)) {
      const y=point.y+orbitHeight(point.y,point.attachment);
      if(expired) {
        run.results.set(point.id,-1);
        emit(run,point,"miss",t,0,y);
      } else if(!run.rail && Math.abs(run.y-y)<=POINT_REACH) {
        hitBeat(run,{...point,y},t);
        run.effects.at(-1).tetherY=point.y;
      }
    }
    if(i===run.orbitCursor && run.results.has(point.id)) run.orbitCursor++;
  }
}

function followRail(run, t, input) {
  const { item } = run.rail;
  run.y = yOn(item, t);
  collectAttached(run,item,t);
  run.vy = clamp((run.y - yOn(item, t - STEP)) / STEP, -CLIMB_SPEED, 505 * scale);
  if (run.room?.mode === "top") {
    run.heading = clamp(Math.atan2(run.vy, SPEED), -.62, .62);
    run.bank *= Math.exp(-STEP * 9);
  }
  if (item.release && run.frame >= tick(item.release.start)) settleRailScore(run, run.frame);
  if (input & 4) {
    let best;
    for (const mark of item.marks) {
      if (run.results.has(mark.id) || Math.abs(mark.frame - run.frame) > CHECK_WINDOW) continue;
      if (!best || Math.abs(mark.frame - run.frame) < Math.abs(best.frame - run.frame)) best = mark;
    }
    if (best) award(run, {...best,color:item.slideColor??item.color,checkFx:item.checkFx,sceneId:item.sceneId,
      feedbackSeconds:item.feedbackSeconds,feedbackPower:item.feedbackPower},best.score,"check",t,item.checkShake);
  }
  if (item.frequency > 0 && Math.floor((t - item.at) * item.frequency) > Math.floor((t - STEP - item.at) * item.frequency)) {
    emit(run, item, "pulse", t, item.shake);
  }
  if (run.frame >= item.last) {
    finishRail(run, item.last, item.end);
  }
}

function endLyrics(run, t) {
  const line = run.lyrics.findLast(line => line.item === run.rail?.item);
  if (line) line.end = Math.min(line.end, t);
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
  const speed = (run.y - before) / Math.max(STEP * .05, end - start);
  if (Math.abs(speed) < 1e-6) return null;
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
  const { targets }=run;
  const { transitions }=run.level;
  const room = flightRoomAt(run.level.project, t + 1e-8);
  if (room.mode !== run.room.mode) {
    run.vy = run.heading = run.bank = run.wall = 0;
    run.lift = run.diving = false;
    run.diveBlend = run.diveRecovery = 0;
    run.dash = run.dashInputUntil = -Infinity;
    run.board = null;
    run.direction = flightInputDirection(input, room.mode);
  }
  run.room = room;
  run.wall *= Math.exp(-STEP * 4);
  const direction = flightInputDirection(input, run.room?.mode);
  const pressedDirection = direction !== run.direction ? direction : 0;
  run.direction = direction;
  const takeover = transitions.find(tr => tr.mode === "takeover" && frame >= tick(tr.start) && frame < tick(tr.end));
  if (takeover) {
    if (run.rail?.item.last === frame) followRail(run, t, input);
    endLyrics(run, t);
    leaveRail(run, t - STEP);
    run.dash = -Infinity;
    run.dashInputUntil = -Infinity;
    run.board = null;
    run.y += ((TOP + BOTTOM) / 2 - run.y) * .024;
    run.vy = 0;
    run.lift = run.diving = false;
  } else {
    if (input & 2) run.dashInputUntil = t + DASH_BUFFER;
    const board = t <= run.dashInputUntil ? availableDash(run, t) : null;
    const onRail = Boolean(run.rail);
    const release = run.rail?.item.release;
    const detaching = release && pressedDirection && frame >= tick(release.start) && frame < run.rail.item.last;
    if (onRail) followRail(run, t, input);
    const leftRail = onRail && !run.rail;
    if ((board || detaching) && run.rail) {
      endLyrics(run, t);
      finishRail(run, frame, t);
      if (detaching && !board) run.lift = false;
    }
    if (board || !onRail || leftRail || detaching) {
      before = run.y;
      move(run, t, input, board);
    }
  }

  if (run.room?.mode === "top" && takeover) {
    run.heading *= Math.exp(-STEP * 6);
    run.bank *= Math.exp(-STEP * 6);
  }


  if(!takeover) updateAreas(run,frame,t);
  const { obstacles } = run.level;
  while (run.obstacleCursor < obstacles.length && obstacles[run.obstacleCursor].last <= frame) {
    const item = obstacles[run.obstacleCursor++];
    if (takeover || Math.abs(run.y - item.obstacleY) > item.radius) continue;
    const { penalty, rate, duration, bend } = item;
    const incomingVy = run.vy;
    run.score -= penalty;
    run.vy *= .35;
    run.heading *= .48;
    run.bank *= .46;
    run.firstCollision ??= item.obstacleTime;
    run.impact = { t, rate, duration, bend };
    emit(run, item, "obstacleHit", t, item.shake??14);
    run.effects.at(-1).incomingVy = incomingVy;
  }

  while (run.cursor < targets.length && deadline(targets[run.cursor]) < frame) {
    const item = targets[run.cursor++];
    if (isArea(item.type) || item.type === "obstacle") continue;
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
    if (isArea(item.type) || item.type === "obstacle" || run.results.has(item.id) || deadline(item) < frame) continue;
    if (item.type === "board") {
      const contact = boardContact(run, item, before, t);
      if (contact !== null) {
        award(run, item, item.score, "boardBreak", t, item.shake??12);
        const impact = run.effects.at(-1);
        impact.dash = run.dash;
        impact.contact = contact;
      }
      continue;
    }
    if (item.first > frame) continue;
    if (isRail(item.type)) {
      if (isDashing(run, t) && !run.results.has(run.board.id)) continue;
      const entryEnd = item.release ? tick(item.release.start) : item.last;
      if (!run.rail && frame < entryEnd && Math.abs(run.y - yOn(item, t)) <= 46) {
        run.rail = { item, start: frame };
        run.diving = false;
        if (item.lyricGlyphs.length) {
          const start = frame === item.first ? item.at : t;
          run.lyrics = [...run.lyrics, { item, start, end: item.lyricEnd ?? item.end }];
        }
        run.y = yOn(item, t);
        collectAttached(run,item,t);
        run.vy = 0;
        const perfect = hasSlideColor(item.type) && frame === item.first;
        emit(run, item, perfect ? "perfect" : "line", t, item.shake??7, perfect ? item.y : run.y);
      }
    } else if (Math.abs(run.y - item.y) <= (isBody(item.type)?item.span/2:POINT_REACH)) {
      hitBeat(run, item, t);
    }
  }
  collectOrbits(run,t);
}

function wingResponse(elapsed, duration) {
  const u = clamp((elapsed-.07)/(duration-.07),0,1);
  return u*u*(3-2*u);
}

// Keep the stroke continuous across taps. Only sustained pressure drives a full beat.
function advanceWings(run) {
  const wing = run.wing ??= { phase:(run.frame-1)*STEP*12.4, held:0, released:0, effort:0, sweep:0, railBlend:0, railBank:0 };
  const flying = !run.rail && !isDashing(run,run.frame*STEP);
  const item = run.rail?.item;
  let bank = 0;
  if (item) {
    const time = run.frame * STEP;
    const left = Math.max(item.at, time - .08);
    const right = Math.min(item.end, time + .08);
    if (right > left) {
      const angle = Math.atan2(yOn(item, right) - yOn(item, left), (right - left) * SPEED);
      bank = clamp(angle * .72, -.34, .34);
    }
  }
  wing.railBlend += (Number(Boolean(item)) - wing.railBlend) * .085;
  wing.railBank += (bank - wing.railBank) * .085;
  const rising = flying && run.lift;
  const trailing = flying && !rising && run.vy > 0;
  wing.held = clamp(wing.held + STEP*(rising ? 1 : -1.65),0,.48);
  wing.released = clamp(wing.released + STEP*(trailing ? 1 : -1.8),0,.32);
  // Ease both directions so a quick correction mid-glide doesn't snap the wings open.
  wing.effort += (wingResponse(wing.held,.48)-wing.effort)*.11;
  wing.sweep += (wingResponse(wing.released,.32)-wing.sweep)*.11;
  wing.phase += STEP*(12.4+13.7*wing.effort-5.6*wing.sweep);
}

// Visual history only. Track distance on the simulation clock so a slow frame
// or a change in music speed cannot move the wake away from the bird.
function advanceAir(run) {
  const t = run.frame * STEP;
  const air = run.air ??= { distance:t-STEP, path:[] };
  const dash = isDashing(run,t);
  const forward = dash && run.board && !isVerticalDash(run.board);
  const age = t-run.dash;
  air.distance += forward
    ? dashTravel(age+STEP,run.board)-dashTravel(age,run.board)
    : STEP * (1 + .75*run.diveBlend);
  if (dash) {
    air.path.length = 0;
    if(air.wake) air.wake.length=0;
    return;
  }
  if(run.level.areas.length) {
    const wake=air.wake??=[];
    if(run.frame%2===0) wake.push({y:run.y,t,phase:run.wing.phase,effort:run.wing.effort,dive:run.diveBlend});
    if(wake.length>66) wake.shift();
  }
  air.path.push({ distance:air.distance, y:run.y, time:t });
  while ((air.distance-air.path[0].distance)*SPEED > 155) air.path.shift();
}

export function advance(run, time, controls, feedback) {
  const target = Math.min(run.level.end, tick(time));
  const first = run.effects.length;
  // Integrate the wingbeat on the input clock, independently of physics and display FPS.
  while (run.frame < target) {
    step(run, controls(run.frame + 1));
    advanceWings(run);
    if (run.level.chart) advanceAir(run);
  }
  for (let i = first; i < run.effects.length; i++) {
    const effect = run.effects[i];
    if (time - effect.t < .12) feedback?.(effect);
  }
  run.effects = run.effects.filter(({t,type,item})=>{
    const echoes=type==="boardBreak" && item.boardMode==="pierce"?(item.layers-1)*item.interval*item.beat:0;
    const wake=type==="point" && item.type==="string" && item.stringWake!=="off" && item.stringWake
      ? (item.outlet?item.outlet.at-t+.36:.76) : 0;
    return time-t<Math.max(wake,echoes+((type==="pulse" || (type==="miss" && !item.missFx)) ? .65 : Math.max(.65,item.feedbackSeconds??0)));
  });
  run.lyrics = run.lyrics.filter(line => time - line.end < LYRIC_HOLD + LYRIC_FADE);
}

export function firstMiss(run) {
  let first=run.firstCollision===null?null:{at:run.firstCollision,type:"obstacle"};
  function consider(item) {
    if(!first || item.at<first.at) first=item;
  }
  for(const item of run.level.targets) {
    if(isArea(item.type)) {
      const lost=run.areas.get(item.id)?.miss;
      if(lost!==undefined) consider({...item,at:lost});
      continue;
    }
    if(item.at<run.from || item.type==="obstacle") continue;
    if(item.attachment) {
      if(item.attachment.style==="orbit" && !(run.results.get(item.id)>=0)) consider(item);
      continue;
    }
    for(const point of item.attached??[]) if(point.attachment.style==="node" && !run.results.has(point.id)) consider(point);
    if(run.results.get(item.id)!==item.score) consider(item);
    for(const mark of item.marks) if(run.results.get(mark.id)!==mark.score) consider(mark);
  }
  return first;
}
