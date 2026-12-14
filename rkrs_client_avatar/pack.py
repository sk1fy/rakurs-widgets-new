"""Build the amoCRM installation archive."""

import json
import os
from pathlib import Path
from urllib.parse import urlsplit
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parent
widget = root / "widget"
archive_path = root / "dist" / "widget.zip"
core_origin = os.environ.get("WIDGET_CORE_ORIGIN", "https://core.rkrs.ru").rstrip("/")
url = urlsplit(core_origin)
if url.scheme != "https" or not url.hostname or url.username or url.password or url.path or url.query or url.fragment:
    raise SystemExit("WIDGET_CORE_ORIGIN must be an HTTPS origin")

archive_path.parent.mkdir(exist_ok=True)
with ZipFile(archive_path, "w", ZIP_DEFLATED) as archive:
    archive.write(root.parent / "shared/widget-activation.js", "lib/widget-activation.js")
    for path in sorted(widget.rglob("*")):
        relative = path.relative_to(widget)
        if path.is_file() and not any(part.startswith(".") for part in relative.parts):
            archive.write(path, relative.as_posix())
    archive.write(root.parent / "shared/account-license.js", "lib/account-license.js")
    deployment = json.dumps({"coreOrigin": core_origin})
    archive.writestr("lib/deployment.js", f"define([], function () {{ return {deployment}; }});\n")

print(archive_path)
