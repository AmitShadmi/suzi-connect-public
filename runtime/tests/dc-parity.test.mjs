// Desktop Commander parity: every DC tool, through the real local stdio server, the way an AI app calls it.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { charDiff } from "../src/dc-tools.js";

const DC_TOOLS = ["get_config", "set_config_value", "start_process", "interact_with_process", "read_process_output", "force_terminate", "list_sessions",
  "list_processes", "kill_process", "read_file", "read_multiple_files", "write_file", "write_pdf", "create_directory", "list_directory", "move_file",
  "start_search", "get_more_search_results", "stop_search", "list_searches", "get_file_info", "edit_block", "get_usage_stats", "get_recent_tool_calls"];

async function setup(t) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "sc-dc-")));
  const client = new Client({ name: "dc-parity", version: "1" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL("../bin/local.mjs", import.meta.url)), root],
    env: { ...process.env, HOME: root, USERPROFILE: root } }));
  t.after(async () => { await client.close(); await fs.rm(root, { recursive: true, force: true }); });
  const call = async (name, args = {}) => {
    const r = await client.callTool({ name, arguments: args });
    return { ...r, text: r.content.filter((c) => c.type === "text").map((c) => c.text).join("\n") };
  };
  return { root, client, call };
}

test("every Desktop Commander tool is there", async (t) => {
  const { client } = await setup(t);
  const names = (await client.listTools()).tools.map((x) => x.name);
  for (const n of DC_TOOLS) assert.ok(names.includes(n), `missing ${n}`);
});

test("read_file pages like DC: offset, length, negative tail; write_file rewrite and append", async (t) => {
  const { call, root } = await setup(t);
  const body = Array.from({ length: 30 }, (_, i) => `line ${i}`).join("\n");
  assert.match((await call("write_file", { path: "a.txt", content: body })).text, /wrote 30 lines/);
  assert.match((await call("write_file", { path: "a.txt", content: "\nline 30", mode: "append" })).text, /appended/);
  const all = (await call("read_file", { path: "a.txt" })).text;
  assert.ok(all.startsWith("line 0") && all.endsWith("line 30") && !all.includes("[Reading"), "a whole small file comes back plain");
  const mid = (await call("read_file", { path: "a.txt", offset: 10, length: 3 })).text;
  assert.match(mid, /^\[Reading 3 lines from line 10 \(total: 31 lines, 18 remaining\)\]/);
  assert.match(mid, /line 10\nline 11\nline 12$/);
  const tail = (await call("read_file", { path: "a.txt", offset: -2, length: 99 })).text;
  assert.match(tail, /line 29\nline 30$/);
  assert.equal(await fs.readFile(path.join(root, "a.txt"), "utf8"), body + "\nline 30");
  assert.equal((await call("read_file", { path: "../outside.txt" })).isError, true, "outside the folder is refused");
});

test("edit_block: exact, counted, near miss with a char diff, CRLF files", async (t) => {
  const { call, root } = await setup(t);
  await fs.writeFile(path.join(root, "c.js"), "const a = 1;\nconst b = 2;\nconst a2 = 1;\n");
  assert.match((await call("edit_block", { file_path: "c.js", old_string: "const b = 2;", new_string: "const b = 3;" })).text, /1 edit/);
  const twice = await call("edit_block", { file_path: "c.js", old_string: "= 1;", new_string: "= 9;" });
  assert.ok(twice.isError && /expected 1 occurrence but found 2/.test(twice.text));
  assert.match((await call("edit_block", { file_path: "c.js", old_string: "= 1;", new_string: "= 9;", expected_replacements: 2 })).text, /2 edits/);
  const near = await call("edit_block", { file_path: "c.js", old_string: "const b = 4;", new_string: "x" });
  assert.ok(near.isError && /\{-3-\}\{\+4\+\}/.test(near.text), near.text);
  assert.equal(await fs.readFile(path.join(root, "c.js"), "utf8"), "const a = 9;\nconst b = 3;\nconst a2 = 9;\n");
  await fs.writeFile(path.join(root, "w.txt"), "one\r\ntwo\r\n");
  await call("edit_block", { file_path: "w.txt", old_string: "one\ntwo", new_string: "uno\ndos" });
  assert.equal(await fs.readFile(path.join(root, "w.txt"), "utf8"), "uno\r\ndos\r\n", "Windows line endings kept");
  assert.equal(charDiff("abc", "abd"), "ab{-c-}{+d+}");
});

