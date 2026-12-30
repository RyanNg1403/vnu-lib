// Serialized by Playwright and run in the viewer tab.
async function inspect(index) {
  const pages = document.querySelectorAll(".page[data-page-number]");
  if (index === undefined) {
    const cover = pages[0]?.querySelector(".textLayer")?.innerText || "";
    const lines = cover
      .split(/\n+/)
      .map((x) => x.trim())
      .filter(Boolean);
    const start = lines.findIndex((x) =>
      /^(khóa luận tốt nghiệp|khoá luận tốt nghiệp)$/i.test(x),
    );
    const title = [];
    if (start >= 0)
      for (const line of lines.slice(start + 1, start + 6)) {
        if (
          title.length &&
          (!/[^\x00-\x7F]/.test(line) ||
            /^(CỬ NHÂN|KỸ SƯ|NGÀNH|GIẢNG VIÊN)/i.test(line))
        )
          break;
        title.push(line);
      }
    return {
      count: pages.length,
      title: (
        title.join(" ") ||
        document.querySelector('meta[name="citation_title"]')?.content ||
        ""
      ).slice(0, 220),
      author: lines.find((x) => /\b\d{8}\b/.test(x))?.slice(0, 100) || "",
    };
  }
  const page = pages[index];
  if (!page) return null;
  page.scrollIntoView({ block: "start" });

  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const deadline = Date.now() + 1200;
  let canvas;
  while (Date.now() < deadline) {
    canvas = page.querySelector("canvas:not([hidden])");
    if (
      canvas?.width >= 300 &&
      canvas.height >= 300 &&
      !page.querySelector(".loadingIcon") &&
      page.dataset.loaded !== "false"
    )
      break;
    canvas = null;
    await delay(35);
  }
  if (!canvas) return null;
  const layer = page.querySelector(".textLayer");
  if (!layer?.querySelector("span")) await delay(100);
  if (!canvas.isConnected || canvas.hidden) return null;
  const probe = document.createElement("canvas");
  probe.width = 128;
  probe.height = 180;
  const ctx = probe.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 128, 180);
  ctx.drawImage(canvas, 0, 0, 128, 180);
  const pixels = ctx.getImageData(0, 0, 128, 180).data;

  const blank = !pixels.some((v, i) => i % 4 !== 3 && v < 240);
  if (
    blank ||
    page.dataset.loaded !== "true" ||
    !page.querySelector(".endOfContent")
  ) {
    await delay(blank ? 350 : 65);
    if (!canvas.isConnected || canvas.hidden) return null;
    ctx.drawImage(canvas, 0, 0, 128, 180);
    const next = ctx.getImageData(0, 0, 128, 180).data;
    if (
      pixels.some((v, i) => v !== next[i]) ||
      (blank && page.dataset.loaded !== "true")
    )
      return null;
  }
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const spans = Array.from(page.querySelectorAll(".textLayer span"))
    .filter((s) => !s.firstElementChild && s.textContent.trim())
    .slice(0, 4000)
    .map((s) => {
      const r = s.getBoundingClientRect();
      return [
        s.textContent.slice(0, 1000),
        (r.left - rect.left) / rect.width,
        (r.bottom - rect.top) / rect.height,
        r.height / rect.height,
        r.width / rect.width,
      ];
    });

  let source = canvas;
  if (canvas.width * canvas.height > 12000000) {
    const ratio = Math.sqrt(12000000 / (canvas.width * canvas.height));
    source = document.createElement("canvas");
    source.width = Math.round(canvas.width * ratio);
    source.height = Math.round(canvas.height * ratio);
    const draw = source.getContext("2d");
    draw.imageSmoothingQuality = "high";
    draw.drawImage(canvas, 0, 0, source.width, source.height);
  }
  const image = source.toDataURL("image/jpeg", 0.9);
  if (page.dataset.loaded === "true")
    pages[index + 1]?.scrollIntoView({ block: "start" });
  return { image, spans, blank };
}
module.exports = inspect;
