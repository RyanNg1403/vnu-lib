#!/usr/bin/env node
const { chromium } = require("playwright");
const os = require("node:os"),
  path = require("node:path"),
  fs = require("node:fs");
const readline = require("node:readline/promises");
const { parseArgs } = require("node:util");
const inspect = require("./viewer.cjs"),
  save = require("./export.cjs");
const home = "https://ir.vnulib.edu.vn/";
const profile = path.join(
  os.homedir(),
  "Library",
  "Application Support",
  "vnu-lib",
  "profile",
);
const { choose, clean } = require("./queue.cjs");
async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" },
      version: { type: "boolean" },
      output: { type: "string", short: "o" },
    },
  });
  if (values.help)
    return console.log(
      "vnu-lib [title] [-o file.pdf]\nOpen Chromium, sign in, then open one or more VNU reader tabs.\nPress Enter in this terminal to export. Space pauses or resumes. Ctrl+C cancels.",
    );
  if (values.version) return console.log(require("./package.json").version);
  if (!process.stdin.isTTY)
    throw Error("Run vnu-lib in an interactive terminal.");
  if (values.output) {
    if (!/\.pdf$/i.test(values.output) || fs.existsSync(values.output))
      throw Error("Choose a new .pdf file with -o.");
    fs.accessSync(path.dirname(path.resolve(values.output)), fs.constants.W_OK);
  }
  fs.mkdirSync(profile, { recursive: true, mode: 0o700 });
  const context = await chromium.launchPersistentContext(profile, {
    headless: false,
    viewport: null,
    chromiumSandbox: true,
    acceptDownloads: false,
  });
  const prompt = () =>
    readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
  const rl = prompt();
  const abort = new AbortController();
  const stop = () => abort.abort();
  rl.on("SIGINT", stop);
  context.on("close", stop);
  const ask = (q) => rl.question(q, { signal: abort.signal });
  try {
    const first = context.pages()[0] || (await context.newPage());
    console.log(
      "\n  VNU Lib  ·  Sign in and open the theses you have permission to save.\n",
    );
    await first
      .goto(home, { waitUntil: "commit", timeout: 15000 })
      .catch(() =>
        console.log("Check your connection and reload the library."),
      );

    const folder = values.output
      ? path.dirname(path.resolve(values.output))
      : path.join(os.homedir(), "Downloads");
    if (!values.output) fs.mkdirSync(folder, { recursive: true });
    let queue;
    while (!queue) {
      await ask("Open each thesis in a separate tab, then press Enter › ");
      const tabs = [];
      const candidates = context
        .pages()
        .filter((t) => t.url().startsWith(home + "server/viewer/"));
      for (const tab of candidates) {
        const url = tab.url().split("#")[0];
        const meta = await tab.evaluate(inspect).catch(() => null);
        if (meta?.count) tabs.push({ ...meta, tab, url });
      }
      if (tabs.length < candidates.length)
        console.log(
          candidates.length -
            tabs.length +
            " reader tabs still loading. Refresh the list when ready.",
        );
      if (!tabs.length) {
        console.log("No thesis pages found. Open the full VNU reader.");
        continue;
      }
      queue = await choose(
        tabs,
        {
          folder,
          output: values.output && path.resolve(values.output),
          title: clean(positionals.join(" ")),
        },
        ask,
      );
    }
    rl.close();
    if (!queue.length) return;
    const total = queue.length;
    let completed = 0;
    while (queue.length) {
      console.log("\nSpace pause/resume · S skip · Ctrl+C stop");
      const failed = [];
      for (const [i, job] of queue.entries()) {
        if (abort.signal.aborted) break;
        console.log("\n" + (i + 1) + "/" + queue.length + "  " + job.title);
        try {
          await capture(job, abort);
          completed++;
        } catch (error) {
          if (job.cancel && !job.skip) {
            abort.abort();
            break;
          }
          if (job.skip) {
            console.log("\nSkipped");
            continue;
          }
          console.error("\n" + clean(error.message));
          failed.push(job);
        }
      }
      if (!failed.length || abort.signal.aborted) break;
      const retry = prompt();
      retry.on("SIGINT", stop);
      try {
        const answer = await retry.question(
          "Retry " + failed.length + " failed exports? [Y/n] › ",
          { signal: abort.signal },
        );
        if (!/^(y|yes)?$/i.test(answer.trim())) break;
        queue = failed;
      } finally {
        retry.close();
      }
    }
    console.log("\n" + completed + " of " + total + " saved to " + folder);
    if (completed < total) process.exitCode = 1;
  } finally {
    rl.close();
    await context.close();
  }
}

async function capture(job, abort) {
  const { tab, url, file } = job;
  const cancel = () => {
    job.cancel = true;
  };
  abort.signal.addEventListener("abort", cancel);
  process.on("SIGTERM", cancel);
  process.on("SIGINT", cancel);
  const input = process.stdin;
  let done = 0;
  const start = Date.now();
  const show = () =>
    process.stdout.write(
      "\r\x1b[K" +
        (job.paused ? "Paused" : "Saving") +
        "  " +
        done +
        " / " +
        job.count +
        "   " +
        Math.round((100 * done) / job.count) +
        "%" +
        (done >= 3 && done < job.count && !job.paused
          ? "  ·  ~" +
            Math.ceil(
              ((Date.now() - start) * (job.count - done)) / done / 1000,
            ) +
            "s left"
          : ""),
    );
  const keys = (b) => {
    if (b.includes(3)) {
      job.cancel = true;
      job.paused = false;
    } else if (b.includes(115) || b.includes(83)) {
      job.skip = true;
      job.cancel = true;
      job.paused = false;
    } else if (b.includes(32)) {
      job.paused = !job.paused;
      show();
    }
  };
  input.setRawMode(true);
  input.resume();
  input.on("data", keys);

  try {
    await tab.bringToFront();
    if (tab.url().split("#")[0] !== url)
      throw Error("Reader changed. Reopen the original thesis.");
    await tab.evaluate(async () => {
      const s = document.querySelector("#scaleSelect");
      const target =
        devicePixelRatio >= 1.8 ? "1" : devicePixelRatio >= 1.3 ? "1.5" : "2";
      if (
        s &&
        s.value !== target &&
        Array.from(s.options).some((o) => o.value === target)
      ) {
        s.value = target;
        s.dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise((r) => setTimeout(r, 500));
      }
    });
    show();
    await save(
      job,
      async (i) => {
        if (tab.url().split("#")[0] !== url)
          throw Error("The viewer changed. Reopen the thesis and retry.");
        return tab.evaluate(inspect, i);
      },
      (state) => {
        if (state.warning) console.log("\n" + state.warning);
        if (state.done) {
          done = state.done;
          show();
        }
        if (state.writing) process.stdout.write("\r\x1b[KWriting PDF…");
      },
    );
    console.log("\r\x1b[KSaved " + file);
  } finally {
    abort.signal.removeEventListener("abort", cancel);
    process.off("SIGTERM", cancel);
    process.off("SIGINT", cancel);
    input.off("data", keys);
    input.setRawMode(false);
    input.pause();
  }
}
main().catch((e) => {
  console.error("\n" + (e.name === "AbortError" ? "Cancelled" : e.message));
  process.exitCode = 1;
});
