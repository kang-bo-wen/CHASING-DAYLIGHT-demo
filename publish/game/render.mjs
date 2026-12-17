import { WIDTH, HEIGHT, PLAYER, SPEED, STEP, TOP, BOTTOM, sceneAt, isRail, isDiamond, hasSlideColor, tools, yOn, objectEnd } from "./project.mjs";
import { zone, isDashing, isVerticalDash, BOARD_HALF_LENGTH, BOARD_HALF_THICKNESS, dashDuration, dashTravel, LYRIC_HOLD, LYRIC_FADE, DIAMOND_DURATION } from "./level.mjs";
import { seaClock, seaLandscape, seaActor, seaForeground, seaSpray, waveMist, seaImmersion } from "../demo/sea/sea-art.mjs";
const TAU = Math.PI * 2;
const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = value => {
  const t = clamp(value);
  return t*t*(3-2*t);
};
const mod = (x, n) => ((x % n) + n) % n;
const noise = n => mod(Math.sin(n * 78.233 + 13.37) * 43758.5453, 1);
const hex = c => c.match(/../g).slice(-3).map(value => parseInt(value, 16));
const blend = (a, b, t) => {
  const end = hex(b.slice(1));
  return `rgb(${hex(a.slice(1)).map((v, i) => Math.round(mix(v, end[i], t))).join(",")})`;
};
function polygon(ctx, coords, fill, stroke, width = 1) {
  ctx.beginPath();
  ctx.moveTo(coords[0], coords[1]);
  for (let i = 2; i < coords.length; i += 2) ctx.lineTo(coords[i], coords[i + 1]);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.lineWidth = width;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function stroke(ctx, x, y, endX, endY, color, width = 1) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(endX, endY);
  ctx.stroke();
}

const palettes = {
  black: ["#000000", "#000000", "#000000", "#b7ede0", "#fb8359"],
  coast: ["#152e38", "#426464", "#ecc7a0", "#b7ede0", "#fb8359"],
  storm: ["#15242b", "#334957", "#729299", "#a7dcde", "#ff9e74"],
  cloud: ["#344862", "#8d878e", "#ffdbb3", "#d3f3db", "#e88163"],
  dusk: ["#282c41", "#635967", "#e4ad9b", "#c5e1ce", "#ffad82"],
};

function sceneState(project, t) {
  const now = sceneAt(project, t);
  const next = project.scenes[project.scenes.indexOf(now) + 1];
  const duration = next?.transition.duration ?? 0;
  const u = duration ? clamp((t - next.at + duration) / duration) : 0;
  const fade = u * u * (3 - 2 * u);
  const beat = 60 / project.bpm;
  const pulse = Math.exp(-mod(t - project.phase, beat) * 13);
  return {
    colors: palettes[now.theme].map((color, j) => blend(color, palettes[next?.theme ?? now.theme][j], fade)),
    density: now.theme === "cloud" ? .15 : .65, depth: .65, texture: .38,
    pulse: pulse * .6, sustain: .5, energy: .52, release: 0,
    storm: mix(Number(now.theme === "storm"), Number(next?.theme === "storm"), fade),
    opacity: mix(Number(now.theme !== "black"), Number((next?.theme ?? now.theme) !== "black"), fade),
  };
}

function silhouettes(ctx, t, horizon, layer, scene) {
  const travel = t * (layer ? 15 : 7);
  const spacing = layer ? 285 : 225;
  const start = Math.floor(travel / spacing) - 1;
  for (let i = start; i < start + 8; i++) {
    const x = i * spacing - travel + 100 * noise(i + layer * 17);
    const w = (layer ? 210 : 180) * (.62 + noise(i + 98) * .55);
    const h = (layer ? 103 : 73) * (.28 + noise(i * 3 + 22) * .78) * (.45 + scene.depth * .65);
    const y = horizon + (layer ? 17 : 6) + noise(i + 40) * (layer ? 30 : 8);
    polygon(ctx, [x - w, y, x - w * .72, y - h * .29, x - w * .51, y - h * .62,
      x - w * .37, y - h * .37, x - w * .15, y - h * .71, x + w * .04, y - h,
      x + w * .24, y - h * .85, x + w * .51, y - h * .4, x + w * .8, y],
    layer ? "#263e40" : "#576767");
  }
}

function pylons(ctx, t, scene, horizon) {
  const travel = 70 * t + 12 * scene.pulse;
  const spacing = 415;
  const start = Math.floor(travel / spacing);
  for (let i = start - 1; i < start + 5; i++) {
    const x = i * spacing - travel + 115 + noise(i * 3 + 42) * 90;
    const presence = clamp((scene.density * .77 + .34 - noise(i + 5)) / .22);
    if (presence === 0) continue;
    const foot = 610 + noise(i * 2 + 34) * 83;
    const cap = horizon + 52 - (100 + noise(i + 24) * 110) * scene.depth;
    const w = 27 + noise(i + 51) * 21;
    ctx.globalAlpha = (.35 + scene.depth * .42) * presence;
    polygon(ctx, [x - w * 1.65, foot, x - 9, cap + 25, x + 8, cap + 26, x + w * 1.7, foot], "#17383d");
    polygon(ctx, [x - 10, cap + 35, x - w, cap + 15, x - w + 6, cap + 3, x + w - 6, cap + 3,
      x + w, cap + 15, x + 10, cap + 35], "#29494a", "#83aaa4");
    stroke(ctx, x - w, cap + 15, x + w, cap + 15, "#98b9a8");
    stroke(ctx, x - w / 2, cap + 4, x - w / 2 + 7, cap - 45, "#9fb6a7");
    stroke(ctx, x - w / 2 + 7, cap - 45, x + 1, cap - 45, scene.colors[4], 2 + scene.pulse);
    for (let y = cap + 42; y < foot - 20; y += 23) {
      const breadth = mix(11, w * 1.5, (y - cap) / (foot - cap));
      stroke(ctx, x - breadth, y, x + breadth, y + 1, "#6d8a80");
      stroke(ctx, x - breadth, y, x + breadth + 1, y + 23, "#456764");
    }
    ctx.globalAlpha = 1;
  }
}

