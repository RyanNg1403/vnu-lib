const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs/promises");
const { chromium } = require("playwright");
const { PDFDocument } = require("pdf-lib");
const inspect = require("./viewer.cjs"),
  save = require("./export.cjs");
test("capture, title detection, PDF page count and overwrite protection", async () => {
  const browser = await chromium.launch({ channel: "chromium" });
  try {
    const page = await browser.newPage();
    await page.setContent(await fs.readFile("fixture.html", "utf8"));
    const count = Number(process.env.PAGES || 2);
    await page.evaluate((count) => {
      for (let i = 3; i <= count; i++) {
        const p = document.querySelector(".page").cloneNode(true);
        p.dataset.pageNumber = i;
        document.body.append(p);
        const ctx = p.querySelector("canvas").getContext("2d");
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, 800, 1132);
        ctx.fillStyle = "black";
        ctx.font = "40px Arial";
        ctx.fillText("Page " + i, 100, 200);
      }
    }, count);
    const meta = await page.evaluate(inspect);
    assert.equal(meta.count, count);
    assert.equal(meta.title, "ĐỒ THỊ TRI THỨC");
    await fs.mkdir("smoke-output", { recursive: true });
    const file = "smoke-output/test.pdf";
    await fs.rm(file, { force: true });
    const run = (n) =>
      save(
        { ...meta, file, count: n },
        [(i) => page.evaluate(inspect, i)],
        () => {},
      );
    await run(count);
    assert.equal(
      (await PDFDocument.load(await fs.readFile(file))).getPageCount(),
      count,
    );
    await assert.rejects(run(1), { code: "EEXIST" });
  } finally {
    await browser.close();
  }
});
const { plan } = require("./queue.cjs");
const { select } = require("./catalog.cjs");
test("ranges keep order and reject missing numbers", () => {
  const rows = ["A", "B", "A"].map((title) => ({ title }));
  assert.deepEqual(select(rows, "1,2-3,1"), rows);
  assert.throws(() => select(rows, "1-9"));
  assert.deepEqual(
    plan(select(rows, "1,3"), "smoke-output").map((j) =>
      require("node:path").basename(j.file),
    ),
    ["A.pdf", "A (2).pdf"],
  );
});
const { execFile } = require("node:child_process");
const run = require("node:util").promisify(execFile);
test("standalone downloads resolve only explicit IDs and URLs", async () => {
  const dir = await fs.mkdtemp(
    require("node:path").resolve("smoke-output", "profile-"),
  );
  const env = { ...process.env, VNU_LIB_HOME: dir };
  const cli = async (...args) =>
    JSON.parse(
      (
        await run(
          process.execPath,
          ["-r", "./mock.cjs", "cli.cjs", ...args, "--json"],
          { env },
        )
      ).stdout,
    );
  try {
    assert.equal((await cli("login")).stored, true);

    const id = "12345678-1234-1234-1234-123456789011";
    const url =
      "https://ir.vnulib.edu.vn/entities/publication/" + id + "?view=grid";
    await assert.rejects(
      cli("download", url, "--workers", "5"),
      (e) => e.code === 2,
    );
    const direct = await cli("download", url, "--workers", "2", "-d", dir);
    assert.equal(direct.files[0].id, id);

    const handle = await cli(
      "https://ir.vnulib.edu.vn/handle/VNUHCM/000000000000",
      "-d",
      dir,
    );
    assert.equal(handle.files[0].id, id);
    const rendered = await cli(
      "https://ir.vnulib.edu.vn/server/viewer/?doc=123&bitsid=" + id,
      "-d",
      dir,
    );
    assert.equal(rendered.files[0].pages, 2);
    const result = await cli("search", "test");
    assert.equal(result.rows.length, 2);

    await assert.rejects(
      fs.access(require("node:path").join(dir, "results.json")),
      { code: "ENOENT" },
    );
    await fs.writeFile(
      require("node:path").join(dir, "results.json"),
      JSON.stringify(result),
    );
    for (const value of [
      "1,3",
      "all",
      "1",
      "https://other.example/items/" + id,
    ])
      await assert.rejects(
        cli("download", value),
        (e) => e.code === 2 && JSON.parse(e.stdout).code === 2,
      );
    const batch = await cli(
      "download",
      id,
      url,
      "https://ir.vnulib.edu.vn/items/" + result.rows[1].id,
      "-d",
      dir,
    );
    assert.deepEqual(
      batch.files.map((x) => x.id),
      result.rows.map((x) => x.id),
    );

    assert.equal(batch.files.length, 2);
    assert.equal(batch.files[1].pages, 2);
    const single = await cli("download", result.rows[0].id, "-d", dir);
    assert.equal(single.files.length, 1);

    await fs.writeFile(
      require("node:path").join(dir, "session.json"),
      JSON.stringify({ cookies: [], origins: [] }),
    );
    await assert.rejects(
      cli("download", ...result.rows.map((r) => r.id), "-d", dir),
      (e) => e.code === 3 && JSON.parse(e.stdout).failed.length === 2,
    );
    assert.equal((await cli("logout")).stored, false);
    assert.equal((await cli("status")).stored, false);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
test("catalog filters compose and preserve university scope", () => {
  const { searchParams, universities } = require("./catalog.cjs");
  const params = searchParams("học", 2, {
    university: "uit",
    title: "truy vấn",
    year: "2026",
    author: "Trương",
    subject: "Tin",
    topic: "AI",
    type: "Khóa luận tốt nghiệp",
    sort: "recent",
  });
  for (const [key, val] of Object.entries({
    scope: universities.UIT,
    page: "1",
    query: "học",
    "f.title": "truy vấn,contains",
    "f.dateIssued": "2026,equals",
    "f.author": "Trương,contains",
    "f.subject": "Tin,contains",
    "f.topic": "AI,contains",
    "f.itemtype": "Khóa luận tốt nghiệp,equals",
    sort: "dc.date.accessioned,DESC",
  }))
    assert.equal(params.get(key), val);
});
test("updates never downgrade or accept invalid tags", () => {
  const { newer } = require("./update.cjs");
  assert.equal(newer("3.10.0", "3.9.0"), true);
  assert.equal(newer("3.0.0", "3.1.0"), false);
  assert.equal(newer("3.1.0", "3.1.0"), false);
  assert.throws(() => newer("dev", "3.0.0"));
});
test("picker fits compact and wide screens with Vietnamese titles", () => {
  const { render } = require("./picker.cjs"),
    width = require("string-width").default;
  const rows = Array.from({ length: 10 }, (_, i) => ({
    id: i,
    title: "Đồ thị tri thức ".repeat(15),
    author: "Tác giả mẫu",
    year: "2026",
  }));
  for (const [cols, height] of [
    [40, 10],
    [65, 15],
    [114, 27],
  ]) {
    const text = render(
      {
        result: { rows, number: 1, pages: 2, total: 20 },
        cursor: 9,
        selected: new Map([[9, rows[9]]]),
      },
      cols,
      height,
    );
    assert.ok(text.includes("✓"));
    assert.ok(text.split("\n").length < height);
    for (const line of text.split("\r\n")) assert.ok(width(line) < cols);
  }
});

const { orderedPages } = require("./workers.cjs");
test("parallel capture writes pages in order, retries just the missing page and bounds lookahead", async () => {
  const first = Promise.withResolvers();
  const started = [],
    complete = [];
  let retry = true;
  const readers = Array.from({ length: 4 }, (_, worker) => async (i) => {
    started.push(i);
    if (i === 0) await first.promise;
    if (i === 8 && retry) {
      retry = false;
      return null;
    }
    complete.push(i);
    return { index: i, worker };
  });
  const capture = orderedPages(83, readers, async () => {});
  const pending = capture.next();
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(complete.length > 0);
  assert.ok(Math.max(...started) < 32);
  first.resolve();
  const pages = [(await pending).value];
  for await (const page of capture) pages.push(page);
  assert.deepEqual(
    pages.map((p) => p.index),
    Array.from({ length: 83 }, (_, i) => i),
  );
  assert.equal(new Set(pages.map((p) => p.worker)).size, 4);
  assert.equal(started.length, 84);
});
test("a worker failure aborts the output and removes partial files", async () => {
  const folder = await fs.mkdtemp(
    require("node:path").join("smoke-output", "vnu-lib-test-"),
  );
  try {
    const job = {
      count: 10,
      file: require("node:path").join(folder, "failed.pdf"),
      title: "Test",
    };
    const error = async () => {
      throw Error("Reader disconnected");
    };
    await assert.rejects(
      save(job, [error, error], () => {}),
      /Reader disconnected/,
    );
    assert.deepEqual(await fs.readdir(folder), []);
  } finally {
    await fs.rm(folder, { recursive: true, force: true });
  }
});
test("cancellation and unavailable secondary tabs do not block the writer", async () => {
  const results = [];
  for await (const data of orderedPages(
    7,
    [async (i) => ({ i }), Promise.resolve(null), new Promise(() => {})],
    async () => {},
  ))
    results.push(data.i);
  assert.deepEqual(results, [0, 1, 2, 3, 4, 5, 6]);
  const stopped = orderedPages(10, [async () => null], async () => {
    throw Error("Cancelled");
  });
  await assert.rejects(stopped.next(), /Cancelled/);
});

test("reuse a browser that launches, then download only when all candidates fail", async () => {
  const { launchBrowser } = require("./browser.cjs");
  const attempts = [];
  const launch = async (opts) => {
    attempts.push(opts.channel);
    if (opts.channel !== "msedge") throw Error("unavailable");
    return "browser";
  };
  const result = await launchBrowser({ headless: true }, launch, () =>
    assert.fail("unexpected download"),
  );
  assert.equal(result.browser, "browser");
  assert.deepEqual(attempts.slice(-2), ["chrome", "msedge"]);
  let installs = 0;
  const fallback = await launchBrowser(
    { headless: true },
    async (opts) => {
      if (!installs) throw Error("not installed");
      return opts.channel;
    },
    () => installs++,
  );
  assert.equal(fallback.browser, "chromium");
  assert.equal(installs, 1);
});

test("cleanup only removes inactive managed files and preserves fallbacks", async () => {
  const { cleanup } = require("./native.cjs");
  const path = require("node:path");
  await fs.mkdir("smoke-output", { recursive: true });
  const root = await fs.mkdtemp(path.resolve("smoke-output", "cleanup-"));
  try {
    const active = "3.3.0-arm64";
    for (const version of ["1.0.0-x64", "3.2.0-arm64", active, "9.9.9-arm64"]) {
      const dest = path.join(root, version);
      await fs.mkdir(dest);
      await fs.writeFile(
        path.join(dest, "package.json"),
        JSON.stringify({
          name: version.startsWith("9") ? "other" : "vnu-lib",
          version: version.split("-")[0],
        }),
      );
      await fs.writeFile(path.join(dest, "cli.cjs"), "");
    }
    const runtime = path.join(root, "node-v24.21.0-arm64");
    await fs.writeFile(runtime, "");
    await fs.mkdir(path.join(root, "browsers", "chromium-1234"), {
      recursive: true,
    });
    await fs.writeFile(path.join(root, "notes.pdf"), "preserve");
    const link = path.join(root, "3.1.0-arm64");
    await fs.symlink(path.join(root, active), link, "junction");
    await fs.mkdir(path.join(root, "browsers", "chromium-1233"));
    cleanup(root, active, runtime, "chromium-1234");
    assert.deepEqual(await fs.readdir(path.join(root, "browsers")), [
      "chromium-1234",
    ]);
    assert.deepEqual((await fs.readdir(root)).sort(), [
      "3.1.0-arm64",
      active,
      "9.9.9-arm64",
      "browsers",
      path.basename(runtime),
      "notes.pdf",
    ]);
    cleanup(root, active, process.execPath, false);
    assert.deepEqual((await fs.readdir(root)).sort(), [
      "3.1.0-arm64",
      active,
      "9.9.9-arm64",
      "notes.pdf",
    ]);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
