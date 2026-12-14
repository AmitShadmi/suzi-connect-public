// All strings from the computer are rendered as plain text, never as JavaScript.
const html = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");

export function shellWord(word, windows) {
  return "'" + word.replaceAll("'", windows ? "''" : "'\\''") + "'";
}

function copyBox(value) {
  return `<div class="copy"><pre dir="ltr">${html(value)}</pre><button type="button" class="copyBtn">Copy</button></div>`;
}

export function setupPage({ root, spec, report, version, demo }) {
  const win = report.platform === "win32";
  const cmd = [spec.command, ...spec.args];
  const shell = cmd.map(a => shellWord(a, win)).join(" ");
  const link = "https://github.com/AmitShadmi/suzi-connect-public";
  const first = demo
    ? "Use SUZI CONNECT to read welcome.txt in the selected folder. What color is the lighthouse? Do not change any files."
    : "Use SUZI CONNECT to list the top level of my selected folder. Do not open or change any files.";
  const panels = [
    ["Claude Desktop", `<h2>Install the extension</h2>
      <p>Get the <a href="${link}/releases/tag/v${html(version)}">desktop extension</a> ending in <b>.mcpb</b>. The ZIP and the extension are separate downloads.</p>
      <ol><li>In Settings, open <b>Desktop app</b> and choose <b>Manage</b> by Extensions. Older versions show Extensions directly.</li>
      <li>Choose <b>Advanced settings → Install Extension…</b> and select the .mcpb file.</li>
      <li>Choose the project folder shown above. Review access and enable the extension.</li></ol>`],
    ["ChatGPT", `<h2>Connect through your own tunnel</h2>
      <p>ChatGPT on the web needs a workspace that allows custom MCP servers and Secure MCP Tunnel. Check access first. The desktop extension alone cannot connect ChatGPT.</p>
      <ol><li>In your <a href="https://platform.openai.com/settings/organization/tunnels">OpenAI organization</a>, set up a private tunnel for your workspace and obtain the official tunnel client.</li>
      <li>Follow the <a href="https://developers.openai.com/api/docs/guides/secure-mcp-tunnels">stdio setup instructions</a> using the executable and arguments below. Keep your runtime key in your own credential store. Never paste it into a chat or this page.</li></ol>
      <h3>Executable</h3>${copyBox(spec.command)}<h3>Arguments in order</h3>${copyBox(JSON.stringify(spec.args,null,2))}
      <p>Use a separate profile named <b>suzi-local</b>. When it is configured, run the diagnostic and leave the client running while you work.</p>
      ${copyBox("tunnel-client doctor --profile suzi-local --explain\ntunnel-client run --profile suzi-local")}
      <p>In ChatGPT, go to <b>Plugins → + → Add custom MCP server</b>, choose <b>Tunnel</b> and select your tunnel. Keep access private. Anyone authorized to use this connection can run tools on your computer.</p>`],
    ["VS Code", `<h2>Add a local server</h2>
      <p>Open the Command Palette and run <b>MCP: Add Server</b>. Choose <b>Command (stdio)</b>. For manual configuration, merge the entry below into your <a href="https://code.visualstudio.com/docs/agent-customization/mcp-servers">user MCP configuration</a>.</p>
      ${copyBox(JSON.stringify({ servers: { "suzi-connect": { type: "stdio", ...spec } } }, null, 2))}
      <p>Keep your existing servers and avoid committing personal paths to a shared project. Start SUZI CONNECT in the MCP servers list.</p>`],
    ["Codex CLI", `<h2>Register with Codex</h2><p>Run this in <b>${win ? "PowerShell" : "your terminal"}</b> if Codex CLI is installed. Check <b>codex mcp list</b> first to avoid replacing an existing registration.</p>
      ${copyBox("codex mcp add suzi-connect -- " + shell)}
      <p>Run <b>codex mcp list</b> again to confirm the registration. Start a new Codex session.</p>`],
    ["Other MCP apps", `<h2>Use local stdio</h2><p>For apps with an <b>mcpServers</b> JSON setting, merge this entry into your existing settings. If the app asks for a URL only, use its remote connection instructions instead.</p>
      ${copyBox(JSON.stringify({mcpServers:{"suzi-connect":spec}},null,2))}
      <p>Save the configuration and reopen the client. Leave the extracted folder in place.</p>`]
  ];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><title>Connect your app · SUZI CONNECT</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f6f5;color:#172827;font:16px/1.55 system-ui,sans-serif}header,main,footer{width:min(880px,92%);margin:auto}header,footer,.line,nav,.copy{display:flex;align-items:center;gap:12px}header{padding:25px 0;border-bottom:1px solid #d2dbd8;letter-spacing:.07em;font-size:14px}header b{margin-right:auto}header small{letter-spacing:0;color:#506663}svg{width:36px;height:36px}
h1{font-size:clamp(32px,5.5vw,51px);line-height:1.09;letter-spacing:-.048em;margin:28px 0 12px}h2{font-size:24px;line-height:1.2;letter-spacing:-.025em;margin:0 0 12px}h3{font-size:14px;margin:14px 0 6px}p{margin:10px 0}a{color:#076258;text-underline-offset:3px}li{margin:10px 0}ol{padding-left:22px}.intro{color:#48615b}.machine{padding:20px 24px;background:#103836;color:white;border-radius:16px;margin:23px 0}.line{gap:9px;flex-wrap:wrap}.dot{background:#60e3aa;width:9px;height:9px;border-radius:50%}.line span:last-child{color:#b7ddd2;margin-left:auto;font-size:14px}.machine code{display:block;color:#b7ddd2;font-size:14px;margin-top:9px;overflow-wrap:anywhere}
section{background:white;border:1px solid #dae2df;border-radius:16px;padding:clamp(18px,4vw,32px);margin:15px 0}nav{flex-wrap:wrap;gap:7px}button{font:inherit;cursor:pointer;border:1px solid #bfd1cb;border-radius:9px;background:white;padding:9px 14px;color:#234d45;font-weight:600;font-size:14px}button[aria-pressed=true]{background:#166450;color:white;border-color:#166450}button:hover{box-shadow:0 0 0 2px #7eb6a5}button:focus-visible,a:focus-visible{outline:3px solid #e69728;outline-offset:3px}article{border-top:1px solid #e0e8e4;margin-top:20px;padding-top:23px}
.copy{padding:13px 14px;background:#f1f5f3;border:1px solid #dee7e1;border-radius:10px;align-items:flex-start;margin:12px 0}pre{margin:0;min-width:0;flex:1;white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.55 ui-monospace,Consolas,monospace}.copyBtn{padding:6px 11px;font-size:13px}.label{font-size:12px;letter-spacing:.09em;text-transform:uppercase;font-weight:750;color:#256859;margin:0 0 12px}
details{margin:17px 0}summary{cursor:pointer;font-weight:650}footer{padding:9px 0 32px;flex-wrap:wrap;font-size:14px;color:#48615b;justify-content:space-between}.warn{font-size:14px;padding:13px 16px;background:#fff5de;color:#644414;border-radius:10px;margin-top:16px}#status{font-size:14px}
@media(max-width:520px){.line span:last-child{margin-left:0}header small{display:none}.copy{flex-direction:column}.copyBtn{align-self:flex-end}.machine{padding:16px}button{padding:8px 10px}}
</style></head><body>
<header><svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="12" fill="#103836"/><path d="M29 10H16a5 5 0 0 0 0 10h8a5 5 0 0 1 0 10H11" fill="none" stroke="#70e9bb" stroke-linecap="round" stroke-width="4"/><circle cx="29" cy="10" r="3" fill="white"/></svg><b>SUZI CONNECT</b><small>Local setup · v${html(version)}</small></header>
<main><h1>Choose your AI app</h1><p class="intro">The local check passed. Finish connecting in your app, then try one read-only request.</p>
<div class="machine"><div class="line"><i class="dot"></i><strong>${html(report.hostname)}</strong><span>${html(report.platform)} · ${html(report.toolCount)} tools found</span></div><code>${html(root)}</code></div>
<section><p class="label">01 &nbsp; Connect</p><nav aria-label="AI app">${panels.map(([name],i)=>`<button aria-pressed="${i===0}" aria-controls="panel${i}">${name}</button>`).join("")}</nav>
${panels.map(([,content],i)=>`<article id="panel${i}"${i?" hidden":""}>${content}</article>`).join("")}
<div class="warn"><strong>Before you enable tools</strong><br>File tools start in your chosen folder. Terminal commands run with your account permissions and can reach other files. Review requests in your app.</div></section>
<section><p class="label">02 &nbsp; Verify</p><h2>Try a first request</h2><p>Open a fresh chat in your app and send this prompt.</p>
${copyBox(first)}
<p>${demo?"The answer should be <b>blue</b>.":"Compare the names with the folder on this computer."} If it fails, check that the app can see a device called <b>local</b>.</p>
<details><summary>Connection or folder missing?</summary><p>Keep the computer awake. Reopen your app after setup. If you moved the downloaded files, run setup again and update the saved command. For ChatGPT, check the tunnel profile and workspace access.</p></details>
<details><summary>How do I disconnect?</summary><p>Disable or remove SUZI CONNECT in the AI app. Stop any tunnel you started. Revoke its key through the provider if you no longer use it. You can delete this guide without changing your project.</p></details>
<span id="status" role="status"></span></section>
</main><footer><span>Private guide · contains your local paths</span><a href="${link}/issues">Get help on GitHub</a></footer>
<script>
const tabs=document.querySelectorAll("nav button");
tabs.forEach(button=>button.addEventListener("click",()=>{
  tabs.forEach(item=>{
    item.setAttribute("aria-pressed",String(item===button));
    document.getElementById(item.getAttribute("aria-controls")).hidden=item!==button;
  });
}));
document.querySelectorAll(".copyBtn").forEach(button=>button.addEventListener("click",async()=>{
  const pre=button.previousElementSibling;
  try{
    await navigator.clipboard.writeText(pre.textContent);
    button.textContent="Copied";
    setTimeout(()=>button.textContent="Copy",1700);
  }catch{
    const range=document.createRange();
    range.selectNodeContents(pre);
    const selection=getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    button.textContent="Select & copy";
    document.getElementById("status").textContent="Text selected. Press Ctrl+C or Command+C.";
  }
}));
</script></body></html>`;
}