function landscape(ctx, t, scene) {
  const [top, middle, light, accent] = scene.colors;
  const horizon = 430 - scene.depth * 42 - scene.pulse * 7;
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, top);
  sky.addColorStop(.63, middle);
  sky.addColorStop(1, light);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, horizon + 2);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, WIDTH, horizon + 6);
  ctx.clip();
  const sunX = 892 + Math.sin(t * .009) * 47;
  const sunY = horizon - 75 - scene.sustain * 27;
  const radius = 114 + scene.sustain * 18;
  ctx.globalAlpha = .54 + scene.sustain * .13;
  ctx.fillStyle = "#ffe0ae";
  ctx.beginPath();
  ctx.arc(sunX, sunY, radius, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = .60;
  for (let i = 0; i < 8; i++) {
    const y = sunY + 1 + i * 13;
    const slice = Math.sqrt(Math.max(0, radius ** 2 - (y - sunY) ** 2));
    stroke(ctx, sunX - slice, y, sunX + slice, y, light, 1 + i / 9);
  }
  ctx.globalAlpha = .11 + .14 * scene.sustain;
  for (let i = 0; i < 9; i++) {
    const x = mod(i * 274 - t * (3 + i % 4), WIDTH + 460) - 230;
    const y = 132 + i * 22 + noise(i) * 16;
    stroke(ctx, x, y, x + 95 + noise(i + 6) * 253, y, "#f8e3bc");
    stroke(ctx, x + 28, y + 4, x + 103 + noise(i + 13) * 223, y + 4, "#f8e3bc");
  }
  ctx.globalAlpha = .57;
  silhouettes(ctx, t, horizon, 0, scene);
  ctx.globalAlpha = .83;
  silhouettes(ctx, t, horizon, 1, scene);
  ctx.restore();

  const sea = ctx.createLinearGradient(0, horizon, 0, HEIGHT);
  sea.addColorStop(0, middle);
  sea.addColorStop(.26, "#335853");
  sea.addColorStop(1, "#112d35");
  ctx.fillStyle = sea;
  ctx.fillRect(0, horizon, WIDTH, HEIGHT - horizon);
  for (let i = 0; i < 86; i++) {
    const far = (i / 86) ** 1.73;
    const y = horizon + far * (HEIGHT - horizon);
    const x = mod(noise(i + 46) * WIDTH * 1.6 - t * (10 + 113 * far), WIDTH + 280) - 140;
    const wave = 20 + noise(i * 9 + 43) * (108 + 158 * far) * (.7 + .3 * scene.energy);
    ctx.globalAlpha = .07 + noise(i * 4) * (.13 + .13 * scene.texture) + scene.release * .13 * (1 - far);
    stroke(ctx, x, y, x + wave, y - far * 4, i % 4 === 0 ? light : accent, .7 + far * 1.6);
    if (i < 59) {
      const span = 11 + i * 2.3;
      const reflectionX = sunX + (noise(i + 411) - .5) * span * 2 + Math.sin(t * .8 + i) * 14;
      stroke(ctx, reflectionX, y, reflectionX + 20 + noise(i + 67) * span, y, "#ffcb96", .8 + i * .026);
    }
  }
  ctx.globalAlpha = 1;
  pylons(ctx, t, scene, horizon);

  if (scene.release > .01) {
    ctx.globalAlpha = scene.release * .55;
    stroke(ctx, 0, horizon, WIDTH, horizon, accent, 1.2 + scene.release * 2);
  }

  // Small raster-like marks add texture without interfering with the playfield.
  ctx.fillStyle = "#e6eee6";
  ctx.globalAlpha = .05 + .1 * scene.texture;
  for (let i = 0; i < 320; i++) {
    const y = noise(i * 21 + 1) * HEIGHT;
    const x = mod(noise(i + 123) * WIDTH - t * (5 + y / 48), WIDTH);
    ctx.fillRect(x, y, i % 19 === 0 ? 3 : 1, 1);
  }
  ctx.globalAlpha = 1;
}

function dashAngle(board) {
  return board.direction === "up" ? -Math.PI / 2 : board.direction === "down" ? Math.PI / 2 : 0;
}

// Split the extra travel between the character and the oncoming board.
// Their separation matches the simulation. Unrelated notes keep their beat.
function dashView(time, start, board) {
  if (!Number.isFinite(start)) return { actor:0, board:0 };
  const age = Math.max(0, time-start+STEP);
  const duration = dashDuration(board);
  const extra = (dashTravel(age,board) - Math.min(duration,age)) * SPEED;
  const settle = clamp((age-duration)/.16);
  const actor = extra * .46 * (1-settle*settle*(3-2*settle));
  return { actor, board:actor-extra };
}

// The wing bends at the wrist. The outer primaries follow a fraction of a beat later.
function ternWing(ctx, near, reach, flex, turn, fold) {
  ctx.save();
  ctx.translate(near ? 4 : 6, near ? -2 : 2);
  const sweep = near ? 1 : .78;
  ctx.transform(sweep, 0, (near ? .18 : -.27) + .22*fold - (near ? 1.65 : -.09)*turn,
    (near ? 1 : -1)*reach, 0, 0);
  const tip = -31-flex;
  ctx.beginPath();
  ctx.moveTo(3, 1);
  ctx.bezierCurveTo(1,-8, -4,-20, -11,-24);
  ctx.quadraticCurveTo(-23,-30, -45,tip);
  ctx.quadraticCurveTo(-26,-22, -21,-16);
  ctx.quadraticCurveTo(-15,-4, -11,4);
  ctx.closePath();
  ctx.fillStyle = near ? "#f9fcf9" : "#b1c9d5";
  ctx.fill();
  // A single folded plane on the underside, tapering to a slate wingtip.
  ctx.beginPath();
  ctx.moveTo(-45,tip);
  ctx.quadraticCurveTo(-26,-22, -21,-16);
  ctx.quadraticCurveTo(-15,-4, -11,4);
  ctx.lineTo(2,1);
  ctx.lineTo(-12,-18);
  ctx.closePath();
  ctx.fillStyle = near ? "#d6e4ea" : "#8faabd";
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-45,tip);
  ctx.quadraticCurveTo(-26,-22, -21,-16);
  ctx.lineTo(-26,-22);
  ctx.fillStyle = near ? "#7a98ab" : "#557489";
  ctx.fill();
  ctx.restore();
}

function paintTern(ctx, t, pose, power, tilt, flight) {
  const {turn=0, tuck=0, glide=0, spread=0, downstroke=0, wingLift=0} = pose;
  const {phase:beat=12.4*t, effort=0, sweep=0} = flight.wing ?? {};
  const free = 1-clamp(Math.max(turn,downstroke,wingLift,tuck,flight.rail ? 1 : 0));
  const drive = free*effort;
  const fold = Math.max(power,tuck,.64*sweep*free);
  const rest = (1-.86*Math.max(glide,flight.rail ? 1 : 0,turn))*(.74+.26*Math.cos(3.1*t));
  const amplitude = mix(rest*(1-.7*sweep),1,drive);
  const stroke = Math.sin(beat)*amplitude;
  const flex = Math.sin(beat-.72)*amplitude;
  const lift = (.38+.41*drive)*stroke + .52*wingLift - .58*downstroke;
  const upper = mix(.86 + lift + .48*spread + .62*turn, .15, fold);
  const lower = mix(.67 - .74*lift + .3*spread + .8*turn, .10, fold);
  const drift = 2.8*Math.sin(t*4.1-.5) - 10*tilt - 2*stroke;
  ctx.save();
  ctx.scale(1+.19*power,1-.12*power);
  ternWing(ctx,false,lower,-6*flex,turn,fold);
  ctx.save();
  ctx.transform(1-.54*turn,.14*turn,-.22*turn,1+.12*turn,0,0);
  // The outer tail feathers narrow into two independent streamers.
  const fork = 1-.72*fold;
  ctx.beginPath();
  ctx.moveTo(-9,-2);
  ctx.quadraticCurveTo(-22,4,-53,6+drift-7*fork);
  ctx.quadraticCurveTo(-35,8+drift*.6,-26,6+drift*.4);
  ctx.quadraticCurveTo(-35,11+drift*.6,-47,8+drift+13*fork);
  ctx.quadraticCurveTo(-27,10+drift*.3,-8,6);
  ctx.fillStyle="#e6f2f6";
  ctx.fill();
  // Continuous back, breast and cheek. The beak ends just ahead of the dash contact.
  ctx.beginPath();
  ctx.moveTo(-24,5);
  ctx.quadraticCurveTo(-11,-4,5,-6);
  ctx.bezierCurveTo(12,-8,21,-17,26,-5);
  ctx.bezierCurveTo(24,2,18,2,13,6);
  ctx.quadraticCurveTo(5,12,-11,7);
  ctx.closePath();
  ctx.fillStyle="#fbfdf8";
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-23,5);
  ctx.quadraticCurveTo(-10,-5,8,-6);
  ctx.quadraticCurveTo(0,3,-23,5);
  ctx.fillStyle="#b7ceda";
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(5,-5);
  ctx.bezierCurveTo(11,-12,21,-17,26,-5);
  ctx.quadraticCurveTo(21,-4,18,-5);
  ctx.lineTo(13,-4);
  ctx.closePath();
  ctx.fillStyle="#112435";
  ctx.fill();
  ctx.fillStyle="#ffffff";
  ctx.beginPath();
  ctx.arc(21,-7,1.05,0,TAU);
  ctx.fill();
  polygon(ctx,[24,-6,39,-3,24,-2],"#ff6748");
  ctx.restore();
  ternWing(ctx,true,upper,7*flex,turn,fold);
  ctx.restore();
}

