import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, openAsBlob } from "node:fs";
import { link, lstat, mkdir, open, readdir, rename, stat, unlink } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { unpack } from "./project.mjs";

const levelFolder = new URL("../levels/", import.meta.url);
const demoFolder = new URL("../demo/sea/", import.meta.url);
const demoName = "海上.notedash";
const packageType = "application/octet-stream";
const invalidFilename = /[<>:"/\\|?*\x00-\x1f]/u;
const replaceInvalidFilename = /[<>:"/\\|?*\x00-\x1f]/gu;
const deviceName = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]) *(?:\.|$)/iu;

function levelPath(name) {
  if (!name || !name.isWellFormed() || name.length > 255 || !/\.notedash$/iu.test(name) ||
    invalidFilename.test(name) || deviceName.test(name)) return null;
  return new URL(encodeURIComponent(name), name === demoName ? demoFolder : levelFolder);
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

async function saveLevel(request, response, name) {
  const update = request.method === "PUT";
  const destination = levelPath(name);
  if (update && !await fileInfo(destination)) {
    json(response, 404, { error: "原关卡文件已移动或删除。请重新打开关卡，或新建后保存。" });
    return;
  }
  await mkdir(levelFolder, { recursive: true });
  const temporary = new URL(randomUUID() + ".tmp", levelFolder);
  try {
    await pipeline(request, createWriteStream(temporary, { flags: "wx" }));
    let project;
    try {
      ({ project } = await unpack(await openAsBlob(temporary)));
    } catch {
      json(response, 400, { error: "无法保存，关卡包格式无效" });
      return;
    }
    if (update) {
      await rename(temporary, destination);
    } else {
      let title = Array.from(project.title.toWellFormed().replace(replaceInvalidFilename, "_").trim())
        .slice(0, 60).join("").replace(/[ .]+$/u, "") || "未命名";
      if (deviceName.test(title)) title = "_" + title;
      for (let number = 1; ; number++) {
        name = title + (number === 1 ? "" : " (" + number + ")") + ".notedash";
        try {
          await link(temporary, levelPath(name));
          break;
        } catch (error) {
          if (error.code !== "EEXIST") throw error;
        }
      }
    }
    json(response, update ? 200 : 201, { name, folder: name === demoName ? "demo/sea" : "levels" });
  } finally {
    await unlink(temporary).catch(error => { if (error.code !== "ENOENT") throw error; });
  }
}

async function handleLevels(request, response, url) {
  const name = url.searchParams.get("name");
  if (request.method === "GET") {
    if (name === null) {
      const files = await readdir(levelFolder, { withFileTypes: true }).catch(error => {
        if (error.code === "ENOENT") return [];
        throw error;
      });
      const names = new Set(files.filter(file => file.isFile() && levelPath(file.name)).map(file => file.name));
      names.add(demoName);
      const levels = await Promise.all(Array.from(names, async name => ({
        name, modified: (await fileInfo(levelPath(name)))?.mtimeMs
      })));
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
    await saveLevel(request, response, name);
    return;
  }
  response.writeHead(405, { Allow: "GET, POST, PUT" }).end();
}

const files = new Map([
  ["/", ["../index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["../index.html", "text/html; charset=utf-8"]],
  ["/demo/sea/海上.notedash", ["../demo/sea/海上.notedash", packageType]],
  ["/demo/sea/demo.mjs", ["../demo/sea/demo.mjs", "text/javascript"]],
  ["/demo/sea/cover.mjs", ["../demo/sea/cover.mjs", "text/javascript"]],
  ["/demo/sea/demo.css", ["../demo/sea/demo.css", "text/css; charset=utf-8"]],
  ["/demo/sea/sea.mjs", ["../demo/sea/sea.mjs", "text/javascript"]],
  ["/demo/sea/sea-art.mjs", ["../demo/sea/sea-art.mjs", "text/javascript"]],
  ["/game/", ["./index.html", "text/html; charset=utf-8"]],
  ["/game/editor.html", ["./editor.html", "text/html; charset=utf-8"]],
  ["/game/studio.css", ["./studio.css", "text/css; charset=utf-8"]],
  ...["app", "editor", "project", "level", "render", "pilot", "play"].map(name =>
    ["/game/" + name + ".mjs", ["./" + name + ".mjs", "text/javascript"]]),
]);
const songs = [];
for (const folder of ["tutorials", "normal", "hard"]) {
  const dir = new URL("../musiclist/" + folder + "/", import.meta.url);
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".flac")) continue;
    const source = "musiclist/" + folder + "/" + entry.name;
    const resource = "../" + source.split("/").map(encodeURIComponent).join("/");
    const handle = await open(new URL(resource, import.meta.url));
    const header = Buffer.alloc(26);
    try { await handle.read(header, 0, header.length, 0); } finally { await handle.close(); }
    if (header.toString("ascii", 0, 4) !== "fLaC" || (header[4] & 127) !== 0) continue;
    const stream = header.readBigUInt64BE(18);
    const rate = Number(stream >> 44n);
    const duration = Number(stream & 0xfffffffffn) / rate;
    if (!Number.isFinite(duration) || duration < .1 || duration > 7200) continue;
    songs.push({ title: entry.name.slice(0, -5).split(" - ").at(-1), source, duration, mime: "audio/flac",
      ...(folder === "tutorials" ? { bpm: 128.025, phase: .0798 } : {}) });
    files.set("/" + source, [resource, "audio/flac"]);
  }
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://localhost");
    const route = decodeURIComponent(url.pathname).replace(/^\/notedash(?=\/|$)/, "/game");
    if (route === "/game/levels") {
      const port = server.address().port;
      const host = request.headers.host;
      const origin = request.headers.origin;
      if (!["127.0.0.1:" + port, "localhost:" + port].includes(host) || (origin && origin !== "http://" + host)) {
        json(response, 403, { error: "请从本地 逐昼 编辑器打开或保存关卡" });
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
    if (route === "/game/songs.json") {
      response.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-cache" });
      response.end(request.method === "GET" ? JSON.stringify(songs) : undefined);
      return;
    }
    const entry = files.get(route);
    if (!entry) {
      response.writeHead(404).end();
      return;
    }
    const [resource, contentType] = entry;
    const path = new URL(resource, import.meta.url);
    const { size } = await stat(path);
    const range = request.headers.range;
    let start = 0;
    let end = size - 1;
    const headers = {
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-cache",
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
