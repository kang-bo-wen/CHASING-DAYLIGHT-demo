import {maxScenes,environment,validateScene} from "../atmosphere.mjs";
const source = new URL("./stations.json", import.meta.url);
export const stationId = /^[a-z0-9][a-z0-9-]{0,59}$/u;
export const backgroundName = /^[a-z0-9][a-z0-9-]{0,59}\.(?:jpg|png|webp|avif)$/u;
export const levelName = /^[^<>:"/\\|?*\x00-\x1f]{1,245}\.notedash$/iu;
export const validCharacter = name => typeof name === "string" && /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,31}$/u.test(name)
  && name.trim()===name && !/^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$/iu.test(name);
export function validLevelKey(name) {
  if (typeof name !== "string") return false;
  const parts = name.split("/");
  return parts.length===2 && validCharacter(parts[0]) && levelName.test(parts[1]);
}
export const maxBackgroundSize = 10 * 1024 * 1024;
export const backgroundTypes = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };

export async function getStations(fetcher = fetch) {
  const response = await fetcher(source, { cache: "no-cache" });
  if (!response.ok) throw new Error("无法读取迁徙航线");
  return validateStations(await response.json());
}

export function validateStations(stations) {
  const text = (value, max) => typeof value === "string" && value.length <= max;
  const optionalText = (value, max) => value === undefined || text(value, max);
  const coordinate = (value, limit) => Number.isFinite(value) && Math.abs(value) <= limit;
  if (!Array.isArray(stations) || stations.length > 200) throw new Error("站点数量无效");
  const ids = new Set();
  for (const station of stations) {
    if (!station || !text(station.id, 60) || !stationId.test(station.id) || ids.has(station.id)
      || !text(station.name, 80) || !station.name.trim() || !text(station.region, 100)
      || !coordinate(station.lat, 90) || !coordinate(station.lon, 180)
      || !optionalText(station.description, 300) || !optionalText(station.log, 3000) || !optionalText(station.track, 300)
      || (station.character !== undefined && !validCharacter(station.character))
      || (station.level !== undefined && !(station.character
        ? validLevelKey(station.level) && station.level.split("/")[0]===station.character
        : levelName.test(station.level)))
      || (station.background !== undefined && (!text(station.background, 65) || !backgroundName.test(station.background)))
      || (station.publish !== undefined && typeof station.publish !== "boolean")
      || (station.via !== undefined && (!Array.isArray(station.via) || station.via.length > 20
        || !station.via.every(p => Array.isArray(p) && p.length === 2 && coordinate(p[0], 90) && coordinate(p[1], 180))))) {
      throw new Error("站点资料无效，请检查名称、坐标和文件");
    }
    if (station.backgrounds !== undefined) {
      if (station.background) throw new Error("请只保留一套背景");
      validateBackgrounds(station.backgrounds);
    }
    ids.add(station.id);
  }
  return stations;
}

// Times use the song clock. A duration of zero switches instantly.
export function backgroundsFor(station) {
  return station.backgrounds ?? (station.background ? [{ image:station.background, time:0, duration:0 }] : []);
}

export function validateBackgrounds(cues, end = Infinity) {
  if (!Array.isArray(cues) || cues.length > maxScenes) throw new Error("场景数量不能超过 "+maxScenes);
  for (const [i, cue] of cues.entries()) {
    if (!cue || (cue.file instanceof Blob
      ? !Object.hasOwn(backgroundTypes,cue.file.type) || !cue.file.size || cue.file.size > maxBackgroundSize
      : typeof cue.image !== "string" || !backgroundName.test(cue.image))
      || (cue.label !== undefined && (typeof cue.label !== "string" || cue.label.length > 40))) {
      throw new Error("请检查背景文件名和画名");
    }
    validateScene(cue);
    const { time, duration } = cue, prev = cues[i-1];
    if (!Number.isFinite(time) || !Number.isFinite(duration) || duration < 0
      || !Number.isFinite(time + duration) || time >= end || time + duration > end
      || (!prev ? time !== 0 || duration !== 0 : time <= prev.time || time < prev.time + prev.duration)) {
      throw new Error("首幅从 0 秒开始，后续时间须递增，叠化不能重叠或超出终点");
    }
  }
}

export async function loadBackgrounds(station, signal, design) {
  const cues = (design?.cues ?? backgroundsFor(station)).map(cue => ({ ...cue }));
  await Promise.all(cues.map(async cue => {
    try {
      if (!cue.file) {
        const response = await fetch(backgroundURL(cue.image),{ signal,cache:"no-cache" });
        if (!response.ok) throw new Error("背景图缺失");
        cue.file = await response.blob();
      }
      cue.bitmap = await createImageBitmap(cue.file);
    }
    catch { cue.bitmap = null; }
    if (cue.layer) {
      try { cue.atlas=await createImageBitmap(cue.layer); }
      catch { cue.atlas=null; }
    }
  }));
  return { cues, environment:{...environment(),...design?.environment}, close() {
    for (const cue of cues) { cue.bitmap?.close(); cue.atlas?.close(); }
  } };
}

// A chart can be reused by several stops. Standalone trials use the first
// matching stop, while the world and art editor supply the exact selection.
export async function loadLevelArt(name, signal) {
  if (!name) return;
  const station = (await getStations()).find(item => item.level === name);
  if (station && !signal?.aborted) return loadBackgrounds(station, signal);
}

export function levelURL(name) {
  if (!validLevelKey(name)) throw new Error("关卡路径无效");
  const [character,file] = name.split("/");
  return new URL("../../characters/"+encodeURIComponent(character)+"/levels/"+encodeURIComponent(file),source);
}
export const backgroundURL = name => new URL("./backgrounds/" + encodeURIComponent(name), source);

