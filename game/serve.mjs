import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { constants, createReadStream, createWriteStream, openAsBlob } from "node:fs";
import { copyFile, link, lstat, mkdir, readFile, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { validCharacter, validLevelKey, backgroundTypes, validateBackgrounds, validateStations } from "./world/stations.mjs";

const characters = new URL("../characters/", import.meta.url);
const projectModule = new URL("./project.mjs", import.meta.url);

// The browser picks up edits to project.mjs even while this server stays up.
// Use the same file revision when validating saves and reading the level list.
async function currentUnpack() {
  const { mtimeNs, size } = await stat(projectModule, { bigint: true });
  const { unpack } = await import(`${projectModule.href}?v=${mtimeNs}-${size}`);
  return unpack;
}

const stationsFile = new URL("./world/stations.json", import.meta.url);
const packageType = "application/octet-stream";
await writeFile(stationsFile,"[]\n",{flag:"wx"}).catch(error=>{
  if(error.code!=="EEXIST") throw error;
});
const invalidFilename = /[<>:"/\\|?*\x00-\x1f]/u;
const replaceInvalidFilename = /[<>:"/\\|?*\x00-\x1f]/gu;
const deviceName = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]) *(?:\.|$)/iu;

function levelTitle(project) {
  let title = project.title.toWellFormed().replace(replaceInvalidFilename, "_").trim().replace(/[ .]+$/u, "");
  if (!title || title.length > 80) throw new Error("关卡名称需要 1 至 80 个字符");
  if (deviceName.test(title)) title = "_" + title;
  return title;
}

const audioMime = {flac:"audio/flac",mp3:"audio/mpeg",wav:"audio/wav",ogg:"audio/ogg",m4a:"audio/mp4",aac:"audio/aac",opus:"audio/ogg",webm:"audio/webm"};
function musicType(name) {
  if (!name || typeof name!=="string" || invalidFilename.test(name) || deviceName.test(name) || !name.includes(".")) return;
  const ext = name.split(".").at(-1).toLowerCase();
  if (Object.hasOwn(audioMime,ext)) return audioMime[ext];
}
const folder = (role,kind) => new URL(encodeURIComponent(role)+"/"+kind+"/",characters);
async function ensureFolder(role) {
  if (!validCharacter(role)) throw new Error("请选择有效角色");
  for (const dir of [characters,new URL(encodeURIComponent(role)+"/",characters),folder(role,"music"),folder(role,"levels")]) {
    await mkdir(dir,{recursive:true});
    if (!(await lstat(dir)).isDirectory()) throw new Error("角色目录无效");
  }
}
for (const role of ["汐","游隼"]) await ensureFolder(role);
async function roles() {
  const names = [];
  for (const dir of await readdir(characters,{withFileTypes:true})) {
    if (!dir.isDirectory() || !validCharacter(dir.name)) continue;
    await ensureFolder(dir.name);
    names.push(dir.name);
  }
  return names.sort((a,b)=>a==="汐" ? -1 : b==="汐" ? 1 : a.localeCompare(b,"zh-CN"));
}
function levelPath(name) {
  if (!validLevelKey(name)) return null;
  const [role,file] = name.split("/");
  if (deviceName.test(file)) return null;
  return new URL(encodeURIComponent(file),folder(role,"levels"));
}

async function library() {
  const characters = await roles(), songs = [];
  for (const character of characters) {
    const tracks = await readdir(folder(character,"music"),{withFileTypes:true});
    for (const {name} of tracks.filter(t=>t.isFile() && musicType(t.name))) {
      songs.push({character,filename:name,source:"characters/"+character+"/music/"+name,
        title:name.slice(0,name.lastIndexOf(".")),mime:musicType(name)});
    }
  }
  return {characters,songs:songs.sort((a,b)=>a.filename.localeCompare(b.filename,"zh-CN",{numeric:true}))};
}

// Import once. A chart may share its recording with other charts of this character.
async function storeSong(project,audio) {
  const file = project.song.filename;
  if (!file) return;
  if (!musicType(file)) throw new Error("请选择支持的音频格式");
  const path = new URL(encodeURIComponent(file),folder(project.character,"music"));
  const info = await fileInfo(path);
  if (info) {
    if (info.size===audio.size && (await readFile(path)).equals(Buffer.from(await audio.arrayBuffer()))) return;
    throw new Error("这个角色的曲库已有同名但内容不同的音频，请先给新音频改名");
  }
  await writeFile(path,new Uint8Array(await audio.arrayBuffer()),{flag:"wx"});
  return path;
}

function json(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
}

async function fileInfo(path) {
  if (!path) return null;
  const info = await lstat(path).catch(error => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  return info?.isFile() ? info : null;
}

async function createLevelFile(temporary, destination) {
  try {
    await link(temporary, destination);
  } catch (error) {
    // Some Windows folders and volumes allow writing but not hard links.
    if (!["EPERM", "EACCES", "ENOTSUP", "ENOSYS", "EXDEV"].includes(error.code)) throw error;
    await copyFile(temporary, destination, constants.COPYFILE_EXCL);
  }
}

// Each request edits just its own row, even if a different editor saved
// another level while this one was open.
async function nextRoute(original, name, project, design) {
  validateBackgrounds(design?.cues ?? [],project.end);
  for (const file of (design?.cues ?? []).flatMap(c=>c.layer ? [c.file,c.layer] : [c.file])) {
    const header = Buffer.from(await file.slice(0,32).arrayBuffer());
    if (!matchesImage(header,backgroundTypes[file.type])) throw new Error("图片内容与格式不符");
  }
  const raw = await readFile(stationsFile,"utf8").catch(error => {
    if (error.code === "ENOENT") return "[]";
    throw error;
  });
  const list = validateStations(JSON.parse(raw));
  const current = original && list.find(s => s.level === original);
  const character = project.character;
  const next = list.filter(s => s.character === character && s !== current);
  const others = list.filter(s => s.character !== character);
  if (next.some(s=>s.level===name)) throw new Error("航线上已有同名关卡，请换一个名称");
  const s = design?.station;
  if (!design && current) {
    next.splice(list.filter(s=>s.character===character).indexOf(current),0,{...current,level:name,name:project.title,track:project.song.title});
  }
  if (s?.enabled) {
    const order = Math.min(s.order ?? next.length+1,next.length+1);
    if (!Number.isInteger(order) || order < 1) throw new Error("航线顺序无效");
    const row = {
      id:current?.id ?? "stop-"+randomUUID().slice(0,12), level:name, character,
      name:project.title, region:s.region ?? "", lat:s.lat, lon:s.lon,
      description:s.description, log:s.log, track:project.song.title,
      publish:s.publish === true || undefined, via:current?.via
    };
    next.splice(order-1,0,row);
  }
  const stations = validateStations([...others,...next].sort((a,b)=>(a.character ?? "").localeCompare(b.character ?? "","zh-CN")));
  return {stations,changed:JSON.stringify(stations)!==JSON.stringify(list)};
}

async function saveLevel(request, response, name) {
  const update = request.method === "PUT";
  if (update && !await fileInfo(levelPath(name))) {
    json(response,404,{error:"关卡文件已移动或删除，请重新打开。"});
    return;
  }
  const levelFolder = characters;
  const temporary = new URL(randomUUID()+".tmp",levelFolder);
  let imported;
  try {
    await pipeline(request,createWriteStream(temporary,{flags:"wx"}));
    const unpack = await currentUnpack();
    const {project,design,audio} = await unpack(await openAsBlob(temporary));
    if (project.version !== 2) throw new Error("需要新版谱面");
    if (update && !design && (await unpack(await openAsBlob(levelPath(name)))).design) {
      throw new Error("此关卡已包含美术与站点，请在新版编辑器中打开后保存");
    }
    const original = update ? name : null;
    const role = project.character;
    if (!validCharacter(role) || (update && original.split("/")[0]!==role)) throw new Error("请选择保存关卡的角色");
    await ensureFolder(role);
    name = role+"/"+levelTitle(project)+".notedash";
    const source = original && levelPath(original);
    const destination = levelPath(name);
    const moved = update && original !== name;
    const caseOnly = moved && process.platform === "win32" && original.toLowerCase() === name.toLowerCase();
    if ((!update || moved) && !caseOnly && await fileInfo(destination)) {
      json(response,409,{error:"已有「"+name+"」，请换一个关卡名称。原文件未改动。"});
      return;
    }
    const {stations,changed} = await nextRoute(original,name,project,design);
    // Keep the last good file until both the new package and its map row exist.
    const previous = update && (changed || moved) ? await readFile(source) : null;
    const exclusive = !update || (moved && !caseOnly);
    imported = await storeSong(project,audio);
    if (exclusive) await createLevelFile(temporary,destination);
    else await rename(temporary,destination);
    let removed = false;
    try {
      if (moved && exclusive) { await unlink(source); removed = true; }
      if (changed) await writeAtomic(stationsFile,new URL("./world/",import.meta.url),JSON.stringify(stations,null,2)+"\n");
    } catch (error) {
      if (previous && (!exclusive || removed)) await writeAtomic(source,levelFolder,previous);
      if (exclusive) await unlink(destination);
      throw error;
    }
    json(response,update ? 200 : 201,{name,folder:"characters/"+role+"/levels",stations});
  } catch (error) {
    if (imported) await unlink(imported);
    json(response,400,{error:"无法保存，"+error.message});
  } finally {
    await unlink(temporary).catch(error=>{if(error.code!=="ENOENT") throw error;});
  }
}

let saving = Promise.resolve();

async function writeAtomic(destination, folder, data) {
  const temporary = new URL(randomUUID() + ".tmp", folder);
  await writeFile(temporary,data,{ flags: "wx" });
  try { await rename(temporary,destination); }
  finally { await unlink(temporary).catch(error => { if (error.code !== "ENOENT") throw error; }); }
}


function matchesImage(bytes, ext) {
  if (ext === "jpg") return bytes.subarray(0,3).equals(Buffer.from([255,216,255]));
  if (ext === "png") return bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if (ext === "webp") return bytes.toString("ascii",0,4) === "RIFF" && bytes.toString("ascii",8,12) === "WEBP";
  return bytes.toString("ascii",4,8) === "ftyp" && /avif|avis/u.test(bytes.toString("ascii",8,32));
}

async function handleLevels(request, response, url) {
  const name = url.searchParams.get("name");
  if (request.method === "GET") {
    if (name === null) {
      const names = [];
      for (const role of await roles()) {
        const entries = await readdir(folder(role,"levels"),{withFileTypes:true});
        for (const entry of entries) {
          const key = role+"/"+entry.name;
          if (entry.isFile() && levelPath(key)) names.push(key);
        }
      }
      const unpack = await currentUnpack();
      const levels = await Promise.all(Array.from(names, async name => {
        const path = levelPath(name), info = await fileInfo(path);
        const saved = info && await unpack(await openAsBlob(path)).catch(() => null);
        return { name, character:name.split("/")[0], title:saved?.project.title, modified: info?.mtimeMs, track: saved?.project.song.title };
      }));
      json(response, 200, levels.filter(level => level.modified !== undefined).sort((a, b) => b.modified - a.modified));
      return;
    }
    const path = levelPath(name), info = await fileInfo(path);
    if (!info) {
      json(response, 404, { error: "找不到这个关卡文件" });
      return;
    }
    response.writeHead(200, { "Content-Type": packageType, "Content-Length": info.size, "Cache-Control": "no-store" });
    await pipeline(createReadStream(path), response);
    return;
  }
  if (request.method === "POST" || request.method === "PUT") {
    if (request.headers["content-type"] !== packageType) {
      json(response, 415, { error: "请从 逐昼 编辑器保存关卡" });
      return;
    }
    const task = saving.then(() => saveLevel(request,response,name));
    saving = task.catch(() => {});
    await task;
    return;
  }
  response.writeHead(405, { Allow: "GET, POST, PUT" }).end();
}

const files = new Map([
  ["/", ["../index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["../index.html", "text/html; charset=utf-8"]],
  ["/game/world/earth.jpg", ["./world/earth.jpg", "image/jpeg"]],
  ["/game/world/globe.mjs", ["./world/globe.mjs", "text/javascript"]],
  ["/game/world/map.mjs", ["./world/map.mjs", "text/javascript"]],
  ["/game/world/map.css", ["./world/map.css", "text/css; charset=utf-8"]],
  ["/game/world/stations.json", ["./world/stations.json", "application/json; charset=utf-8"]],
  ...["stations", "main"].map(name => ["/game/world/" + name + ".mjs", ["./world/" + name + ".mjs", "text/javascript"]]),
  ["/demo/departure/demo.css", ["../demo/departure/demo.css", "text/css; charset=utf-8"]],
  ["/game/", ["./index.html", "text/html; charset=utf-8"]],
  ["/game/editor.html", ["./editor.html", "text/html; charset=utf-8"]],

  ["/game/studio.css", ["./studio.css", "text/css; charset=utf-8"]],
  ["/game/workspace.css", ["./workspace.css", "text/css; charset=utf-8"]],
  ...["app", "editor", "preview", "artwork", "project", "level", "render", "feedback", "pilot", "play", "chart-view", "top-view", "atmosphere", "curves", "scenery", "weather", "ice"].map(name =>
    ["/game/" + name + ".mjs", ["./" + name + ".mjs", "text/javascript"]]),
]);
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://localhost");
    const route = decodeURIComponent(url.pathname).replace(/^\/notedash(?=\/|$)/, "/game");
    if (route === "/game/levels") {
      const port = server.address().port;
      const host = request.headers.host;
      const origin = request.headers.origin;
      if (!["127.0.0.1:" + port, "localhost:" + port].includes(host) || (origin && origin !== "http://" + host)) {
        json(response, 403, { error: "请从本地 逐昼 打开或保存文件" });
        return;
      }
      await handleLevels(request, response, url);
      return;
    }
    if (!["GET", "HEAD"].includes(request.method)) {
      response.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }
    if (["/game", "/game/index.html"].includes(route)) {
      response.writeHead(302, { Location: "/game/" }).end();
      return;
    }
    if (route === "/game/library") {
      json(response,200,await library());
      return;
    }
    const parts = route.split("/");
    let entry = files.get(route);
    if (parts.length===5 && parts[1]==="characters") {
      const [,,role,kind,file] = parts;
      if ((await roles()).includes(role)) {
        const path = kind==="levels" ? levelPath(role+"/"+file)
          : kind==="music" && musicType(file) ? new URL(encodeURIComponent(file),folder(role,"music")) : null;
        if (path && await fileInfo(path)) entry = [path,kind==="levels" ? packageType : musicType(file)];
      }
    }
    if (!entry) {
      response.writeHead(404).end();
      return;
    }
    const [resource, contentType] = entry;
    const path = new URL(resource, import.meta.url);
    const { size, mtimeMs, ctimeMs } = await stat(path);
    const etag = `"${size}-${mtimeMs}-${ctimeMs}"`;
    const range = request.headers.range;
    if (!range && request.headers["if-none-match"]?.split(/,\s*/).includes(etag)) {
      response.writeHead(304, { ETag: etag, "Cache-Control": "no-cache" }).end();
      return;
    }
    let start = 0;
    let end = size - 1;
    const headers = {
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-cache",
      ETag: etag,
    };
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (match?.[1]) {
        start = Number(match[1]);
        if (match[2]) end = Math.min(end, Number(match[2]));
      } else if (match?.[2]) {
        start = Math.max(0, size - Number(match[2]));
      } else {
        start = size;
      }
      if (start >= size || start > end) {
        response.writeHead(416, { "Content-Range": "bytes */" + size }).end();
        return;
      }
      headers["Content-Range"] = "bytes " + start + "-" + end + "/" + size;
    }
    headers["Content-Length"] = end - start + 1;
    response.writeHead(range ? 206 : 200, headers);
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    const stream = createReadStream(path, { start, end });
    response.on("close", () => stream.destroy());
    stream.on("error", error => response.destroy(error));
    stream.pipe(response);
  } catch (error) {
    if (!response.headersSent) json(response, 500, { error: "逐昼 无法读取或保存文件" });
    else response.end();
    console.error(error.message);
  }
});

const port = Number(process.argv[2] ?? 8787);
server.listen(port, "127.0.0.1", () => {
  console.log("逐昼 http://127.0.0.1:" + server.address().port + "/");
});
