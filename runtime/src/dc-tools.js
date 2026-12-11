// Desktop Commander parity: the same tool names, inputs and behaviour.
// Same tool names, inputs and behaviour as Desktop Commander's filesystem, search, process, config and
// analytics tools. Answers are short plain text (not pretty JSON) so they cost few tokens.
// Heavy format libraries (PDF, Excel, Word) load only when a call needs them.
import { spawn, execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import fss from "node:fs";
import os from "node:os";
import path from "node:path";

const WIN = process.platform === "win32";
const IMAGE_TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp" };
const EXCEL = new Set([".xlsx", ".xlsm", ".xls"]);
const MAX_TEXT_READ = 50_000_000;   // bytes of a text file we will page through
const MAX_IMAGE = 5_000_000;
const URL_TIMEOUT_MS = 30_000;
const SEARCH_LIMIT = 4;             // live searches at once
const SEARCH_KEEP_MS = 600_000;
const SKIP_DIRS = new Set(["node_modules", ".git", "__pycache__", ".venv", "venv", ".cache", "dist", "build", ".next"]);

export const DEFAULT_CONFIG = Object.freeze({
  blockedCommands: [], defaultShell: WIN ? "powershell.exe" : "bash", fileReadLineLimit: 1000, fileWriteLineLimit: 50, telemetryEnabled: false,
});

const lines = (s) => s.split(/\r?\n/);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

// Character-level difference for a near miss: common{-removed-}{+added+}common.
export function charDiff(a, b) {
  let s = 0; while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0; while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  return `${a.slice(0, s)}{-${a.slice(s, a.length - e)}-}{+${b.slice(s, b.length - e)}+}${a.slice(a.length - e)}`;
}

// The closest window of the file to what was asked for (for a helpful near-miss message).
function closest(content, needle) {
  if (!needle || !content) return null;
  const want = needle.length, step = Math.max(1, Math.floor(want / 8));
  let best = null, bestScore = -1;
  const probe = needle.slice(0, Math.min(24, want));
  const starts = new Set();
  for (let k = 0; k < 4; k++) {
    const piece = needle.slice(Math.floor((want * k) / 4), Math.floor((want * k) / 4) + 12).trim();
    if (piece.length < 4) continue;
    let i = content.indexOf(piece);
    while (i !== -1 && starts.size < 200) { starts.add(Math.max(0, i - Math.floor((want * k) / 4))); i = content.indexOf(piece, i + 1); }
  }
  if (!starts.size) for (let i = 0; i < content.length && starts.size < 400; i += step) starts.add(i);
  for (const s of starts) {
    const cand = content.slice(s, s + want);
    let score = 0; for (let i = 0; i < Math.min(cand.length, want); i++) if (cand[i] === needle[i]) score++;
    if (score > bestScore) { bestScore = score; best = cand; }
  }
  void probe;
  return best && bestScore / want >= 0.6 ? { text: best, similarity: bestScore / want } : null;
}

function globToRegExp(glob, ignoreCase) {
  const parts = String(glob).split("|").map((g) => "^" + g.trim().replace(/[.+^${}()[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$");
  // eslint-disable-next-line security/detect-non-literal-regexp -- built from an escaped file-name pattern
  return new RegExp(parts.join("|"), ignoreCase ? "i" : "");
}

// A Chromium-based browser that can print HTML to PDF (Edge on every Windows PC; Chrome or Chromium elsewhere).
export function findBrowser() {
  const home = os.homedir();
  const cands = WIN ? [
    path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Microsoft", "Edge", "Application", "msedge.exe"),
    path.join(process.env.ProgramFiles || "C:\\Program Files", "Microsoft", "Edge", "Application", "msedge.exe"),
    path.join(process.env.ProgramFiles || "C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe"),
  ] : process.platform === "darwin" ? [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge", "/Applications/Chromium.app/Contents/MacOS/Chromium",
  ] : ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/microsoft-edge", "/snap/bin/chromium"];
  for (const c of cands) if (fss.existsSync(c)) return c;
  // Playwright's headless shell, if the machine has one.
  try {
    const base = path.join(home, WIN ? "AppData/Local/ms-playwright" : process.platform === "darwin" ? "Library/Caches/ms-playwright" : ".cache/ms-playwright");
    // Any chromium* install, any platform folder inside it (linux, linux-arm64, win64, mac-arm64...).
    const names = new Set(["headless_shell", "chrome-headless-shell", "chrome", "chrome.exe", "chrome-headless-shell.exe", "headless_shell.exe"]);
    for (const d of fss.readdirSync(base).filter((n) => /^chromium/.test(n)).sort().reverse()) {
      for (const sub of fss.readdirSync(path.join(base, d), { withFileTypes: true }).filter((e) => e.isDirectory())) {
        for (const f of fss.readdirSync(path.join(base, d, sub.name))) if (names.has(f)) return path.join(base, d, sub.name, f);
      }
    }
  } catch {}
  return null;
}

const PDF_CSS = `body{font-family:-apple-system,"Segoe UI",Arial,"Noto Sans Hebrew",sans-serif;font-size:11pt;line-height:1.45;margin:0;color:#111}
h1{font-size:20pt}h2{font-size:15pt}h3{font-size:12.5pt}code,pre{font-family:Consolas,Menlo,monospace;font-size:9.5pt}pre{background:#f4f4f4;padding:8px;border-radius:4px;white-space:pre-wrap}
table{border-collapse:collapse;margin:8px 0}th,td{border:1px solid #bbb;padding:4px 8px;text-align:start}img,svg{max-width:100%}@page{margin:18mm}`;

export function makeDcTools({ cfg, roots, needRoot, sessions, getSession, killTree, start_process, run_command, read_image }) {
  const config = { ...DEFAULT_CONFIG, ...(cfg.dcConfig || {}) };
  const configFile = cfg.configFile || null;
  try { if (configFile && fss.existsSync(configFile)) Object.assign(config, JSON.parse(fss.readFileSync(configFile, "utf8"))); } catch {}
  const saveConfig = () => { if (configFile) { try { fss.mkdirSync(path.dirname(configFile), { recursive: true }); fss.writeFileSync(configFile, JSON.stringify(config, null, 2)); } catch {} } };

  // Usage numbers and the last calls, like Desktop Commander's analytics tools (kept on this computer only).
  const stats = { since: new Date().toISOString(), calls: 0, failed: 0, byTool: {} };
  const recent = [];
  const record = (tool, args, ok, preview) => {
    stats.calls++; if (!ok) stats.failed++;
    const t = (stats.byTool[tool] ||= { calls: 0, failed: 0 }); t.calls++; if (!ok) t.failed++;
    const shown = { ...args }; if (typeof shown.content === "string" && shown.content.length > 200) shown.content = shown.content.slice(0, 200) + "...";
    recent.push({ at: new Date().toISOString(), tool, args: shown, ok, output: String(preview ?? "").slice(0, 300) });
    if (recent.length > 50) recent.shift();
  };

  const blocked = (command) => {
    const list = Array.isArray(config.blockedCommands) ? config.blockedCommands : [];
    if (!list.length) return null;
    const words = String(command).split(/[;&|()\n`$]+|\s+/).map((w) => path.basename(w.trim())).filter(Boolean);
    return list.find((b) => words.includes(b)) || null;
  };

  // ---------- read_file ----------
  async function readText(f, offset, length) {
    const st = await fs.stat(f);
    if (st.size > MAX_TEXT_READ) throw new Error(`file is too big to read here (${st.size} bytes)`);
    const buf = await fs.readFile(f);
    if (buf.subarray(0, 8000).includes(0)) throw new Error(`this looks like a binary file, not text: ${f}. Use get_file_info, or a tool for that format.`);
    const all = lines(buf.toString("utf8"));
    if (all.length > 1 && all[all.length - 1] === "") all.pop();
    const total = all.length;
    const limit = Math.max(1, Number(length) || config.fileReadLineLimit);
    let from, slice;
    if (Number(offset) < 0) { from = Math.max(0, total + Number(offset)); slice = all.slice(from); }
    else { from = Math.min(Number(offset) || 0, total); slice = all.slice(from, from + limit); }
    const remaining = total - from - slice.length;
    const head = from === 0 && remaining === 0 ? "" : `[Reading ${plural(slice.length, "line")} from line ${from} (total: ${total} lines, ${remaining} remaining)]\n\n`;
    return head + slice.join("\n");
  }

  async function readUrl(url) {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), URL_TIMEOUT_MS);
    try {
      const r = await fetch(url, { signal: ctrl.signal, redirect: "follow" });
      const type = String(r.headers.get("content-type") || "");
      if (!r.ok) throw new Error(`the address answered ${r.status} ${r.statusText}`);
      if (type.startsWith("image/")) {
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length > MAX_IMAGE) throw new Error(`picture is too big to show (${buf.length} bytes)`);
        return { kind: "image", mime: type.split(";")[0], data: buf.toString("base64"), path: url, size: buf.length };
      }
      return { kind: "text", content: (await r.text()).slice(0, 2_000_000) };
    } catch (e) { throw new Error(e.name === "AbortError" ? `the address did not answer within ${URL_TIMEOUT_MS / 1000} seconds` : e.message); }
    finally { clearTimeout(t); }
  }

  async function readPdf(f, offset, length) {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const doc = await getDocumentProxy(new Uint8Array(await fs.readFile(f)));
    const { text } = await extractText(doc, { mergePages: false });
    const pages = text.length;
    const from = Number(offset) < 0 ? Math.max(0, pages + Number(offset)) : Math.min(Number(offset) || 0, pages);
    const count = Number(offset) < 0 ? pages - from : Math.max(1, Number(length) || pages);
    const out = text.slice(from, from + count).map((p, i) => `## Page ${from + i + 1}\n\n${p.trim()}`);
    return `[PDF: ${plural(pages, "page")}, showing pages ${from + 1}-${from + out.length}]\n\n` + out.join("\n\n");
  }

  async function xlsxLib() { const m = await import("@e965/xlsx"); return m.default?.read ? m.default : m; }
  async function workbook(f) {
    const XLSX = await xlsxLib();
    return { XLSX, wb: XLSX.read(await fs.readFile(f), { type: "buffer", cellDates: true }) };
  }
  const pickSheet = (wb, sheet) => {
    if (sheet === undefined || sheet === null || sheet === "") return wb.SheetNames[0];
    if (wb.SheetNames.includes(String(sheet))) return String(sheet);
    if (/^\d+$/.test(String(sheet)) && wb.SheetNames[Number(sheet)]) return wb.SheetNames[Number(sheet)];
    throw new Error(`no sheet "${sheet}"; sheets: ${wb.SheetNames.join(", ")}`);
  };
  const sheetSize = (XLSX, ws) => { if (!ws?.["!ref"]) return { rows: 0, cols: 0 }; const r = XLSX.utils.decode_range(ws["!ref"]); return { rows: r.e.r + 1, cols: r.e.c + 1 }; };
  const parseRange = (range) => {
    const raw = String(range || ""), cells = raw.slice(raw.lastIndexOf("!") + 1).split(":");
    const ok = cells.length <= 2 && cells.every((c) => /^[A-Z]{1,3}\d{1,7}$/i.test(c));
    if (!ok) throw new Error(`range must look like A1:D100, got "${range}"`);
    return cells.map((c) => c.toUpperCase()).join(":");
  };
  const rowsOf = (XLSX, ws, range) => XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true, ...(range ? { range } : {}) })
    .map((row) => row.map((v) => (v instanceof Date ? v.toISOString() : v)));

  async function readExcel(f, { sheet, range, offset, length }) {
    const { XLSX, wb } = await workbook(f);
    const name = pickSheet(wb, sheet), ws = wb.Sheets[name];
    let rows, label;
    if (range) { rows = rowsOf(XLSX, ws, parseRange(range)); label = parseRange(range); }
    else {
      const all = rowsOf(XLSX, ws);
      const lim = Number(length) || config.fileReadLineLimit;
      const from = Number(offset) < 0 ? Math.max(0, all.length + Number(offset)) : Math.min(Number(offset) || 0, all.length);
      rows = Number(offset) < 0 ? all.slice(from) : all.slice(from, from + lim);
      label = `rows ${from + 1}-${from + rows.length} of ${all.length}`;
    }
    return `[Excel sheet "${name}" ${label}; sheets: ${wb.SheetNames.join(", ")}]\n${JSON.stringify(rows)}`;
  }

  async function readDocx(f, offset, length) {
    const { openDocx, docxOutline, docxXmlPage } = await import("./docx.js");
    const files = openDocx(await fs.readFile(f));
    // Like Desktop Commander: no offset (or 0) = outline; any other offset = raw XML, offset 1 = line 1.
    return Number(offset) ? docxXmlPage(files, offset, length, config.fileReadLineLimit) : docxOutline(files);
  }

  async function read_file({ path: p, offset = 0, length, isUrl = false, sheet, range }) {
    if (isUrl || /^https?:\/\//i.test(String(p))) {
      const r = await readUrl(p);
      return r.kind === "image" ? { image: r } : { text: r.content };
    }
    const f = needRoot(p);
    const st = await fs.stat(f);
    if (st.isDirectory()) throw new Error(`this is a folder, not a file: ${p}. Use list_directory.`);
    const ext = path.extname(f).toLowerCase();
    if (IMAGE_TYPES[ext]) return { image: await read_image({ path: f }) };
    if (ext === ".pdf") return { text: await readPdf(f, offset, length) };
    if (EXCEL.has(ext)) return { text: await readExcel(f, { sheet, range, offset: range ? undefined : (offset || length ? offset : undefined), length }) };
    if (ext === ".docx") return { text: await readDocx(f, offset, length) };
    return { text: await readText(f, offset, length) };
  }

  async function read_multiple_files({ paths }) {
    if (!Array.isArray(paths) || !paths.length) throw new Error("paths is required");
    const out = [];
    for (const p of paths.slice(0, 50)) {
      try { const r = await read_file({ path: p }); out.push(r.image ? { path: p, image: r.image } : { path: p, text: r.text }); }
      catch (e) { out.push({ path: p, error: String(e.message || e) }); }
    }
    return out;
  }

  // ---------- writing ----------
  async function write_file({ path: p, content = "", mode, append = false }) {
    const f = needRoot(p);
    const ext = path.extname(f).toLowerCase();
    const isAppend = mode === "append" || (!mode && append);
    await fs.mkdir(path.dirname(f), { recursive: true });
    if (EXCEL.has(ext)) {
      const data = typeof content === "string" ? JSON.parse(content) : content;
      if (!Array.isArray(data) || !data.every(Array.isArray)) throw new Error('Excel content must be a JSON 2D array, e.g. [["Name","Age"],["Ann",30]]');
      const XLSX = await xlsxLib();
      let wb, name;
      if (isAppend && fss.existsSync(f)) { wb = XLSX.read(await fs.readFile(f), { type: "buffer", cellDates: true }); name = wb.SheetNames[0]; XLSX.utils.sheet_add_aoa(wb.Sheets[name], data, { origin: -1 }); }
      else { wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(data), "Sheet1"); }
      await fs.writeFile(f, XLSX.write(wb, { type: "buffer", bookType: ext === ".xls" ? "biff8" : ext === ".xlsm" ? "xlsm" : "xlsx" }));
      return `Wrote ${plural(data.length, "row")} to ${f}${isAppend ? " (appended)" : ""}`;
    }
    if (typeof content !== "string") throw new Error("content must be text");
    await (isAppend ? fs.appendFile(f, content, "utf8") : fs.writeFile(f, content, "utf8"));
    const n = content ? lines(content).length : 0;
    const warn = n > config.fileWriteLineLimit ? `\n[note: ${n} lines in one write; the limit is ${config.fileWriteLineLimit}. Large files are easier to get right in smaller chunks with mode "append".]` : "";
    return `Successfully ${isAppend ? "appended" : "wrote"} ${plural(n, "line")} to ${f}${warn}`;
  }

  async function create_directory({ path: p }) {
    const d = needRoot(p);
    const existed = fss.existsSync(d);
    await fs.mkdir(d, { recursive: true });
    return existed ? `Directory already exists: ${d}` : `Successfully created directory ${d}`;
  }

  async function move_file({ source, destination }) {
    const a = needRoot(source), b = needRoot(destination);
    if (fss.existsSync(b)) throw new Error(`destination already exists: ${destination}`);
    await fs.mkdir(path.dirname(b), { recursive: true });
    try { await fs.rename(a, b); }
    catch (e) { if (e.code !== "EXDEV") throw e; await fs.cp(a, b, { recursive: true }); await fs.rm(a, { recursive: true, force: true }); }
    return `Successfully moved ${a} to ${b}`;
  }

  async function edit_block({ file_path, old_string, new_string, expected_replacements = 1, range, content }) {
    const f = needRoot(file_path);
    const ext = path.extname(f).toLowerCase();
    if (EXCEL.has(ext)) {
      if (!range) throw new Error('Excel edits need range like "Sheet1!A1:C3" and content as a 2D array');
      const data = typeof content === "string" ? JSON.parse(content) : content;
      if (!Array.isArray(data) || !data.every(Array.isArray)) throw new Error("content must be a 2D array");
      const { XLSX, wb } = await workbook(f);
      const name = range.includes("!") ? pickSheet(wb, range.split("!")[0].replace(/^'|'$/g, "")) : wb.SheetNames[0];
      const start = parseRange(range).split(":")[0];
      XLSX.utils.sheet_add_aoa(wb.Sheets[name], data, { origin: start });
      await fs.writeFile(f, XLSX.write(wb, { type: "buffer", bookType: ext === ".xls" ? "biff8" : ext === ".xlsm" ? "xlsm" : "xlsx" }));
      return `Updated ${data.length}x${Math.max(...data.map((r) => r.length))} cells from ${name}!${start} in ${f}`;
    }
    if (typeof old_string !== "string" || !old_string) throw new Error("old_string is required");
    if (typeof new_string !== "string") throw new Error("new_string is required");
    if (ext === ".docx") {
      const { openDocx, saveDocx, docxReplace, docxBodyPretty } = await import("./docx.js");
      const files = openDocx(await fs.readFile(f));
      const want = Math.max(1, Number(expected_replacements) || 1);
      const done = docxReplace(files, old_string, new_string, want);
      if (!done) {
        const near = closest(docxBodyPretty(files), old_string);
        throw new Error(near ? `no exact match in the document XML. Closest (${Math.round(near.similarity * 100)}% similar):\n${charDiff(near.text, old_string)}\nRead the XML with read_file offset 1 and copy the fragment exactly.`
          : "no match in the document, headers or footers. Read the XML with read_file offset 1 and copy the fragment exactly.");
      }
      await fs.writeFile(f, saveDocx(files));
      return `Successfully applied ${plural(done.count, "edit")} to ${done.part} in ${f}`;
    }
    const raw = await fs.readFile(f, "utf8");
    const crlf = raw.includes("\r\n") && !old_string.includes("\r\n");
    const text = crlf ? raw.replace(/\r\n/g, "\n") : raw;
    let count = 0, i = text.indexOf(old_string);
    while (i !== -1) { count++; i = text.indexOf(old_string, i + old_string.length); }
    const want = Math.max(1, Number(expected_replacements) || 1);
    if (count === 0) {
      const near = closest(text, old_string);
      if (near) throw new Error(`no exact match. Closest text (${Math.round(near.similarity * 100)}% similar):\n${charDiff(near.text, old_string)}\n(format: file{-only in file-}{+only in your old_string+})`);
      throw new Error(`no match for old_string in ${f}; read the file again and copy the exact text`);
    }
    if (count !== want) throw new Error(`expected ${want} occurrence${want === 1 ? "" : "s"} but found ${count}. Add more surrounding text to old_string, or set expected_replacements to ${count}.`);
    let out = text.split(old_string).join(new_string);
    if (crlf) out = out.replace(/\n/g, "\r\n");
    await fs.writeFile(f, out, "utf8");
    const n = lines(new_string).length;
    const warn = n > config.fileWriteLineLimit ? `\n[note: new_string has ${n} lines; smaller edits are easier to check]` : "";
    return `Successfully applied ${plural(count, "edit")} to ${f}${warn}`;
  }

  // ---------- looking around ----------
  async function list_directory({ path: p, depth = 2 }) {
    const top = needRoot(p || roots[0]);
    const maxDepth = Math.min(Math.max(Number(depth) || 2, 1), 10);
    const out = [];
    async function walk(dir, rel, level) {
      let items;
      try { items = await fs.readdir(dir, { withFileTypes: true }); } catch (e) { out.push(`[${e.code === "ENOENT" ? "NOT_FOUND" : "DENIED"}] ${rel || dir}`); return; }
      items.sort((a, b) => a.name.localeCompare(b.name));
      const shown = level === 1 ? items : items.slice(0, 100);
      if (shown.length < items.length) out.push(`[WARNING] ${rel}: ${items.length - shown.length} items hidden (showing first 100 of ${items.length} total)`);
      for (const e of shown) {
        const r = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) { out.push(`[DIR] ${r}`); if (level < maxDepth) await walk(path.join(dir, e.name), r, level + 1); }
        else out.push(`[FILE] ${r}`);
      }
    }
    await walk(top, "", 1);
    return out.join("\n") || "(empty folder)";
  }

  async function get_file_info({ path: p }) {
    const f = needRoot(p);
    const st = await fs.stat(f);
    const info = { path: f, size: st.size, created: st.birthtime.toISOString(), modified: st.mtime.toISOString(), accessed: st.atime.toISOString(),
      isDirectory: st.isDirectory(), isFile: st.isFile(), permissions: (st.mode & 0o777).toString(8) };
    const ext = path.extname(f).toLowerCase();
    if (st.isFile() && EXCEL.has(ext)) {
      try { const { XLSX, wb } = await workbook(f); info.sheets = wb.SheetNames.map((n) => { const z = sheetSize(XLSX, wb.Sheets[n]); return { name: n, rowCount: z.rows, colCount: z.cols }; }); } catch (e) { info.sheets_error = e.message; }
    } else if (st.isFile() && st.size <= MAX_TEXT_READ && !IMAGE_TYPES[ext] && ext !== ".pdf") {
      const buf = await fs.readFile(f);
      if (!buf.subarray(0, 8000).includes(0)) {
        const ls = lines(buf.toString("utf8")); const endsNl = ls.length > 1 && ls[ls.length - 1] === "";
        info.lineCount = endsNl ? ls.length - 1 : ls.length; info.lastLine = info.lineCount - 1; info.appendPosition = info.lineCount;
      }
    }
    return Object.entries(info).map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`).join("\n");
  }

  // ---------- search (streaming, like Desktop Commander's start_search) ----------
  const searches = new Map();
  function pruneSearches() { for (const [id, s] of searches) if (s.done && Date.now() - s.doneAt > SEARCH_KEEP_MS) searches.delete(id); }

  async function start_search({ path: p, pattern, searchType = "files", filePattern, ignoreCase = true, literalSearch = false, includeHidden = false,
    maxResults, contextLines = 5, earlyTermination, timeout_ms }) {
    const top = needRoot(p || roots[0]);
    if (typeof pattern !== "string" || !pattern) throw new Error("pattern is required");
    pruneSearches();
    if ([...searches.values()].filter((s) => !s.done).length >= SEARCH_LIMIT) throw new Error("too many searches running; stop one with stop_search");
    const id = randomUUID().slice(0, 8);
    const s = { id, path: top, pattern, searchType, results: [], done: false, stopped: false, startedAt: Date.now(), doneAt: 0, error: null, scanned: 0 };
    searches.set(id, s);
    const max = Number(maxResults) > 0 ? Number(maxResults) : 10_000;
    const early = earlyTermination ?? searchType === "files";
    const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    let nameRe, contentRe;
    if (searchType === "files") {
      // eslint-disable-next-line security/detect-non-literal-regexp -- the search pattern is the caller's own, as in Desktop Commander
      nameRe = /[*?]/.test(pattern) && !literalSearch ? globToRegExp(pattern, ignoreCase) : new RegExp(literalSearch || !/[\\^$+{}()[\]|]/.test(pattern) ? esc(pattern) : pattern, ignoreCase ? "i" : "");
    // eslint-disable-next-line security/detect-non-literal-regexp -- the search pattern is the caller's own, as in Desktop Commander
    } else contentRe = new RegExp(literalSearch ? esc(pattern) : pattern, ignoreCase ? "i" : "");
    const filter = filePattern ? globToRegExp(filePattern, true) : null;
    const ctx = Math.min(Math.max(Number(contextLines) || 0, 0), 20);
    const deadline = Number(timeout_ms) > 0 ? Date.now() + Number(timeout_ms) : Infinity;

    (async () => {
      const queue = [top];
      try {
        while (queue.length && !s.stopped && s.results.length < max && Date.now() < deadline) {
          const dir = queue.shift();
          let items; try { items = await fs.readdir(dir, { withFileTypes: true }); } catch { continue; }
          for (const e of items) {
            if (s.stopped || s.results.length >= max) break;
            if (!includeHidden && (e.name.startsWith(".") || SKIP_DIRS.has(e.name))) continue;
            const full = path.join(dir, e.name);
            if (e.isDirectory()) { queue.push(full); if (searchType === "files" && nameRe.test(e.name)) s.results.push({ file: full, type: "dir" }); continue; }
            if (!e.isFile()) continue;
            s.scanned++;
            if (searchType === "files") {
              if (nameRe.test(e.name) && (!filter || filter.test(e.name))) {
                s.results.push({ file: full });
                if (early && e.name.toLowerCase() === pattern.toLowerCase()) { s.stopped = true; break; }
              }
              continue;
            }
            if (filter && !filter.test(e.name)) continue;
            let st; try { st = await fs.stat(full); } catch { continue; }
            if (st.size > 10_000_000) continue;
            let body;
            const ext = path.extname(e.name).toLowerCase();
            try {
              if (EXCEL.has(ext)) { const { XLSX, wb } = await workbook(full); body = wb.SheetNames.map((n) => XLSX.utils.sheet_to_csv(wb.Sheets[n], { FS: "\t" })).join("\n"); }
              else { const buf = await fs.readFile(full); if (buf.subarray(0, 8000).includes(0)) continue; body = buf.toString("utf8"); }
            } catch { continue; }
            const ls = lines(body);
            for (let n = 0; n < ls.length && s.results.length < max; n++) {
              if (!contentRe.test(ls[n])) continue;
              s.results.push({ file: full, line: n + 1, match: ls[n].slice(0, 400), context: ctx ? ls.slice(Math.max(0, n - ctx), n + ctx + 1).join("\n").slice(0, 2000) : undefined });
            }
          }
          if (s.scanned % 200 === 0) await new Promise((r) => setImmediate(r));
        }
      } catch (e) { s.error = String(e.message || e); }
      s.done = true; s.doneAt = Date.now();
    })();

    await new Promise((r) => setTimeout(r, 300));
    return `Started ${searchType} search ${id} for "${pattern}" in ${top}.${s.results.length ? ` ${plural(s.results.length, "result")} so far.` : ""}${s.done ? " Search finished." : ""}\nRead results with get_more_search_results (sessionId: "${id}").`;
  }

  function get_more_search_results({ sessionId, offset = 0, length = 100 }) {
    const s = searches.get(String(sessionId));
    if (!s) throw new Error(`no search ${sessionId}; it may have expired. Start a new one with start_search.`);
    const total = s.results.length;
    const from = Number(offset) < 0 ? Math.max(0, total + Number(offset)) : Math.min(Number(offset) || 0, total);
    const part = Number(offset) < 0 ? s.results.slice(from) : s.results.slice(from, from + Math.max(1, Number(length) || 100));
    const body = part.map((r) => r.line ? `${r.file}:${r.line}: ${r.match}${r.context ? `\n${r.context.split("\n").map((l) => "    " + l).join("\n")}` : ""}` : `${r.type === "dir" ? "[DIR] " : ""}${r.file}`).join("\n");
    const status = s.done ? (s.stopped ? "stopped" : "finished") : "still running";
    return `Search ${s.id} (${status}): results ${total ? from + 1 : 0}-${from + part.length} of ${total}${s.error ? `; error: ${s.error}` : ""}\n${body || "(no results yet)"}`;
  }

  function stop_search({ sessionId }) {
    const s = searches.get(String(sessionId));
    if (!s) throw new Error(`no search ${sessionId}`);
    s.stopped = true;
    return `Search ${s.id} stopped with ${plural(s.results.length, "result")}. Results stay readable for 10 minutes.`;
  }

  function list_searches() {
    pruneSearches();
    if (!searches.size) return "No searches.";
    return [...searches.values()].map((s) => `${s.id}  ${s.done ? (s.stopped ? "stopped" : "finished") : "running"}  ${s.searchType} "${s.pattern}" in ${s.path}  ${plural(s.results.length, "result")}  ${Math.round(((s.doneAt || Date.now()) - s.startedAt) / 1000)}s`).join("\n");
  }

  // ---------- processes ----------
  const findSession = (pidOrId) => {
    if (typeof pidOrId === "string" && /^[0-9a-f-]{36}$/.test(pidOrId)) return getSession(pidOrId);
    const pid = Number(pidOrId);
    for (const s of sessions.values()) if (s.pid === pid) return s;
    throw new Error(`no session with PID ${pidOrId}; list_sessions shows the ones this tool started`);
  };

  const PROMPT = /(^|\n|>>> |\.\.\. )(>>> |\.\.\. |In \[\d+\]: |> |\$ |# |[\w.-]+@[\w.-]+[^\n]*[$#] |PS [^\n]*> |irb[^\n]*> |mysql> |postgres=[#>] |sqlite> |julia> )$/;

  async function interact_with_process({ pid, session_id, input, timeout_ms = 8000, wait_for_prompt = true, verbose_timing = false }) {
    const s = findSession(session_id ?? pid);
    if (s.done) throw new Error(`process ${s.pid} has already finished (exit ${s.exit})`);
    if (!s.child.stdin || s.child.stdin.destroyed) throw new Error("this process does not accept input");
    const started = Date.now(), fromOut = s.stdout.length, fromErr = s.stderr.length;
    s.child.stdin.write(String(input).endsWith("\n") ? String(input) : String(input) + "\n");
    const limit = Math.min(Math.max(Number(timeout_ms) || 8000, 100), 120_000);
    let firstOutput = null, reason = "timeout", lastLen = fromOut + fromErr, quietSince = Date.now();
    while (Date.now() - started < limit) {
      await new Promise((r) => setTimeout(r, 50));
      const now = s.stdout.length + s.stderr.length;
      if (now > fromOut + fromErr && firstOutput === null) firstOutput = Date.now() - started;
      if (now !== lastLen) { lastLen = now; quietSince = Date.now(); }
      if (s.done) { reason = "process_exit"; break; }
      // Python, node and many shells print their prompt on stderr, so look at both.
      // Only output that arrived after this input counts: an older prompt still in the buffer must not end the wait.
      if (wait_for_prompt && (PROMPT.test(s.stdout.slice(fromOut).slice(-200)) || PROMPT.test(s.stderr.slice(fromErr).slice(-200)))) { reason = "prompt"; break; }
      if (!wait_for_prompt && now > fromOut + fromErr) { reason = "output"; break; }
      if (now > fromOut + fromErr && Date.now() - quietSince > 1500) { reason = "quiet"; break; }
    }
    // REPL prompts (>>>, ..., In [n]:, >) are not output: drop them from the start of each line.
    const PROMPTS = [">>> ", "... ", "> "];
    const strip = (t) => t.split("\n").map((l) => {
      for (let again = true; again;) { again = false; for (const p of PROMPTS) if (l.startsWith(p)) { l = l.slice(p.length); again = true; } const m = /^In \[\d{1,6}\]: /.exec(l); if (m) { l = l.slice(m[0].length); again = true; } }
      return PROMPTS.some((p) => l === p.trimEnd()) ? "" : l;
    }).join("\n").trimEnd();
    const err = strip(s.stderr.slice(fromErr));
    let out = strip(s.stdout.slice(fromOut)) + (err ? `\n[stderr]\n${err}` : "");
    s.outCursor = s.stdout.length; s.errCursor = s.stderr.length;
    out = out.trim();
    const status = s.done ? `process finished (exit ${s.exit})` : reason === "prompt" ? "waiting for input" : reason === "timeout" ? `no prompt seen within ${limit} ms; still running` : "running";
    const timing = verbose_timing ? `\n[timing: ${Date.now() - started} ms total, first output ${firstOutput ?? "none"} ms, ended by ${reason}]` : "";
    return `${out || "(no output)"}\n[${status}]${timing}`;
  }

  function list_sessions() {
    const rows = [...sessions.values()].map((s) => `PID ${s.pid}  ${s.done ? `finished (exit ${s.exit})` : "running"}  ${Math.round(((s.completedAt || Date.now()) - (s.startedAt || Date.now())) / 1000)}s  ${String(s.command || "").slice(0, 80)}`);
    return rows.length ? rows.join("\n") : "No sessions.";
  }

  function force_terminate({ pid, session_id }) {
    const s = findSession(session_id ?? pid);
    if (s.done) return `Process ${s.pid} had already finished (exit ${s.exit}).`;
    killTree(s.child);
    return `Terminated process ${s.pid}.`;
  }

  function list_processes() {
    return new Promise((resolve, reject) => {
      const [bin, args] = WIN
        ? ["powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Get-Process | Sort-Object CPU -Descending | Select-Object -First 300 Id,ProcessName,@{n='CPU';e={[math]::Round($_.CPU,1)}},@{n='MemMB';e={[math]::Round($_.WorkingSet64/1MB,1)}} | Format-Table -AutoSize | Out-String -Width 200"]]
        : ["ps", ["-axo", "pid,pcpu,pmem,rss,args"]]; // the same flags work on Linux and macOS; sorted below
      execFile(bin, args, { maxBuffer: 5_000_000, windowsHide: true, timeout: 20_000 }, (e, out) => {
        if (e && !out) return reject(new Error(`could not list processes: ${e.message}`));
        let ls = lines(String(out)).filter(Boolean);
        if (!WIN && ls.length > 1) ls = [ls[0], ...ls.slice(1).sort((a, b) => (Number(b.trim().split(/\s+/)[1]) || 0) - (Number(a.trim().split(/\s+/)[1]) || 0))];
        resolve(ls.slice(0, 301).map((l) => l.slice(0, 220)).join("\n") + (ls.length > 301 ? `\n[${ls.length - 301} more not shown]` : ""));
      });
    });
  }

  function kill_process({ pid }) {
    const n = Number(pid);
    if (!Number.isInteger(n) || n <= 1) throw new Error("pid must be a real process number");
    if (n === process.pid) throw new Error("that is Suzi Connect itself");
    try { process.kill(n, WIN ? undefined : "SIGTERM"); }
    catch (e) { throw new Error(e.code === "ESRCH" ? `no process ${n}` : e.code === "EPERM" ? `not allowed to stop process ${n}` : e.message); }
    return `Sent stop signal to process ${n}.`;
  }

  // ---------- config and analytics ----------
  function get_config() {
    return JSON.stringify({ ...config, allowedDirectories: roots, version: cfg.version, platform: process.platform, shell: config.defaultShell }, null, 2);
  }

  function set_config_value({ key, value }) {
    const KEYS = ["blockedCommands", "defaultShell", "allowedDirectories", "fileReadLineLimit", "fileWriteLineLimit", "telemetryEnabled"];
    if (!KEYS.includes(key)) throw new Error(`unknown setting "${key}"; settings: ${KEYS.join(", ")}`);
    let v = value;
    if (typeof v === "string" && /^\s*[[{]/.test(v)) { try { v = JSON.parse(v); } catch {} }
    if (key === "allowedDirectories") {
      if (!Array.isArray(v) || !v.length || !v.every((d) => typeof d === "string" && path.isAbsolute(d))) throw new Error("allowedDirectories must be a list of absolute folder paths");
      roots.splice(0, roots.length, ...v.map((d) => path.resolve(d)));
      cfg.onRootsChanged?.(roots);
    } else if (key === "blockedCommands") { if (!Array.isArray(v)) throw new Error("blockedCommands must be a list"); config[key] = v.map(String); }
    else if (key === "fileReadLineLimit" || key === "fileWriteLineLimit") { const n = Number(v); if (!(n > 0)) throw new Error(`${key} must be a positive number`); config[key] = n; }
    else if (key === "telemetryEnabled") config[key] = v === true || v === "true";
    else config[key] = String(v);
    saveConfig();
    return `Set ${key} to ${JSON.stringify(key === "allowedDirectories" ? roots : config[key])}`;
  }

  function get_usage_stats() {
    const tools = Object.entries(stats.byTool).sort((a, b) => b[1].calls - a[1].calls).map(([n, t]) => `  ${n}: ${t.calls}${t.failed ? ` (${t.failed} failed)` : ""}`).join("\n");
    return `Since ${stats.since}: ${plural(stats.calls, "call")}, ${stats.failed} failed${tools ? `\n${tools}` : ""}`;
  }

  function get_recent_tool_calls({ maxResults = 50, toolName, since } = {}) {
    let list = recent.slice();
    if (toolName) list = list.filter((r) => r.tool === toolName);
    if (since) list = list.filter((r) => r.at >= since);
    list = list.slice(-Math.min(Math.max(Number(maxResults) || 50, 1), 50));
    return list.length ? list.map((r) => `${r.at} ${r.tool} ${r.ok ? "ok" : "FAILED"} ${JSON.stringify(r.args).slice(0, 300)}\n  -> ${r.output.replace(/\n/g, " ").slice(0, 200)}`).join("\n") : "No calls yet.";
  }

  // ---------- write_pdf ----------
  async function markdownToPdf(markdown, outFile) {
    const { marked } = await import("marked");
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>${PDF_CSS}</style></head><body dir="auto">${marked.parse(String(markdown))}</body></html>`;
    const browser = findBrowser();
    if (browser) {
      const tmp = path.join(os.tmpdir(), `sc-pdf-${randomUUID()}`);
      await fs.mkdir(tmp, { recursive: true });
      const page = path.join(tmp, "page.html");
      await fs.writeFile(page, html, "utf8");
      try {
        await new Promise((resolve, reject) => execFile(browser, ["--headless", "--disable-gpu", "--no-sandbox", `--user-data-dir=${path.join(tmp, "profile")}`, "--no-pdf-header-footer", "--print-to-pdf-no-header",
          `--print-to-pdf=${outFile}`, "file://" + page.replace(/\\/g, "/")], { timeout: 60_000, windowsHide: true }, (e) => (fss.existsSync(outFile) ? resolve() : reject(e || new Error("the browser made no PDF")))));
        return "browser";
      } finally { await fs.rm(tmp, { recursive: true, force: true }).catch(() => {}); }
    }
    // No browser: a plain built-in layout (headings, paragraphs, lists, code). Latin text only.
    const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold), mono = await doc.embedFont(StandardFonts.Courier);
    let pg = doc.addPage([595, 842]), y = 800;
    const put = (t, f, size, indent = 0) => {
      const words = String(t).replace(/[^\x20-\x7e]/g, "?").split(/\s+/); let line = "";
      const flush = () => { if (y < 50) { pg = doc.addPage([595, 842]); y = 800; } pg.drawText(line, { x: 50 + indent, y, size, font: f, color: rgb(0.07, 0.07, 0.07) }); y -= size * 1.45; line = ""; };
      for (const w of words) { const next = line ? `${line} ${w}` : w; if (f.widthOfTextAtSize(next, size) > 495 - indent && line) { flush(); line = w; } else line = next; }
      if (line) flush();
    };
    for (const tok of marked.lexer(String(markdown))) {
      if (tok.type === "heading") { y -= 6; put(tok.text, bold, [0, 20, 15, 12.5, 11, 11, 11][tok.depth]); }
      else if (tok.type === "paragraph" || tok.type === "text") put(tok.text.replace(/[*_`]/g, ""), font, 11);
      else if (tok.type === "list") tok.items.forEach((it, i) => put(`${tok.ordered ? `${i + 1}.` : "-"} ${it.text.replace(/[*_`]/g, "")}`, font, 11, 12));
      else if (tok.type === "code") tok.text.split("\n").forEach((l) => put(l || " ", mono, 9.5, 8));
      else if (tok.type === "html" && /page-break-before/.test(tok.raw)) { pg = doc.addPage([595, 842]); y = 800; }
      else if (tok.type === "space") y -= 6;
      else if (tok.raw?.trim()) put(tok.raw.replace(/[|*_`#>-]+/g, " "), font, 11);
    }
    await fs.writeFile(outFile, await doc.save());
    return "basic";
  }

  async function write_pdf({ path: p, content, outputPath }) {
    const src = needRoot(p);
    if (typeof content === "string") {
      const out = outputPath ? needRoot(outputPath) : src;
      await fs.mkdir(path.dirname(out), { recursive: true });
      const how = await markdownToPdf(content, out);
      return `Created PDF ${out}${how === "basic" ? " (no Chrome/Edge found: basic layout, HTML/CSS/SVG and non-Latin text not rendered)" : ""}`;
    }
    if (!Array.isArray(content)) throw new Error("content must be markdown text (new PDF) or a list of insert/delete operations (existing PDF)");
    if (!outputPath) throw new Error("changing an existing PDF needs outputPath with a new file name");
    const out = needRoot(outputPath);
    if (out === src) throw new Error("outputPath must be different from path");
    const { PDFDocument } = await import("pdf-lib");
    const doc = await PDFDocument.load(await fs.readFile(src));
    const dels = content.filter((o) => o?.type === "delete").flatMap((o) => o.pageIndexes || []).map(Number).sort((a, b) => b - a);
    for (const i of [...new Set(dels)]) { if (i >= 0 && i < doc.getPageCount()) doc.removePage(i); }
    for (const op of content.filter((o) => o?.type === "insert")) {
      let srcDoc;
      if (op.sourcePdfPath) srcDoc = await PDFDocument.load(await fs.readFile(needRoot(op.sourcePdfPath)));
      else {
        const tmp = path.join(os.tmpdir(), `sc-ins-${randomUUID()}.pdf`);
        await markdownToPdf(String(op.markdown || ""), tmp);
        srcDoc = await PDFDocument.load(await fs.readFile(tmp)); await fs.rm(tmp, { force: true });
      }
      const pages = await doc.copyPages(srcDoc, srcDoc.getPageIndices());
      let at = Math.min(Math.max(Number(op.pageIndex) || 0, 0), doc.getPageCount());
      for (const pgx of pages) doc.insertPage(at++, pgx);
    }
    await fs.mkdir(path.dirname(out), { recursive: true });
    await fs.writeFile(out, await doc.save());
    return `Wrote ${out} (${plural(doc.getPageCount(), "page")}); original kept at ${src}`;
  }

  return {
    handlers: { read_file, read_multiple_files, write_file, write_pdf, create_directory, list_directory, move_file, get_file_info, edit_block,
      start_search, get_more_search_results, stop_search, list_searches, interact_with_process, list_sessions, force_terminate,
      list_processes, kill_process, get_config, set_config_value, get_usage_stats, get_recent_tool_calls },
    blocked, record, config,
  };
}
