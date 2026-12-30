#!/usr/bin/env node
const { chromium } = require("playwright"),
  os = require("node:os"),
  path = require("node:path"),
  fs = require("node:fs"),
  readline = require("node:readline/promises");
const { parseArgs } = require("node:util");
const { plan, clean } = require("./queue.cjs"),
  { home, search, select, openReader, thesisId } = require("./catalog.cjs"),
  inspect = require("./viewer.cjs"),
  save = require("./export.cjs");
const root =
  process.env.VNU_LIB_HOME ||
  path.join(
    process.platform === "darwin"
      ? path.join(os.homedir(), "Library", "Application Support")
      : process.platform === "win32"
        ? process.env.LOCALAPPDATA || os.homedir()
        : process.env.XDG_STATE_HOME ||
          path.join(os.homedir(), ".local", "state"),
    "vnu-lib",
  );
const session = path.join(root, "session.json");
function store(file, data) {
  const tmp = file + "." + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600, flag: "wx" });
  fs.renameSync(tmp, file);
}
let json = process.argv
  .slice(2)
  .join(" ")
  .split(" -- ")[0]
  .split(" ")
  .includes("--json");
const log = (...args) => {
  if (!json) console.error(...args);
};
const out = (obj, text) => console.log(json ? JSON.stringify(obj) : text);
const usage = (message) => {
  throw Object.assign(Error(message), { code: 2 });
};
const help = {
  login: "login   Sign in once in Chromium. Session saved locally.",
  logout: "logout   Forget the local session.",
  status: "status   Show whether a local session is stored.",
  search:
    "search <words> [--page N] [--pick]   Search undergraduate theses by title, author or keyword.",
  list: "list [--page N] [--pick]   Browse recent theses, ten per page.",
  download:
    "download <ID|URL>... [-d DIR | -o FILE.pdf]   Save one or more theses by UUID or VNU item URL. Use -o for one thesis.",
};