function bat(ctx, t, flight, colors, pose) {
  const dash = isDashing(flight, t);
  const progress = clamp((t - flight.dash + STEP) / dashDuration(flight.board));
  const vertical = dash && isVerticalDash(flight.board);
  const power = !dash ? 0 : vertical ? Math.sin(Math.PI * progress ** .82) : (1-progress) ** 1.3;
  const tilt = clamp(flight.vy / 1700, -.21, .26);
  const turn = pose?.turn ?? 0;
  const rotation = vertical ? mix(tilt,dashAngle(flight.board)*.73,power*(1-turn*.74)) : dash ? 0 : tilt;
  const tuck = pose?.tuck ?? 0;
  const downstroke = pose?.downstroke ?? 0;
  const wingLift = pose?.wingLift ?? 0;
  const openWing = Math.sin(t * (flight.rail ? 6 : 13)) * .26 + .85
    + (pose?.spread ?? 0) + (pose?.glide ?? 0) * (.15 - Math.sin(t * 13) * .23) + .28*turn;
  const flap = mix(openWing,.13,Math.max(power,tuck));
  const upperWing = flap+1.25*wingLift-.92*downstroke;
  const lowerWing = flap+1.52*downstroke-.65*wingLift;
  ctx.save();
  const offset = dashView(t,flight.dash,flight.board).actor;
  ctx.translate(PLAYER + offset + (pose?.x ?? 0), flight.y + (pose?.y ?? 0));
  if (dash) {
    ctx.save();
    ctx.rotate(vertical ? rotation : dashAngle(flight.board));
    for (let i = 0; i < 5; i++) {
      const y = (i - 2) * (4 + 3 * power);
      const length = (42 + power * (vertical ? 84 : 150)) * (.45 + noise(i + 57) * .55);
      const trail = ctx.createLinearGradient(-length, 0, 12, 0);
      trail.addColorStop(0, "transparent");
      trail.addColorStop(1, i === 2 ? "#fff0ca" : colors[4]);
      ctx.globalAlpha = power * (i === 2 ? .96 : .56);
      stroke(ctx, -length, y, 9 - Math.abs(i - 2) * 11, y * .65, trail, i === 2 ? 3 : 1.5);
    }
    ctx.restore();
  }
  for (let i = 7; i > 0; i--) {
    ctx.globalAlpha = (8 - i) / 35 * (1 - power) * (1+.9*turn);
    const left = -i * (12+4*turn);
    const y = -1 + i*rotation*5 + (i*.6+7)*turn;
    stroke(ctx, left, y, left+8+9*turn, y-(8-i)*turn*1.7, colors[3], Math.max(1, (8-i)*.49));
  }
  ctx.globalAlpha = 1;
  ctx.rotate(rotation + (pose?.bank ?? 0));
  if (pose?.tern) {
    paintTern(ctx,t,pose,power,tilt,flight);
    ctx.restore();
    return;
  }
  if (turn > 0) {
    // The foreshortened body and separated wings show the bank before the pan.
    const reach = turn * 67;
    ctx.globalAlpha = Math.min(1,turn*3);
    const farWing = "#315962";
    const nearWing = "#486969";
    polygon(ctx, [-10,4, 5+reach*.56,-reach*.57, 16+reach,-reach*.74,
      12+reach*.76,-reach*.45, 3+reach*.47,-reach*.31, 8,10], farWing, "#bbdedc", 1.2);
    polygon(ctx, [-8,6, -16-reach*.29,reach*.16, -10-reach*.55,reach*.78,
      -3-reach*.34,reach*.61, -4-reach*.18,reach*.29, 6,12], nearWing, "#a4cbc2", 1.2);
    ctx.globalAlpha = 1;
    ctx.transform(1-.49*turn, .17*turn, -.22*turn, 1+.13*turn, 0, 0);
  }
  if (dash || tuck) ctx.scale(1+.31*power+.16*tuck,1-.21*power-.12*tuck);
  polygon(ctx, [-7, -6, -31, -26 * upperWing, -47, -12 * upperWing, -31, -12 * upperWing, -23, 3, -12, 2, -4, 15],
    "#305654", "#c7ddc0", 1.1);
  polygon(ctx, [-9, 9, -32, 13, -37, 8, -27, 24 * lowerWing, -20, 15, -11, 19, -3, 9], "#527675", "#a9d5bf");
  polygon(ctx, [-18, 4, -5, -11, 1, -11, 10, -28, 16, -13, 23, -21, 25, -6,
    33, 1, 30, 8, 14, 13, 1, 14], "#112e34", pose?.rim > .2 ? "#d7eef6" : "#d4e6c9", 1.65);
  polygon(ctx, [0, 2, 4, -12, 10, -15, 16, -15, 21, -10, 20, -.5, 14, 5, 6, 6],
    "#e3a276", "#f9dbad", 1.2);
  polygon(ctx, [5, 0, 6, -10, 11, -12, 16, -9, 15, 0, 11, 3], "#386363", "#254945", 1);
  ctx.fillStyle = "#e9f8dc";
  ctx.fillRect(24, -5, 4, 2.5);
  ctx.fillStyle = "#f5cb91";
  ctx.fillRect(30, 2, 4, 2);
  ctx.restore();
}


const typeface = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", "Source Han Sans SC", sans-serif';
const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });

