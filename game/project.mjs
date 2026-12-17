export const WIDTH = 1280;
export const HEIGHT = 720;
export const TOP = 147;
export const BOTTOM = 595;
export const PLAYER = 282;
export const SPEED = 454.25;
export const STEP = 1 / 120;
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const tick = t => Math.round(t / STEP);
export const id = () => crypto.randomUUID();

export const railBorderDefaults = { borderMode: "none", borderWidth: 1, borderColor: "#569383" };
export const tools = {
  strong: { label: "大方块", icon: "■", color: "#ffb187", opacity: 100, shake: 15, score: 100 },
  weak: { label: "小方块", icon: "▪", color: "#f5da9f", opacity: 100, shake: 7, score: 100 },
  melody: { label: "大菱形", icon: "◆", color: "#b8f0d4", score: 100 },
  note: { label: "小菱形", icon: "◇", color: "#b8f0d4", score: 100 },
  rail: { label: "普通线", icon: "━", color: "#9de3cb", slideColor: "#e1fff4", shape: "节点曲线", shake: 4, frequency: 4, score: 300, ...railBorderDefaults },
  rhythm: { label: "节奏线", icon: "↥", color: "#f2c394", slideColor: "#ff906e", shape: "节点曲线", shake: 4, frequency: 4, checkShake: 12, score: 300, ...railBorderDefaults },
  vocal: { label: "人声线", icon: "≋", color: "#ffd7bd", shape: "节点曲线", lyrics: "", lyricSize: 24, lyricStyle: "常规", score: 300, ...railBorderDefaults },
  board: { label: "跳板", icon: "▥", color: "#ff9a6f", direction: "right", score: 400 },
};
export const isRail = type => ["rail", "rhythm", "vocal"].includes(type);
export const isDiamond = type => type === "melody" || type === "note";
export const hasSlideColor = type => type === "rail" || type === "rhythm";
export const midpoint = (TOP + BOTTOM) / 2;

export function makeProject(song) {
  return {
    version: 1, title: song.title, song: { ...song }, start: 0, end: song.duration,
    bpm: song.bpm ?? 128, phase: song.phase ?? 0, startY: midpoint,
    scenes: [{ id: id(), at: 0, name: "场景 1", brief: "", theme: "black", transition: { duration: 0, mode: "background", brief: "" } }],
    objects: [], events: [],
  };
}

export const objectEnd = object => object.nodes?.at(-1).t ?? object.at;

export function sceneTransitions(project) {
  return project.scenes.slice(1).flatMap((scene, index) => {
    const { transition } = scene;
    if (!transition.duration) return [];
    const previous = project.scenes[index];
    return [{ ...transition, start: Math.max(previous.at, scene.at - transition.duration),
      end: scene.at, scene, previous }];
  });
}

export function* takeoverConflicts(project) {
  for (const transition of sceneTransitions(project)) {
    if (transition.mode !== "takeover") continue;
    for (const item of project.objects) {
      const start = Math.max(item.at, transition.start);
      const end = Math.min(objectEnd(item), transition.end);
      const overlaps = isRail(item.type) ? end - start > 1e-9
        : item.at >= transition.start - 1e-9 && item.at < transition.end - 1e-9;
      if (overlaps) yield { transition, item, start, end };
    }
  }
}

// Horizontal ends and turning points. The harmonic mean keeps each segment
// between its two anchors even when the time intervals differ substantially.
function nodeSlope(left, node, right) {
  if (!left || !right) return 0;
  const incoming = (node.y - left.y) / (node.t - left.t);
  const outgoing = (right.y - node.y) / (right.t - node.t);
  if (incoming * outgoing <= 0) return 0;
  return 2 * incoming * outgoing / (incoming + outgoing);
}

export function yOn(object, time) {
  const nodes = object.nodes;
  if (!nodes) return object.y;
  const last = nodes.findIndex(node => node.t >= time);
  if (last < 0) return nodes.at(-1).y;
  if (!last) return nodes[0].y;
  const a = nodes[last - 1], b = nodes[last];
  const u = (time - a.t) / (b.t - a.t);
  if (object.shape === "直线") return a.y + (b.y - a.y) * u;
  const before = nodes[last - 2] ?? a, after = nodes[last + 1] ?? b;
  const span = b.t - a.t;
  let m0 = span * (b.y - before.y) / (b.t - before.t);
  let m1 = span * (after.y - a.y) / (after.t - a.t);
  if (object.shape === "节点曲线") {
    m0 = span * nodeSlope(nodes[last - 2], a, b);
    m1 = span * nodeSlope(a, b, nodes[last + 1]);
  }
  return clamp((2*u**3 - 3*u**2 + 1)*a.y + (u**3 - 2*u**2 + u)*m0
    + (-2*u**3 + 3*u**2)*b.y + (u**3 - u**2)*m1, TOP, BOTTOM);
}

export function sceneAt(project, time) {
  return project.scenes.findLast(scene => scene.at <= time) ?? project.scenes[0];
}

