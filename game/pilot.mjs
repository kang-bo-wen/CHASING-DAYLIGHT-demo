import { isArea, passive, areaWidth, STEP, TOP, BOTTOM, clamp, tick, yOn, sceneAt, flightMode } from "./project.mjs";
import { compile, newRun, step, DIVE, STEER_LEFT, STEER_RIGHT, availableDash, deadline, zone, isVerticalDash, isDashing, firstMiss, maxScore, dashDuration } from "./level.mjs";

function weight(run, goal, obstacle) {
  const time = run.frame * STEP;
  if (obstacle && run.frame < obstacle.last) {
    const remaining = Math.min(.25, obstacle.end - time);
    const predicted = clamp(run.y + run.vy * remaining, TOP, BOTTOM);
    const clearance = Math.abs(predicted - (obstacle.obstacleY ?? yOn(obstacle, obstacle.end))) - (obstacle.radius ?? 38);
    const safety = clearance < 0 ? clearance * 160 : Math.min(20, clearance);
    return run.score * 5 + safety + Math.min(18, Math.abs(run.y - predicted) * .25);
  }
  const region=run.level.areas.find(o=>!passive(o) && o.end>time && o.at<time+.5);
  const regionPenalty=region?Math.max(0,Math.abs(run.y+run.vy*.08-yOn(region,time+.08))-areaWidth(region,time+.08)*.55):0;
  if (!goal || (region && goal.at-time>.55)) return run.score*5-regionPenalty;
  const remaining = Math.max(0, goal.at - time);
  const approaching = goal.type === "board" && isVerticalDash(goal) && run.board !== goal && time < zone(goal).end;
  const height = approaching ? goal.y + (goal.direction === "up" ? 37 : -40) : yOn(goal, goal.at);
  const predicted = run.y + run.vy * Math.min(.21, remaining);
  const reached = run.results.get(goal.id) >= 0 || run.rail?.item === goal;
  return run.score * 5 - regionPenalty + (reached ? 400 : 0) - Math.abs(predicted - height) * .43
    + (run.board === goal && isDashing(run, time) ? 35 : 0);
}

export function search(project, time, y, width = 72) {
  const level = compile(project);
  const start = tick(time);
  const targets = level.targets.filter(item => item.at >= time && item.type !== "obstacle" && !isArea(item.type) && !item.attachment);
  const marks = new Set(targets.flatMap(item => item.marks.map(mark => mark.frame)));
  let states = [{ run: newRun(level, time, y), link: null }];
  let next = 0, nextObstacle = 0;
  for (let from = start; from <= level.end; from += 6) {
    while (targets[next] && deadline(targets[next]) < from) next++;
    const goal = targets[next];
    const zoneAhead=level.areas.some(o=>!passive(o) && o.last>=from && o.first<from+60);
    const choices = [];
    const end = Math.min(from + 5, level.end);
    const top = flightMode(sceneAt(level.project, from * STEP + 1e-8)) === "top";
    const drive = top ? [0, STEER_LEFT, STEER_RIGHT] : [0, 1, DIVE];
    while (level.obstacles[nextObstacle]?.last < from) nextObstacle++;
    const upcoming = level.obstacles[nextObstacle];
    const obstacle = upcoming && tick(upcoming.obstacleTime ?? upcoming.end) - from <= tick(1.2) ? upcoming : null;
    const boardInRange = level.boards.some(board => {
      const area = zone(board);
      return area.start - area.lead <= end * STEP && area.end >= from * STEP;
    });
    for (const state of states) {
      const release = state.run.rail?.item.release;
      const canExit = release && from >= tick(release.start);
      const controls = state.run.rail ? (canExit ? drive : [0]) : (goal || obstacle || zoneAhead || top ? drive : [0, 1]);
      for (const control of controls) {
        const options = [Infinity];
        if (boardInRange) options.push(from, Math.max(from, end - 1));
        for (const attempt of options) {
          const run = { ...state.run, areas:new Map(state.run.areas), results: new Map(state.run.results), effects: [] };
          let dashUsed = false, dashFrame = -1;
          for (let f = from; f <= end; f++) {
            let input = control | (marks.has(f) ? 4 : 0);
            if (f >= attempt && !dashUsed && availableDash(run, f * STEP)) {
              dashFrame = f;
              dashUsed = true;
              input |= 2;
            }
            step(run, input);
          }
          choices.push({ run, link: { from, end, control, dashFrame, previous: state.link }, rank: weight(run, goal, obstacle) });
        }
      }
    }
    choices.sort((a, b) => b.rank - a.rank);
    const buckets = new Set();
    states = choices.filter(({ run }) => {
      const key = [Math.round(run.y / 9), Math.round(run.vy / 48), run.lift, run.diving, run.direction, run.rail?.item.id,
        run.rail?.start, top ? Math.round(run.heading * 24) : 0, top ? Math.round(run.bank * 7) : 0,
        run.dash > from * STEP - dashDuration(run.board) ? Math.round(run.dash * 50) : 0,
        isDashing(run, run.frame * STEP) ? run.board?.id : null, run.score, run.firstCollision].join("/");
      if (buckets.has(key)) return false;
      buckets.add(key);
      return buckets.size <= (goal || obstacle || zoneAhead ? width : 2);
    });
  }
  const best = states.sort((a, b) => b.run.score - a.run.score
    || Number(a.run.firstCollision !== null) - Number(b.run.firstCollision !== null))[0];
  const inputs = new Uint8Array(level.end - start + 1);
  for (let link = best.link; link; link = link.previous) {
    inputs.fill(link.control, link.from - start, link.end - start + 1);
    if (link.dashFrame >= 0) inputs[link.dashFrame - start] |= 2;
  }
  for (const mark of marks) if (mark >= start && mark <= level.end) inputs[mark - start] |= 4;
  const miss = firstMiss(best.run);
  return { inputs, start, score: best.run.score, max: maxScore(level, time), miss: miss?.at ?? null };
}

if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
  self.onmessage = ({ data }) => {
    try {
      const { project, time, y } = data;
      let result = search(project, time, y, 48);
      if (result.miss !== null) result = search(project, time, y, 112);
      self.postMessage(result, [result.inputs.buffer]);
    } catch (error) {
      self.postMessage({ error: error.message });
    }
  };
}
