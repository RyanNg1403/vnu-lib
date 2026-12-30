const fs = require("node:fs"),
  path = require("node:path");
const clean = (s) => s.replace(/[\x00-\x1f\x7f-\x9f]/g, " ").trim();
function plan(tabs, folder, output) {
  const reserved = new Set();
  return tabs.map((t) => {
    let stem =
      t.title
        .replace(/[\\/:]/g, "-")
        .replace(/\.pdf$/i, "")
        .trim() || "Thesis";
    while (Buffer.byteLength(stem) > 190)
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
async function choose(tabs, { folder, output, title }, ask) {
  const single = !!(output || title);
  for (const t of tabs) t.title = clean(t.title);
  if (tabs.length === 1 && title) tabs[0].title = title;
  while (true) {
    const planned = plan(tabs, folder, output);
    console.log("\n  " + tabs.length + " ready   ·   " + folder + "\n");
    planned.forEach((t, i) =>
      console.log(
        "  " +
          (i + 1) +
          "  " +
          (t.title ? path.basename(t.file) : "Title needed") +
          "  ·  " +
          t.count +
          " pages" +
          (t.author ? "  ·  " + clean(t.author) : ""),
      ),
    );
    const prompt =
      single && tabs.length > 1
        ? "Choose one number"
        : tabs.length === 1
          ? "Enter to save"
          : "Enter to save all · 1,3 to select";
    const choice = clean(
      await ask(
        "\n" + prompt + " · e + number to rename · r to refresh · q to quit › ",
      ),
    ).toLowerCase();
    if (choice === "q") return [];
    if (choice === "r") return null;
    if (/^e(dit)?( +\d+)?$/.test(choice)) {
      const t = tabs[Number(choice.split(/ +/)[1] || 1) - 1];
      if (!t) {
        console.log("Choose a listed number.");
        continue;
      }
      const next = clean(
        await ask("New title (Enter keeps the current title) › "),
      );
      if (next) t.title = next;
      continue;
    }
    const ids =
      !choice || choice === "all"
        ? tabs.map((_, i) => i)
        : [...new Set(choice.split(/[,\s]+/).map((v) => Number(v) - 1))];
    if (
      (single && ids.length !== 1) ||
      ids.some((i) => !Number.isInteger(i) || !tabs[i])
    ) {
      console.log("Choose " + (single ? "one tab." : "numbers from the list."));
      continue;
    }
    const items = ids.map((i) => tabs[i]);
    if (title && tabs.length > 1) items[0].title = title;
    for (const t of items) {
      if (!t.title) await t.tab.bringToFront();
      while (!t.title)
        t.title = clean(
          await ask("Title for tab " + (tabs.indexOf(t) + 1) + " › "),
        );
    }
    return plan(items, folder, output);
  }
}
module.exports = { choose, plan, clean };
