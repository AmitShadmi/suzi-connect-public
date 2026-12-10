import { deviceOutcome } from './connection-outcome.mjs';
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

const str = (value, limit) => typeof value === "string" ? value.slice(0, limit) : "";
const text = (obj) => ({ content: [{ type: "text", text: typeof obj === "string" ? obj : JSON.stringify(obj, null, 2) }] });
const fail = (e) => deviceOutcome(null, { isError: true, content: [{ type: "text", text: String(e?.message || e) }] });
const dev = z.string().max(64).optional().describe("Device name from list_devices; required when multiple devices are available");
const NOTE = "Runs as the signed-in user. Install, download, delete, git and other ordinary commands run immediately. A disk format or a shutdown needs the same call again with confirm:true.";
const confirmField = z.boolean().optional().describe("Set true only after this same call asked for confirm:true");

export function registerDeviceTools(server, { listDevices, invoke }) {
  server.registerTool("list_devices", {
    description: "List the owner's computers and whether each one is online right now.",
    inputSchema: {},
    annotations: { readOnlyHint: true },
  }, async () => text(await listDevices()));

  server.registerTool("run_command", {
    description: `Run a shell command on one of the owner's computers (PowerShell on Windows, bash on macOS and Linux). ${NOTE}`,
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

  server.registerTool("start_process", {
    description: `Start a bounded command on an approved device and return a session ID with immediate output. Same confirm rule as run_command. Maximum four live sessions per agent. ${NOTE}`,
    inputSchema: { device: dev, command: z.string().max(20_000), cwd: z.string().max(1000).optional(), timeout_ms: z.number().optional(), confirm: confirmField },
    annotations: { destructiveHint: true, openWorldHint: true },
  }, async ({ device, ...args }) => {
    try { return text(await invoke(device, "start_process", args, Math.min(15_000, 10_000 + (Number(args.timeout_ms) || 0)))); }
    catch (e) { return fail(e); }
  });

  server.registerTool("read_process_output", {
    description: "Read new output and completion status from a process session started by start_process. No arbitrary PID access.",
    inputSchema: { device: dev, session_id: z.string().uuid() },
    annotations: { readOnlyHint: true },
  }, async ({ device, session_id }) => {
    try { return text(await invoke(device, "read_process_output", { session_id })); }
    catch (e) { return fail(e); }
  });

  server.registerTool("stop_process", {
    description: "Stop a process session created with start_process; does not accept arbitrary OS PIDs.",
    inputSchema: { device: dev, session_id: z.string().uuid() },
    annotations: { destructiveHint: true },
  }, async ({ device, session_id }) => {
    try { return text(await invoke(device, "stop_process", { session_id })); }
    catch (e) { return fail(e); }
  });

  server.registerTool("read_file", {
    description: "Read a text file from an allowed folder on one of the owner's computers (up to 1 MB, text only).",
    inputSchema: { device: dev, path: z.string().max(1000) },
    annotations: { readOnlyHint: true },
  }, async ({ device, ...args }) => { try { const r = await invoke(device, "read_file", args); return text(str(r?.content, 2_000_000)); } catch (e) { return fail(e); } });

  server.registerTool("read_image", {
    description: "Show a picture (png, jpg, gif or webp, up to 5 MB) from an allowed folder on one of the owner's computers, for example a screenshot.",
    inputSchema: { device: dev, path: z.string().max(1000) },
    annotations: { readOnlyHint: true },
  }, async ({ device, ...args }) => {
    try {
      const r = await invoke(device, "read_image", args, 60_000);
      const mime = ["image/png", "image/jpeg", "image/gif", "image/webp"].includes(r?.mime) ? r.mime : null;
      if (!mime || typeof r?.data !== "string") return fail("the device did not return a picture (its agent may be older than this tool)");
      return { content: [{ type: "image", data: r.data, mimeType: mime }, { type: "text", text: `${str(r.path, 500)} (${r.size} bytes)` }] };
    } catch (e) { return fail(e); }
  });

  server.registerTool("write_file", {
    description: "Write (or append to) a text file in an allowed folder on one of the owner's computers. Some folders are always refused (SSH keys, AppData, PowerShell profiles, pc-bridge's own folder).",
    inputSchema: { device: dev, path: z.string().max(1000), content: z.string(), append: z.boolean().optional() },
    annotations: { destructiveHint: true },
  }, async ({ device, ...args }) => { try { return text(await invoke(device, "write_file", args)); } catch (e) { return fail(e); } });

  server.registerTool("list_dir", {
    description: "List a folder on one of the owner's computers (only allowed folders).",
    inputSchema: { device: dev, path: z.string().max(1000).optional() },
    annotations: { readOnlyHint: true },
  }, async ({ device, ...args }) => { try { return text(await invoke(device, "list_dir", args)); } catch (e) { return fail(e); } });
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
