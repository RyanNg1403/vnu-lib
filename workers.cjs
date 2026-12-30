const inspect = require("./viewer.cjs");

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function prepare({ tab, url }) {
  if (tab.url().split("#")[0] !== url)
    throw Error("Reader changed. Reopen the original thesis.");
  await tab.evaluate(async () => {
    const select = document.querySelector("#scaleSelect");
    const target =
      devicePixelRatio >= 1.8 ? "1" : devicePixelRatio >= 1.3 ? "1.5" : "2";
    if (
      select &&
      select.value !== target &&
      Array.from(select.options).some((o) => o.value === target)
    ) {
      select.value = target;
      select.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 500));
    }
  });
  return async (index) => {
    if (tab.url().split("#")[0] !== url)
      throw Error("The viewer changed. Reopen the thesis and retry.");
    return tab.evaluate(inspect, index);
  };
}

// Give each tab adjacent pages to preserve the viewer's lazy rendering.
// Bound the lookahead so the PDF writer can consume results in order.
async function* orderedPages(count, readers, check) {
  const block = Math.min(4, Math.max(1, Math.floor(count / readers.length)));
  const window = readers.length * block * 2;
  let next = 0,
    consumed = 0,
    stopped = false,
    failure;
  const ready = new Map();
  const finished = Promise.withResolvers();
  let changed = Promise.withResolvers();
  function notify() {
    changed.resolve();
    changed = Promise.withResolvers();
  }
  async function run(reader) {
    try {
      const read = await Promise.race([reader, finished.promise]);
      if (!read) return;
      while (!stopped && next < count) {
        if (next >= consumed + window) {
          await changed.promise;
          continue;
        }
        const start = next;
        next = Math.min(count, next + block);
        for (let i = start; i < Math.min(start + block, count); i++) {
          let page;
          for (let n = 0; n < 10; n++) {
            if (stopped) return;
            await check();
            page = await read(i);
            if (page) break;
            await wait(75);
          }
          if (!page)
            throw Error(
              "Page " + (i + 1) + " did not render. Retry with --workers 1.",
            );
          ready.set(i, page);
          notify();
        }
      }
    } catch (error) {
      failure ??= error;
      stopped = true;
      notify();
    }
  }
  const tasks = readers.map(run);
  try {
    while (consumed < count) {
      while (!ready.has(consumed) && !failure) await changed.promise;
      if (failure) throw failure;
      await check();
      const page = ready.get(consumed);
      ready.delete(consumed++);
      notify();
      yield page;
    }
  } finally {
    stopped = true;
    finished.resolve();
    notify();
    await Promise.all(tasks);
  }
}

// Secondary readers can still be loading when a short export finishes.
// Track their tabs from creation so cleanup also cancels pending navigations.
async function capturePages(job, workers, save, progress) {
  const extras = [];
  let closed = false;
  const readers = [prepare(job)];
  async function secondary() {
    const tab = await job.tab.context().newPage();
    if (closed) {
      await tab.close();
      return null;
    }
    extras.push(tab);
    await tab.goto(job.url, { waitUntil: "domcontentloaded", timeout: 15000 });
    await tab
      .locator(".page[data-page-number] canvas")
      .first()
      .waitFor({ timeout: 15000 });
    const count = await tab.locator(".page[data-page-number]").count();
    if (count !== job.count) throw Error("Different page count.");
    return prepare({ tab, url: job.url });
  }
  for (let n = 1; n < Math.min(job.count, workers); n++) {
    readers.push(
      secondary().catch(() => {
        if (!closed)
          progress({
            warning:
              "An extra reader could not start. Continuing with fewer workers.",
          });
        return null;
      }),
    );
  }
  try {
    await save(job, readers, progress);
  } finally {
    closed = true;
    await Promise.all(extras.map((tab) => tab.close().catch(() => {})));
    await Promise.allSettled(readers);
  }
}
module.exports = { orderedPages, capturePages };
