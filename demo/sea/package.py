"""Build a GitHub Pages archive from the current sea level. Requires imageio-ffmpeg."""
import json
from shutil import copy2
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

import imageio_ffmpeg

root = Path(__file__).resolve().parents[2]
level = Path("demo/sea/海上.notedash")
archive = root / "逐昼-海上-Web.zip"
assets = [
    "index.html", "demo/sea/demo.css", "demo/sea/demo.mjs", "demo/sea/cover.mjs",
    "demo/sea/sea.mjs", "demo/sea/sea-art.mjs", "game/level.mjs", "game/play.mjs",
    "game/project.mjs", "game/render.mjs",
]

with (root / level).open("rb") as source:
    signature = source.read(9)
    if signature != b"NOTEDASH1":
        raise ValueError("无法识别的关卡包")
    size = int.from_bytes(source.read(4), "big")
    project = json.loads(source.read(size))
    audio = source.read()

with TemporaryDirectory(dir=root) as temp:
    song = Path(temp) / "sea.mp3"
    subprocess.run([
        imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-i", "pipe:0",
        "-t", str(project["end"]), "-map", "0:a:0", "-map_metadata", "-1",
        "-c:a", "libmp3lame", "-b:a", "192k", str(song),
    ], input=audio, check=True)
    project["song"].update(mime="audio/mpeg", duration=project["end"], source="sea.mp3")
    data = json.dumps(project, ensure_ascii=False, separators=(",", ":")).encode()
    package = signature + len(data).to_bytes(4, "big") + data + song.read_bytes()
    output = Path(temp) / archive.name
    with ZipFile(output, "w", compression=ZIP_DEFLATED) as web:
        for name in assets:
            web.write(root / name, name)
        web.writestr("demo/sea/sea-level.notedash", package)
        web.writestr(".nojekyll", "")
    copy2(output, archive)
print(archive)
