import { WIDTH, HEIGHT } from "./project.mjs";

export function topCamera(degrees) {
  const pitch = degrees * Math.PI / 180;
  const scale = 1.16;
  return {
    pitch, c:scale, b:-scale * Math.sin(pitch),
    x:WIDTH / 2, y:HEIGHT * .73,
    depth:degrees === 90 ? 0 : Math.cos(pitch) / 374,
  };
}

// Ground coordinates use forward distance and lateral distance from the flight lane.
export function projectGround(view, forward, lateral) {
  const depth = 1 + forward * view.depth;
  return { x:view.x + lateral * view.c / depth, y:view.y + forward * view.b / depth };
}

export function groundDistance(view, screenY) {
  const rise = view.y - screenY;
  return rise / (-view.b - rise * view.depth);
}