function textLines(ctx, text, width) {
  const lines = [];
  for (const paragraph of text.trim().split(/\r?\n/u)) {
    let row = "";
    const append = part => {
      if (row && !/^[，。！？、；：」』”）]/u.test(part) && ctx.measureText(row + part).width > width) {
        lines.push(row.trimEnd());
        row = "";
      }
      if (row || part.trim()) row += part;
    };
    for (const { segment } of segmenter.segment(paragraph)) {
      if (ctx.measureText(segment).width > width) {
        for (const char of segment) append(char);
      } else append(segment);
    }
    if (row) lines.push(row.trimEnd());
  }
  return lines;
}

const dialogueFace = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", "Source Han Sans SC", sans-serif';

function layoutCaption(ctx, event, y, { left, right }) {
  const dialogue = event.type === "dialogue";
  const font = dialogue ? `400 24px ${dialogueFace}` : `500 23px ${typeface}`;
  const spacing = dialogue ? "0.35px" : "0.65px";
  const leading = dialogue ? 36 : 34;
  ctx.font = font;
  ctx.letterSpacing = spacing;
  const limit = Math.min(dialogue ? 432 : 720, right - left - 64);
  let lines = textLines(ctx,event.text,limit);
  if (!lines.length) return;
  // Balance short sentences across two lines without changing authored line breaks.
  if (lines.length === 2 && !event.text.includes("\n")) {
    const clauses = event.text.trim().match(/^(.+[，。！？])(.+)$/u);
    if (clauses && clauses.slice(1).every(line => ctx.measureText(line).width <= limit)) {
      lines = clauses.slice(1);
    } else {
      const half = ctx.measureText(event.text.trim()).width / 2;
      const balanced = textLines(ctx,event.text,Math.min(limit,half+28));
      if (balanced.length === 2) lines = balanced;
    }
  }
  lines = lines.slice(0,5);
  const width = Math.ceil(Math.max(...lines.map(line => ctx.measureText(line).width))) + 42;
  const height = lines.length * leading + 16;
  const x = dialogue ? clamp(PLAYER, left + width / 2 + 8, right - width / 2 - 8) : (left + right) / 2;
  const top = dialogue ? Math.max(12, y - 49 - height) : 36;
  return { dialogue, font, spacing, leading, lines, width, height, x, top };
}

function captionAccent(ctx, x, y, length, color) {
  const light = ctx.createLinearGradient(x-length,y,x+length,y);
  light.addColorStop(0,"transparent");
  light.addColorStop(.5,color);
  light.addColorStop(1,"transparent");
  ctx.fillStyle = light;
  ctx.fillRect(x-length,y-.65,length*2,1.3);
  polygon(ctx,[x-4,y,x,y-4,x+4,y,x,y+4],color);
}

function paintCaption(ctx, layout, event, time, motion) {
  const { dialogue, font, spacing, leading, lines, width, height, x, top, below } = layout;
  const age = time - event.at;
  const reveal = smooth(age / Math.min(.32,event.duration*.22));
  const fade = smooth((event.duration-age) / Math.min(.28,event.duration*.22));
  ctx.save();
  ctx.globalAlpha *= reveal * fade;
  ctx.translate(x,top + (motion ? 6*(1-reveal) : 0));

  // A soft shadow under the lettering leaves the moving sky visible at the edges.
  ctx.save();
  ctx.translate(0,height/2);
  ctx.scale(width*.73+32,height*.71+14);
  const shade = ctx.createRadialGradient(0,0,0,0,0,1);
  shade.addColorStop(0,"#08162d62");
  shade.addColorStop(.54,"#09192f42");
  shade.addColorStop(1,"#0a1b3200");
  ctx.fillStyle = shade;
  ctx.fillRect(-1,-1,2,2);
  ctx.restore();

  const spread = motion ? .55+.45*reveal : 1;
  if (dialogue) {
    captionAccent(ctx,0,below ? 1 : height-1,Math.min(88,width*.35)*spread,"#ffe0ae");
  } else {
    const length = 34*spread;
    for (const side of [-1,1]) {
      captionAccent(ctx,side*(width/2+6),height/2,length,"#bcf4fa");
    }
  }
  ctx.font = font;
  ctx.letterSpacing = spacing;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "#031126";
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = .5;
  ctx.fillStyle = dialogue ? "#fff6e4" : "#f0fcff";
  lines.forEach((line, index) => ctx.fillText(line, 0, 8 + (index + .5) * leading));
  ctx.restore();
}

function paintCaptions(ctx, events, time, y, view, motion) {
  let narration, dialogue;
  for (const event of events) {
    if (time < event.at || time >= event.at + event.duration || !event.text.trim()) continue;
    if (event.presentation === "title") continue;
    if (event.type === "narration" && (!narration || event.at >= narration.at)) narration = event;
    if (event.type === "dialogue" && (!dialogue || event.at >= dialogue.at)) dialogue = event;
  }
  const notice = narration && layoutCaption(ctx,narration,y,view);
  const speech = dialogue && layoutCaption(ctx,dialogue,y,view);
  if (notice && speech) {
    const beside = speech.x + (notice.width+speech.width)/2 + 42;
    const room = speech.top - (notice.top+notice.height+8);
    if (beside + notice.width/2 <= view.right-8) {
      notice.x = mix(notice.x,Math.max(notice.x,beside),smooth(1-room/80));
    } else if (room < 0 && notice.x < beside) {
      speech.below = true;
      speech.top = Math.max(notice.top+notice.height+10,y+43);
    }
  }
  if (notice) paintCaption(ctx,notice,narration,time,motion);
  if (speech) paintCaption(ctx,speech,dialogue,time,motion);
}

