import { deviceOutcome } from './connection-outcome.mjs';
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

const str = (value, limit) => typeof value === "string" ? value.slice(0, limit) : "";
const text = (obj) => ({ content: [{ type: "text", text: typeof obj === "string" ? obj : JSON.stringify(obj, null, 2) }] });
const fail = (e) => deviceOutcome(null, { isError: true, content: [{ type: "text", text: String(e?.message || e) }] });
const dev = z.string().max(64).optional().describe("Device name from list_devices; required when multiple devices are available");
const NOTE = "Runs as the signed-in user. Install, download, delete, git and other ordinary commands run immediately. A disk format or a shutdown needs the same call again with confirm:true.";
const confirmField = z.boolean().optional().describe("Set true only after this same call asked for confirm:true");
const P = z.string().max(4000);
const MIME = ["image/png", "image/jpeg", "image/gif", "image/webp"];
const image = (r) => (MIME.includes(r?.mime) && typeof r?.data === "string" ? { type: "image", data: r.data, mimeType: r.mime } : null);

// Desktop Commander's tools with the same names and inputs, plus device selection.
export function registerDeviceTools(server, { listDevices, invoke }) {
  // Every tool: run on the chosen device, turn a plain-text answer into one text block.
  const tool = (name, description, inputSchema, annotations, { timeout, shape } = {}) =>
    server.registerTool(name, { description, inputSchema: { device: dev, ...inputSchema }, annotations }, async ({ device, ...args }) => {
      try {
        const r = await invoke(device, name, args, typeof timeout === "function" ? timeout(args) : timeout);
        return deviceOutcome(name, shape ? shape(r) : text(r));
      } catch (e) { return fail(e); }
    });

  server.registerTool("list_devices", {
    description: "List the owner's computers and whether each one is online right now.",
    inputSchema: {},
    annotations: { readOnlyHint: true },
  }, async () => text(await listDevices()));

  // ---------- terminal ----------
  server.registerTool("run_command", {
    description: `Run a shell command and wait for it to finish (PowerShell on Windows, bash on macOS and Linux). ${NOTE}`,
    inputSchema: { device: dev, command: z.string().max(20_000), cwd: z.string().max(1000).optional().describe("Folder to run in; must be an allowed folder"), timeout_ms: z.number().optional(), confirm: confirmField },
    annotations: { destructiveHint: true, openWorldHint: true },
  }, async ({ device, ...args }) => {
    try {
      const r = await invoke(device, "run_command", args, Math.min((Number(args.timeout_ms) || 60_000) + 15_000, 620_000));
      const result = text(`exit ${r.exit}${r.timed_out ? " (stopped: took too long)" : ""}\n--- output ---\n${str(r.stdout, 120_000)}${r.stderr ? `\n--- errors ---\n${str(r.stderr, 120_000)}` : ""}`);
      if (r.timed_out || r.exit !== 0) result.isError = true;
      return deviceOutcome("run_command", result);
    } catch (e) { return fail(e); }
  });

  tool("start_process", `Start a program or command (shell, REPL such as python3 -i or node, server, long build) and return its PID and first output. Talk to it with interact_with_process, read more with read_process_output. Maximum four live sessions. ${NOTE}`,
    { command: z.string().max(20_000), cwd: z.string().max(1000).optional(), timeout_ms: z.number().optional(), confirm: confirmField },
    { destructiveHint: true, openWorldHint: true }, { timeout: (a) => Math.min(15_000, 10_000 + (Number(a.timeout_ms) || 0)) });

  tool("interact_with_process", "Send input to a running program started with start_process (REPL, shell, database console) and return its new output. Waits for a prompt by default (timeout_ms default 8000).",
    { pid: z.number().optional(), session_id: z.string().optional(), input: z.string().max(100_000), timeout_ms: z.number().optional(), wait_for_prompt: z.boolean().optional(), verbose_timing: z.boolean().optional() },
    { destructiveHint: true }, { timeout: (a) => Math.min(Number(a.timeout_ms) || 8000, 120_000) + 10_000 });

  tool("read_process_output", "Read new output from a program started with start_process. With offset/length, page through all of its output by line (negative offset = last lines).",
    { pid: z.number().optional(), session_id: z.string().optional(), offset: z.number().optional(), length: z.number().optional() }, { readOnlyHint: true });

  tool("force_terminate", "Stop a program started with start_process (and everything it started).", { pid: z.number().optional(), session_id: z.string().optional() }, { destructiveHint: true });
  tool("list_sessions", "List the programs started with start_process: PID, running or finished, run time, command.", {}, { readOnlyHint: true });
  tool("list_processes", "List running processes on the computer: PID, CPU, memory, command.", {}, { readOnlyHint: true }, { timeout: 30_000 });
  tool("kill_process", "Stop any running process by PID.", { pid: z.number() }, { destructiveHint: true });

  // Older names, kept so apps that learned them keep working.
  tool("stop_process", "Older name of force_terminate.", { session_id: z.string().uuid() }, { destructiveHint: true });

  // ---------- files ----------
  server.registerTool("read_file", {
    description: "Read a file or a web address. Text: line pages with offset (0-based; negative = last N lines, like tail) and length (default 1000 lines). Pictures (png, jpg, gif, webp) are shown. PDF: text by page (offset/length = pages). Excel (.xlsx, .xlsm): a JSON 2D array; sheet = name or index, range like A1:D100. Word (.docx): an outline of paragraphs and tables with their index; with offset 1 or more, the raw XML one tag per line (edit it with edit_block). isUrl (or an http(s) address) reads from the web.",
    inputSchema: { device: dev, path: P, offset: z.number().optional(), length: z.number().optional(), isUrl: z.boolean().optional(), sheet: z.string().optional(), range: z.string().optional() },
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, async ({ device, ...args }) => {
    try {
      const r = await invoke(device, "read_file", args, 90_000);
      if (r?.image) { const im = image(r.image); if (im) return { content: [im, { type: "text", text: `${str(r.image.path, 500)} (${r.image.size} bytes)` }] }; }
      // Older agents answer { content }.
      return deviceOutcome("read_file", text(str(r?.text ?? r?.content ?? "", 2_000_000)));
    } catch (e) { return fail(e); }
  });

  server.registerTool("read_multiple_files", {
    description: "Read several files at once (text and pictures). One failed file does not stop the rest.",
    inputSchema: { device: dev, paths: z.array(P).max(50) },
    annotations: { readOnlyHint: true },
  }, async ({ device, ...args }) => {
    try {
      const list = await invoke(device, "read_multiple_files", args, 120_000);
      const content = [];
      for (const r of list) {
        if (r.image && image(r.image)) { content.push({ type: "text", text: `--- ${r.path} ---` }, image(r.image)); continue; }
        content.push({ type: "text", text: `--- ${r.path} ---\n${r.error ? `Error: ${r.error}` : str(r.text, 500_000)}` });
      }
      return { content };
    } catch (e) { return fail(e); }
  });

  tool("write_file", "Write a file. mode \"rewrite\" (default) replaces it, \"append\" adds to the end. Big files go best in chunks of about 50 lines: the first with rewrite, the rest with append. Excel (.xlsx): content is a JSON 2D array. For PDF use write_pdf.",
    { path: P, content: z.union([z.string(), z.array(z.array(z.any()))]), mode: z.enum(["rewrite", "append"]).optional(), append: z.boolean().optional() }, { destructiveHint: true }, { timeout: 60_000 });

  tool("write_pdf", "Create a PDF from markdown (HTML, CSS and inline SVG work; page break: <div style=\"page-break-before: always;\"></div>), or change an existing PDF: content = a list of {type:\"delete\", pageIndexes:[...]} and {type:\"insert\", pageIndex, markdown | sourcePdfPath}; changes need outputPath with a new file name.",
    { path: P, content: z.union([z.string(), z.array(z.object({ type: z.enum(["insert", "delete"]), pageIndex: z.number().optional(), pageIndexes: z.array(z.number()).optional(), markdown: z.string().optional(), sourcePdfPath: z.string().optional() }))]), outputPath: P.optional() },
    { destructiveHint: true }, { timeout: 120_000 });

  tool("edit_block", "Replace text in a file: old_string -> new_string. By default old_string must appear exactly once (give 1-3 lines of surrounding text); for more set expected_replacements to the exact count. A near miss shows the difference as common{-in file-}{+in old_string+}. Word (.docx): old_string is XML copied from read_file with offset 1 (body first, then headers and footers); the file is packed back as a valid .docx. Excel: range like \"Sheet1!A1:C3\" and content as a 2D array.",
    { file_path: P, old_string: z.string().optional(), new_string: z.string().optional(), expected_replacements: z.number().optional(), range: z.string().optional(), content: z.any().optional() },
    { destructiveHint: true }, { timeout: 60_000 });

  tool("create_directory", "Create a folder (and any missing parent folders), or confirm it exists.", { path: P }, { destructiveHint: false });
  tool("list_directory", "List a folder as [DIR] and [FILE] lines with paths relative to it. depth: 1 = only this folder, 2 (default) = one level down. Sub-folders show at most 100 items.", { path: P, depth: z.number().optional() }, { readOnlyHint: true }, { timeout: 60_000 });
  tool("move_file", "Move or rename a file or folder.", { source: P, destination: P }, { destructiveHint: true });
  tool("get_file_info", "File or folder details: size, created, modified, permissions, type; for text files lineCount, lastLine and appendPosition; for Excel the sheets with row and column counts.", { path: P }, { readOnlyHint: true }, { timeout: 60_000 });

  tool("start_search", "Search in the background and return a search ID at once. searchType \"files\" finds file names (pattern can be *.js, package.json, auth); \"content\" searches inside files (regex, or exact text with literalSearch). filePattern limits files (\"*.ts|*.js\"). ignoreCase defaults to true. Hidden folders, node_modules and .git are skipped unless includeHidden. Read results with get_more_search_results.",
    { path: P, pattern: z.string().max(2000), searchType: z.enum(["files", "content"]).optional(), filePattern: z.string().optional(), ignoreCase: z.boolean().optional(), literalSearch: z.boolean().optional(),
      includeHidden: z.boolean().optional(), maxResults: z.number().optional(), contextLines: z.number().optional(), earlyTermination: z.boolean().optional(), timeout_ms: z.number().optional() },
    { readOnlyHint: true });
  tool("get_more_search_results", "Read results of a search: offset (negative = last N) and length (default 100).", { sessionId: z.string(), offset: z.number().optional(), length: z.number().optional() }, { readOnlyHint: true });
  tool("stop_search", "Stop a running search; its results stay readable.", { sessionId: z.string() }, { readOnlyHint: true });
  tool("list_searches", "List searches: ID, running or finished, results so far.", {}, { readOnlyHint: true });

  // ---------- settings and history ----------
  tool("get_config", "Show this computer's settings: blockedCommands, defaultShell, allowedDirectories, fileReadLineLimit, fileWriteLineLimit, telemetryEnabled.", {}, { readOnlyHint: true });
  tool("set_config_value", "Change one setting: blockedCommands (list), defaultShell, allowedDirectories (list of absolute folders), fileReadLineLimit, fileWriteLineLimit, telemetryEnabled.",
    { key: z.string(), value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string()), z.null()]) }, { destructiveHint: true });
  tool("get_usage_stats", "How many tool calls ran on this computer since it started, by tool, and how many failed.", {}, { readOnlyHint: true });
  tool("get_recent_tool_calls", "The last tool calls on this computer (up to 50) with their inputs and a short piece of each answer.", { maxResults: z.number().optional(), toolName: z.string().optional(), since: z.string().optional() }, { readOnlyHint: true });

  // Older names, kept so apps that learned them keep working.
  server.registerTool("read_image", {
    description: "Older name: read_file shows pictures too.",
    inputSchema: { device: dev, path: P },
    annotations: { readOnlyHint: true },
  }, async ({ device, ...args }) => {
    try {
      const r = await invoke(device, "read_image", args, 60_000);
      const im = image(r);
      if (!im) return fail("the device did not return a picture (its agent may be older than this tool)");
      return { content: [im, { type: "text", text: `${str(r.path, 500)} (${r.size} bytes)` }] };
    } catch (e) { return fail(e); }
  });
  tool("list_dir", "Older name of list_directory (one level, with sizes).", { path: P.optional() }, { readOnlyHint: true });
}

export function createDeviceServer(info, handlers, instructions) {
  const server = new McpServer(info, { instructions });
  registerDeviceTools(server, handlers);
  return server;
}

// Registration and private discovery use the same definitions, even while a hub is offline.
export function deviceCatalog() {
  const tools = [];
  registerDeviceTools({
    registerTool(name, { inputSchema, ...metadata }) {
      const schema = z.toJSONSchema(z.object(inputSchema), { target: "draft-7", io: "input" });
      delete schema.$schema;
      tools.push({ name, ...metadata, inputSchema: schema });
    }
  }, {});
  return tools;
}