function show(r, interactive = false) {
  const lines = [
    r.total + " theses · page " + r.number + " of " + Math.max(1, r.pages),
  ];
  for (const [index, item] of r.rows.entries()) {
    lines.push(
      "",
      (interactive ? index + 1 + ". " : "") + item.title,
      "   " + [item.author, item.year].filter(Boolean).join(" · "),
    );
    if (!interactive) lines.push("   " + item.id);
  }
  if (!r.rows.length) lines.push("No matches. Try fewer keywords.");
  else if (!interactive)
    lines.push(
      "",
      "Save the first thesis with vnu-lib download " + r.rows[0].id,
    );
  out(r, lines.join("\n"));
}
async function main() {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        json: { type: "boolean" },
        pick: { type: "boolean" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean" },
        page: { type: "string", short: "p" },
        dir: { type: "string", short: "d" },
        output: { type: "string", short: "o" },
      },
    });
  } catch (e) {
    usage(e.message);
  }
  const { positionals, values: v } = parsed;
  json = Boolean(v.json);
  let [cmd, ...args] = positionals;
  if (v.version)
    return out(
      { version: require("./package.json").version },
      require("./package.json").version,
    );
  if (cmd === "help") {
    cmd = args.shift();
    v.help = true;
  }
  if (cmd && !Object.hasOwn(help, cmd))
    usage("Unknown command. Run vnu-lib --help.");
  if (v.help || (!cmd && (!process.stdin.isTTY || json)))
    return out(
      cmd ? { usage: help[cmd] } : help,
      "vnu-lib  ·  " +
        (cmd
          ? help[cmd]
          : "VNU thesis library\n\n" + Object.values(help).join("\n")) +
        "\n\n--json  Machine-readable stdout. Use --pick for interactive selection instead. Exit 0 success, 1 failure, 2 usage, 3 login required.",
    );
  if (v.dir === "" || v.output === "") usage("Provide a nonempty destination.");
  if (v.page !== undefined && !/^[1-9]\d*$/.test(v.page))
    usage("Page must be a positive integer.");
  if (v.output && v.dir) usage("Choose either --dir or --output.");
  if ((v.dir || v.output) && cmd !== "download" && !(v.dir && v.pick))
    usage("Use --dir and --output with download.");
  if (v.page && !["list", "search"].includes(cmd))
    usage("Use --page with list or search.");
  if (args.length && !["search", "download"].includes(cmd))
    usage("Unexpected arguments. Run vnu-lib " + cmd + " --help.");
  if (cmd === "search" && !args.join(" ").trim())
    usage("Provide search terms.");
  if (cmd === "download" && !args.length) usage(help.download);

  if (
    v.pick &&
    (!["search", "list"].includes(cmd) ||
      json ||
      !process.stdin.isTTY ||
      !process.stdout.isTTY)
  )
    usage("--pick requires an interactive search or list without --json.");
  const ids =
    cmd === "download"
      ? [
          ...new Set(
            args.map((arg) => {
              const id = thesisId(arg);
              if (!id)
                usage(
                  "Expected a thesis UUID or VNU item URL. For numbered selection, run vnu-lib search <words> --pick.",
                );
              return id;
            }),
          ),
        ]
      : [];
  if (
    v.output &&
    (ids.length !== 1 || !/[.]pdf$/i.test(v.output) || fs.existsSync(v.output))
  )
    usage("Use -o with one thesis and a new .pdf filename.");
  const pageNum = Number(v.page ?? 1);
  if (!Number.isSafeInteger(pageNum) || pageNum < 1)
    usage("Page must be a positive integer.");
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  if (cmd === "logout") {
    for (const file of [session, path.join(root, "results.json")])
      fs.rmSync(file, { force: true });
    return out({ stored: false }, "Local login and search results cleared.");
  }
  if (cmd === "status")
    return out(
      { stored: fs.existsSync(session) },
      fs.existsSync(session)
        ? "Session stored locally."
        : "No session. Run vnu-lib login.",
    );

  if ((cmd === "download" || v.pick) && !fs.existsSync(session))
    throw Object.assign(Error("Run vnu-lib login first."), { code: 3 });
  const login = cmd === "login";
  const browser = await chromium.launch({
    channel: "chromium",
    headless: !login,
    chromiumSandbox: true,
  });
  const abort = new AbortController();
  const stop = () => {
    abort.abort();
    void browser.close().catch(() => {});
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  try {
    const ctx = await browser.newContext({
      storageState: !login && fs.existsSync(session) ? session : undefined,
      acceptDownloads: false,
      deviceScaleFactor: 2,
    });
    const page = await ctx.newPage();
    if (login) {
      log("Sign in with VNU in Chromium. The window will close automatically.");
      const authenticated = page.waitForResponse(
        async (res) =>
          res.url().startsWith(home + "server/api/authn/status") &&
          (await res.json().catch(() => null))?.authenticated === true,
        { timeout: 300000 },
      );
      await Promise.all([
        authenticated,
        page.goto(home + "login", { waitUntil: "domcontentloaded" }),
      ]);
      await page.waitForTimeout(800);
      const state = await ctx.storageState();
      state.cookies = state.cookies.filter((c) =>
        /(^|\.)vnulib\.edu\.vn$/.test(c.domain),
      );
      state.origins = state.origins.filter(
        (o) => o.origin === new URL(home).origin,
      );
      store(session, state);
      return out({ stored: true }, 'Signed in. Try vnu-lib search "đồ thị".');
    }
    let jobs = [];
    const failed = [];
    const find = async (q, n) => {
      if (page.url() === "about:blank")
        await page.goto(home + "home", { waitUntil: "domcontentloaded" });
      return search(page, q, n);
    };
    if (!v.pick && (cmd === "search" || cmd === "list"))
      return show(await find(args.join(" "), pageNum));
    if (!cmd || v.pick) {
      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stderr,
      });
      rl.on("SIGINT", () => abort.abort());
      const ask = (q) => rl.question(q, { signal: abort.signal });
      try {
        log(
          "VNU Lib  ·  " +
            (fs.existsSync(session)
              ? "Session stored"
              : "Run vnu-lib login before downloading"),
        );
        let query = v.pick
            ? args.join(" ")
            : (await ask("Search theses (Enter for recent) › ")).trim(),
          number = pageNum;
        while (true) {
          const r = await find(query, number);
          show(r, true);
          if (!r.rows.length) {
            const next = await ask("New search (Enter to quit) › ");
            if (!next.trim()) return;
            query = next.trim();
            number = 1;
            continue;
          }
          const pick = (
            await ask(
              "Select 1,3-5 or all to save · n/p page · / search · q quit › ",
            )
          ).trim();
          if (pick === "q") return;
          if (pick === "/") {
            query = (await ask("Search › ")).trim();
            number = 1;
            continue;
          }
          if (pick === "n" || pick === "p") {
            number = Math.max(
              1,
              Math.min(r.pages, number + (pick === "n" ? 1 : -1)),
            );
            continue;
          }
          try {
            jobs = select(r.rows, pick);
            break;
          } catch (e) {
            log(e.message);
          }
        }
      } finally {
        rl.close();
      }
    } else {
      await page.goto(home + "home", { waitUntil: "domcontentloaded" });
      for (const id of ids) {
        try {
          const record = await page.evaluate(async (id) => {
            const res = await fetch("/server/api/core/items/" + id, {
              signal: AbortSignal.timeout(20000),
            });
            return res.ok ? res.json() : null;
          }, id);
          if (!record?.name) throw Error("Item unavailable: " + id);
          jobs.push({
            id,
            title: clean(record.name),
            author: (record.metadata?.["dc.contributor.author"] || [])
              .map((x) => clean(x.value))
              .join(", "),
          });
        } catch (e) {
          failed.push({ id, error: clean(e.message.split("\n")[0]) });
          log("Could not look up " + id);
        }
      }
    }
    if (!fs.existsSync(session))
      throw Object.assign(Error("Run vnu-lib login first."), { code: 3 });
    const folder = path.resolve(
      v.dir ||
        (v.output
          ? path.dirname(v.output)
          : path.join(os.homedir(), "Downloads")),
    );
    fs.mkdirSync(folder, { recursive: true });
    const queue = plan(jobs, folder, v.output && path.resolve(v.output));
    const files = [];
    const total = queue.length + failed.length;
    const interactive = !!process.stdin.isTTY && !json;
    if (interactive) log("Space pause/resume · S skip · Ctrl+C stop");
    for (const [i, job] of queue.entries()) {
      log("\n" + (i + 1) + "/" + queue.length + "  " + job.title);
      try {
        Object.assign(job, await openReader(ctx, job));
        await capture(job, abort, interactive);
        files.push({
          id: job.id,
          file: job.file,
          pages: job.count,
          warnings: job.warnings,
        });
      } catch (e) {
        const message = job.skip ? "Skipped" : clean(e.message.split("\n")[0]);
        failed.push({ id: job.id, error: message });
        log(message);
        if (e.code === 3 || abort.signal.aborted || (job.cancel && !job.skip)) {
          if (e.code === 3) process.exitCode = 3;
          for (const rest of queue.slice(i + 1))
            failed.push({ id: rest.id, error: "Not started" });
          break;
        }
      } finally {
        await Promise.all(
          ctx
            .pages()
            .filter((p) => p !== page)
            .map((p) => p.close().catch(() => {})),
        );
      }
    }
    out(
      { files, failed },
      files.length + " of " + total + " saved to " + folder,
    );
    if (failed.length) {
      process.exitCode ||= 1;
      log("Retry: vnu-lib download " + failed.map((f) => f.id).join(" "));
    }
  } finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
    await browser.close();
  }
}
async function capture(job, abort, interactive) {
  const { tab, url, file } = job;
  job.warnings = [];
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
    process.stderr.write(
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
      if (interactive) show();
    }
  };
  if (interactive) {
    input.setRawMode(true);
    input.resume();
    input.on("data", keys);
  }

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
    if (interactive) show();
    await save(
      job,
      async (i) => {
        if (tab.url().split("#")[0] !== url)
          throw Error("The viewer changed. Reopen the thesis and retry.");
        return tab.evaluate(inspect, i);
      },
      (state) => {
        if (state.warning) {
          job.warnings.push(state.warning);
          log("\n" + state.warning);
        }
        if (state.done) {
          done = state.done;
          if (interactive) show();
        }
        if (interactive && state.writing)
          process.stderr.write("\r\x1b[KWriting PDF…");
      },
    );
    log("\r\x1b[KSaved " + file);
  } finally {
    abort.signal.removeEventListener("abort", cancel);
    process.off("SIGTERM", cancel);
    process.off("SIGINT", cancel);
    if (interactive) {
      input.off("data", keys);
      input.setRawMode(false);
      input.pause();
    }
  }
}
main().catch((e) => {
  const message = clean(e.message.split("\n")[0]);
  process.exitCode = typeof e.code === "number" ? e.code : 1;
  if (json)
    console.log(JSON.stringify({ error: message, code: process.exitCode }));
  else console.error(message);
});
