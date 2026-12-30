"""Build the offline x64 离乡 demo with the Windows .NET Framework compiler."""
from pathlib import Path
from PIL import Image, ImageDraw
from zipfile import ZipFile
from urllib.request import urlretrieve
from tempfile import TemporaryDirectory
import hashlib
import os
import shutil
import subprocess
import uuid

here = Path(__file__).resolve().parent
root = here.parents[1]
cache = root / ".demo-build"
cache.mkdir(exist_ok=True)
level = root / "characters/汐/levels/离乡.notedash"
output = root / "downloads/Chasing-Daylight-Departure-1.0.2-x64.msi"
output.parent.mkdir(exist_ok=True)


def sdk(name, package, version, digest):
    path = cache / (name + ".nupkg")
    if not path.exists():
        urlretrieve(f"https://api.nuget.org/v3-flatcontainer/{package}/{version}/{package}.{version}.nupkg", path)
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise RuntimeError(f"Unexpected package checksum: {path}")
    return ZipFile(path)


def icon(path):
    im = Image.new("RGBA", (768,768))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((6,6,762,762), radius=170, fill="#102435")
    d.ellipse((318,126,618,426), fill="#f7ac77")
    d.polygon([(60,291),(241,320),(398,408),(583,278),(725,254),(594,321),
               (505,421),(547,436),(462,457),(328,524),(199,572),(296,492),(180,502),
               (324,434),(215,364)], fill="#fff8df")
    d.polygon([(330,447),(401,423),(583,278),(462,445),(312,517)],fill="#a0d4da")
    d.polygon([(132,625),(668,577),(553,625),(207,638)],fill="#68adae")
    im.resize((256,256),Image.Resampling.LANCZOS).save(path, sizes=[(i,i) for i in (16,24,32,48,64,128,256)])


def content(dest):
    # Map ES modules to .js so the virtual host sends the JS MIME type on all Windows versions.
    assets = ["index.html","demo.css","flight.css","demo.mjs"]
    for src in [root/"demo/departure"/p for p in assets] + [root/"game"/(p+".mjs") for p in
            "play project level render feedback top-view atmosphere scenery weather ice world/stations".split()]:
        target = dest / src.relative_to(root)
        target.parent.mkdir(exist_ok=True,parents=True)
        if src.suffix == ".mjs":
            target = target.with_suffix(".js")
        target.write_text(src.read_text(encoding="utf-8-sig").replace(".mjs\"", ".js\""), encoding="utf-8")
    data = level.read_bytes()
    assert data[:9] == b"NOTEDASH1"
    (dest/"demo/departure/departure.notedash").write_bytes(data)
    print("Level SHA256",hashlib.sha256(data).hexdigest())


def components(base, app):
    refs = []
    def directory(folder):
        path = folder.relative_to(app).as_posix()
        key = "C" + uuid.uuid5(uuid.NAMESPACE_URL,"CobbWayne/Departure/"+path).hex
        listing = []
        for item in sorted(folder.iterdir()):
            if item.is_dir():
                listing.append(f'<Directory Id="D{key}_{item.name}" Name="{item.name}">{directory(item)}</Directory>')
            elif item != app/"Departure.exe":
                listing.append(f'<File Source="{item.relative_to(base)}"/>')
        files = "".join(x for x in listing if x.startswith("<File "))
        children = "".join(x for x in listing if x.startswith("<Directory "))
        refs.append(f'<ComponentRef Id="{key}"/>')
        return children+f'''<Component Id="{key}" Guid="{uuid.UUID(key[1:])}" Win64="yes">
        {files}
        <RegistryValue Root="HKCU" Key="Software\CobbWayne\Departure" Name="{key}" Type="integer" Value="1" KeyPath="yes"/>
        <RemoveFolder Id="R{key}" On="uninstall"/></Component>'''
    for name,xml in [("Files",directory(app)),("Components","".join(refs))]:
        (base/(name+".wxi")).write_text('<Include xmlns="http://schemas.microsoft.com/wix/2006/wi">'+xml+'</Include>',encoding="utf-8")


with TemporaryDirectory(dir=cache) as tmp:
    base = Path(tmp)
    app = base/"app"
    app.mkdir()
    with sdk("wix","wix","3.14.1","15d50463c73dce31fbea5440ac33af47e92d54d4188166d207e9e39577b8fe0f") as z:
        z.extractall(base)
    with sdk("webview2","microsoft.web.webview2","1.0.2903.40","ef128016dd1e51c59178c827ed5b8aa3322c57afa8675d930f8109505542ad74") as z:
        for name in ["lib/net462/Microsoft.Web.WebView2.Core.dll","lib/net462/Microsoft.Web.WebView2.WinForms.dll",
                     "runtimes/win-x64/native/WebView2Loader.dll","LICENSE.txt"]:
            (app/Path(name).name).write_bytes(z.read(name))
    content(app/"content")
    icon(base/"Tern.ico")
    csc = Path(os.environ["WINDIR"])/"Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    subprocess.run([csc,"/nologo","/target:winexe","/platform:x64","/optimize+","/win32icon:Tern.ico",
                    "/out:app/Departure.exe","/reference:app/Microsoft.Web.WebView2.Core.dll",
                    "/reference:app/Microsoft.Web.WebView2.WinForms.dll",here/"Flight.cs"],cwd=base,check=True)
    components(base,app)
    shutil.copyfile(here/"Setup.wxs",base/"Setup.wxs")
    subprocess.run([base/"tools/candle.exe","-nologo","-arch","x64","Setup.wxs"],cwd=base,check=True)
    subprocess.run([base/"tools/light.exe","-nologo","-spdb","-out","Setup.msi","Setup.wixobj"],cwd=base,check=True)
    (base/"Setup.msi").replace(output)
    print(output)