function paintTitle(ctx,event,time,{left,right},sky) {
  const age = time-event.at;
  const fade = Math.min(1.35,event.duration*.32);
  const opacity = smooth(Math.min(age,event.duration-age)/fade);
  const letters = Array.from(event.text.trim().replace(/\s+/gu," "));
  const size = Math.min(119,(right-left)*.66/Math.max(2,letters.length));
  const travel = smooth(age/event.duration);
  const spacing = size*(.62+.14*travel);
  const x = (left+right)/2;
  const y = sky ? sky.horizon*.47 : HEIGHT*.32;
  ctx.save();
  ctx.translate(x,y);
  ctx.globalAlpha *= opacity;
  ctx.font = `450 ${size}px "Noto Serif SC","Songti SC","Source Han Serif SC",SimSun,serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const widths = letters.map(letter=>ctx.measureText(letter).width);
  const width = widths.reduce((sum,value)=>sum+value,0)+spacing*(letters.length-1);
  // Twilight runs from cool moonlight into the warmer reflection on the right.
  const light = ctx.createLinearGradient(-width*.5,-size*.45,width*.48,size*.36);
  light.addColorStop(0,"#cee8ff");
  light.addColorStop(.35,"#fffdf6");
  light.addColorStop(.74,"#fff8e0");
  light.addColorStop(1,"#ffd59c");
  ctx.fillStyle=light;
  ctx.shadowColor="#ffefcf99";
  ctx.shadowBlur=14;
  let pen = -width/2;
  const rise = smooth(age/Math.min(2.4,event.duration*.48));
  for (const [i,letter] of letters.entries()) {
    ctx.save();
    const delay = i/Math.max(1,letters.length-1)*fade*.36;
    ctx.globalAlpha *= (.88+.09*rise)*smooth((age-delay)/fade);
    ctx.fillText(letter,pen,9*(1-rise));
    ctx.restore();
    pen += widths[i]+spacing;
  }
  ctx.restore();
}

const lyricLanes = new WeakMap();

function paintLyrics(ctx, { item, start, end }, time, position) {
  const style = item.lyricStyle === "粗体" ? "700" : item.lyricStyle === "斜体" ? "italic 500" : "500";
  ctx.font = `${style} ${item.lyricSize}px ${typeface}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#101719d9";
  ctx.fillStyle = item.color;
  let lanes = lyricLanes.get(item);
  if (!lanes) {
    const edges = [-Infinity, -Infinity];
    lanes = item.cues.map(cue => {
      const x = (cue.time - item.at) * SPEED;
      const lane = edges[0] <= Math.max(x, edges[1]) ? 0 : 1;
      edges[lane] = x + ctx.measureText(cue.text).width + 7;
      return lane;
    });
    lyricLanes.set(item, lanes);
  }
  for (const [index, cue] of item.cues.entries()) {
    if (cue.time > time || cue.time >= end) break;
    const age = time - cue.time;
    if (cue.time < start || age >= LYRIC_HOLD + LYRIC_FADE) continue;
    const x = position(cue.time);
    const y = cue.y - 13 - lanes[index] * (item.lyricSize + 4);
    const fade = clamp((age - LYRIC_HOLD) / LYRIC_FADE);
    if (!fade) {
      ctx.globalAlpha = 1;
      ctx.strokeText(cue.text, x, y);
      ctx.fillText(cue.text, x, y);
      continue;
    }
    let offset = 0;
    for (const [i, glyph] of cue.glyphs.entries()) {
      const seed = index * 53 + i;
      const dx = (noise(seed + 5) - .5) * 38 * fade;
      const dy = (13 + noise(seed + 22) * 31) * fade;
      ctx.globalAlpha = (1 - fade) ** (1.15 + noise(seed + 80));
      ctx.strokeText(glyph, x + offset + dx, y - dy);
      ctx.fillText(glyph, x + offset + dx, y - dy);
      offset += ctx.measureText(glyph).width;
    }
  }
}

function paintBoard(ctx, board, xpos, selected) {
  const { color, at, y } = board;
  const { start, end, near, far, lead } = zone(board);
  const left = xpos(start - lead), right = xpos(end);
  const vertical = isVerticalDash(board);
  if (near !== far && right > left) {
    const shade = vertical ? ctx.createLinearGradient(0, far, 0, near)
      : ctx.createLinearGradient(left, 0, right, 0);
    shade.addColorStop(0, color + "00");
    shade.addColorStop(1, color + (selected ? "40" : "1e"));
    const points = vertical ? [xpos(start), near, left, far, xpos(end - lead), far, right, near]
      : [left, near, left, far, right, far, right, near];
    polygon(ctx, points, shade);
  }
  const x = xpos(at), h = BOARD_HALF_THICKNESS;
  const halfWidth = vertical ? BOARD_HALF_LENGTH : h;
  const xScale = (xpos(at + halfWidth / SPEED) - x) / halfWidth;
  const x1 = x - halfWidth * xScale, x2 = x + halfWidth * xScale;
  const y1 = vertical ? y - h : near, y2 = vertical ? y + h : far;
  const corner = Math.min(3, x2 - x1, y2 - y1);
  polygon(ctx, [x1 + corner, y1, x2, y1, x2, y2 - corner, x2 - corner, y2, x1, y2, x1, y1 + corner],
    color + "54", selected ? "#fff0dc" : color, selected ? 2 : 1);
  const edge = color + "e8";
  if (vertical) {
    const face = board.direction === "up" ? y2 : y1;
    stroke(ctx, x1 + corner, face, x2 - corner, face, edge, 2);
  } else stroke(ctx, x1, y1 + corner, x1, y2 - corner, edge, 2);
}

const fragmentLifetime = .48;
const boardSeams = [-BOARD_HALF_LENGTH, -48, -31, -13, -2, 17, 29, 47, BOARD_HALF_LENGTH];

function paintBoardBreak(ctx, effect, time, position, motion) {
  const { item, t, contact } = effect;
  const age = Math.max(0, time - t);
  if (age >= fragmentLifetime) return;
  const angle = dashAngle(item);
  const pace = motion ? 1 : .42;
  const travel = (1 - Math.exp(-3.1 * (age + STEP))) / 3.1 * pace;
  const opacity = 1 - clamp((age - .15) / (fragmentLifetime - .15)) ** 1.5;
  const h = BOARD_HALF_THICKNESS;
  ctx.save();
  ctx.translate(position(item.at) + dashView(time,effect.dash,item).board, item.y + age * age * 90 * pace);
  ctx.rotate(angle);
  for (let i = 0; i < boardSeams.length - 1; i++) {
    const top = boardSeams[i], bottom = boardSeams[i + 1];
    const center = (top + bottom) / 2;
    const offset = center - contact;
    const kick = 1 - clamp(Math.abs(offset) / (BOARD_HALF_LENGTH * 2));
    const forward = 90 + 120 * kick + 135 * noise(i + 21);
    const sideways = Math.sign(offset || 1) * (165 + Math.abs(offset)*2.4 + noise(i + 90)*135);
    const splitTop = i === 0 ? 0 : i % 2 ? 4 : -3;
    const splitBottom = i === boardSeams.length - 2 ? 0 : i % 2 ? -3 : 4;
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.translate(forward * travel, center + sideways * travel);
    ctx.rotate((noise(i + 13) - .5) * 18 * travel);
    polygon(ctx, [-h, top - center, h, top - center + splitTop,
      h, bottom - center + splitBottom, -h, bottom - center],
    i % 3 === 0 ? item.color : item.color + "a0", i % 2 ? item.color : "#fff0dc", 1.4);
    ctx.restore();
  }
  const flash = 1 - clamp(age / .11);
  ctx.globalAlpha = flash;
  for (let i = 0; i < 13; i++) {
    const x = age * (190 + noise(i + 64) * 600) * pace;
    const splay = (noise(i + 33) - .5) * (20 + age * 580 * pace);
    const length = 4 + noise(i + 11) * 13;
    stroke(ctx, x, contact + splay, x + length, contact + splay + .14 * splay,
      i % 3 === 0 ? "#fff3d9" : item.color, 1.5);
  }
  ctx.restore();
}

