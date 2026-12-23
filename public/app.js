const $ = (id) => document.getElementById(id);
let scan = 0,
  nodes = [],
  focus = 0,
  rev = 0;
function el(tag, text, cls) {
  const e = document.createElement(tag);
  e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
function note(s) {
  $("notice").textContent = s;
}
window.addEventListener("unhandledrejection", (e) => note(e.reason.message));
async function api(path, params = {}, method = "GET", body) {
  const res = await fetch(
    "/" + path + "?" + new URLSearchParams({ id: scan, ...params }),
    { headers: { "X-RepoMind": "1" }, method, body },
  );
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  return data;
}
function btn(label, fn, cls) {
  const b = el("button", label, cls);
  b.onclick = fn;
  return b;
}
function tab(id) {
  for (const b of document.querySelectorAll("nav button")) {
    const active = b.dataset.tab === id;
    b.classList.toggle("on", active);
    $(b.dataset.tab).hidden = !active;
  }
  if (id === "impact") impact();
  if (id === "diff") diff();
}
for (const b of document.querySelectorAll("nav button"))
  b.onclick = () => tab(b.dataset.tab);
function tree() {
  const term = $("filter").value.toLowerCase();
  const items = nodes.filter((n) =>
    (n.name + " " + n.path).toLowerCase().includes(term),
  );
  $("tree").replaceChildren(
    ...items.slice(0, 350).map((n) => {
      const b = btn(
        n.name,
        () => select(n.id),
        n.kind === "file" ? "file" : "sym",
      );
      b.title = n.path + ":" + n.start;
      b.prepend(el("span", n.kind === "file" ? "▾" : n.kind.slice(0, 2)));
      return b;
    }),
  );
  if (items.length > 350)
    $("tree").append(el("p", "Filter to see more results."));
}
$("filter").oninput = tree;
let readId = 0;
async function source(id, start = nodes[id].start, end = nodes[id].end) {
  const ticket = ++readId;
  const { text } = await api("source", { node: id });
  if (ticket !== readId) return;
  $("filename").textContent = nodes[id].path + " · " + start + "–" + end;
  const code = $("code");
  code.replaceChildren();
  const lines = text.split("\n");
  for (
    let i = Math.max(1, start - 80);
    i <= Math.min(lines.length, start + 400);
    i++
  ) {
    const row = el("div", "", i >= start && i <= end ? "hl" : "");
    row.append(el("span", i), document.createTextNode(lines[i - 1] || " "));
    code.append(row);
  }
  code.scrollTop = Math.max(
    0,
    (code.querySelector(".hl")?.offsetTop || 0) - 90,
  );
  code.scrollLeft = 0;
}
function select(id) {
  focus = id;
  source(id);
  tab("impact");
}
function pathRow(edges) {
  const row = el("div", "", "chain");
  const items = [edges[0].from, ...edges.map((e) => e.to)];
  items.forEach((id, i) => {
    const n = nodes[id],
      e = edges[i];
    const b = btn(n.name, () => select(id), id === focus ? "active" : "");
    b.title = n.path + ":" + n.start;
    row.append(b);
    if (e)
      row.append(
        btn(
          e.type + " L" + e.line + " →",
          () => source(id, e.line, e.line),
          "edge",
        ),
      );
  });
  return row;
}
let graphRev = 0;
async function impact() {
  const t = ++graphRev,
    n = nodes[focus];
  $("symbol").textContent = n.name + " · #" + focus;
  const paths = await api("impact", {
    node: focus,
    dir: $("direction").value,
    depth: $("depth").value,
  });
  if (t !== graphRev) return;
  const box = $("paths");
  box.replaceChildren(
    el(
      "p",
      paths.length +
        " reachable symbols · shortest paths · click a line to inspect",
    ),
  );
  if (paths.length) box.append(mapPaths(paths));
  for (const p of paths.slice(0, 150))
    box.append(
      pathRow($("direction").value === "in" ? p.via.reverse() : p.via),
    );
  if (!paths.length)
    box.append(
      el(
        "p",
        "No resolved paths here. Try the other direction or select a different symbol.",
      ),
    );
}
$("direction").onchange = $("depth").onchange = impact;
$("trace").onsubmit = async (e) => {
  e.preventDefault();
  const val = $("target").value.trim();
  const matches = nodes.filter((n) => n.name === val || String(n.id) === val);
  if (matches.length !== 1) return note("Choose a unique symbol ID.");
  note("");
  const t = ++graphRev;
  const { path } = await api("trace", { node: focus, target: matches[0].id });
  if (t === graphRev)
    $("paths").replaceChildren(
      path?.length
        ? pathRow(path)
        : el("p", path ? "Same symbol" : "No directed path within 12 hops."),
    );
};
let queryId = 0;
$("query").onsubmit = async (e) => {
  e.preventDefault();
  const ticket = ++queryId;
  $("answer").textContent = "Retrieving evidence…";
  $("hits").replaceChildren();
  try {
    const { answer, results, warning } = await api("ask", { q: $("q").value });
    if (ticket !== queryId) return;
    $("answer").textContent = answer + (warning ? "\n" + warning : "");
    results.forEach((c, i) => {
      const n = nodes[c.id],
        b = btn(
          "[" + (i + 1) + "] " + n.name,
          () => {
            focus = c.id;
            source(c.id, c.start, c.end);
          },
          "hit",
        );
      b.append(
        el("small", n.path + " · L" + c.start + "–" + c.end),
        el("p", c.reason),
      );
      $("hits").append(b);
    });
    if (results.length) {
      focus = results[0].id;
      source(focus, results[0].start, results[0].end);
    }
  } catch (err) {
    if (ticket === queryId) $("answer").textContent = err.message;
  }
};
async function diff() {
  const box = $("changes"),
    base = $("baseline").value;
  if (!base)
    return box.replaceChildren(
      el("p", "Index another version to compare changes."),
    );
  const t = rev,
    items = await api("compare", { base });
  if (t !== rev || base !== $("baseline").value) return;
  box.replaceChildren(
    el(
      "p",
      items.length + " changes · select a current symbol to inspect impact",
    ),
  );
  for (const c of items.slice(0, 500)) {
    const label = c.state + " · " + c.name + " — " + c.path;
    box.append(
      c.id == null ? el("p", label) : btn(label, () => select(c.id), "hit"),
    );
  }
}
$("baseline").onchange = diff;
async function refresh(preferred) {
  const { scans, chat } = await api("state");
  $("empty").hidden = !!scans.length;
  $("app").hidden = !scans.length;
  if (!scans.length) return;
  const option = (s) =>
    new Option(s.name + " · " + s.revision.slice(0, 8) + " #" + s.id, s.id);
  scan = Number(preferred || scans[0].id);
  $("scans").replaceChildren(...scans.map(option));
  $("scans").value = scan;
  const current = scans.find((x) => x.id === scan);
  $("baseline").replaceChildren(
    ...scans
      .filter((x) => x.id !== scan)
      .sort(
        (a, b) =>
          Number(b.name === current.name) - Number(a.name === current.name),
      )
      .map(option),
  );
  const t = ++rev;
  queryId++;
  graphRev++;
  readId++;
  const g = await api("overview");
  if (t !== rev) return;
  nodes = g.nodes;
  focus = nodes.find((n) => n.kind === "function")?.id ?? 0;
  $("stats").textContent =
    g.files +
    " files   /   " +
    (nodes.length - g.files) +
    " symbols   /   " +
    g.edges +
    " relationships";
  $("mode").textContent = g.model ? "Hybrid search" : "Local search";
  $("hint").textContent = chat
    ? "Local answers · " + chat
    : "Evidence mode · Select a match to read the source";
  $("metadata").textContent =
    current.created +
    "\nContent fingerprint " +
    current.revision +
    "\n" +
    g.unresolved +
    " of " +
    g.calls +
    " calls and constructors unresolved (including external code).\n" +
    (g.model || "BM25") +
    " · " +
    (chat || "No chat model");
  $("warnings").textContent = g.warnings.join("\n") || "No syntax diagnostics";
  for (const id of ["filter", "target", "q"]) $(id).value = "";
  $("names").replaceChildren(
    ...nodes
      .slice(0, 2500)
      .map((n) => new Option(n.name + " · " + n.path, String(n.id))),
  );
  $("answer").replaceChildren();
  $("hits").replaceChildren();
  tree();
  tab("ask");
  source(focus);
  if (current.name === "Seatworks")
    $("q").value = "Where is bookingFee calculated?";
}
$("scans").onchange = () => refresh($("scans").value);
$("github").onclick = () => {
  const repo = prompt("Public GitHub project (owner/repository)")
    ?.trim()
    .replace(/^https:\/\/github\.com\//, "")
    .replace(/\/$/, "")
    .replace(/\.git$/, "");
  if (repo) start(undefined, repo);
};
async function start(file, repo) {
  note("Starting index…");
  await api(
    repo ? "github" : file ? "upload" : "demo",
    repo ? { repo } : file ? { name: file.name } : {},
    "POST",
    file,
  );
  while (true) {
    const { job } = await api("state");
    if (job.error) return note(job.error);
    if (job.id) {
      note("");
      return refresh(job.id);
    }
    note(job.status);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}
$("sample").onclick = $("demo").onclick = () => start();
$("upload").onclick = () => $("zip").click();
$("zip").onchange = (e) => {
  const f = e.target.files[0];
  if (f) start(f);
  e.target.value = "";
};
$("delete").onclick = async () => {
  if (confirm("Delete this local snapshot and its source?")) {
    await api("delete", {}, "POST");
    await refresh();
  }
};
$("download").onclick = async () => {
  const a = el("a", "");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(await api("graph"))], {
      type: "application/json",
    }),
  );
  a.download = "graph-" + scan + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
refresh();

// Arrange the first breadth-first layers in a scrollable, clickable graph.
function mapPaths(paths) {
  const wrap = el("div", "", "map");
  const svg = (tag, attrs) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  };
  const coords = new Map(),
    count = [];
  for (const { id, via } of [{ id: focus, via: [] }, ...paths.slice(0, 30)]) {
    const d = via.length;
    count[d] = (count[d] || 0) + 1;
    coords.set(id, [d * 174 + 10, count[d] * 52 - 22]);
  }
  const height = Math.max(...count) * 52 + 10;
  const diagram = svg("svg", { width: count.length * 174, height });
  for (const [id, xy] of coords) {
    if (id === focus) xy[1] = height / 2;
  }
  for (const { via } of paths.slice(0, 30)) {
    const e = via.at(-1);
    const [x, y] = coords.get(e.from),
      [a, b] = coords.get(e.to);
    const sign = x < a ? 1 : -1;
    const start = x + (sign > 0 ? 134 : 0),
      end = a + (sign > 0 ? 0 : 134);
    diagram.append(
      svg("path", {
        d:
          "M" +
          start +
          " " +
          y +
          " C" +
          (start + sign * 24) +
          " " +
          y +
          " " +
          (end - sign * 24) +
          " " +
          b +
          " " +
          end +
          " " +
          b +
          " m" +
          -6 * sign +
          " -4 l" +
          6 * sign +
          " 4 l" +
          -6 * sign +
          " 4",
        stroke: "#8c95af",
        fill: "none",
      }),
    );
  }
  for (const [id, [x, y]] of coords) {
    const n = nodes[id],
      g = svg("g", { role: "button", tabindex: 0, "aria-label": n.name });
    const text = svg("text", {
      x: x + 8,
      y: y + 4,
      fill: id === focus ? "white" : "#353069",
      "font-size": 12,
    });
    text.textContent = n.name.length > 17 ? n.name.slice(0, 16) + "…" : n.name;
    const title = svg("title", {});
    title.textContent = n.path + " · " + n.name;
    g.append(
      svg("rect", {
        x,
        y: y - 16,
        width: 134,
        height: 32,
        rx: 6,
        fill: id === focus ? "#5042cc" : "#eeeefe",
      }),
      text,
      title,
    );
    g.onclick = () => select(id);
    g.onkeydown = (e) => {
      if (e.key === "Enter") select(id);
    };
    diagram.append(g);
  }
  wrap.append(diagram);
  return wrap;
}
