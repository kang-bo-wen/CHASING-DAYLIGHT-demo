import { orbitHeight, WIDTH, HEIGHT, PLAYER, SPEED, STEP, TOP, BOTTOM, sceneAt, isRail, diamondShape, isBody, isArea, railPieces, hasSlideColor, tools, yOn, objectEnd, midpoint, flightRoomAt } from "./project.mjs";
import { zone, isDashing, isVerticalDash, BOARD_HALF_LENGTH, BOARD_HALF_THICKNESS, dashDuration, dashTravel, LYRIC_HOLD, LYRIC_FADE, DIAMOND_DURATION, deadline } from "./level.mjs";
import { topCamera, projectGround, groundDistance } from "./top-view.mjs";
import { paintScene } from "./scenery.mjs";
import { paintWeather } from "./weather.mjs";
import { intensity, environment, iceScene } from "./atmosphere.mjs";
import { paintPointSkin, pointResonance, paintRelease, paintStringWake, paintTimbre, paintZone, paintBody, railSurface, boardSurface, boardResponse } from "./feedback.mjs";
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
function ternWing(ctx, near, reach, flex, turn, fold, ink) {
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
  if(ink) {
    const gradient=ctx.createLinearGradient(-45,tip,-18,-16);
    gradient.addColorStop(0,ink.color);
    gradient.addColorStop(1,ink.color+"00");
    ctx.globalAlpha*=ink.amount;
    ctx.fillStyle=gradient;
    ctx.fill();
    ctx.beginPath();ctx.moveTo(-23,-24);ctx.quadraticCurveTo(-34,-25,-45,tip);
    ctx.strokeStyle=ink.color;ctx.lineWidth=2.2;ctx.stroke();
  }
  ctx.restore();
}

function paintTern(ctx, t, pose, power, tilt, flight) {
  const {turn=0, tuck=0, glide=0, spread=0, downstroke=0, wingLift=0, roll=0} = pose;
  const {phase:beat=12.4*t, effort=0, sweep=0} = flight.wing ?? {};
  const free = 1-clamp(Math.max(turn,downstroke,wingLift,tuck));
  const drive = free*effort;
  const fold = Math.max(power,tuck,.64*sweep*free);
  const rest = (1-.58*Math.max(glide,turn))*(.74+.26*Math.cos(3.1*t));
  const amplitude = mix(rest*(1-.7*sweep),1,drive);
  const stroke = Math.sin(beat)*amplitude;
  const flex = Math.sin(beat-.72)*amplitude;
  const lift = (.38+.41*drive)*stroke + .52*wingLift - .58*downstroke;
  const upper = mix(.86 + lift + .48*spread + .62*turn + .65*roll, .15, fold);
  const lower = mix(.67 - .74*lift + .3*spread + .8*turn - .85*roll, .10, fold);
  const drift = 2.8*Math.sin(t*4.1-.5) - 10*tilt - 2*stroke;
  ctx.save();
  ctx.scale(1+.19*power,1-.12*power);
  ternWing(ctx,false,lower,-6*flex-8*roll,turn,fold,pose.ink);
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
  ternWing(ctx,true,upper,7*flex+9*roll,turn,fold,pose.ink);
  ctx.restore();
}

