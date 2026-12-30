const { clean } = require("./queue.cjs");
const home = "https://ir.vnulib.edu.vn/";
const isViewer = (url) => url.startsWith(home + "server/viewer/");
const universities = {
  AGU: "cce82629-20e2-4ae2-bb21-18e43461c19d",
  HCMUS: "34105a17-5ab6-4065-ade6-329ab104f5ff",
  HCMUT: "7fe51339-b951-4a4d-a5f3-95d352355098",
  UEL: "551454b0-852c-4ee3-8dd1-616894cce487",
  UHS: "9ef47cce-3148-4abe-906b-905ddef50e2c",
  UIT: "7e20aed1-64c3-4752-b35a-950144add418",
};
const fields = {
  author: "author",
  title: "title",
  subject: "subject",
  topic: "topic",
  year: "dateIssued",
  type: "itemtype",
};
function searchParams(query, number, filters = {}) {
  const params = new URLSearchParams({
    size: "10",
    page: String(number - 1),
    dsoType: "item",
  });

  const uni = filters.university?.toUpperCase();
  if (uni) params.set("scope", universities[uni]);
  if (!uni || uni === "UHS")
    params.set("f.itemtype", "Khóa luận tốt nghiệp,equals");
  for (const [key, field] of Object.entries(fields)) {
    const value = filters[key];
    if (value)
      params.set(
        "f." + field,
        value + (["year", "type"].includes(key) ? ",equals" : ",contains"),
      );
  }
  if (filters.type === "all") params.delete("f.itemtype");
  if (query) params.set("query", query);
  const order = filters.sort || (query ? "relevance" : "newest");
  if (order !== "relevance")
    params.set(
      "sort",
      {
        newest: "dc.date.issued,DESC",
        oldest: "dc.date.issued,ASC",
        recent: "dc.date.accessioned,DESC",
        title: "dc.title,ASC",
      }[order],
    );
  return params;
}
async function search(page, query, number, filters = {}) {
  const params = searchParams(query, number, filters);

  const url = home + "server/api/discover/search/objects?" + params;
  const data = await page.evaluate(async (url) => {
    const response = await fetch(url, { signal: AbortSignal.timeout(25000) });
    if (!response.ok) throw Error("Catalog returned HTTP " + response.status);
    return (await response.json())._embedded.searchResult;
  }, url);
  return {
    query,
    filters,
    number,
    pages: data.page.totalPages,
    total: data.page.totalElements,
    rows: data._embedded.objects.map(
      ({ _embedded: { indexableObject: i } }) => ({
        id: i.uuid,
        title: clean(i.name),
        author: (i.metadata["dc.contributor.author"] || [])
          .map((x) => clean(x.value))
          .join(", "),
        year: clean(i.metadata["dc.date.issued"]?.[0]?.value || "").slice(0, 4),
      }),
    ),
  };
}
function thesisId(value) {
  let id = value;
  if (value.startsWith("https://")) {
    let url;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    if (url.origin !== new URL(home).origin || url.username || url.password)
      return null;

    const handle = /^\/handle\/VNUHCM\/(\d+)\/?$/i.exec(url.pathname);
    if (handle) return "VNUHCM/" + handle[1];
    if (
      url.pathname === "/server/viewer/" &&
      url.searchParams.get("doc") &&
      /^[0-9a-f-]{36}$/i.test(url.searchParams.get("bitsid"))
    )
      return url.href;
    id = /^\/(?:items|entities\/publication)\/([^/]+)(?:\/full)?\/?$/.exec(
      url.pathname,
    )?.[1];
  }
  return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)
    ? id.toLowerCase()
    : null;
}
function select(rows, input) {
  const ids = new Set();
  if (input.trim() === "all" && rows.length) return rows;
  for (const part of input.trim().split(/[,\s]+/)) {
    const match = /^(\d+)(?:-(\d+))?$/.exec(part);
    const start = Number(match?.[1]),
      end = Number(match?.[2] || start);
    if (!start || start > end || end > rows.length)
      throw Error("Choose result numbers, e.g. 1,3-5 or all.");
    for (let i = start; i <= end; i++) ids.add(i - 1);
  }
  return [...ids].map((i) => rows[i]);
}
async function openReader(context, job) {
  const item = await context.newPage();
  try {
    if (job.viewer) {
      await item
        .goto(job.viewer, { waitUntil: "domcontentloaded", timeout: 30000 })
        .catch(() => {
          throw Error("Could not load viewer link.");
        });
      await item
        .locator(".page[data-page-number] canvas")
        .first()
        .waitFor({ timeout: 30000 })
        .catch(() => {
          throw Error("Reader unavailable. Try the thesis item URL.");
        });
      return {
        tab: item,
        count: await item.locator(".page[data-page-number]").count(),
        url: item.url().split("#")[0],
      };
    }
    if (!/^[0-9a-f-]{36}$/i.test(job.id)) throw Error("Invalid catalog ID.");
    await item.goto(home + "items/" + job.id, {
      waitUntil: "domcontentloaded",
    });
    const control = item
      .locator(
        'a[href*="/server/viewer/"],a[href="/login"]:has-text("Login for download"),a[title*="View" i],button[title*="View" i],a[title*="Xem" i],button[title*="Xem" i]',
      )
      .or(
        item.locator("a,button,[role=button]").filter({
          hasText:
            /^\s*(view(?: online| file| full text)?|read(?: online)?|xem(?: trực tuyến| tài liệu| toàn văn)?|đọc trực tuyến)\s*$/i,
        }),
      )
      .and(
        item.locator(
          ':not([title*="grid" i],[title*="list" i],[title*="profile" i])',
        ),
      )
      .filter({ visible: true });
    await control
      .first()
      .waitFor({ timeout: 18000 })
      .catch(() => {});
    const links = await control.all();
    const available = [];
    for (const el of links) {
      const href = await el.getAttribute("href");
      const label = [
        await el.innerText(),
        await el.getAttribute("title"),
        href,
      ].join(" ");
      if (
        href === "/login" ||
        /view (list|grid)|grid view|list view|view profile/i.test(label)
      )
        continue;
      available.push({ el, label });
    }
    if (
      !available.length &&
      (await item.locator('a[href="/login"]').filter({ visible: true }).count())
    )
      throw Object.assign(Error("Session expired. Run vnu-lib login."), {
        code: 3,
      });
    if (!available.length)
      throw Error(
        "No online reader available. Check access or run vnu-lib login.",
      );
    const target =
      available.find((x) =>
        /server\/viewer|online|toàn văn|trực tuyến/i.test(x.label),
      ) || available[0];
    await target.el.click({ timeout: 8000 });
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      const reader = context.pages().find((t) => isViewer(t.url()));
      if (reader) {
        await reader
          .locator(".page[data-page-number] canvas")
          .first()
          .waitFor({ timeout: 30000 });
        const count = await reader.locator(".page[data-page-number]").count();
        return { tab: reader, count, url: reader.url().split("#")[0] };
      }
      await item.waitForTimeout(150);
    }
    throw Error("Reader did not open. Check your access or sign in again.");
  } catch (error) {
    if (error.code === 3) throw error;
    throw Error(error.message.split("\n")[0]);
  }
}
module.exports = {
  universities,
  fields,
  searchParams,
  thesisId,
  home,
  search,
  select,
  openReader,
};
