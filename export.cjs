const PDFDocument = require("pdfkit");
const { pipeline } = require("node:stream/promises");
const fs = require("node:fs/promises");
const { createHash, randomUUID } = require("node:crypto");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function save(job, read, progress) {
  const temp = job.file + "." + randomUUID() + ".part";
  const pdf = new PDFDocument({
    autoFirstPage: false,
    info: { Title: job.title, Author: job.author || "" },
  });
  const file = await fs.open(temp, "wx", 0o600);
  let failure;
  const complete = pipeline(pdf, file.createWriteStream()).catch((e) => {
    failure = e;
  });
  try {
    const font =
      process.platform === "darwin"
        ? "/System/Library/Fonts/Supplemental/Arial.ttf"
        : process.platform === "win32"
          ? require("node:path").join(
              process.env.WINDIR || "C:\\Windows",
              "Fonts",
              "arial.ttf",
            )
          : "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";
    const seen = new Set();
    let searchable = 0;
    const check = async () => {
      while (job.paused && !job.cancel) await wait(150);
      if (failure) throw failure;
      if (job.cancel) throw Error("Export cancelled");
    };
    for (let i = 0; i < job.count; i++) {
      let pageData;
      for (let attempt = 0; attempt < 10; attempt++) {
        await check();
        pageData = await read(i);
        if (pageData) break;
        await wait(75);
      }
      if (!pageData)
        throw Error(
          "Page " + (i + 1) + " did not render. Check the viewer and retry.",
        );
      if (pageData.blank) progress({ warning: "Check blank page " + (i + 1) });
      if (pageData.spans.length) searchable++;
      const bytes = Buffer.from(pageData.image.split(",")[1], "base64");
      const hash = createHash("sha256").update(bytes).digest("hex");
      if (seen.has(hash))
        progress({
          warning: "Repeated image on page " + (i + 1) + ". Review the PDF.",
        });
      seen.add(hash);

      const jpg = pdf.openImage(bytes);
      const width = 595.28,
        height = (width * jpg.height) / jpg.width;
      pdf.addPage({ size: [width, height], margin: 0 });
      pdf.image(jpg, 0, 0, { width, height });
      if (pageData.spans.length) {
        pdf.save().font(font).fillOpacity(0);
        for (const [text, x, y, h, w] of pageData.spans) {
          if (
            !text.trim() ||
            x < 0 ||
            x > 1 ||
            y <= 0 ||
            y > 1 ||
            h <= 0 ||
            h >= 1
          )
            continue;
          pdf.fontSize(h * height * 0.86);
          const natural = pdf.widthOfString(text);
          const scale =
            w && natural
              ? Math.min(300, Math.max(30, (w * width * 100) / natural))
              : 100;
          pdf.text(text, x * width, (y - h) * height, {
            lineBreak: false,
            horizontalScaling: scale,
          });
        }
        pdf.restore();
      }
      progress({ done: i + 1 });
    }
    await check();
    if (searchable < job.count)
      progress({
        warning: job.count - searchable + " pages have no searchable text.",
      });
    progress({ writing: true });
    pdf.end();
    await complete;
    await check();
    try {
      await fs.link(temp, job.file);
    } catch (e) {
      if (!["ENOTSUP", "EPERM", "EXDEV"].includes(e.code)) throw e;
      await fs.copyFile(temp, job.file, fs.constants.COPYFILE_EXCL);
    }
  } finally {
    pdf.destroy();
    await complete;
    await fs.rm(temp, { force: true });
  }
}
module.exports = save;
