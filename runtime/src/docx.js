// Word (.docx) the way Desktop Commander handles it: an outline of the body (paragraphs and tables with their
// index, style and text), the raw XML pretty-printed one tag per line for paging, and find/replace on that XML
// (body first, then headers and footers), packed back into a valid .docx.
import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";

const BODY = "word/document.xml";

export function openDocx(buf) {
  let files;
  try { files = unzipSync(new Uint8Array(buf)); } catch { throw new Error("this is not a valid .docx file (it is not a zip)"); }
  if (!files[BODY]) throw new Error("this .docx has no word/document.xml");
  return files;
}

export function saveDocx(files) {
  // [Content_Types].xml first, like Word writes it; everything else kept as it was.
  const ordered = {};
  if (files["[Content_Types].xml"]) ordered["[Content_Types].xml"] = files["[Content_Types].xml"];
  for (const [k, v] of Object.entries(files)) if (!(k in ordered)) ordered[k] = v;
  return Buffer.from(zipSync(ordered, { level: 6 }));
}

// One tag per line, two spaces per level. Only the boundary between two tags (`><`) gets a line break, so text
// inside <w:t> is never touched; compactXml undoes exactly that.
export function prettyXml(xml) {
  const parts = String(xml).replace(/>\s*</g, ">\n<").split("\n");
  let depth = 0;
  return parts.map((line) => {
    const closing = /^<\//.test(line);
    const selfContained = /^<[^/!?][^>]*\/>$/.test(line) || /^<([\w:.-]+)[^>]*>.*<\/\1>$/.test(line) || /^<[?!]/.test(line);
    if (closing) depth = Math.max(0, depth - 1);
    const out = "  ".repeat(depth) + line;
    if (!closing && !selfContained && /^<[\w]/.test(line)) depth++;
    return out;
  }).join("\n");
}

export function compactXml(pretty) {
  return String(pretty).replace(/>\n[ \t]*</g, "><");
}

// Next opening tag <name ...>, <name> or <name/> (not a longer name such as w:pPr for w:p).
function nextOpen(text, name, from) {
  for (let i = text.indexOf(`<${name}`, from); i >= 0; i = text.indexOf(`<${name}`, i + 1)) {
    if (" >/\n\t\r".includes(text[i + name.length + 1])) return i;
  }
  return -1;
}

// The top-level elements between <w:body> and </w:body>, matched with nesting (tables inside tables).
function bodyElements(xml) {
  const a = xml.indexOf("<w:body>"), b = xml.lastIndexOf("</w:body>");
  if (a < 0 || b < 0) return [];
  const body = xml.slice(a + 8, b), out = [];
  let i = 0;
  while (i < body.length) {
    const start = body.indexOf("<w:", i);
    if (start < 0) break;
    const name = /^<(w:[\w]+)/.exec(body.slice(start))[1];
    const head = body.indexOf(">", start);
    if (body[head - 1] === "/") { out.push({ name, xml: body.slice(start, head + 1) }); i = head + 1; continue; }
    const close = `</${name}>`;
    let depth = 1, pos = head + 1;
    while (depth > 0) {
      const o = nextOpen(body, name, pos), c = body.indexOf(close, pos);
      if (c < 0) { pos = body.length; break; }
      if (o >= 0 && o < c) {
        const end = body.indexOf(">", o);
        if (body[end - 1] !== "/") depth++;
        pos = end + 1;
      } else { depth--; pos = c + close.length; }
    }
    out.push({ name, xml: body.slice(start, pos) });
    i = pos;
  }
  return out;
}

const unescape = (t) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
function runText(xml) {
  let t = "";
  for (const m of xml.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>|<w:tab\/>|<w:br\/>|<w:cr\/>/g)) t += m[1] !== undefined ? unescape(m[1]) : m[0] === "<w:tab/>" ? "\t" : "\n";
  return t;
}

export function docxOutline(files) {
  const xml = strFromU8(files[BODY]);
  const lines = [];
  let items = 0;
  bodyElements(xml).forEach((el, i) => {
    if (el.name === "w:p") {
      const text = runText(el.xml);
      const style = /<w:pStyle w:val="([^"]+)"/.exec(el.xml)?.[1];
      const images = (el.xml.match(/<w:drawing>|<w:pict>/g) || []).length;
      if (!text.trim() && !images) return;
      items++;
      lines.push(`[${i}]${style ? ` (${style})` : ""} ${text}${images ? ` [${images} image${images > 1 ? "s" : ""}]` : ""}`.trimEnd());
    } else if (el.name === "w:tbl") {
      const rows = [...el.xml.matchAll(/<w:tr[\s>][\s\S]*?<\/w:tr>/g)].map((r) => [...r[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map((c) => runText(c[0]).replace(/\n/g, " ").trim()));
      items++;
      lines.push(`[${i}] table ${rows.length}x${Math.max(0, ...rows.map((r) => r.length))}`);
      for (const r of rows) lines.push(`    | ${r.join(" | ")} |`);
    } else if (el.name === "w:sdt") {
      const text = runText(el.xml).trim();
      if (text) { items++; lines.push(`[${i}] (content control) ${text}`); }
    }
  });
  const parts = ["word/header", "word/footer"].map((p) => Object.keys(files).filter((k) => k.startsWith(p) && k.endsWith(".xml")).length);
  return `[Word document: ${items} item${items === 1 ? "" : "s"} with text${parts[0] || parts[1] ? `; ${parts[0]} header and ${parts[1]} footer parts` : ""}. Raw XML: read_file with offset 1 (and length); edit with edit_block on that XML.]\n` + lines.join("\n");
}

// Raw XML paging: offset 1 = line 1; negative offset = last lines.
export function docxXmlPage(files, offset, length, limit) {
  const ls = prettyXml(strFromU8(files[BODY])).split("\n");
  const n = Number(offset), lim = Math.max(1, Number(length) || limit);
  const from = n < 0 ? Math.max(0, ls.length + n) : Math.max(0, n - 1);
  const part = n < 0 ? ls.slice(from) : ls.slice(from, from + lim);
  return `[word/document.xml lines ${from + 1}-${from + part.length} of ${ls.length}]\n` + part.join("\n");
}

// Find/replace on the pretty XML: document body first, then headers and footers. Returns the part that changed.
export function docxReplace(files, oldString, newString, expected) {
  const parts = [BODY, ...Object.keys(files).filter((k) => /^word\/(header|footer)\d*\.xml$/.test(k)).sort()];
  for (const part of parts) {
    const pretty = prettyXml(strFromU8(files[part]));
    const count = pretty.split(oldString).length - 1;
    if (!count) continue;
    if (count !== expected) throw new Error(`expected ${expected} occurrence${expected === 1 ? "" : "s"} in ${part} but found ${count}. Add more surrounding XML to old_string, or set expected_replacements to ${count}.`);
    files[part] = strToU8(compactXml(pretty.split(oldString).join(newString)));
    return { part, count };
  }
  return null;
}

export const docxBodyPretty = (files) => prettyXml(strFromU8(files[BODY]));
