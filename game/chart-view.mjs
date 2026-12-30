import { WIDTH, HEIGHT, PLAYER, TOP, BOTTOM, midpoint } from "./project.mjs";

export function chartView(overhead, cursor, seconds) {
  const size = overhead ? HEIGHT : WIDTH;
  const anchor = overhead ? 135 : PLAYER;
  const laneScale = overhead ? 1.65 : 1;
  const rate = size / seconds;
  const axisAt = time => anchor + (time-cursor)*rate;
  const timeAt = axis => cursor + (axis-anchor)/rate;
  const screen = (axis,lane) => overhead
    ? { x:WIDTH*.5+(lane-midpoint)*laneScale, y:HEIGHT-axis }
    : { x:axis, y:lane };
  const chart = (x,y) => overhead
    ? { axis:HEIGHT-y, lane:midpoint+(x-WIDTH*.5)/laneScale }
    : { axis:x, lane:y };
  return {
    overhead, size, anchor, laneScale, rate, axisAt, timeAt, screen, chart,
    from:timeAt(0), until:timeAt(size),
    left:screen(0,TOP).x, right:screen(0,BOTTOM).x,
  };
}
