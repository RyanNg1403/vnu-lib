const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");

// The shared Playwright cache is resolved by Playwright itself. Keep any
// fallback download isolated on native installs, including older installations.
function privateExecutable(root) {
  if (!root) return;
  const executable = chromium.executablePath();
  const suffix = executable.match(/(?:^|\/)(chromium-\d+\/.+)$/);
  if (suffix) return path.join(root, "browsers", suffix[1]);
}

async function launchBrowser(
  { headless, root },
  launch = (opts) => chromium.launch(opts),
  install = installBrowser,
) {
  const options = { headless, chromiumSandbox: true };
  const local = privateExecutable(root);
  const shared = chromium.executablePath();
  const privateRevision =
    local &&
    path.relative(path.join(root, "browsers"), local).split(path.sep)[0];
  const candidates = [];
  if (fs.existsSync(shared)) candidates.push({ channel: "chromium" });
  candidates.push({ channel: "chrome" }, { channel: "msedge" });
  if (local && local !== shared && fs.existsSync(local))
    candidates.push({ executablePath: local });
  for (const candidate of candidates) {
    try {
      const executable =
        candidate.channel === "chromium" ? shared : candidate.executablePath;
      const usesPrivate =
        local &&
        executable &&
        fs.existsSync(local) &&
        fs.realpathSync(executable) === fs.realpathSync(local);
      const browser = await launch({ ...options, ...candidate });
      return {
        browser,
        privateBrowser: usesPrivate ? privateRevision : undefined,
      };
    } catch {
      // A browser on disk can be incompatible or blocked by local policy.
    }
  }
  install(root);
  const browser = await launch({
    ...options,
    ...(local ? { executablePath: local } : { channel: "chromium" }),
  });
  return { browser, privateBrowser: privateRevision };
}

function installBrowser(root) {
  const cli = path.join(
    path.dirname(require.resolve("playwright/package.json")),
    "cli.js",
  );
  const env = { ...process.env, PLAYWRIGHT_SKIP_BROWSER_GC: "1" };
  if (root) env.PLAYWRIGHT_BROWSERS_PATH = path.join(root, "browsers");
  execFileSync(process.execPath, [cli, "install", "chromium", "--no-shell"], {
    env,
    stdio: ["ignore", "ignore", "inherit"],
    timeout: 240000,
  });
}
module.exports = { launchBrowser, privateExecutable };
