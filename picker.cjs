const { emitKeypressEvents } = require("node:readline");
const width = require("string-width").default;
const { clean } = require("./queue.cjs");
const esc = "\x1b[";
const paint = (style, s) =>
  process.env.NO_COLOR ? s : esc + style + "m" + s + esc + "0m";
const accent = (s) => paint("1;36", s),
  muted = (s) => paint("2", s);
function fit(value, n) {
  let text = String(value || "")
    .replace(/[\x00-\x1f\x7f-\x9f]/g, " ")
    .normalize("NFC");
  n = Math.max(0, n);
  if (width(text) > n) {
    let prefix = "";
    for (const ch of text) {
      if (width(prefix + ch) >= n) break;
      prefix += ch;
    }
    text = n ? prefix + "…" : "";
  }
  return text + " ".repeat(n - width(text));
}
function render(state, cols, rows) {
  const { result: r, cursor, selected, editing, query, loading, error } = state;
  const w = Math.max(1, cols - 2),
    room = Math.max(1, rows - 1);
  if (w < 36 || rows < 10) return fit("Enlarge terminal · q to quit", w);
  const active = r.rows[cursor];
  const filters = Object.entries(r.filters || {})
    .map(([k, v]) => k + " " + v)
    .join("  ·  ");
  const badge = selected.size + " selected";
  const head =
    "  VNU LIB   /   " + (loading ? "Searching…" : r.total + " results");
  const lines = [
    accent(fit(head, w - badge.length)) + paint("1;32", badge),
    fit(
      "  " +
        (editing
          ? "Search  " + query + "▏"
          : (r.query || "Browse") + (filters ? "   ·   " + filters : "")),
      w,
    ),
  ];
  const footer = [];
  if (rows >= 15 && active) {
    footer.push(
      muted("─".repeat(w)),
      paint("1", fit("  " + active.title, w)),
      muted(
        fit(
          "  " + [active.author, active.year].filter(Boolean).join("  ·  "),
          w,
        ),
      ),
    );
  }
  footer.push(muted("─".repeat(w)));
  const page = "Page " + r.number + "/" + Math.max(1, r.pages);
  footer.push(
    error
      ? paint("31", fit(error, w))
      : accent(
          fit(
            editing
              ? "  Enter search   Esc cancel"
              : "  ← →  " + page + "    / search    q quit",
            w,
          ),
        ),
  );
  if (!editing)
    footer.push(
      fit(
        w >= 60
          ? "  ↑ ↓ move    Space select    A select page    Enter save" +
              (selected.size ? " selected" : " current")
          : "  ↑↓ move   Space mark   Enter save",
        w,
      ),
    );
  const author = w >= 82 ? Math.min(30, Math.floor(w * 0.27)) : 0;
  const title = w - author - 12;
  const cells = (x) =>
    fit(x.title, title) +
    (author ? "  " + fit(x.author, author - 2) : "") +
    "  " +
    fit(x.year, 4);
  lines.push(
    muted("─".repeat(w)),
    muted("      " + cells({ title: "TITLE", author: "AUTHOR", year: "YEAR" })),
  );
  const limit = room - lines.length - footer.length;
  const offset = Math.max(
    0,
    Math.min(cursor - Math.floor(limit / 2), r.rows.length - limit),
  );
  for (let i = offset; i < offset + limit; i++) {
    const row = r.rows[i];
    if (!row) {
      lines.push(
        i === 0
          ? fit(
              loading
                ? "  Loading catalog…"
                : "  No matches. Press / to search.",
              w,
            )
          : "",
      );
      continue;
    }
    const mark = selected.has(row.id);
    const line =
      (cursor === i ? " › " : "   ") + (mark ? "✓  " : "·  ") + cells(row);
    lines.push(cursor === i ? paint("1;7", line) : mark ? accent(line) : line);
  }
  return lines.concat(footer).join("\r\n");
}
async function pick(find, query, page, signal) {
  const input = process.stdin,
    output = process.stderr;
  const state = {
    result: { query, rows: [], number: page, pages: 1, total: 0 },
    cursor: 0,
    selected: new Map(),
    query,
  };
  const draw = () =>
    output.write(
      esc +
        "H" +
        esc +
        "J" +
        render(state, output.columns || 80, output.rows || 24),
    );
  let closed = false,
    finish;
  const done = new Promise((resolve) => {
    finish = resolve;
  });
  const quit = () => finish([]);
  const load = async (q, n) => {
    state.loading = true;
    state.error = "";
    draw();
    try {
      const result = await find(q, n);
      state.result = result;
      state.cursor = 0;
    } catch (e) {
      state.error = clean(e.message);
    } finally {
      state.loading = false;
      if (!closed) draw();
    }
  };
  const key = (str, k = {}) => {
    if (k.ctrl && k.name === "c") return quit();
    if (state.editing) {
      if (k.name === "escape") state.editing = false;
      else if (k.name === "return") {
        state.editing = false;
        return void load(state.query.trim(), 1);
      } else if (k.name === "backspace")
        state.query = Array.from(state.query).slice(0, -1).join("");
      else if (k.ctrl && k.name === "u") state.query = "";
      else if (str && !k.ctrl && !k.meta && !/[\x00-\x1f]/.test(str))
        state.query += str;
      return draw();
    }
    if (k.name === "escape" || k.name === "q") return quit();
    if (state.loading) return;
    const { rows, number, pages } = state.result,
      marked = state.selected,
      current = rows[state.cursor];
    if (k.name === "up" || str === "k")
      state.cursor = Math.max(0, state.cursor - 1);
    if (k.name === "down" || str === "j")
      state.cursor = Math.min(Math.max(0, rows.length - 1), state.cursor + 1);
    if (k.name === "right" && number < pages)
      return void load(state.result.query, number + 1);
    if (k.name === "left" && number > 1)
      return void load(state.result.query, number - 1);
    if (str === "/") {
      state.editing = true;
      state.query = "";
      state.error = "";
    }
    if (k.name === "space" && current)
      marked.has(current.id)
        ? marked.delete(current.id)
        : marked.set(current.id, current);
    if (k.name === "a") {
      const clear = rows.every((row) => marked.has(row.id));
      for (const row of rows)
        clear ? marked.delete(row.id) : marked.set(row.id, row);
    }
    if (k.name === "return" && (marked.size || current))
      return finish(marked.size ? [...marked.values()] : [current]);
    draw();
  };
  emitKeypressEvents(input);
  output.write(esc + "?1049h" + esc + "?25l");
  try {
    input.setRawMode(true);
    input.resume();
    input.on("keypress", key);
    output.on("resize", draw);
    signal.addEventListener("abort", quit);
    void load(query, page);
    return await done;
  } finally {
    closed = true;
    input.off("keypress", key);
    output.off("resize", draw);
    signal.removeEventListener("abort", quit);
    input.setRawMode(false);
    input.pause();
    output.write(esc + "?25h" + esc + "?1049l");
  }
}
module.exports = { pick, render };
