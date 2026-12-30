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
        (i) => page.evaluate(inspect, i),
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
    const direct = await cli("download", url, "-d", dir);
    assert.equal(direct.files[0].id, id);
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
