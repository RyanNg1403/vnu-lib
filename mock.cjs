// Loaded only by the end-to-end test, excluded from release archives.
const { chromium } = require("playwright");
const launch = chromium.launch.bind(chromium);
const items = [1, 2].map((n) => ({
  uuid: "12345678-1234-1234-1234-12345678901" + n,
  name: "Reference " + n,
  metadata: {},
}));
chromium.launch = async (options) => {
  const b = await launch({
    ...options,
    headless: true,
    chromiumSandbox: false,
  });
  const create = b.newContext.bind(b);
  b.newContext = async (opts) => {
    const ctx = await create(opts);
    await ctx.route("**/*", (route) => {
      const u = new URL(route.request().url());
      const p = u.pathname;
      if (p === "/login")
        return route.fulfill({
          contentType: "text/html",
          body: '<script>localStorage.setItem("login","yes");fetch("/server/api/authn/status")</script>',
        });
      if (p.endsWith("/status"))
        return route.fulfill({ json: { authenticated: true } });
      if (p.endsWith("/objects"))
        return route.fulfill({
          json: {
            _embedded: {
              searchResult: {
                page: { totalElements: 2, totalPages: 1 },
                _embedded: {
                  objects: items.map((indexableObject) => ({
                    _embedded: { indexableObject },
                  })),
                },
              },
            },
          },
        });
      if (
        p === "/server/api/pid/find" &&
        u.searchParams.get("id") === "VNUHCM/000000000000"
      )
        return route.fulfill({ json: items[0] });
      if (p.startsWith("/server/api/core/items/"))
        return route.fulfill({ json: items.find((i) => p.endsWith(i.uuid)) });
      if (p.startsWith("/items/"))
        return route.fulfill({
          contentType: "text/html",
          body: `<a href="/login">Log in</a><button title="View list">List</button>
          <script>setTimeout(()=>{document.body.innerHTML=localStorage.login?'<a target="_blank" href="/server/viewer/">View online</a>':'<a href="/login">Login for download items</a>'},150)</script>`,
        });
      if (p.startsWith("/server/viewer/"))
        return route.fulfill({ path: "fixture.html" });
      return route.fulfill({
        contentType: "text/html",
        body: "<p>Catalog</p>",
      });
    });
    return ctx;
  };
  return b;
};