function bat(ctx, t, flight, pose, lighting) {
  const dash = isDashing(flight, t);
  const progress = clamp((t - flight.dash + STEP) / dashDuration(flight.board));
  const vertical = dash && isVerticalDash(flight.board);
  const power = !dash ? 0 : vertical ? Math.sin(Math.PI * progress ** .82) : (1-progress) ** 1.3;
  const divePose = smooth(flight.diveBlend ?? 0);
  const diving = divePose > .001;
  const normalTilt = clamp(flight.vy / 1700, -.21, .26);
  const diveTilt = Math.atan2(flight.vy, SPEED);
  const tilt = mix(normalTilt, diveTilt, divePose);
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
  const scale = pose?.scale ?? 1;
  ctx.scale(scale,scale);
  if (dash) {
    ctx.save();
    ctx.rotate(vertical ? rotation : dashAngle(flight.board));
    for (let i = 0; i < 5; i++) {
      const y = (i - 2) * (4 + 3 * power);
      const length = (42 + power * (vertical ? 84 : 150)) * (.45 + noise(i + 57) * .55);
      const trail = ctx.createLinearGradient(-length, 0, 12, 0);
      trail.addColorStop(0, "transparent");
      trail.addColorStop(1, i === 2 ? "#fff0ca" : "#fb8359");
      ctx.globalAlpha = power * (i === 2 ? .96 : .56);
      stroke(ctx, -length, y, 9 - Math.abs(i - 2) * 11, y * .65, trail, i === 2 ? 3 : 1.5);
    }
    ctx.restore();
  }
  ctx.save();
  if (diving) ctx.rotate(rotation * divePose);
  for (let i = pose?.hideTrail ? 0 : 7; i > 0; i--) {
    ctx.globalAlpha = (8 - i) / 35 * (1 - power) * (1+.9*turn);
    const left = -i * (12+4*turn);
    const normalY = -1 + i*rotation*5 + (i*.6+7)*turn;
    const y = mix(normalY, 0, divePose);
    stroke(ctx, left, y, left+8+9*turn, y-(8-i)*turn*1.7, "#b7ede0", Math.max(1, (8-i)*.49));
  }
  ctx.restore();
  ctx.globalAlpha = 1;
  const angle = rotation + (pose?.bank ?? 0);
  if (lighting) {
    const layer = ternLayer ??= buffer(192,192);
    layer.clearRect(0,0,192,192);
    layer.save();
    layer.translate(96,96);
    layer.rotate(angle);
    paintTern(layer, t, pose, power, tilt, flight);
    layer.restore();
    // Light stays vertical even when the bird pitches into a dive.
    const tint = layer.createLinearGradient(0,64,0,123);
    tint.addColorStop(0,rgba(lighting.sky,.52));
    tint.addColorStop(.52,rgba(lighting.sky,.28));
    tint.addColorStop(1,rgba(lighting.low,.44));
    layer.save();
    layer.globalCompositeOperation = "source-atop";
    layer.fillStyle = tint;
    layer.fillRect(0,0,192,192);
    layer.restore();
    ctx.drawImage(layer.canvas,-96,-96);
  } else {
    ctx.rotate(angle);
    paintTern(ctx, t, pose, power, tilt, flight);
  }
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

function layoutCaption(ctx, event, y, { left, right }, speaker = PLAYER) {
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
  const x = dialogue ? clamp(speaker, left + width / 2 + 8, right - width / 2 - 8) : (left + right) / 2;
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

function paintCaptions(ctx, events, time, y, view, motion, speaker = PLAYER) {
  let narration, dialogue;
  for (const event of events) {
    if (time < event.at || time >= event.at + event.duration || !event.text.trim()) continue;
    if (event.presentation === "title") continue;
    if (event.type === "narration" && (!narration || event.at >= narration.at)) narration = event;
    if (event.type === "dialogue" && (!dialogue || event.at >= dialogue.at)) dialogue = event;
  }
  const notice = narration && layoutCaption(ctx,narration,y,view);
  const speech = dialogue && layoutCaption(ctx,dialogue,y,view,speaker);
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

function paintTitle(ctx,event,time,{left,right}) {
  const age = time-event.at;
  const fade = Math.min(1.35,event.duration*.32);
  const opacity = smooth(Math.min(age,event.duration-age)/fade);
  const letters = Array.from(event.text.trim().replace(/\s+/gu," "));
  const size = Math.min(119,(right-left)*.66/Math.max(2,letters.length));
  const travel = smooth(age/event.duration);
  const spacing = size*(.62+.14*travel);
  const x = (left+right)/2;
  const y = HEIGHT*.32;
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

const lyricFace = '"Helvetica Neue", "Segoe UI", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif';
const lyricLayouts = new WeakMap();

function layoutLyrics(ctx, item, size) {
  if (lyricLayouts.has(item)) return lyricLayouts.get(item);
  const layout = [];
  let pen = 0, previous = "", previousWidth = 0;
  for (const glyph of item.lyricGlyphs) {
    const { text } = glyph;
    const width = ctx.measureText(text).width;
    if (previous && previous !== " " && text !== " ") {
      pen += ctx.measureText(previous + text).width - previousWidth - width;
    }
    if (text !== " ") layout.push({ ...glyph, x: pen, width });
    pen += width + size * .018;
    previous = text;
    previousWidth = width;
  }
  lyricLayouts.set(item, layout);
  return layout;
}

function paintLyrics(ctx, { item, start, end, offset = 0 }, time, position, view, motion, projection) {
  if (time < start || time >= end + LYRIC_HOLD + LYRIC_FADE) return;
  const size = item.lyricSize ?? 20;
  const style = item.lyricStyle === "粗体" ? "600" : item.lyricStyle === "斜体" ? "italic 400" : "400";
  ctx.font = `${style} ${size}px ${lyricFace}`;
  ctx.fontKerning = "normal";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const layout = layoutLyrics(ctx, item, size);
  // A late pickup begins with the portion of the lyric that is still being sung.
  const first = layout.findIndex(glyph => glyph.time + offset >= start - STEP);
  if (first < 0) return;
  const audible = Math.min(time, end) - offset;
  const firstX = layout[first].x;
  if (audible < layout[first].time) return;

  const rail = isRail(item.type);
  const follow = Math.min(time, end);
  const routeY = yOn(item, follow);
  const lead = rail ? size * .54 : clamp((item.at - start) * SPEED, -32, 54) + size * .5;
  const origin = projected(projection, position(time), routeY);
  const anchor = origin.x + lead - (!rail && motion ? 34 * (1 - Math.exp(-(time - start) * 2.4)) : 0);
  const runway = Math.max(80, Math.min(460, view.right - anchor - 28));
  let head = first;
  while (head + 1 < layout.length && layout[head + 1].time <= audible) head++;
  const current = layout[head], next = layout[head + 1];
  const advance = next && next.time + offset <= end
    ? mix(current.x + current.width, next.x + next.width, smooth((audible - current.time) / (next.time - current.time)))
    : current.x + current.width;
  // Long lyrics travel through the available space without re-centering each word.
  const overflow = Math.max(0, advance - firstX - runway + 46);
  const pan = overflow < 46 ? overflow ** 2 / 92 : overflow - 23;
  const fade = Math.max(0, time - end - LYRIC_HOLD);
  const gust = smooth(fade / LYRIC_FADE);
  const span = Math.max(1, current.x - firstX);
  const opacity = ctx.globalAlpha;
  ctx.fillStyle = item.lyricColor ?? "#f6f5ee";
  ctx.shadowColor = "#17252e80";
  ctx.shadowOffsetY = 1;
  ctx.shadowBlur = 4;
  for (let i = first; i <= head; i++) {
    const glyph = layout[i];
    const distance = glyph.x - firstX - pan;
    const edge = smooth((distance + glyph.width + 28) / 28);
    if (!edge) continue;
    const gap = (layout[i + 1]?.time ?? glyph.time + .1) - glyph.time;
    const ink = smooth((time - Math.max(start, glyph.time + offset)) / clamp(.06 + gap * .5, .075, .14));
    const phase = (glyph.x - firstX) / span;
    const delay = phase * .19;
    const dissolve = smooth((fade - delay) / (LYRIC_FADE - delay));
    if (!ink || dissolve >= 1) continue;
    const aboveRoute = rail ? size * Math.tanh((yOn(item, follow + distance * .55 / SPEED) - routeY) / 32) : 0;
    const windX = motion ? -84 * gust + (phase - .5) * 19 * dissolve : 0;
    const windY = motion ? -37 * gust - (1 - phase) * 9 * dissolve : 0;
    ctx.globalAlpha = opacity * edge * ink * (1 - dissolve);
    ctx.fillText(glyph.text, anchor + distance + windX,
      origin.y + aboveRoute - 20 - size * .77 + windY + (motion ? (1 - ink) * 2 : 0));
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
  const age = Math.max(0, time - t)*(item.feedbackBeats?fragmentLifetime/item.feedbackSeconds:1);
  if (age >= fragmentLifetime) return;
  const angle = dashAngle(item);
  const pace = motion ? 1 : .42;
  const travel = (1 - Math.exp(-3.1 * (age + STEP))) / 3.1 * pace;
  const opacity = (item.feedbackPower??100)/100*(1 - clamp((age - .15) / (fragmentLifetime - .15)) ** 1.5);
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

function paintDiamondResonance(ctx, color, progress, motion, gain) {
  const age = progress * DIAMOND_DURATION;
  const fade = (1 - progress) ** 2;
  const attack = Math.exp(-age * 19);
  const travel = motion ? 1 : .32;
  ctx.save();
  ctx.translate(-age * 100 * travel, 0);
  ctx.globalCompositeOperation = "screen";

  const radius = 105 + 155 * progress * travel;
  const bloom = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  bloom.addColorStop(0, "#efffff");
  bloom.addColorStop(.32, color + "8c");
  bloom.addColorStop(1, color + "00");
  ctx.globalAlpha = gain * (.36 * fade + .58 * attack) * (motion ? 1 : .55);
  ctx.fillStyle = bloom;
  ctx.fillRect(-radius, -radius, radius * 2, radius * 2);

  // The second contour follows the leading edge like a piano damper lifting.
  for (const delay of [0, .084]) {
    if (age < delay) continue;
    const expansion = 1 - Math.exp(-4.3 * (age - delay));
    const r = 18 + expansion * 153 * travel;
    ctx.globalAlpha = gain * fade * (delay ? .58 : .95);
    polygon(ctx, [0,-r,r,0,0,r,-r,0], null, delay ? color : "#edfffc", delay ? 1.1 : 1.5 + attack);
  }

  const span = 72 + 126 * (1 - attack) * travel;
  ctx.globalAlpha = gain * attack * (motion ? 1 : .4);
  polygon(ctx, [-span,0,-6,-3,0,-64,6,-3,span,0,6,3,0,64,-6,3], "#f4ffff");
  for (let i = 0; i < 9; i++) {
    const angle = i * 2.4;
    const distance = 23 + (1 - Math.exp(-age * 3)) * (50 + 130 * noise(i+29)) * travel;
    const x = Math.cos(angle) * distance;
    const y = Math.sin(angle) * distance * .72 - progress * 54 * travel;
    const size = 1.5 + noise(i+45) * 2.2;
    ctx.globalAlpha = gain * fade * (.7 + .3 * Math.sin(i + age * 14));
    polygon(ctx, [x-size,y,x,y-size*1.7,x+size,y,x,y+size*1.7], i % 2 ? color : "#ffffff");
  }
  ctx.restore();
}

function paintRing(ctx, x, y, color, age, gain = 1) {
  ctx.globalAlpha = gain*(1-age)**2;
  ctx.beginPath();
  ctx.arc(x,y,12+age*88,0,TAU);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.stroke();
  for(let i=0;i<7;i++) {
    const angle = i*2.4, radius = age*85*noise(i+7);
    const px = x+Math.cos(angle)*radius-age*47;
    const py = y+Math.sin(angle)*radius;
    stroke(ctx,px,py,px+5,py+2,color,2);
  }
}

function paintBeatHit(ctx,item,age,motion,density=1) {
  const u = clamp(age/item.feedbackSeconds);
  const gain = (item.feedbackPower ?? 100)/100 * density;
  if (!gain || u>=1) return;
  const kind = item.timbre ?? "classic";
  if (kind==="none") return;
  if (kind==="crystal" || (kind==="classic" && diamondShape(item))) {
    paintDiamondResonance(ctx,item.color,u,motion,gain);
  } else if (kind==="classic" || kind==="pulse") paintRing(ctx,0,0,item.color,u,gain);
  else paintTimbre(ctx,item,Math.max(0,age),u,motion,gain);
}

export function paintBeatPreview(ctx,item,age,motion) {
  ctx.save();
  ctx.scale(ctx.canvas.width/600,ctx.canvas.height/210);
  ctx.fillStyle="#091820";
  ctx.fillRect(0,0,600,210);
  ctx.translate(340,105);
  ctx.scale(.76,.76);
  if (age>=0) paintBeatHit(ctx,item,age,motion);
  else paintObject(ctx,{...item,y:0},()=>-age*SPEED);
  ctx.globalAlpha=1;
  paintTern(ctx,motion ? age : 0,{},0,0,{});
  ctx.restore();
}

const railDashes = {
  rail: [[], []],
  rhythm: [[9, 5], [9, 5]],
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
  const style = object.lineStyle ?? "clean";
  for (let i = 0; i < edges.length; i++) {
    const edgeWidth = width;
    const dashes = style === "vocal" ? (i ? [1.5, 4.5] : [])
      : style === "dashed" ? [10, 7] : railDashes[object.type][i];
    if (style === "glow") {
      ctx.save();
      ctx.globalAlpha *= .24;
      ctx.strokeStyle = color;
      ctx.lineWidth = edgeWidth + 6;
      ctx.setLineDash(dashes);
      ctx.stroke(edges[i]);
      ctx.restore();
    }
    ctx.setLineDash(dashes);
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
  const progress = clamp(age / (item.feedbackBeats?item.feedbackSeconds:.38));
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
  ctx.globalAlpha = (1 - progress ** 2)*(item.feedbackPower??100)/100;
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
  ctx.globalAlpha = (1 - progress ** 2) ** 2*(item.feedbackPower??100)/100;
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

function paintRailEntrance(ctx, type, style, x, y, tangent, color, selected) {
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(tangent);
  ctx.setLineDash([]);
  const highlight = selected ? "#ffffff" : "#fff0dc";
  const chevron = [-5,-6,0,-6,6,0,0,6,-5,6,1,0];
  if (style === "vocal") {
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

function paintBeatGlyph(ctx, x, y, color, strong, diamond, selected, opacity, diameter=strong?28:20, shape) {
  const radius = diameter/2;
  const cut = Math.min(radius*.35,strong?5:3);
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(diamond ? Math.PI/4 : 0);
  ctx.lineJoin = "bevel";
  const alpha = ctx.globalAlpha;
  ctx.globalAlpha = alpha * opacity / 100;
  if(["circle","hex","triangle"].includes(shape)) {
    ctx.beginPath();
    if(shape==="circle")ctx.arc(0,0,radius,0,TAU);
    else {
      const count=shape==="hex"?6:3;
      for(let i=0;i<count;i++)ctx.lineTo(Math.sin(i*TAU/count)*radius,-Math.cos(i*TAU/count)*radius);
      ctx.closePath();
    }
    ctx.fillStyle=color+"73";ctx.fill();ctx.strokeStyle=selected?"#fff0dc":color;ctx.lineWidth=2;ctx.stroke();
    ctx.restore();return;
  }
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

const rockOutline = [0,-1, .63,-.69, .85,.09, .47,.73, -.13,1, -.64,.47, -.75,-.24];
const rockFaces = [
  { points:[0,-1, .63,-.69, .13,-.31], color:"#82959b" },
  { points:[0,-1, .13,-.31, -.75,-.24], color:"#60767f" },
  { points:[.63,-.69, .85,.09, .13,-.31], color:"#455962" },
  { points:[.13,-.31, .85,.09, .47,.73, -.17,.23], color:"#34454e" },
  { points:[-.75,-.24, .13,-.31, -.17,.23, -.64,.47], color:"#536972" },
  { points:[-.17,.23, .47,.73, -.13,1], color:"#455a64" },
  { points:[-.64,.47, -.17,.23, -.13,1], color:"#687b80" },
];

function paintTailRock(ctx, x, y, radius, selected) {
  const width = Math.min(20, radius * .62);
  const scale = (point, i) => point * (i % 2 ? radius : width);
  ctx.save();
  ctx.translate(x, y);
  for (const { points, color } of rockFaces) polygon(ctx, points.map(scale), color);
  polygon(ctx, rockOutline.map(scale), null, selected ? "#e5efec" : "#b5c5c6", selected ? 1.6 : 1);
  stroke(ctx, 0, -radius, -.75 * width, -.24 * radius, "#d5deda", 1.25);
  ctx.restore();
}

function rockColor(item,face) {
  if (item.type!=="obstacle" || !item.color || item.color.toLowerCase()===tools.obstacle.color) return face;
  const shade = (parseInt(face.slice(1,3),16)-102)/130;
  return blend(item.color, shade<0 ? "#071320" : "#ffffff", Math.abs(shade));
}

function paintObstacle(ctx, object, xpos, selected, broken = false) {
  if (broken) return;
  const size = object.size ?? 48;
  const width = Math.min(20, size * .62);
  ctx.save();
  ctx.translate(xpos(object.at), object.y);
  ctx.rotate((object.angle ?? 0) * Math.PI / 180);
  for (const { points, color } of rockFaces) polygon(ctx, points.map((point, i) => point * (i % 2 ? size : width)), rockColor(object,color));
  polygon(ctx, rockOutline.map((point, i) => point * (i % 2 ? size : width)), null,
    selected ? "#eff5e9" : "#b5c5c6", selected ? 1.6 : 1);
  ctx.globalAlpha = .25;
  ctx.strokeStyle = "#e0d0a9";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, size * 1.22, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function paintRockBreak(ctx, effect, position, age, motion) {
  if(effect.item.feedbackBeats) age*=.58/effect.item.feedbackSeconds;
  if (age < 0 || age >= .58) return;
  const { item, y } = effect;
  const centerY = item.obstacleY ?? item.y ?? yOn(item, item.end);
  const radius = item.size ?? item.release?.radius ?? 38;
  const width = Math.min(20, radius * .62);
  const seed = item.last;
  const hitY = clamp(y - centerY, -radius, radius);
  const travel = 1 - Math.exp(-age * 5);
  const fade = (item.feedbackPower??100)/100*(1 - smooth((age - .16) / .42));
  const scatter = motion ? 1 : .38;
  ctx.save();
  ctx.translate(position(item.obstacleTime ?? item.at), centerY);
  for (const [i, { points, color }] of rockFaces.entries()) {
    let cx = 0, cy = 0;
    for (let j = 0; j < points.length; j += 2) {
      cx += points[j] * width;
      cy += points[j + 1] * radius;
    }
    cx *= 2 / points.length;
    cy *= 2 / points.length;
    const lift = (cy - hitY) / radius;
    const dx = (23 + noise(seed + i * 7) * 55 + cx) * travel * scatter;
    const dy = (45 * lift * travel + age * age * 64) * scatter;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(cx + dx, cy + dy);
    ctx.rotate((noise(seed + i * 11) - .5) * 3.2 * travel * scatter);
    const shape = points.map((point, j) => j % 2 ? point * radius - cy : point * width - cx);
    polygon(ctx, shape, rockColor(item,color), "#b0c1c3", .7);
    ctx.restore();
  }
  const dust = smooth(age / .045) * (1 - smooth(age / .42));
  for (let i = 0; i < (motion ? 16 : 7); i++) {
    const k = seed + i * 13;
    const x = (-7 + noise(k) * 104 * travel) * scatter;
    const py = hitY + (noise(k+1) - .5) * (radius + 58) * travel * scatter;
    const size = .5 + noise(k+2) * 1.5;
    ctx.globalAlpha = dust * (.24 + noise(k+3) * .5);
    ctx.fillStyle = i % 4 === 0 ? "#f5dfb8" : "#c2d4d4";
    ctx.fillRect(x, py, size, size);
  }
  ctx.restore();
}

function reactToRockHit(actor, effect, time, motion) {
  const age = Math.max(0, time - effect.t);
  const amount = motion ? 1 : .55;
  const recoil = smooth(age / .024) * (1 - smooth((age - .025) / .135));
  const brace = smooth(age / .037) * (1 - smooth((age - .062) / .19));
  const push = smooth((age - .105) / .085) * (1 - smooth((age - .21) / .24));
  const rim = effect.y - (effect.item.obstacleY ?? effect.item.y ?? yOn(effect.item, effect.item.end));
  const away = Math.abs(rim) > 5 ? Math.sign(rim) : (effect.incomingVy < -30 ? 1 : -1);
  actor.x = (actor.x ?? 0) - 13 * recoil * amount;
  actor.y = (actor.y ?? 0) + away * 6 * recoil * amount;
  actor.bank = (actor.bank ?? 0) + away * (.34 * recoil + .11 * brace - .12 * push) * amount;
  actor.turn = Math.max(actor.turn ?? 0, .24 * brace * amount);
  actor.tuck = (actor.tuck ?? 0) * (1 - .86 * brace);
  actor.spread = (actor.spread ?? 0) + (.36 * brace + .1 * push) * amount;
  actor.wingLift = (actor.wingLift ?? 0) + .38 * brace * amount;
  actor.downstroke = (actor.downstroke ?? 0) + .46 * push * amount;
}

// The loose ends recoil towards the rail and the bird. Use the chart clock
// for the anchor so it keeps moving with the rail after the hit.
function paintTetherBreak(ctx,hit,position,age,motion) {
  const u=clamp(age/.36);
  if(u>=1) return;
  const pull=motion?1-(1-u)**3:.45;
  const x=position(hit.item.at),y=hit.tetherY,h=hit.item.y-y;
  const split=1-.48*(1-pull);
  const sx=mix(x,PLAYER,split),sy=y+h*split;
  ctx.save();
  ctx.lineCap="round";
  ctx.setLineDash([3,4]);
  ctx.lineWidth=1.8;
  ctx.strokeStyle=hit.item.color;
  ctx.globalAlpha=(1-u)*.94;
  ctx.beginPath();
  ctx.moveTo(x,y);
  ctx.quadraticCurveTo(x-24*pull,y+h*.28*(1-pull),x-13*pull,y+h*.48*(1-pull));
  ctx.moveTo(PLAYER,hit.item.y);
  ctx.quadraticCurveTo(PLAYER-12*pull,hit.item.y-h*.2*(1-pull),sx-25*pull,sy);
  ctx.stroke();
  ctx.setLineDash([]);
  for(let i=0;i<6;i++) {
    const angle=i*TAU/6+.35,dx=Math.cos(angle),dy=Math.sin(angle);
    const d=2+pull*(i%2?20:29),cx=x+12*pull,cy=y+h*.5;
    stroke(ctx,cx+dx*d,cy+dy*d,cx+dx*(d+7),cy+dy*(d+7),i%2?hit.item.color:"#fff4d8",1.7);
  }
  ctx.restore();
}

function paintAttachment(ctx,point,rail,xpos,time,motion,editing,selected,character,ride) {
  const a=point.attachment,x=xpos(point.at),y=yOn(rail,point.at);
  const color=selected?"#fff3cb":point.color;
  if(a.style==="hidden" && !editing) return;
  ctx.save();
  ctx.lineCap="round";
  if(a.style==="orbit") {
    // Late entry starts at the actual orbit position, even within the lead.
    const lead=ride?Math.min(a.lead*rail.beat,point.at-ride.start*STEP):0;
    const u=lead>0?smooth(clamp((point.at-time)/lead)):1;
    const h=orbitHeight(y,a);
    const arc=t=>[x-(motion?22:0)*Math.sin(Math.PI*t),y+h*t];
    const [xx,yy]=arc(u);
    if(u>0) {
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.lineTo(xx,yy);
      ctx.save();
      ctx.setLineDash([3,4]);
      ctx.strokeStyle=color;ctx.globalAlpha*=ride ? .85 : .58;ctx.lineWidth=1.45;ctx.stroke();
      ctx.restore();
    }
    if(point.material && point.material!=="plain") paintPointSkin(ctx,point,xx,yy,selected,{time,motion,character});
    else paintBeatGlyph(ctx,xx,yy,color,point.size>=26,diamondShape(point),selected,point.opacity??100,point.size,point.figure);
  } else if(a.style==="node") {
    const pulse=editing?0:clamp(1-(point.at-time)/(.65*rail.beat));
    const length=clamp(point.size*1.1,14,45);
    ctx.globalAlpha*=(point.opacity??100)/100;
    for(const side of [-1,1]) {
      ctx.beginPath();
      for(let i=-12;i<=12;i++) {
        const k=i/12,t=point.at+k*length/SPEED;
        if(t<rail.at || t>objectEnd(rail)) continue;
        ctx.lineTo(xpos(t),yOn(rail,t)+side*(4.5+(1-k*k)**2*(3+pulse*4)));
      }
      ctx.strokeStyle=color;ctx.lineWidth=1.6;ctx.stroke();
    }
    ctx.shadowColor=color;ctx.shadowBlur=8;ctx.fillStyle="#fffce7";
    ctx.beginPath();ctx.arc(x,y,2.6+pulse*1.6,0,TAU);ctx.fill();
  }
  if(editing) {
    ctx.globalAlpha=1;ctx.strokeStyle=selected?"#ffcb87":color;
    ctx.beginPath();ctx.arc(x,y,selected?10:7,0,TAU);ctx.stroke();
    if(a.style==="hidden") stroke(ctx,x-6,y+6,x+6,y-6,color,1.6);
  }
  ctx.restore();
}

export function paintAnchor(ctx,point,rail,xpos,selected,character) {
  paintAttachment(ctx,point,rail,xpos,0,false,true,selected,character);
}

export function paintObject(ctx, object, xpos, selected = false, active = false, start = -Infinity, end = Infinity, results, trail, release = object.release, rockBroken = false, frame) {
  const { at, y, color, type } = object;
  const x = xpos(at);
  if(isBody(type)) return paintBody(ctx,object,x,selected);
  if(isArea(type)) return paintZone(ctx,object,xpos,start,end,selected,0,null,false);
  if(type==="staccato") {
    for(const piece of railPieces(object,60/(object.beat??.5))) paintObject(ctx,piece,xpos,selected,false,start,end);
    return;
  }
  if (type === "obstacle") {
    paintObstacle(ctx, object, xpos, selected, rockBroken);
    return;
  }
  if (isRail(type)) {
    const low = Math.max(at, start), high = Math.min(objectEnd(object), end);
    if (high < low) return;
    ctx.save();
    ctx.lineCap = "butt";
    ctx.lineJoin = "round";
    const border = object.borderMode === "solid" ? object.borderWidth ?? tools[type].borderWidth : 0;
    const scoringEnd = Math.min(high, release?.start ?? high);
    const edges = low < scoringEnd ? railEdges(object, xpos, low, scoringEnd, 4.5 + border) : null;
    const width = object.lineWidth??2;
    ctx.lineDashOffset = Math.abs(xpos(low) - x);
    const now=trail?.now??0;
    const drift=trail && object.trailFx==="float" && object.feedbackPower!==0;
    if(drift) {
      ctx.save();ctx.beginPath();ctx.rect(xpos(trail.end),0,WIDTH*2,HEIGHT);ctx.clip();
    }
    if(edges) {
      strokeRail(ctx, object, edges, color, width, border);
      ctx.setLineDash([]);
      railSurface(ctx,object,xpos,low,scoringEnd,object.material,color,now);
    }
    if(drift) ctx.restore();
    if (trail && edges) {
      const touchedStart = Math.max(low, trail.start === object.first ? at : trail.start * STEP);
      const touchedEnd = Math.min(high, trail.end);
      if (touchedEnd > touchedStart) {
        const left = trail.start === object.first && touchedStart === at ? xpos(low) - 20 : xpos(touchedStart);
        const right = xpos(touchedEnd);
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, TOP - 40, right - left, BOTTOM - TOP + 80);
        ctx.clip();
        const ink=object.slideColor??tools[type].slideColor;
        ctx.globalAlpha*=(object.feedbackPower??100)/100;
        if(!drift && object.trailFx!=="none")strokeRail(ctx,object,edges,ink,width+.8,border);
        ctx.restore();
        ctx.setLineDash([]);
        railSurface(ctx,object,xpos,touchedStart,touchedEnd,object.trailFx,ink,now,trail.motion,true);
      }
    }
    ctx.setLineDash([]);
    if (release && high > release.start) {
      const buffer = railEdges(object, xpos, Math.max(low, release.start), high, 2.5);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha *= .56;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      for (const edge of buffer) ctx.stroke(edge);
      ctx.restore();
    }
    if (release?.obstacle && !rockBroken && high === objectEnd(object)) {
      paintTailRock(ctx, xpos(high), yOn(object, high), release.radius, selected);
    }
    if (selected) {
      for (const t of [low,high]) {
        ctx.fillStyle = "#fff0cd";
        ctx.fillRect(xpos(t)-3,yOn(object,t)-3,6,6);
      }
    }
    if (low === at && !drift) {
      const lead = Math.min(high, at+.045);
      const tangent = Math.atan2(yOn(object,lead)-y, xpos(lead)-x);
      paintRailEntrance(ctx, type, object.lineStyle ?? "clean", x, y, tangent, color, selected);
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
    boardSurface(ctx,object,x,y,dashAngle(object));
    return;
  }
  if(type==="point" && object.material && object.material!=="plain") {
    paintPointSkin(ctx,object,x,y,selected,frame);
    return;
  }
  const large = type === "strong" || type === "melody";
  const diamond = diamondShape(object);
  paintBeatGlyph(ctx,x,y,color,large||object.size>=26,diamond,selected,object.opacity??100,object.size,object.figure);
}

function flightProjection(room) {
  if (!room || (room.mode === "side" && Math.abs(room.angle) <= .0001)) return null;
  if (room.mode === "top") return topCamera(room.pitch);
  const angle = room.angle * Math.PI / 180;
  const zoom = 1 - Math.abs(angle) * .26, c = zoom * Math.cos(angle), s = zoom * Math.sin(angle);
  return { a:c, b:-s, c:s, d:c, x:PLAYER + Math.abs(s)*53, y:HEIGHT*.51 + s*127 };
}

function projected(view, x, y) {
  if (!view) return { x, y };
  if (view.pitch !== undefined) return projectGround(view,x-PLAYER,y-midpoint);
  return { x: view.x + (x - PLAYER) * view.a + (y - midpoint) * view.c,
    y: view.y + (x - PLAYER) * view.b + (y - midpoint) * view.d };
}



function gradient(ctx, x0, y0, x1, y1, stops) {
  const fill = ctx.createLinearGradient(x0,y0,x1,y1);
  for (const [offset,color] of stops) fill.addColorStop(offset,color);
  return fill;
}

function aerialWater(ctx, time, view, motion) {
  const lit = 1;
  const horizon = view.depth ? view.y + view.b / view.depth : -Infinity;
  const rim = Math.max(-96,horizon);
  if (horizon > -96) {
    ctx.fillStyle = gradient(ctx,0,-96,0,rim,[
      [0,blend("#162939","#4f6784",lit)], [1,blend("#7b949d","#ddc3a9",lit)],
    ]);
    ctx.fillRect(-96,-96,WIDTH+192,rim+97);
  }
  ctx.fillStyle = gradient(ctx,0,rim,0,HEIGHT+96,[
    [0,horizon > -96 ? blend("#496c7e","#7696a2",lit) : blend("#102535","#2b4c61",lit)],
    [.50,blend("#1a394c","#376075",lit)], [1,"#142d3c"],
  ]);
  ctx.fillRect(-96,rim,WIDTH+192,HEIGHT+96-rim);
  const drift = time * SPEED * (motion ? .74 : .36);
  const nearest = groundDistance(view,HEIGHT+100);
  const farthest = rim > -96 ? 9200 : Math.min(9200,groundDistance(view,-96));
  ctx.save();
  for (const [lo,hi,step,across] of [[nearest,730,70,118],[730,2250,165,254],[2250,farthest,365,690]]) {
    const start = Math.max(lo,nearest), end = Math.min(hi,farthest);
    for (let row=Math.floor((drift+start)/step);row<=(drift+end)/step;row++) {
      const forward = row*step - drift;
      if (forward < start || forward >= end) continue;
      const reach = (WIDTH*.6)*(1+forward*view.depth)/view.c;
      for (let col=-Math.ceil(reach/across);col<=Math.ceil(reach/across);col++) {
        const n = row*89+col*17, f = forward+step*.70*noise(n+12);
        const lateral = (col + .85*noise(n+66))*across;
        const half = across*(.15 + .54*noise(n+29)), crest = 2 + step*.10*noise(n+7);
        const a=projectGround(view,f,lateral-half), b=projectGround(view,f+crest,lateral-half*.2);
        const c=projectGround(view,f,lateral+half), d=projectGround(view,f-crest*.4,lateral+half*.27);
        ctx.globalAlpha = (.29+lit*.29)*(.22+.78*noise(n+4)) * (1-.62*smooth((f-1600)/6300));
        polygon(ctx,[a.x,a.y,b.x,b.y,c.x,c.y,d.x,d.y],n%4 ? "#88b6be" : "#193b50");
      }
    }
  }
  if (horizon > -96) {
    ctx.globalAlpha = .48;
    ctx.fillStyle = gradient(ctx,0,horizon-15,0,horizon+95,[[0,"#d5d4c600"],[.14,"#d5d4c6"],[1,"#d5d4c600"]]);
    ctx.fillRect(-96,horizon-15,WIDTH+192,110);
  }
  ctx.restore();
}

const topLaneCanvases = new WeakMap();
const laneLeft = -190, laneWidth = 1836;
function topLane(main) {
  let layer = topLaneCanvases.get(main);
  if (!layer) {
    const canvas = main.canvas.ownerDocument.createElement("canvas");
    canvas.width = laneWidth;
    canvas.height = HEIGHT;
    layer = canvas.getContext("2d");
    topLaneCanvases.set(main,layer);
  }
  layer.setTransform(1,0,0,1,0,0);
  layer.clearRect(0,0,laneWidth,HEIGHT);
  layer.setTransform(1,0,0,1,-laneLeft,0);
  return layer;
}

function paintTopLane(ctx, camera, image) {
  ctx.save();
  ctx.transform(0,-1,1,0,0,0);
  if (!camera.depth) {
    const p = projectGround(camera,laneLeft-PLAYER,-midpoint);
    ctx.drawImage(image,-p.y,p.x,laneWidth*-camera.b,HEIGHT*camera.c);
  } else {
    const near=laneLeft-PLAYER, far=near+laneWidth;
    const top=Math.max(-48,Math.ceil(projectGround(camera,far,0).y));
    const bottom=Math.min(HEIGHT+48,Math.floor(projectGround(camera,near,0).y));
    for (let y=top;y<bottom;y+=3) {
      const nextY=Math.min(bottom,y+3), f=groundDistance(camera,y), n=groundDistance(camera,nextY);
      const scale=camera.c/(1+(f+n)*.5*camera.depth);
      ctx.drawImage(image,n-near,0,f-n,HEIGHT,-nextY,camera.x-midpoint*scale,nextY-y,HEIGHT*scale);
    }
  }
  ctx.restore();
}

function aerialTern(ctx, t, flight, view, x, y, animate) {
  const heading = Math.atan2(Math.tan(flight.heading) * view.c, -view.b);
  const bank = clamp(flight.bank, -1, 1);
  const power = isDashing(flight,t) ? 1 - clamp((t-flight.dash)/dashDuration(flight.board)) : 0;
  const flap = .92 + .12 * (animate ? Math.sin(t * (flight.rail ? 7 : 14)) : 0);
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(heading);
  ctx.scale(1 + .13*power, Math.sin(view.pitch));
  if (power) {
    ctx.globalAlpha = .72*power;
    for (const side of [-1,1]) stroke(ctx,side*10,14,side*20,61+48*power,"#d4f4df",2);
    ctx.globalAlpha = 1;
  }
  for (const side of [-1,1]) {
    const reached = flap * (1 - .39 * Math.max(0, bank * side) + .08 * Math.max(0,-bank*side));
    ctx.save();
    ctx.scale(side*reached,1);
    const wing = gradient(ctx,3,-12,54,13,[[0,"#f9f3e7"],[.72,"#cddfe6"],[1,"#536779"]]);
    polygon(ctx,[3,-11,15,-14,32,-13,52,-5,66,7,48,4,32,7,17,12,4,10],
      wing,"#e7f0ed95",.8);
    polygon(ctx,[49,-7,66,7,52,4,42,5,47,1],"#364a62");
    ctx.restore();
  }
  polygon(ctx,[-6,4,-11,31,0,22,11,31,6,4],"#e8f2f0");
  ctx.fillStyle = gradient(ctx,-7,0,7,0,[[0,"#9bb5c8"],[.45,"#fff9e7"],[1,"#bacfd9"]]);
  ctx.beginPath();
  ctx.ellipse(0,-1,8.3,21,bank*.15,0,TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0,-17,6.4,8.2,0,0,TAU);
  ctx.fillStyle = "#223243";
  ctx.fill();
  polygon(ctx,[-3,-23,0,-34,3,-23],"#ef8460");
  ctx.restore();
}

// Sample a still only once. The palette follows the same easing as the picture.
const lightCache = new WeakMap();
let ternLayer;
function buffer(width,height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext("2d");
}
const rgba = (rgb,alpha) => "rgba("+rgb.join(",")+","+alpha+")";
const mixRGB = (from,to,k) => from.map((v,i) => Math.round(mix(v,to[i],k)));

function sampleLighting(image) {
  if (lightCache.has(image)) return lightCache.get(image);
  const sample = buffer(8,8);
  sample.scale(8/WIDTH,8/HEIGHT);
  cover(sample,image);
  const pixels = sample.getImageData(0,0,8,8).data;
  function mean(x,y,w,h) {
    const sum = [0,0,0];
    for (let row=y; row<y+h; row++) for (let col=x; col<x+w; col++) {
      const i = 4*(row*8+col);
      for (let c=0;c<3;c++) sum[c] += pixels[i+c];
    }
    return sum.map(s => Math.round(s/(w*h)));
  }
  const result = { sky:mean(0,2,6,3), low:mean(0,6,8,2) };
  lightCache.set(image,result);
  return result;
}

function stageLighting({ image, previous, opacity }) {
  let { sky, low } = sampleLighting(image);
  if (previous && opacity < 1) {
    const before = sampleLighting(previous);
    sky = mixRGB(before.sky,sky,opacity);
    low = mixRGB(before.low,low,opacity);
  }
  return { sky,low,ink:mixRGB(sky,[237,245,239],.52) };
}

// Keep the broad ink cuts along the margins and the playing area sparse.
function windPattern() {
  let seed = 916;
  const random = () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296);
  return Array.from({length:44},(_,i) => {
    const edge = i < 10, near = i < 5 || i > 35;
    return { edge, near, start:random(),
      y:edge ? (i%2 ? 690 : 30)+(i%2 ? -1 : 1)*random()*85 : 60+random()*605,
      speed:near ? 620+random()*180 : 155+190*random(),
      length:edge ? 95+170*random() : near ? 24+35*random() : 8+19*random(),
      weight:edge ? 5+random()*11 : 1.2+random()*1.9,
      alpha:edge ? .08+random()*.09 : .14+random()*.29,
      bend:12*random()-6 };
  });
}
const windMarks = windPattern();

function paintWind(ctx,run,time,ink,near) {
  const distance = run.air?.distance ?? time;
  const stretch = isDashing(run,time) ? 1.85 : 1;
  ctx.save();
  for (const a of windMarks) {
    if (a.near !== near) continue;
    const span = WIDTH+2*a.length;
    const x = WIDTH+a.length-mod(a.start*span+distance*a.speed,span);
    const y = a.y+8*Math.sin(time*1.4+a.start*22);
    const k = a.length*(a.edge ? 1 : stretch), h = a.weight, b = a.bend;
    ctx.fillStyle = rgba(ink,a.alpha);
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.quadraticCurveTo(x+k*.2,y+b-h*.5,x+k*.53,y+b-h*.35);
    ctx.lineTo(x+k,y+b*.65);
    ctx.lineTo(x+k*.36,y+b*.86+h*.5);
    ctx.closePath();
    ctx.fill();
    if (a.edge) polygon(ctx,[x+k*.14,y+h,x+k*.62,y+h+b,x+k*.27,y+1.28*h+b*.45],ctx.fillStyle);
  }
  ctx.restore();
}

function paintWake(ctx,run,time,ink) {
  const distance = run.air?.distance ?? time;
  ctx.save();
  ctx.lineCap = "round";
  for (const side of [-1,1]) {
    const length = side < 0 ? 150 : 111;
    ctx.beginPath();
    const point = (d,y,t) => {
      const u = d/length;
      const offset = side*(14-8*run.diveBlend+9*u)+Math.sin(t*8+side*.7)*3.5*(1-u);
      ctx.lineTo(PLAYER-33-d,y+offset);
    };
    if (run.air) {
      for (const p of run.air.path) {
        const d = (distance-p.distance)*SPEED;
        if (d <= length) point(d,p.y,p.time);
      }
    } else {
      // The editor can scrub to any frame without replaying player input.
      for (let d=length;d>0;d-=5) point(d,run.y,time-d/SPEED);
      point(0,run.y,time);
    }
    const gradient = ctx.createLinearGradient(PLAYER-33-length,0,PLAYER-33,0);
    gradient.addColorStop(0,rgba(ink,0));
    gradient.addColorStop(.75,rgba(ink,.38+run.diveBlend*.16));
    gradient.addColorStop(1,rgba(ink,.14));
    ctx.lineWidth = side < 0 ? 1.9 : 1.35;
    ctx.strokeStyle = gradient;
    ctx.stroke();
  }
  ctx.restore();
}

function cover(ctx, image) {
  if (!image?.width || !image.height) return;
  const scale = Math.max(WIDTH / image.width, HEIGHT / image.height);
  const w = image.width * scale, h = image.height * scale;
  ctx.drawImage(image, (WIDTH - w) / 2, (HEIGHT - h) / 2, w, h);
}

const defaultEnvironment=environment();
let crossfade;
export function artFrame(background,time,run) {
  const {bpm,phase,end}=run.level.project;
  const reveal=background?.cues?.find(c=>c.animation==="sundown")?.time ??
    (background?.cues?.find(c=>c.animation==="icewall")?.time ?? 120)+135;
  return {time,end,reveal,beat:(time-phase)*bpm/60,distance:run.air?.distance ?? time,settings:background?.environment ?? defaultEnvironment,
    weather:intensity(background?.environment ?? defaultEnvironment,time)};
}
export function paintStaticStage(ctx, background, time = 0, raw = false, frame) {
  ctx.fillStyle = "#0c161e";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  let image = background, previous, opacity = 1, current, prior;
  if (background?.cues) {
    image = null;
    for (const cue of background.cues) {
      if (cue.time > time) break;
      if (!cue.bitmap) continue;
      prior=current;
      current=cue;
      previous = image;
      image = cue.bitmap;
      opacity = cue.duration ? smooth((time - cue.time) / cue.duration) : 1;
    }
  }
  if (!image) return;
  const draw=(out,cue,bitmap)=>{
    if (!frame || !cue) return cover(out,bitmap);
    const list=background.cues, end=list[list.indexOf(cue)+1]?.time ?? frame.end;
    paintScene(out,cue,{...frame,progress:clamp((time-cue.time)/Math.max(.001,end-cue.time))},cover);
  };
  if (opacity < 1 && previous) {
    draw(ctx,prior,previous);
    let incoming=image;
    if (frame) {
      crossfade ??= buffer(WIDTH,HEIGHT);
      crossfade.clearRect(0,0,WIDTH,HEIGHT);
      draw(crossfade,current,image);
      incoming=crossfade.canvas;
    }
    ctx.save();
    ctx.globalAlpha = opacity;
    cover(ctx,incoming);
    if (frame && current.transition==="mist") {
      const x=1640-2000*opacity, mist=ctx.createLinearGradient(x-920,0,x+920,200);
      mist.addColorStop(0,"transparent");mist.addColorStop(.5,"#d1e6eb");mist.addColorStop(1,"transparent");
      ctx.globalAlpha=.65*Math.sin(opacity*Math.PI);
      ctx.fillStyle=mist;ctx.fillRect(0,0,WIDTH,HEIGHT);
    }
    ctx.restore();
  } else draw(ctx,current,image);
  if (!raw) {
    // Keep the bright horizon visible on the right while protecting the player's lane.
    if (iceScene(current?.animation)) {
      const shade=ctx.createLinearGradient(0,0,WIDTH,0);
      shade.addColorStop(0,"#08101870");shade.addColorStop(.28,"#08101883");
      shade.addColorStop(.6,"#08101839");shade.addColorStop(1,"#08101851");
      ctx.fillStyle=shade;
    } else ctx.fillStyle = "rgba(8, 16, 24, .49)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    return { image, previous, opacity };
  }
}

export function paintGame(ctx, run, time, motion = true, view = { left: 0, right: WIDTH }, preview = false, editing = false, background) {
  const { project, chart, targets, transitions } = run.level;
  const activeScene = sceneAt(project,time);
  const incoming = !preview && transitions.find(tr => tr.previous === activeScene
    && tr.mode === "background" && time >= tr.start && time < tr.end)?.scene;
  const visibleTarget = item => chart || item.sceneId === activeScene.id || (incoming && item.sceneId === incoming.id)
    || (isRail(item.type) && item.at < activeScene.at && item.end >= activeScene.at);
  const events = chart ? project.events : project.events.filter(event => event.sceneId === activeScene.id);
  const effects = run.effects.filter(effect => visibleTarget(effect.item));
  const room = editing ? null : flightRoomAt(project,time);
  const projection = flightProjection(room);
  const overhead = room?.mode === "top";
  let title;
  for (const event of events) {
    if (event.presentation === "title" && time >= event.at && time < event.at+event.duration
      && event.text.trim() && (!title || event.at >= title.at)) title = event;
  }
  // Use the strongest envelope so chords and rapid runs never compound the camera kick.
  let impulse = 0, impact = 0;
  let lastRockHit;
  const brokenRocks = new Set();
  for (const effect of effects) {
    const age = Math.max(0, time - effect.t);
    if (effect.type === "obstacleHit" && time >= effect.t) {
      brokenRocks.add(effect.item.id);
      lastRockHit = effect;
    }
    if (effect.type === "diamond") {
      impulse = Math.max(impulse, effect.strength * Math.exp(-age * 32));
    } else {
      const strength = effect.type === "obstacleHit" ? effect.strength * .48 : effect.strength;
      impact = Math.max(impact, strength * Math.exp(-age * 16));
    }
  }
  const shake = motion ? impact + impulse : 0;
  const frame=chart && motion && !editing && !overhead ? artFrame(background,time,run) : null;
  const stage = chart && paintStaticStage(ctx,background,time,false,frame);
  const lighting = stage && !overhead && stageLighting(stage);
  const foreground=frame && !background?.hideWeather;
  const air = foreground && (lighting || background?.environment);
  const ink = lighting?.ink ?? [197,225,236];
  const wind=near=>{
    if (!air || !frame.weather.wind) return;
    ctx.save();ctx.globalAlpha=frame.weather.wind;
    paintWind(ctx,run,time,ink,near);
    ctx.restore();
  };
  if (foreground) paintWeather(ctx,frame,run,false);
  wind(false);
  ctx.save();
  if (shake > .08) {
    const n = Math.floor(time*93);
    const zoom = 1 + Math.min(.075, shake * .0024);
    ctx.translate(640,360);
    ctx.scale(zoom, zoom);
    ctx.translate(-640+(noise(n)-.5)*shake,
      -360+(noise(n+11)-.5)*shake*.6);
  }
  if (!chart) paintStaticStage(ctx);
  if (overhead) aerialWater(ctx,time,projection,motion);
  const main = ctx;
  const lane = overhead && (targets.length || effects.length) ? topLane(main) : null;
  if (lane) ctx = lane;
  const position = t => PLAYER+(t-time)*SPEED;
  if (projection && !overhead) {
    ctx.save();
    ctx.translate(projection.x,projection.y);
    ctx.transform(projection.a,projection.b,projection.c,projection.d,0,0);
    ctx.translate(-PLAYER,-midpoint);

  }
  const hits = effects.filter(e=>e.type==="diamond" || e.type==="point").slice(-16);
  for(const o of run.level.areas??[]) if(o.at<=time+2.8 && o.end>=time-1 && visibleTarget(o))
    paintZone(ctx,o,position,time-1,time+2.8,false,time,run.areas.get(o.id),motion,run.air,hits);
  // Keep overlapping tails behind playable objects, fading older voices first.
  for (const [i,e] of hits.entries()) {
    ctx.save();
    if(e.tetherY!==undefined) paintTetherBreak(ctx,e,position,time-e.t,motion);
    paintStringWake(ctx,e,time,position,motion);
    ctx.translate(PLAYER,e.y);
    const density=Math.min(1,3/(hits.length-i));
    paintBeatHit(ctx,e.item,time-e.t,motion,density);
    paintRelease(ctx,e,time-e.t,motion,density);
    if(isBody(e.item.type)) paintBody(ctx,{...e.item,y:e.item.y-e.y},-Math.max(0,time-e.t)*230,false,Math.max(0,time-e.t),e.y-e.item.y,motion);
    ctx.restore();
  }
  for (const item of targets) {
    if (item.at > time+2.8) break;
    if (isArea(item.type) || item.attachment || !visibleTarget(item)) continue;
    if (item.end < time-.6 || (run.results.get(item.id)>=0 && !isRail(item.type))) continue;
    if(item.at<run.from && !item.attached) continue;
    const active = run.rail?.item === item;
    const trail = hasSlideColor(item.type) && (active
      ? { start: run.rail.start, end: Math.min(time, run.frame * STEP) }
      : run.railTrails.findLast(contact => contact.item === item));
    const shift = item === run.board ? dashView(time,run.dash,item).board : 0;
    const echo=item.predecessor && item.at>time
      ? pointResonance(ctx,item,position(item.at),item.y,time,run,motion) : 0;
    if(item.at>=run.from) paintObject(ctx,item,shift ? t=>position(t)+shift : position,false,active,time-.8,time+2.8,
      run.results,trail && {...trail,now:time,motion},item.release,brokenRocks.has(item.id),{time,motion,y:run.y,echo,character:project.character});
    for(const p of item.attached??[]) if(p.at>=run.from && p.at<=time+2.8 && !run.results.has(p.id) &&
        (p.attachment.style==="orbit"?run.frame<=deadline(p):item.at>=run.from && p.at>=time))
      paintAttachment(ctx,p,item,position,time,motion,false,false,project.character,active?run.rail:null);
  }
  ctx.globalAlpha = 1;
  for (const e of effects) {
    const age = clamp((time-e.t)/(e.item.feedbackBeats?e.item.feedbackSeconds:.65));
    if (e.type === "diamond" || e.type === "point") continue;
    const fxField={perfect:"entryFx",line:"entryFx",lineEnd:"exitFx",check:"checkFx",
      miss:"missFx",enter:"entryFx",exit:"exitFx",dash:"dashFx",obstacleHit:"breakFx"}[e.type];
    const fx=fxField && e.item[fxField];
    if(fx && fx!=="classic" && fx!=="shatter") {
      ctx.save();ctx.translate(PLAYER,e.y);
      paintBeatHit(ctx,{...e.item,timbre:fx},time-e.t,motion);
      ctx.restore();
      continue;
    }
    if (e.type === "perfect") {
      paintPerfectEntry(ctx, e.item, position, Math.max(0, time - e.t), motion);
      continue;
    }
    if (e.type === "miss") {
      paintMiss(ctx, e, position, Math.max(0, time - e.t), motion);
      continue;
    }
    if (e.type === "pulse" || (e.type === "lineEnd" && brokenRocks.has(e.item.id))) continue;
    if (e.type === "obstacleHit") {
      paintRockBreak(ctx, e, position, time - e.t, motion);
      continue;
    }
    const color = e.item.color ?? "#f2c394";
    if (e.type === "boardBreak") {
      const o=e.item, kind=o.breakFx??"shatter";
      for(let j=0;j<(o.boardMode==="pierce"?o.layers:1);j++) {
        const delay=j*(o.interval??0)*o.beat;
        const dt=time-e.t-delay;
        if(dt<0)continue;
        const echo=j?{...e,t:e.t+delay,dash:e.dash+delay,item:{...o,at:o.at+delay}}:e;
        if(kind==="shatter") paintBoardBreak(ctx,echo,time,position,motion);
        else if(["pluck","bounce","scatter","fan"].includes(kind)) {
          boardResponse(ctx,o,PLAYER-dt*180,o.y,dashAngle(o),e.contact,dt,motion);
        } else {
          ctx.save();ctx.translate(PLAYER,e.y);
          paintBeatHit(ctx,{...o,timbre:kind},dt,motion);ctx.restore();
        }
      }
      continue;
    }
    if (e.type === "dash") {
      const progress = clamp((time - e.t) / (e.item.feedbackBeats?e.item.feedbackSeconds:.34));
      if (progress >= 1) continue;
      ctx.save();
      ctx.translate(position(e.t), e.y);
      ctx.rotate(dashAngle(e.item));
      for (let i = 0; i < 15; i++) {
        const x = -progress * (48 + 190 * noise(i + 51));
        const y = (noise(i + 40) - .5) * (22 + progress * 130);
        ctx.globalAlpha = (e.item.feedbackPower??100)/100 * (1 - progress) ** 2 * (.48 + .52 * noise(i + 3));
        stroke(ctx, x, y, x - (8 + 38 * noise(i + 62)) * (1 - progress), y * 1.14,
          i % 4 === 0 ? "#fff4dd" : color, 1 + 1.6 * (1 - progress));
      }
      ctx.restore();
      continue;
    }
    paintRing(ctx,PLAYER,e.y,color,age,(e.item.feedbackPower??100)/100);
  }
  ctx.globalAlpha = 1;
  if (lane) {
    ctx = main;
    paintTopLane(ctx,projection,lane.canvas);
  }
  const actor = {};
  const stain=motion && hits.findLast(e=>e.item.wingInk && e.item.material!=="plain" && time-e.t<.55);
  if(stain) actor.ink={color:stain.item.color,amount:stain.item.wingInk*.01*(1-smooth((time-stain.t)/.55))};
  actor.tuck = Math.max(actor.tuck ?? 0, smooth(run.diveBlend));
  const railPose = run.wing?.railBlend ?? 0;
  const railMotion = Math.sin(time * 7.4);
  actor.bank = (actor.bank ?? 0) + (run.wing?.railBank ?? 0);
  actor.glide = Math.max(actor.glide ?? 0, (.34 + .08 * railMotion) * railPose);
  actor.spread = (actor.spread ?? 0) + (.08 + .035 * railMotion) * railPose;
  actor.wingLift = (actor.wingLift ?? 0) + .12 * Math.sin(time * 8.2 + .7) * railPose;
  actor.downstroke = (actor.downstroke ?? 0) + (.08 + .05 * Math.max(0, Math.sin(time * 8.2))) * railPose;
  if (lastRockHit) reactToRockHit(actor, lastRockHit, time, motion);
  ctx.save();
  if (overhead) {
    const p = projected(projection,PLAYER+dashView(time,run.dash,run.board).actor,run.y);
    aerialTern(ctx,time,run,projection,p.x,p.y,motion);
  } else {
    if (lighting || background?.environment) actor.hideTrail = true;
    if (air && frame.weather.wake && (run.air || preview) && !isDashing(run,time)) {
      ctx.save();ctx.globalAlpha=frame.weather.wake;
      paintWake(ctx,run,time,ink);ctx.restore();
    }
    bat(ctx,time,run,actor,lighting);
  }
  ctx.restore();
  if (projection && !overhead) ctx.restore();
  wind(true);
  if (foreground) paintWeather(ctx,frame,run,true);
  for (const line of run.lyrics) if (visibleTarget(line.item)) {
    ctx.save(); paintLyrics(ctx,line,time,position,view,motion,projection); ctx.restore();
  }
  const tr = transitions.find(item => time>=item.start && time<item.end);
  if (tr?.mode === "takeover" && activeScene.art) {
    const progress=(time-tr.start)/(tr.end-tr.start);
    ctx.fillStyle = "#142733";
    const height = 42*Math.sin(progress*Math.PI);
    ctx.fillRect(-80,-80,WIDTH+160,80+height);
    ctx.fillRect(-80,HEIGHT-height,WIDTH+160,80+height);
  }
  ctx.restore();
  ctx.save();
  if (title) paintTitle(ctx,title,time,view);
  const speaker = projected(projection,PLAYER + (actor.x ?? 0),run.y + (actor.y ?? 0));
  paintCaptions(ctx,events,time,speaker.y,view,motion,speaker.x);
  ctx.restore();
}