function paintDiamondResonance(ctx, effect, time, motion) {
  const age = Math.max(0, time - effect.t);
  const progress = clamp(age / DIAMOND_DURATION);
  const fade = (1 - progress) ** 2;
  const attack = Math.exp(-age * 19);
  const color = effect.item.color;
  const travel = motion ? 1 : .32;
  ctx.save();
  ctx.translate(PLAYER - age * 100 * travel, effect.y);
  ctx.globalCompositeOperation = "screen";

  const radius = 105 + 155 * progress * travel;
  const bloom = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  bloom.addColorStop(0, "#efffff");
  bloom.addColorStop(.32, color + "8c");
  bloom.addColorStop(1, color + "00");
  ctx.globalAlpha = (.36 * fade + .58 * attack) * (motion ? 1 : .55);
  ctx.fillStyle = bloom;
  ctx.fillRect(-radius, -radius, radius * 2, radius * 2);

  // The second contour follows the leading edge like a piano damper lifting.
  for (const delay of [0, .084]) {
    if (age < delay) continue;
    const expansion = 1 - Math.exp(-4.3 * (age - delay));
    const r = 18 + expansion * 153 * travel;
    ctx.globalAlpha = fade * (delay ? .58 : .95);
    polygon(ctx, [0,-r,r,0,0,r,-r,0], null, delay ? color : "#edfffc", delay ? 1.1 : 1.5 + attack);
  }

  const span = 72 + 126 * (1 - attack) * travel;
  ctx.globalAlpha = attack * (motion ? 1 : .4);
  polygon(ctx, [-span,0,-6,-3,0,-64,6,-3,span,0,6,3,0,64,-6,3], "#f4ffff");
  for (let i = 0; i < 9; i++) {
    const angle = i * 2.4;
    const distance = 23 + (1 - Math.exp(-age * 3)) * (50 + 130 * noise(i+29)) * travel;
    const x = Math.cos(angle) * distance;
    const y = Math.sin(angle) * distance * .72 - progress * 54 * travel;
    const size = 1.5 + noise(i+45) * 2.2;
    ctx.globalAlpha = fade * (.7 + .3 * Math.sin(i + age * 14));
    polygon(ctx, [x-size,y,x,y-size*1.7,x+size,y,x,y+size*1.7], i % 2 ? color : "#ffffff");
  }
  ctx.restore();
}

const railDashes = {
  rail: [[], []],
  rhythm: [[9, 5], [9, 5]],
  vocal: [[], [1.5, 4.5]],
};

function railEdges(object, xpos, low, high, offset) {
  const edges = [new Path2D(), new Path2D()];
  const count = Math.min(130, Math.max(2, Math.ceil(Math.abs(xpos(high) - xpos(low)) / 6)));
  const end = objectEnd(object);
  for (let i = 0; i <= count; i++) {
    const t = mix(low, high, i / count);
    const before = Math.max(object.at, t - STEP), after = Math.min(end, t + STEP);
    const angle = Math.atan2(yOn(object, after) - yOn(object, before), xpos(after) - xpos(before));
    const dx = Math.sin(angle) * offset, dy = Math.cos(angle) * offset;
    const x = xpos(t), y = yOn(object, t);
    const method = i ? "lineTo" : "moveTo";
    edges[0][method](x + dx, y - dy);
    edges[1][method](x - dx, y + dy);
  }
  return edges;
}

function strokeRail(ctx, object, edges, color, width, border) {
  for (let i = 0; i < edges.length; i++) {
    const edgeWidth = object.type === "vocal" && i === 1 ? width * .75 : width;
    ctx.setLineDash(railDashes[object.type][i]);
    if (border) {
      ctx.strokeStyle = object.borderColor ?? tools[object.type].borderColor;
      ctx.lineWidth = edgeWidth + 2 * border;
      ctx.stroke(edges[i]);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = edgeWidth;
    ctx.stroke(edges[i]);
  }
}

function paintPerfectEntry(ctx, item, position, age, motion) {
  const progress = clamp(age / .38);
  if (progress >= 1) return;
  const end = objectEnd(item);
  const startX = position(item.at);
  const distance = Math.min(position(end) - startX, motion ? 340 : 100);
  const tip = startX + Math.min(distance, 32 + distance * (1 - (1 - progress) ** 2));
  const band = ctx.createLinearGradient(tip - 108, 0, tip + 14, 0);
  band.addColorStop(0, "#ffecad00");
  band.addColorStop(.56, "#ffe29a");
  band.addColorStop(.88, "#fffff4");
  band.addColorStop(1, "#fffff400");
  const border = item.borderMode === "solid" ? item.borderWidth ?? tools[item.type].borderWidth : 0;
  const edges = railEdges(item, position, item.at, Math.min(end, item.at + .8), 4.5 + border);
  ctx.save();
  ctx.globalAlpha = 1 - progress ** 2;
  ctx.lineJoin = "round";
  ctx.shadowColor = "#ffe8a9";
  ctx.shadowBlur = 7;
  strokeRail(ctx, item, edges, band, 3.8, 0);

  // Two fine strokes close around the entrance, including on very short rails.
  const lead = Math.min(end, item.at + .045);
  ctx.translate(startX, item.y);
  ctx.rotate(Math.atan2(yOn(item,lead) - item.y, position(lead) - startX));
  const spread = 9 + (motion ? 21 * (1 - progress) ** 3 : 7);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);
    ctx.beginPath();
    ctx.moveTo(-50, spread + 7);
    ctx.quadraticCurveTo(-16, spread, 14, 4.5 + border);
    ctx.quadraticCurveTo(-16, spread + 5, -50, spread + 7);
    ctx.fillStyle = "#fff5cb";
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function paintMiss(ctx, effect, position, age, motion) {
  const progress = clamp(age / .42);
  if (progress >= 1) return;
  const { item } = effect;
  const rail = isRail(item.type);
  const at = rail ? objectEnd(item) : item.at;
  const spread = motion ? 1 - (1 - progress) ** 3 : .42;
  ctx.save();
  ctx.translate(position(at), effect.y);
  if (rail) {
    const before = Math.max(item.at, at - .045);
    ctx.rotate(Math.atan2(yOn(item,at) - yOn(item,before), position(at) - position(before)));
  }
  ctx.globalAlpha = (1 - progress ** 2) ** 2;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);
    ctx.translate(0, 5 + 23 * spread);
    ctx.rotate(.12 + .38 * spread);
    polygon(ctx, [-31,0, 4,-2, 14,2, -9,2], "#ff947e");
    polygon(ctx, [4,-2, 16,-1, 14,2], "#ffe1c4");
    ctx.restore();
  }
  ctx.restore();
}

function paintRailEntrance(ctx, type, x, y, tangent, color, selected) {
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(tangent);
  ctx.setLineDash([]);
  const highlight = selected ? "#ffffff" : "#fff0dc";
  const chevron = [-5,-6,0,-6,6,0,0,6,-5,6,1,0];
  if (type === "vocal") {
    polygon(ctx, [-6,0,0,-6,7,0,0,6], color, highlight, 1.4);
  } else {
    if (type === "rhythm") {
      ctx.translate(-5,0);
      polygon(ctx, chevron, color, highlight, 1);
      ctx.translate(5,0);
    }
    polygon(ctx, chevron, highlight, color, 1.2);
  }
  ctx.restore();
}

