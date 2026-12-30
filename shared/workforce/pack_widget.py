"""Build one private Workforce widget as a standalone amoCRM AMD bundle."""
import argparse
import json
import os
import re
import shutil
import struct
import subprocess
from pathlib import Path
from urllib.parse import urlsplit
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

SHARED = Path(__file__).resolve().parent
SIZES = {
    "logo": (130, 100),
    "logo_main": (400, 272),
    "logo_medium": (240, 84),
    "logo_min": (84, 84),
    "logo_small": (108, 108),
}


def origin(value):
    if not re.fullmatch(r'https://[A-Za-z0-9.-]+(?::[0-9]{1,5})?/?', value):
        raise argparse.ArgumentTypeError('Use a plain HTTPS origin and an optional port')
    url = urlsplit(value)
    if (url.scheme != "https" or not url.hostname or url.port == 0
            or url.username is not None or url.password is not None
            or url.path not in ("", "/") or url.query or url.fragment
            or any(not part or part.startswith("-") or part.endswith("-")
                   for part in url.hostname.split("."))):
        raise argparse.ArgumentTypeError("Use an HTTPS origin without credentials or paths")
    return "https://" + url.netloc


def pack(directory, kind):
    root = Path(directory).resolve().parent
    widget = root / "widget"
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--core-origin", type=origin,
                        default=os.getenv("WORKFORCE_CORE_ORIGIN", "https://core.rkrs.ru"))
    parser.add_argument("--output", type=Path, default=root / "dist")
    args = parser.parse_args()

    files = {}
    for name in ("manifest.json", "i18n/ru.json"):
        files[name] = (widget / name).read_bytes()
        json.loads(files[name])
    title = json.loads(files["i18n/ru.json"])["advanced"]["title"]
    css = "\n".join((base / "style.css").read_text(encoding="utf-8") for base in (SHARED, widget))
    # The archive has no runtime dependency on this repository or the other widget.
    lines = [
        "/*! " + (SHARED / "license.txt").read_text(encoding="utf-8") + "*/",
        "define([], function () {",
        '"use strict";',
    ]
    for name, value in (("kind", kind), ("title", title), ("css", css), ("coreOrigin", args.core_origin)):
        lines.append(f"const {name} = {json.dumps(value, ensure_ascii=False)};")
    for source in (SHARED / "core.js", SHARED / "activation.js", widget / "state.js",
                   widget / "script.js", SHARED / "workspace.js", SHARED / "sdk.js"):
        lines.append(source.read_text(encoding="utf-8"))
    script = "\n".join(lines + ["return Widget;", "});\n"])
    subprocess.run(["node", "--check"], input=script, text=True, check=True)
    files["script.js"] = script.encode("utf-8")
    for logo, size in SIZES.items():
        path = f"images/{logo}.png"
        data = (widget / path).read_bytes()
        if (not data.startswith(b"\x89PNG\r\n\x1a\n") or len(data) >= 300000
                or struct.unpack(">II", data[16:24]) != size):
            raise ValueError(f"Invalid amoCRM logo: {path}")
        files[path] = data

    args.output.mkdir(parents=True, exist_ok=True)
    output = args.output / "widget.zip"
    with ZipFile(output, "w") as archive:
        for name, data in files.items():
            archive.writestr(ZipInfo(name), data, compress_type=ZIP_DEFLATED)
    with ZipFile(output) as archive:
        if archive.testzip() or set(archive.namelist()) != set(files):
            raise ValueError("Invalid widget archive")
    shutil.copyfile(widget / "images/logo_main.png", args.output / "integration.png")
    print(output)
