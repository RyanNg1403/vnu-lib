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
const { choose } = require("./queue.cjs");
test("batch selection, renaming and unique filenames", async () => {
  const tabs = ["A", "B", "C"].map((title) => ({ title, count: 2 }));
  const answers = ["e 3", "A", "1,3"];
  const queue = await choose(tabs, { folder: "smoke-output" }, async () =>
    answers.shift(),
  );
  assert.deepEqual(
    queue.map((j) => j.file),
    ["smoke-output/A.pdf", "smoke-output/A (2).pdf"],
  );
});
