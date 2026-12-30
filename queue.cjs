const fs = require("node:fs"),
  path = require("node:path");
const clean = (s) => s.replace(/[\x00-\x1f\x7f-\x9f]/g, " ").trim();
function plan(tabs, folder, output) {
  const reserved = new Set();
  return tabs.map((t) => {
    let stem =
      t.title
        .replace(/[\\/:*?"<>|]/g, "-")
        .replace(/\.pdf$/i, "")
        .trim() || "Thesis";
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(stem))
      stem = "_" + stem;
    while (Buffer.byteLength(stem) > 180 || stem.length > 120)
      stem = Array.from(stem).slice(0, -1).join("");
    let file = output || path.join(folder, stem + ".pdf");
    if (!output)
      for (
        let n = 2;
        fs.existsSync(file) || reserved.has(file.normalize().toLowerCase());
        n++
      )
        file = path.join(folder, stem + " (" + n + ").pdf");
    reserved.add(file.normalize().toLowerCase());
    return { ...t, file };
  });
}
module.exports = { plan, clean };
