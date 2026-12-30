const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const repo = "https://github.com/RyanNg1403/vnu-lib";
function newer(latest, current) {
  if (!/^\d+\.\d+\.\d+$/.test(latest))
    throw Error("Invalid stable release version.");
  const a = latest.split(".").map(Number),
    b = current.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}
async function update(check) {
  const current = require("./package.json").version;
  const response = await fetch(repo + "/releases/latest", {
    redirect: "manual",
    signal: AbortSignal.timeout(20000),
  });
  const url = response.headers.get("location");
  if (!url?.startsWith(repo + "/releases/tag/v"))
    throw Error("Could not determine the latest stable GitHub release.");
  const latest = url.split("/tag/v")[1];
  const available = newer(latest, current);
  const result = { current, latest, available, updated: false };
  if (!available || check) return result;
  const run = (tool, args, options = {}) =>
    execFileSync(tool, args, {
      cwd: __dirname,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 300000,
      ...options,
    });
  const tag = "v" + latest;
  if (fs.existsSync(path.join(__dirname, ".git"))) {
    const git = (...args) => run("git", args).trim();
    if (
      git("status", "--porcelain") ||
      git("branch", "--show-current") !== "main"
    )
      throw Error("Source updates require a clean main branch.");
    git("fetch", repo + ".git", "refs/tags/" + tag);
    const target = git("rev-parse", "FETCH_HEAD^{commit}");
    if (JSON.parse(git("show", target + ":package.json")).version !== latest)
      throw Error("Release version mismatch.");
    git("merge", "--ff-only", target);
    run(
      process.platform === "win32" ? "cmd.exe" : "npm",
      process.platform === "win32"
        ? ["/d", "/c", "npm ci --ignore-scripts"]
        : ["ci", "--ignore-scripts"],
    );
    run(process.execPath, [
      "node_modules/playwright/cli.js",
      "install",
      "chromium",
      "--no-shell",
    ]);
  } else {
    if (process.platform !== "darwin")
      throw Error("Update from a Git clone or use the macOS installer.");
    run("/bin/bash", ["install.sh"], {
      env: { ...process.env, VNU_LIB_RELEASE: tag },
    });
  }
  return { ...result, updated: true };
}
module.exports = { newer, update };