export function validateProject(project) {
  const number = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
  const require = (valid, message) => { if (!valid) throw new Error(message); };
  const string = (value, max = 8000) => typeof value === "string" && value.length <= max;
  require(project?.version === 1 && string(project.title, 200), "关卡文件格式或版本无效");
  const { song, start, end, scenes, objects, events } = project;
  require(project.palette === undefined || project.palette === "sea", "道具配色无效");
  require(song && string(song.title, 300) && number(song.duration, .1, 7200), "音乐资料无效");
  require(number(start, 0, song.duration - .05) && number(end, start + .05, song.duration + .001), "歌曲起止时间无效");
  require(number(project.bpm, 30, 400) && number(project.phase, -7200, 7200) && number(project.startY, TOP, BOTTOM), "节拍网格或出生高度无效");
  require(Array.isArray(scenes) && scenes.length && scenes.length <= 500 && scenes[0].at === 0, "场景列表无效");
  require(Array.isArray(objects) && objects.length <= 20000 && Array.isArray(events) && events.length <= 20000, "谱面列表无效");
  const ids = new Set();
  const unique = value => {
    require(string(value, 100) && value.length && !ids.has(value), "对象标识重复或无效");
    ids.add(value);
  };
  scenes.forEach((scene, index) => {
    unique(scene.id);
    require(number(scene.at, 0, song.duration) && (!index || scene.at > scenes[index-1].at)
      && string(scene.name, 200) && string(scene.brief) && ["black", "coast", "storm", "cloud", "dusk"].includes(scene.theme), "场景参数无效");
    require((scene.opening === undefined || (index === 0 && number(scene.opening, 0, 8)))
      && (scene.bird === undefined || (index === 0 && ["default","arctic-tern"].includes(scene.bird))), "开场参数无效");
    const tr = scene.transition;
    require(tr && ["background", "takeover"].includes(tr.mode) && number(tr.duration, 0, scene.at - (scenes[index-1]?.at ?? 0)) && string(tr.brief), "转场时长超过上一场景");
  });
  for (const object of objects) {
    unique(object.id);
    require(Object.hasOwn(tools, object.type) && number(object.at, 0, song.duration) && number(object.y, TOP, BOTTOM)
      && number(object.score, 0, 100000) && /^#[0-9a-f]{6}$/i.test(object.color), "道具参数无效");
    if ((object.type === "strong" || object.type === "weak") && object.opacity !== undefined) {
      require(number(object.opacity, 0, 100), "方块不透明度无效");
    }
    if (hasSlideColor(object.type) && object.slideColor !== undefined) {
      require(typeof object.slideColor === "string" && /^#[0-9a-f]{6}$/i.test(object.slideColor), "滑过颜色无效");
    }
    for (const key of ["shake", "frequency", "checkShake"]) {
      require(object[key] === undefined || number(object[key], 0, 40), "震动参数无效");
    }
    if (object.type === "board") require(["right", "up", "down"].includes(object.direction), "跳板方向无效");
    if (object.type === "vocal") require(string(object.lyrics) && number(object.lyricSize, 12, 64)
      && ["常规", "粗体", "斜体"].includes(object.lyricStyle), "歌词参数无效");
    if (!isRail(object.type)) continue;
    const { borderMode, borderWidth, borderColor } = object;
    require((borderMode === undefined || ["none","solid"].includes(borderMode))
      && (borderWidth === undefined || number(borderWidth,.5,12))
      && (borderColor === undefined || (typeof borderColor === "string" && /^#[0-9a-f]{6}$/i.test(borderColor))),
      "线条边框参数无效");
    const { nodes } = object;
    require(["直线", "曲线", "节点曲线"].includes(object.shape) && Array.isArray(nodes) && nodes.length >= 2 && nodes.length <= 90
      && nodes[0].t === object.at && nodes[0].y === object.y && nodes.at(-1).t - object.at >= .079999, "线段形状或长度无效");
    nodes.forEach((node, i) => require(number(node.t, 0, song.duration) && number(node.y, TOP, BOTTOM)
      && (!i || node.t > nodes[i-1].t), "线条必须沿歌曲时间向前"));
    require(Array.isArray(object.marks) && object.marks.length <= 1000, "打卡点列表无效");
    for (const mark of object.marks) {
      unique(mark.id);
      require(object.type === "rhythm" && number(mark.offset, .008, objectEnd(object) - object.at - .008)
        && number(mark.score, 0, 100000), "打卡点必须在线条范围内");
    }
  }
  for (const event of events) {
    unique(event.id);
    require(["narration", "dialogue"].includes(event.type) && number(event.at, 0, song.duration)
      && number(event.duration, .1, 60) && string(event.text), "特殊事件无效");
    require(event.presentation === undefined || (event.type === "narration" && event.presentation === "title"), "片名事件无效");
  }
  return project;
}

const signature = new TextEncoder().encode("NOTEDASH1");

export function pack(project, audio) {
  validateProject(project);
  if (!audio?.size) throw new Error("请选择关卡音乐");
  const data = new TextEncoder().encode(JSON.stringify(project));
  const size = new DataView(new ArrayBuffer(4));
  size.setUint32(0, data.length);
  return new Blob([signature, size.buffer, data, audio], { type: "application/octet-stream" });
}

export async function unpack(file) {
  const prefix = await file.slice(0, 13).arrayBuffer();
  if (prefix.byteLength !== 13 || !signature.every((byte, index) => new Uint8Array(prefix)[index] === byte)) {
    throw new Error("请选择 .notedash 关卡包");
  }
  const size = new DataView(prefix).getUint32(9);
  if (!size || size > 30_000_000 || file.size <= 13 + size) throw new Error("关卡包不完整");
  const project = validateProject(JSON.parse(await file.slice(13, 13 + size).text()));
  const type = project.song.mime;
  return { project, audio: file.slice(13 + size, file.size, typeof type === "string" && type.startsWith("audio/") ? type : "") };
}

export function draft() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("notedash-studio", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("projects");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tr = db.transaction("projects", "readonly");
      const store = tr.objectStore("projects");
      const request = store.get("current");
      tr.oncomplete = () => { db.close(); resolve(request.result); };
      tr.onabort = () => { db.close(); reject(tr.error); };
    };
  });
}
