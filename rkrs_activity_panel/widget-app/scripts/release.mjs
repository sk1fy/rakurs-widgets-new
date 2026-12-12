import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
// Ties the published bundle to its source: the commit, and whether the widget
// tree had uncommitted changes when it was built.
const git = (...args) => {
  try {
    return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  } catch {
    return "";
  }
};
const commit = git("rev-parse", "HEAD") || "unknown";
const dirty = git("status", "--porcelain", "--", "..") !== "";
const build = `${commit.slice(0, 12)}${dirty ? "-dirty" : ""}`;
execFileSync(
  process.execPath,
  [
    path.join(root, "node_modules/vite/bin/vite.js"),
    "build",
    "--mode",
    "widget",
  ],
  { cwd: root, stdio: "inherit", env: { ...process.env, VITE_RKRS_BUILD: build } }
);
const bundle = readFileSync(path.join(root, "dist/rkrs-activity.umd.js"));
const hash = createHash("sha256").update(bundle).digest("hex").slice(0, 12);
const js = `rkrs-activity.${hash}.umd.js`;
const { version } = JSON.parse(
  readFileSync(path.join(root, "package.json"), "utf8")
);
const manifest =
  JSON.stringify(
    { version, js, commit, dirty, built_at: new Date().toISOString(), mode: "live" },
    null,
    2
  ) + "\n";
for (const folder of ["dist-remote", "public/widget-assets"]) {
  const target = path.join(root, folder);
  mkdirSync(target, { recursive: true });
  writeFileSync(path.join(target, js), bundle);
  writeFileSync(path.join(target, "release.json.tmp"), manifest);
  renameSync(
    path.join(target, "release.json.tmp"),
    path.join(target, "release.json")
  );
}
const loader = readFileSync(path.join(root, "../widget/script.js"), "utf8");
if (!loader.includes("__RKRS_ACTIVITY_ASSETS_URL__"))
  throw new Error("Missing assets URL placeholder in widget/script.js");
writeFileSync(
  path.join(root, "public/widget-assets/widget-loader.js"),
  loader.replaceAll("__RKRS_ACTIVITY_ASSETS_URL__", "/widget-assets")
);
copyFileSync(
  path.join(root, "node_modules/requirejs/require.js"),
  path.join(root, "public/require.js")
);
console.log(
  `Remote release: dist-remote/${js} + release.json (build ${build})\nLocal AMD preview: http://127.0.0.1:5174/`
);

mkdirSync(path.join(root, "public/widget-assets/lib"), { recursive: true });
for (const name of ["company-entry.js", "company-entry-deployment.js", "installation-activation.js", "installation-activation-deployment.js"]) {
  copyFileSync(path.join(root, "../widget/lib", name), path.join(root, "public/widget-assets/lib", name));
}
copyFileSync(path.join(root, "../../shared/account-license.js"), path.join(root, "public/widget-assets/lib/account-license.js"));
copyFileSync(path.join(root, "../../shared/activation-promo.js"), path.join(root, "public/widget-assets/lib/activation-promo.js"));