test("folders: create_directory, list_directory with depth, move_file, get_file_info", async (t) => {
  const { call, root } = await setup(t);
  assert.match((await call("create_directory", { path: "x/y/z" })).text, /created/);
  assert.match((await call("create_directory", { path: "x/y/z" })).text, /already exists/);
  await fs.writeFile(path.join(root, "x/y/z/f.txt"), "1\n2\n3\n");
  const d1 = (await call("list_directory", { path: "x", depth: 1 })).text;
  assert.equal(d1, "[DIR] y");
  const d3 = (await call("list_directory", { path: "x", depth: 3 })).text;
  assert.match(d3, /\[DIR\] y\n\[DIR\] y\/z\n\[FILE\] y\/z\/f.txt/);
  assert.match((await call("move_file", { source: "x/y/z/f.txt", destination: "moved/g.txt" })).text, /moved/);
  const info = (await call("get_file_info", { path: "moved/g.txt" })).text;
  assert.match(info, /size: 6/); assert.match(info, /lineCount: 3/); assert.match(info, /lastLine: 2/); assert.match(info, /appendPosition: 3/);
  assert.equal((await call("move_file", { source: "moved/g.txt", destination: "x" })).isError, true, "never moves over something that exists");
});

test("search: file names and content, paging, stop, list", async (t) => {
  const { call, root } = await setup(t);
  await fs.mkdir(path.join(root, "src/deep"), { recursive: true });
  await fs.mkdir(path.join(root, "node_modules/pkg"), { recursive: true });
  await fs.writeFile(path.join(root, "src/auth.js"), "function login() {\n  // TODO check\n  return toast.error('test');\n}\n");
  await fs.writeFile(path.join(root, "src/deep/package.json"), "{}");
  await fs.writeFile(path.join(root, "node_modules/pkg/auth.js"), "TODO hidden");
  const id = (s) => s.match(/sessionId: "([^"]+)"/)[1];
  const files = id((await call("start_search", { path: root, pattern: "*.js" })).text);
  await new Promise((r) => setTimeout(r, 400));
  const fr = (await call("get_more_search_results", { sessionId: files })).text;
  assert.match(fr, /src[\\/]auth\.js/); assert.ok(!fr.includes("node_modules"), "node_modules skipped like DC");
  const content = id((await call("start_search", { path: root, pattern: "toast.error('test')", searchType: "content", literalSearch: true, contextLines: 1 })).text);
  await new Promise((r) => setTimeout(r, 400));
  const cr = (await call("get_more_search_results", { sessionId: content })).text;
  assert.match(cr, /auth\.js:3: +return toast\.error\('test'\);/);
  const todo = id((await call("start_search", { path: root, pattern: "todo", searchType: "content", filePattern: "*.js" })).text);
  await new Promise((r) => setTimeout(r, 400));
  assert.match((await call("get_more_search_results", { sessionId: todo, offset: -1 })).text, /auth\.js:2/);
  assert.match((await call("list_searches")).text, new RegExp(todo));
  assert.match((await call("stop_search", { sessionId: todo })).text, /stopped/);
});

test("processes: start, interact with a REPL, read with paging, sessions, terminate, list and kill OS processes", async (t) => {
  const { call } = await setup(t);
  const py = process.platform === "win32" ? "python -i -q" : "python3 -i -q";
  const st = await call("start_process", { command: py, timeout_ms: 60_000 });
  const pid = JSON.parse(st.text).pid;
  assert.ok(pid > 0, st.text);
  const r = (await call("interact_with_process", { pid, input: "print(6*7)", timeout_ms: 30_000 })).text; // a cold Python on a busy Windows CI runner can take >8 s
  assert.match(r, /42/); assert.match(r, /waiting for input/);
  assert.match((await call("interact_with_process", { pid, input: "x = [i*i for i in range(4)]; print(x)", timeout_ms: 30_000 })).text, /\[0, 1, 4, 9\]/);
  assert.match((await call("list_sessions")).text, new RegExp(`PID ${pid} {2}running`));
  assert.match((await call("read_process_output", { pid, offset: 0, length: 5 })).text, /42/);
  assert.match((await call("force_terminate", { pid })).text, /Terminated/);
  const sleeper = JSON.parse((await call("start_process", { command: process.platform === "win32" ? "Start-Sleep 30" : "sleep 30" })).text);
  assert.match((await call("list_processes")).text, /PID|Id/);
  const childPid = sleeper.pid;
  assert.ok((await call("kill_process", { pid: 1 })).isError, "never PID 1");
  assert.match((await call("kill_process", { pid: childPid })).text, /stop signal/);
});