function paintBeatGlyph(ctx, x, y, color, strong, diamond, selected, opacity) {
  const radius = strong ? 14 : 10;
  const cut = strong ? 5 : 3;
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(diamond ? Math.PI/4 : 0);
  ctx.lineJoin = "bevel";
  const alpha = ctx.globalAlpha;
  ctx.globalAlpha = alpha * opacity / 100;
  polygon(ctx, [-radius+cut,-radius,radius,-radius,radius,radius-cut,
    radius-cut,radius,-radius,radius,-radius,-radius+cut],
    color + (strong ? "80" : "54"), selected ? null : color);
  if (selected) {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = "#fff0dc";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  stroke(ctx,-radius+cut,-radius,radius-1,-radius,
    selected ? "#fff0dc" : color + "f0",strong ? 2.6 : 1.8);
  ctx.restore();
}

export function paintObject(ctx, object, xpos, selected = false, active = false, start = -Infinity, end = Infinity, results, trail) {
  const { at, y, color, type } = object;
  const x = xpos(at);
  if (isRail(type)) {
    const low = Math.max(at, start), high = Math.min(objectEnd(object), end);
    if (high < low) return;
    ctx.save();
    ctx.lineCap = "butt";
    ctx.lineJoin = "round";
    const border = object.borderMode === "solid" ? object.borderWidth ?? tools[type].borderWidth : 0;
    const edges = railEdges(object, xpos, low, high, 4.5 + border);
    const width = active && !hasSlideColor(type) ? 2.8 : 2;
    ctx.lineDashOffset = Math.abs(xpos(low) - x);
    strokeRail(ctx, object, edges, color, width, border);
    if (trail) {
      const touchedStart = Math.max(low, trail.start === object.first ? at : trail.start * STEP);
      const touchedEnd = Math.min(high, trail.end);
      if (touchedEnd > touchedStart) {
        const left = trail.start === object.first && touchedStart === at ? xpos(low) - 20 : xpos(touchedStart);
        const right = xpos(touchedEnd);
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, TOP - 40, right - left, BOTTOM - TOP + 80);
        ctx.clip();
        strokeRail(ctx, object, edges, object.slideColor ?? tools[type].slideColor, 2.8, border);
        ctx.restore();
      }
    }
    ctx.setLineDash([]);
    if (selected) {
      for (const t of [low,high]) {
        ctx.fillStyle = "#fff0cd";
        ctx.fillRect(xpos(t)-3,yOn(object,t)-3,6,6);
      }
    }
    if (low === at) {
      const lead = Math.min(high, at+.045);
      const tangent = Math.atan2(yOn(object,lead)-y, xpos(lead)-x);
      paintRailEntrance(ctx, type, x, y, tangent, color, selected);
    }
    for (const mark of object.marks ?? []) {
      const time = at + mark.offset;
      if (time < low || time > high || results?.get(mark.id) >= 0) continue;
      const xx = xpos(time), yy = yOn(object, time);
      polygon(ctx, [xx,yy-16,xx+8,yy-5,xx+3,yy-5,xx+3,yy+8,xx-3,yy+8,xx-3,yy-5,xx-8,yy-5],
        "#fff1c7", "#493b34", 1.5);
    }
    ctx.restore();
    return;
  }
  if (type === "board") {
    paintBoard(ctx, object, xpos, selected);
    return;
  }
  const large = type === "strong" || type === "melody";
  const diamond = isDiamond(type);
  paintBeatGlyph(ctx,x,y,color,large,diamond,selected,diamond ? 100 : object.opacity ?? tools[type].opacity);
}

export function paintOpening(ctx, run, elapsed, duration, motion = true) {
  const {project} = run.level;
  const progress = clamp(elapsed/duration);
  const t = run.from+elapsed-duration;
  const sea = seaClock(project,t,run,motion);
  const scene = sceneState(project,run.from);
  const entry = smooth((progress-.13)/.74);
  const close = motion ? 1-smooth((progress-.19)/.75) : 0;
  const climb = Math.sin(Math.PI*smooth((progress-.47)/.51));
  const settle = smooth((progress-.42)/.56);
  const x = mix(-93,PLAYER,entry);
  const y = mix(sea.horizon+156,run.y,settle)-climb*(motion ? 79 : 26);
  ctx.save();
  ctx.fillStyle = "#030910";
  ctx.fillRect(0,0,WIDTH,HEIGHT);
  ctx.save();
  ctx.translate(PLAYER,HEIGHT*.77);
  ctx.scale(1+.15*close,1+.15*close);
  ctx.translate(-PLAYER,-HEIGHT*.77-23*close);
  seaLandscape(ctx,sea);
  const skim = smooth((progress-.24)/.14)*(1-smooth((progress-.49)/.2));
  if (skim>.001) {
    ctx.save();
    for (let i=0;i<16;i++) {
      const age = mod(progress*4+noise(i+33),1);
      const px = x-13-age*(46+noise(i)*99);
      const py = sea.horizon+162+(noise(i+37)-.47)*27-age*(1-age)*35;
      ctx.globalAlpha = skim*(1-age)*(.3+noise(i+12)*.55);
      stroke(ctx,px-11-age*8,py+2,px,py,"#c1dddc",1+noise(i+7)*1.3);
    }
    ctx.restore();
  }
  bat(ctx,t,run,scene.colors,{
    tern:project.scenes[0].bird === "arctic-tern",
    x:x-PLAYER,y:y-run.y,
    bank:-.32*climb,wingLift:climb*.46,
  });
  seaForeground(ctx,sea);
  ctx.restore();
  ctx.globalAlpha = 1-smooth(progress/.2);
  ctx.fillStyle = "#030910";
  ctx.fillRect(0,0,WIDTH,HEIGHT);
  ctx.restore();
}

