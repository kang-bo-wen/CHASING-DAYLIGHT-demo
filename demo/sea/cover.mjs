import { paintSunset } from "./sea-art.mjs";

function tern(ctx, t) {
  const fill = (color, path) => {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
  };
  const wing = Math.sin(t * 1.7);
  ctx.save();
  ctx.rotate(-.085 + .025 * Math.sin(t));
  // Far wing, shaded by the body.
  ctx.save();
  ctx.transform(1, 0, 0, 1 + wing * .08, 0, 0);
  fill("#747895", "M42 -3 Q67 42 104 63 Q61 111 -54 133 Q-12 112 21 78 Q-4 58 -15 10Z");
  fill("#d8cfda", "M39 1 Q70 42 104 63 Q71 97 -24 125 L56 77 Q23 69 9 21Z");
  fill("#fff0d7", "M43 2 Q73 40 104 63 L69 83 Q102 61 82 54Z");
  fill("#bbb9cb", "M53 80 L-37 129 L23 91 L0 101 L26 79 L4 48Z");
  ctx.restore();
  // Long, forked streamers.
  fill("#fcf4ea", "M-32 -7 Q-126 13 -244 -19 Q-192 6 -100 13 Q-176 32 -240 84 Q-155 34 -32 18Z");
  fill("#acb2cb", "M-33 8 Q-127 11 -215 68 Q-144 34 -47 22Z");
  fill("#e2deeb", "M-58 0 Q-154 12 -221 -10 Q-153 15 -77 12Z");
  const body = ctx.createLinearGradient(0, -34, 4, 38);
  body.addColorStop(0, "#fffbdc");
  body.addColorStop(.45, "#fffdf2");
  body.addColorStop(1, "#bdbbd0");
  fill(body, "M-102 12 Q-38 -6 6 -19 Q50 -27 81 -27 Q115 -49 139 -16 Q123 4 103 8 Q55 51 -20 28Z");
  fill("#e6e1ea", "M-81 12 Q-21 15 16 3 Q62 23 99 4 Q51 43 -21 26Z");
  fill("#fff6d9", "M59 -22 Q119 -54 139 -16 L128 -9 Q98 -9 85 -4Z");
  fill("#17233c", "M68 -23 Q110 -58 139 -16 L126 -11 Q97 -19 82 -4Z");
  fill("#ffad68", "M126 -13 L139 -17 L184 -10 L137 -6Z");
  fill("#d44b37", "M126 -13 L184 -10 L136 -6 L126 -10Z");
  fill("#fff", "M106 -17a4 4 0 1 0 8 0a4 4 0 1 0 -8 0");
  fill("#121d31", "M107 -17a3.6 3.6 0 1 0 7.2 0a3.6 3.6 0 1 0 -7.2 0");
  fill("#fff", "M111 -19a1 1 0 1 0 2 0a1 1 0 1 0 -2 0");
  // Near wing and the layered edges of its flight feathers.
  ctx.scale(1, 1 + wing * .045);
  const light = ctx.createLinearGradient(-90, -165, -32, 14);
  light.addColorStop(0, "#fff3dc");
  light.addColorStop(.54, "#fffdf8");
  light.addColorStop(1, "#c5c8d8");
  fill(light, "M-32 9 Q-73 -49 -66 -95 Q-130 -158 -240 -208 Q-83 -180 -7 -125 Q18 -71 57 -18 Q15 13 -32 9");
  fill("#7986a5", "M-240 -208 Q-163 -183 -72 -139 L-125 -155 L-87 -127 L-128 -151 L-105 -131 Q-170 -177 -240 -208");
  fill("#a4adc4", "M-201 -191 Q-143 -170 -62 -117 Q-37 -61 -25 -14 L-48 -38 L-42 -21 Q-68 -75 -66 -95 Q-119 -149 -201 -191");
  fill("#d4d7e1", "M-152 -169 L-28 -115 L16 -44 L-15 -70 L1 -40 L-34 -76 L-21 -49 L-59 -109Z");
  fill("#fff7df", "M-240 -208 Q-83 -180 -7 -125 Q18 -71 57 -18 Q11 -66 -13 -119 Q-99 -179 -240 -208");
  ctx.restore();
}

export function drawCover(canvas, t) {
  const ctx = canvas.getContext("2d");
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const ratio = Math.min(devicePixelRatio, 2, 2200 / width);
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const portrait = width / height <= .8;
  ctx.setTransform(canvas.width / 1280, 0, 0, canvas.height / 720, 0, 0);
  ctx.save();
  if (portrait) {
    ctx.scale(2.3, 1);
    ctx.translate(-640, 0);
  }
  paintSunset(ctx, t * .24);
  ctx.restore();
  const shade = portrait ? ctx.createLinearGradient(0,0,0,470) : ctx.createLinearGradient(0,0,960,0);
  shade.addColorStop(0, "#0c1c40c9");
  shade.addColorStop(.38, "#14244787");
  shade.addColorStop(1, "#18213a00");
  ctx.fillStyle = shade;
  ctx.fillRect(0,0,1280,720);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.translate(width * (portrait ? .57 : .747), height * (portrait ? .63 : .41));
  const scale = portrait ? Math.min(width / 620, height / 1190) : Math.min(width / 1280, height / 720);
  ctx.scale(scale, scale);
  ctx.translate(9*Math.sin(t*.58), 8*Math.cos(t*1.3));
  tern(ctx, t);
}
