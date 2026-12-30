"""Build the static 逐昼 site from stations marked for publication."""
import json
from argparse import ArgumentParser
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

import imageio_ffmpeg

root = Path(__file__).resolve().parents[2]
archive = root / "逐昼-Web.zip"
publish = root / "publish"
manifest = Path("game/world/stations.json")
assets = [
    "index.html", "demo/departure/demo.css",
    "game/level.mjs", "game/play.mjs", "game/project.mjs", "game/render.mjs", "game/feedback.mjs",
    "game/top-view.mjs", "game/atmosphere.mjs", "game/scenery.mjs", "game/weather.mjs", "game/ice.mjs",
    "game/world/main.mjs", "game/world/stations.mjs", "game/world/map.mjs",
    "game/world/map.css", "game/world/globe.mjs", "game/world/earth.jpg",
]

parser = ArgumentParser(description=__doc__)
parser.add_argument("--publish", action="store_true", help="Refresh the GitHub Pages directory as well")
args = parser.parse_args()


def filename(value, extension=None):
    if not isinstance(value, str) or not value or value in {".", ".."} or any(c in value for c in '/\\:'):
        raise ValueError("发布文件名无效")
    if extension and not value.endswith(extension):
        raise ValueError("发布文件后缀无效")
    return value


def web_station(station):
    result = dict(station)
    if not result.pop("publish", False):
        for key in ("level", "background", "backgrounds", "track", "log"):
            result.pop(key, None)
    return result


def package_track(path):
    signature = b"NOTEDASH1"
    with (root / path).open("rb") as source:
        if source.read(9) != signature:
            raise ValueError(f"无法识别的关卡包 {path}")
        size = int.from_bytes(source.read(4), "big")
        project = json.loads(source.read(size))
        if project.get("version") != 2:
            raise ValueError(f"请先迁移关卡 {path}")
        presentation = project.get("presentation", {})
        presentation.pop("station", None)
        images = source.read(sum(entry["size"] + entry.get("layerSize", 0) for entry in presentation.get("art", [])))
        audio = source.read()
    end = project["end"]
    result = subprocess.run([
        imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-i", "pipe:0",
        "-t", str(end), "-map", "0:a:0", "-map_metadata", "-1",
        "-c:a", "libmp3lame", "-b:a", "192k", "-f", "mp3", "pipe:1",
    ], input=audio, capture_output=True, check=True)
    project["song"].pop("filename", None)
    project["song"].update(mime="audio/mpeg", duration=end, source=path.stem + ".mp3")
    # The editor can retain items outside the playable range. The public package uses trimmed audio.
    project["objects"] = [o for o in project["objects"] if o.get("nodes", [{"t": o["at"]}])[-1]["t"] <= end]
    project["events"] = [event for event in project.get("events", []) if event["at"] < end]
    data = json.dumps(project, ensure_ascii=False, separators=(",", ":")).encode()
    return signature + len(data).to_bytes(4, "big") + data + images + result.stdout


def station_files(stations):
    files = set()
    for station in stations:
        if station.get("level"):
            key = station["level"]
            if "/" in key:
                role, name = key.split("/")
                if role != station.get("character"):
                    raise ValueError("站点与角色不匹配")
                files.add(Path("characters") / filename(role) / "levels" / filename(name, ".notedash"))
            else:
                files.add(Path("levels") / filename(key, ".notedash"))
        if station.get("background"):
            files.add(Path("game/world/backgrounds") / filename(station["background"]))
        for cue in station.get("backgrounds", []):
            files.add(Path("game/world/backgrounds") / filename(cue["image"]))
    return files


stations = [web_station(station) for station in json.loads((root / manifest).read_text(encoding="utf-8"))]
resources = station_files(stations)
with TemporaryDirectory(dir=root) as temp:
    output = Path(temp) / archive.name
    with ZipFile(output, "w", compression=ZIP_DEFLATED) as web:
        for name in assets:
            web.write(root / name, name)
        for path in sorted(resources):
            if path.suffix == ".notedash":
                web.writestr(path.as_posix(), package_track(path))
            else:
                web.write(root / path, path.as_posix())
        web.writestr(manifest.as_posix(), json.dumps(stations,ensure_ascii=False,indent=2) + "\n")
        web.writestr(".nojekyll", "")
    if args.publish:
        old_manifest = publish / manifest
        stale = station_files(json.loads(old_manifest.read_text(encoding="utf-8"))) - resources if old_manifest.exists() else set()
        with ZipFile(output) as web:
            web.extractall(publish)
        for path in stale:
            (publish / path).unlink(missing_ok=True)
    output.replace(archive)
print(archive)