test("config, blocked commands, usage stats and recent calls", async (t) => {
  const { call } = await setup(t);
  const cfg = JSON.parse((await call("get_config")).text);
  assert.equal(cfg.fileReadLineLimit, 1000); assert.equal(cfg.fileWriteLineLimit, 50); assert.deepEqual(cfg.blockedCommands, []);
  assert.match((await call("set_config_value", { key: "blockedCommands", value: ["shutdown", "mkfs"] })).text, /shutdown/);
  const b = await call("run_command", { command: "echo hi; shutdown -h now" });
  assert.ok(b.isError && /blockedCommands/.test(b.text));
  assert.match((await call("set_config_value", { key: "fileReadLineLimit", value: 2 })).text, /2/);
  await call("write_file", { path: "n.txt", content: "a\nb\nc\nd" });
  assert.match((await call("read_file", { path: "n.txt" })).text, /Reading 2 lines/);
  assert.equal((await call("set_config_value", { key: "nope", value: 1 })).isError, true);
  assert.match((await call("get_usage_stats")).text, /write_file: 1/);
  assert.match((await call("get_recent_tool_calls", { toolName: "read_file" })).text, /read_file ok/);
});

test("Excel: write, read with sheet and range, edit a range, info shows sheets", async (t) => {
  const { call } = await setup(t);
  assert.match((await call("write_file", { path: "t.xlsx", content: JSON.stringify([["Name", "Age"], ["Ann", 30], ["Ben", 41]]) })).text, /3 rows/);
  assert.match((await call("read_file", { path: "t.xlsx" })).text, /\[\["Name","Age"\],\["Ann",30\],\["Ben",41\]\]/);
  assert.match((await call("read_file", { path: "t.xlsx", sheet: "0", range: "B2:B3" })).text, /\[\[30\],\[41\]\]/);
  assert.match((await call("edit_block", { file_path: "t.xlsx", range: "Sheet1!B2:B2", content: [[31]] })).text, /Updated 1x1/);
  assert.match((await call("read_file", { path: "t.xlsx", range: "A2:B2" })).text, /\[\["Ann",31\]\]/);
  assert.match((await call("get_file_info", { path: "t.xlsx" })).text, /"name":"Sheet1","rowCount":3,"colCount":2/);
  const s = await call("start_search", { path: ".", pattern: "Ben", searchType: "content" });
  await new Promise((r) => setTimeout(r, 500));
  assert.match((await call("get_more_search_results", { sessionId: s.text.match(/sessionId: "([^"]+)"/)[1] })).text, /t\.xlsx/, "search looks inside Excel like DC");
});

test("PDF: create from markdown, read it back by page, delete and insert pages", async (t) => {
  const { call } = await setup(t);
  const md = "# Report\n\nHello world.\n\n<div style=\"page-break-before: always;\"></div>\n\n# Second page\n\nMore text.";
  assert.match((await call("write_pdf", { path: "r.pdf", content: md })).text, /Created PDF/);
  const read = (await call("read_file", { path: "r.pdf" })).text;
  assert.match(read, /PDF: 2 pages/); assert.match(read, /Hello world/); assert.match(read, /Second page/);
  assert.match((await call("read_file", { path: "r.pdf", offset: 1, length: 1 })).text, /## Page 2[\s\S]*More text/);
  const mod = await call("write_pdf", { path: "r.pdf", outputPath: "r2.pdf", content: [{ type: "delete", pageIndexes: [0] }, { type: "insert", pageIndex: 1, markdown: "# Added\n\nNew page." }] });
  assert.match(mod.text, /2 pages/, mod.text);
  const after = (await call("read_file", { path: "r2.pdf" })).text;
  assert.ok(!/Hello world/.test(after) && /More text/.test(after) && /New page/.test(after), after);
  assert.equal((await call("write_pdf", { path: "r.pdf", content: [{ type: "delete", pageIndexes: [0] }] })).isError, true, "changing a PDF needs a new outputPath");
});

test("read_multiple_files: text and pictures together; one bad path does not stop the rest", async (t) => {
  const { call, root } = await setup(t);
  await fs.writeFile(path.join(root, "a.txt"), "alpha");
  await fs.writeFile(path.join(root, "p.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64"));
  const r = await call("read_multiple_files", { paths: ["a.txt", "missing.txt", "p.png"] });
  assert.match(r.text, /--- a.txt ---\nalpha/); assert.match(r.text, /--- missing.txt ---\nError/);
  assert.ok(r.content.some((c) => c.type === "image" && c.mimeType === "image/png"));
});

test("Word (.docx): outline, raw XML by line, edit_block on the XML (body, then header), packed back valid", async (t) => {
  const { call, root } = await setup(t);
  const { zipSync, unzipSync, strToU8, strFromU8 } = await import("fflate");
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>` +
    `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Quarterly report</w:t></w:r></w:p>` +
    `<w:p><w:r><w:t xml:space="preserve">Revenue grew </w:t></w:r><w:r><w:t>12%</w:t></w:r></w:p>` +
    `<w:p/>` +
    `<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Region</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Sales</w:t></w:r></w:p></w:tc></w:tr>` +
    `<w:tr><w:tc><w:p><w:r><w:t>North</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>100</w:t></w:r></w:p></w:tc></w:tr></w:tbl>` +
    `<w:sectPr/></w:body></w:document>`;
  const header = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${W}><w:p><w:r><w:t>Draft</w:t></w:r></w:p></w:hdr>`;
  const types = `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>`;
  await fs.writeFile(path.join(root, "r.docx"), zipSync({ "[Content_Types].xml": strToU8(types), "word/document.xml": strToU8(doc), "word/header1.xml": strToU8(header) }));

  const outline = (await call("read_file", { path: "r.docx" })).text;
  assert.match(outline, /\[0\] \(Heading1\) Quarterly report/);
  assert.match(outline, /\[1\] Revenue grew 12%/);
  assert.ok(!/\[2\]/.test(outline), "empty paragraph left out, numbering kept");
  assert.match(outline, /\[3\] table 2x2\n {4}\| Region \| Sales \|\n {4}\| North \| 100 \|/);
  const xml = (await call("read_file", { path: "r.docx", offset: 1, length: 8 })).text;
  assert.match(xml, /^\[word\/document\.xml lines 1-8 of \d+\]/);
  assert.match(xml, /\n {8}<w:pStyle w:val="Heading1"\/>/, "one tag per line, indented");

  assert.match((await call("edit_block", { file_path: "r.docx", old_string: "<w:t>12%</w:t>", new_string: "<w:t>15%</w:t>" })).text, /1 edit to word\/document\.xml/);
  assert.match((await call("edit_block", { file_path: "r.docx", old_string: "<w:t>Draft</w:t>", new_string: "<w:t>Final</w:t>" })).text, /word\/header1\.xml/);
  const many = await call("edit_block", { file_path: "r.docx", old_string: "<w:p>", new_string: "<w:p>" });
  assert.ok(many.isError && /expected 1 occurrence/.test(many.text));
  const near = await call("edit_block", { file_path: "r.docx", old_string: "<w:t>Quarterly reprot</w:t>", new_string: "x" });
  assert.ok(near.isError && /Closest/.test(near.text), near.text);

  assert.match((await call("read_file", { path: "r.docx" })).text, /\[1\] Revenue grew 15%/);
  const files = unzipSync(new Uint8Array(await fs.readFile(path.join(root, "r.docx"))));
  assert.equal(Object.keys(files)[0], "[Content_Types].xml");
  const back = strFromU8(files["word/document.xml"]);
  assert.equal(back, doc.replace("12%", "15%"), "packed back byte for byte, only the edit changed");
  assert.match(strFromU8(files["word/header1.xml"]), /<w:t>Final<\/w:t>/);
});