export function paintGame(ctx, run, time, motion = true, view = { left: 0, right: WIDTH }, preview = false) {
  const { project, targets, transitions } = run.level;
  const scene = sceneState(project, time);
  let title;
  for (const event of project.events) {
    if (event.presentation === "title" && time >= event.at && time < event.at+event.duration
      && event.text.trim() && (!title || event.at >= title.at)) title = event;
  }
  const sea = seaClock(project,time,run,motion,preview);
  const skyTitle = title && sea?.release > .5;
  // Use the strongest envelope so chords and rapid runs never compound the camera kick.
  let resonance = 0, pianoLight = 0, impulse = 0, impact = 0;
  for (const effect of run.effects) {
    const age = Math.max(0, time - effect.t);
    if (effect.type === "diamond") {
      const pulse = (1 - clamp(age / DIAMOND_DURATION)) ** 1.6;
      resonance = Math.max(resonance, pulse);
      if (run.level.pianoPhrase?.has(effect.item.id)) pianoLight = Math.max(pianoLight, pulse);
      impulse = Math.max(impulse, effect.strength * Math.exp(-age * 32));
    } else {
      impact = Math.max(impact, effect.strength * Math.exp(-age * 16));
    }
  }
  const sway = (sea?.shake ?? 0) * (1 - .8 * resonance);
  const shake = motion ? Math.max(sway, impact) + impulse : 0;
  const lift = motion ? sea?.escape?.lift ?? 0 : 0;
  const roll = motion ? sea?.cameraRoll ?? 0 : 0;
  const orbit = motion ? sea?.cameraJolt ?? 0 : 0;
  const slam = motion ? sea?.escape?.strike ?? 0 : 0;
  ctx.save();
  if (Math.abs(roll)+orbit+slam > .001) {
    const pivot = PLAYER+275*(sea.escape?.chase ?? 0);
    const zoom = 1+.14*Math.abs(roll)+.08*orbit+.13*slam;
    const heave = orbit*(24*Math.sin(time*12)+9*Math.sin(time*31));
    ctx.translate(pivot+38*roll+24*orbit*Math.sin(time*9)-42*sea.banking+53*sea.turning,
      run.y-18*roll+heave+slam*18*Math.cos(time*36)-17*sea.banking);
    ctx.rotate(-.106*roll+.028*orbit*Math.sin(time*17)-.04*slam);
    ctx.scale(zoom,zoom);
    ctx.translate(-pivot,-run.y);
  }
  if (lift > .001) {
    const zoom = 1+.07*lift;
    ctx.translate(WIDTH/2,HEIGHT/2+38*lift);
    ctx.scale(zoom,zoom);
    ctx.translate(-WIDTH/2,-HEIGHT/2);
  }
  if (shake > .08) {
    const n = Math.floor(time*93);
    const zoom = 1 + Math.min(.075, shake * .0024);
    ctx.translate(640,360);
    ctx.scale(zoom, zoom);
    ctx.rotate(sway*.00054*Math.sin(time*27));
    ctx.translate(-640+(noise(n)-.5)*shake+sway*.32*Math.sin(time*23),
      -360+(noise(n+11)-.5)*shake*.6+sway*.19*Math.sin(time*32));
  }
  ctx.fillStyle = "#000";
  ctx.fillRect(-96,-96,WIDTH+192,HEIGHT+192);
  if (sea) {
    seaLandscape(ctx,sea,resonance,skyTitle ? c=>paintTitle(c,title,time,view,sea) : undefined,pianoLight);
  } else if (scene.opacity > 0) {
    landscape(ctx,time,scene);
  }
  if (!sea && scene.storm > 0) {
    ctx.globalAlpha = scene.storm * .5 * (1 - .65 * resonance);
    for (let i=0;i<110;i++) {
      const x = mod(noise(i+4)*WIDTH-time*175,WIDTH);
      const y = mod(noise(i+701)*HEIGHT+time*500,HEIGHT);
      stroke(ctx,x,y,x-9,y+20+noise(i)*16,"#bde3ec",.9);
    }
    ctx.globalAlpha = 1;
  }
  if (!sea && scene.opacity > 0 && scene.opacity < 1) {
    ctx.fillStyle = "#000";
    ctx.globalAlpha = 1 - scene.opacity;
    ctx.fillRect(-96,-96,WIDTH+192,HEIGHT+192);
    ctx.globalAlpha = 1;
  }
  for (const effect of run.effects) {
    if (effect.type === "diamond") paintDiamondResonance(ctx,effect,time,motion);
  }
  const position = t => PLAYER+(t-time)*SPEED;
  for (const item of targets) {
    if (item.at > time+2.8) break;
    if (item.end < time-.6 || item.at < run.from || (run.results.get(item.id)>=0 && !isRail(item.type))) continue;
    const active = run.rail?.item === item;
    const trail = hasSlideColor(item.type) && (active
      ? { start: run.rail.start, end: Math.min(time, run.frame * STEP) }
      : run.railTrails.findLast(contact => contact.item === item));
    const shift = item === run.board ? dashView(time,run.dash,item).board : 0;
    paintObject(ctx,item,shift ? t=>position(t)+shift : position,false,active,time-.8,time+2.8,run.results,trail);
  }
  for (const e of run.effects) {
    const age = clamp((time-e.t)/.65);
    if (e.type === "diamond") continue;
    if (e.type === "perfect") {
      paintPerfectEntry(ctx, e.item, position, Math.max(0, time - e.t), motion);
      continue;
    }
    if (e.type === "miss") {
      paintMiss(ctx, e, position, Math.max(0, time - e.t), motion);
      continue;
    }
    if (e.type === "pulse") continue;
    const color = e.item.color ?? "#f2c394";
    if (e.type === "boardBreak") {
      paintBoardBreak(ctx, e, time, position, motion);
      continue;
    }
    if (e.type === "dash") {
      const progress = clamp((time - e.t) / .34);
      if (progress >= 1) continue;
      ctx.save();
      ctx.translate(position(e.t), e.y);
      ctx.rotate(dashAngle(e.item));
      for (let i = 0; i < 15; i++) {
        const x = -progress * (48 + 190 * noise(i + 51));
        const y = (noise(i + 40) - .5) * (22 + progress * 130);
        ctx.globalAlpha = (1 - progress) ** 2 * (.48 + .52 * noise(i + 3));
        stroke(ctx, x, y, x - (8 + 38 * noise(i + 62)) * (1 - progress), y * 1.14,
          i % 4 === 0 ? "#fff4dd" : color, 1 + 1.6 * (1 - progress));
      }
      ctx.restore();
      continue;
    }
    ctx.globalAlpha = (1-age)**2;
    ctx.beginPath();
    ctx.arc(PLAYER,e.y,12+age*88,0,TAU);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.stroke();
    for(let i=0;i<7;i++) {
      const angle = i*2.4, radius = age*85*noise(i+7);
      const x = PLAYER+Math.cos(angle)*radius-age*47;
      const y = e.y+Math.sin(angle)*radius;
      stroke(ctx,x,y,x+5,y+2,color,2);
    }
  }
  ctx.globalAlpha = 1;
  const actor = { ...seaActor(sea),tern:project.scenes[0].bird === "arctic-tern" };
  const dashOffset = sea ? dashView(time,run.dash,run.board).actor : 0;
  if (sea) seaSpray(ctx,sea,run,dashOffset);
  ctx.save();
  const depth = sea && (preview || run.frame * STEP >= run.from - STEP/2)
    ? seaImmersion(ctx,sea,PLAYER+dashOffset+(actor.x ?? 0),run.y+(actor.y ?? 0)) : 0;
  bat(ctx,time,run,scene.colors,actor);
  ctx.restore();
  if (sea) {
    seaForeground(ctx,sea,resonance);
    waveMist(ctx,sea);
  }
  if (depth > 0) {
    ctx.globalAlpha = depth * .32;
    ctx.fillStyle = "#0a283c";
    ctx.fillRect(-96,-96,WIDTH+192,HEIGHT+192);
    ctx.globalAlpha = 1;
  }
  for (const line of run.lyrics) { ctx.save(); paintLyrics(ctx,line,time,position); ctx.restore(); }
  const tr = transitions.find(item => time>=item.start && time<item.end);
  if (!sea && tr?.mode === "takeover" && scene.opacity > 0) {
    const progress=(time-tr.start)/(tr.end-tr.start);
    ctx.fillStyle = "#142733";
    const height = 42*Math.sin(progress*Math.PI);
    ctx.fillRect(-80,-80,WIDTH+160,80+height);
    ctx.fillRect(-80,HEIGHT-height,WIDTH+160,80+height);
  }
  ctx.restore();
  ctx.save();
  if (title && !skyTitle) paintTitle(ctx,title,time,view);
  paintCaptions(ctx,project.events,time,run.y,view,motion);
  ctx.restore();
  return depth;
}
