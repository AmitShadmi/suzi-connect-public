// All strings from the computer are rendered as plain text, never as JavaScript.
const html = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");

export function shellWord(word, windows) {
  return "'" + word.replaceAll("'", windows ? "''" : "'\\''") + "'";
}

function copyBox(value) {
  return `<div class="copy"><pre dir="ltr">${html(value)}</pre><button type="button" class="copyBtn">Copy</button></div>`;
}

export function guide({spec,report,name,alias,root,demo,win}) {
  const link="https://github.com/AmitShadmi/suzi-connect-public";
  const shell=[spec.command,...spec.args].map(a=>shellWord(a,win)).join(" ");
  const vs="vscode:mcp/install?"+encodeURIComponent(JSON.stringify({name,...spec})).replaceAll("'", "%27");
  const cursor="cursor://anysphere.cursor-deeplink/mcp/install?name="+encodeURIComponent(name)+"&config="+encodeURIComponent(Buffer.from(JSON.stringify(spec)).toString("base64"));
  const json=key=>copyBox(JSON.stringify({[key]:{[name]:spec}},null,2));
  const button=(href,label)=>`<a class="action" href="${html(href)}">${label} →</a>`;
  const first="Use "+name+" to "+(demo?"read welcome.txt. What color is the lighthouse?":"list the top level of the selected folder.")+" Leave all files unchanged.";
  const review=`<p>Check the name <b>${html(name)}</b> and the command in your app. Confirm the installation there. If the app already has this name, review the existing entry before changing it.</p>`;
  const panels=[
    ["VS Code",`<h2>Add SUZI to VS Code</h2>${button(vs,"Open VS Code")}${review}
      <details><summary>App didn’t open?</summary><p>Merge this entry into your user MCP settings.</p>${json("servers")}</details>`],
    ["Cursor",`<h2>Add SUZI to Cursor</h2>${button(cursor,"Open Cursor")}${review}
      <details><summary>App didn’t open?</summary><p>Merge this entry into your MCP configuration.</p>${json("mcpServers")}</details>`],
    ["Claude Desktop",alias?`<h2>Use the SSH connection</h2><p>Choose Edit Config in Claude Desktop's developer settings. Merge this entry into mcpServers, save and fully restart the app. The SSH profile must work from this account.</p>${json("mcpServers")}`:
      `<h2>Install the desktop extension</h2>${button(link+"/releases/download/v0.7.0/suzi-connect-0.7.0-desktop.mcpb","Get Claude extension")}<p>In Claude Desktop settings, go to Extensions → Advanced settings → Install Extension. Choose the downloaded .mcpb and select the folder shown above.</p>`],
    ["Codex",`<h2>Add to Codex CLI</h2><p>Open ${win?"PowerShell":"a terminal"}. Run <b>codex mcp list</b> first. If the name is available, run the following command and reopen Codex.</p>${copyBox("codex mcp add "+name+" -- "+shell)}`],
    ["ChatGPT",`<h2>Connect with your own tunnel</h2><p>ChatGPT web requires a workspace with custom MCP and Tunnel support. You need access to your own OpenAI organization. SUZI has no paid plan or shared server.</p>
     ${button(link+"/blob/main/docs/CONNECT.md#chatgpt-on-the-web","View ChatGPT instructions")}
     <p>Use these values for the private stdio profile on this computer. Keep credentials out of chats and support issues.</p><b>Executable</b>${copyBox(spec.command)}<b>Arguments</b>${copyBox(JSON.stringify(spec.args,null,2))}`],
    ["Other apps",`<h2>Connect a local MCP app</h2><p>Merge this entry into your app’s mcpServers settings and reopen the app. Preserve your other entries.</p>${json("mcpServers")}`]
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
.action{display:inline-block;padding:12px 20px;background:#135a48;font-weight:650;color:#fff;text-decoration:none;border-radius:10px;margin:6px 0}.action:hover{background:#0e4439}.line strong,.machine code{max-width:100%;overflow-wrap:anywhere}h2{margin-top:0}.small{color:#4f625d;font-size:14px}details .copy{max-height:300px;overflow:auto}article{min-width:0}details summary{padding:3px 0}
</style></head><body>
<header><svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="12" fill="#103836"/><path d="M29 10H16a5 5 0 0 0 0 10h8a5 5 0 0 1 0 10H11" fill="none" stroke="#70e9bb" stroke-linecap="round" stroke-width="4"/><circle cx="29" cy="10" r="3" fill="white"/></svg><b>SUZI CONNECT</b><small>Free · Local setup</small></header>
<main><h1>Choose your AI app</h1><p class="intro">SUZI checked the connection. Choose an app below to finish setup.</p>
<div class="machine"><div class="line"><i class="dot"></i><strong>${html(report.hostname)}</strong><span>${alias?"SSH":"This computer"} · ${html(report.count)} tools checked</span></div><code>${html(root||alias)}</code></div>
<section><p class="label">01 &nbsp; Connect</p><nav aria-label="AI app">${panels.map(([name],i)=>`<button aria-pressed="${i===0}" aria-controls="panel${i}">${name}</button>`).join("")}</nav>
${panels.map(([,content],i)=>`<article id="panel${i}"${i?" hidden":""}>${content}</article>`).join("")}
<div class="warn"><strong>Before you enable tools</strong><br>File tools start in your chosen folder. Terminal commands run with your account permissions and can reach other files. Review requests in your app.</div></section>
<section><p class="label">02 &nbsp; Verify</p><h2>Try a first request</h2><p>Open a fresh chat in your app and send this prompt.</p>
${copyBox(first)}
<p>${demo?"You should see a file read and the answer <b>blue</b>.":"Compare the names with the folder on this computer."} If it fails, check that the app can see a device called <b>local</b>.</p>
<details><summary>How do I add another app or computer?</summary><p>For another app on this computer, choose it above. When you reopen the launcher, press Enter to reuse your last local folder. Run the same launcher on a new computer under its own account. For an existing SSH connection, see START HERE.txt.</p></details>
<details><summary>Connection or folder missing?</summary><p>Keep the computer awake. Reopen your app after setup. If you added another machine, check the server name in the app. For ChatGPT, check the tunnel profile and workspace access.</p></details>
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
