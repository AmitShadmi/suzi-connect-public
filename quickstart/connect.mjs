// Free, per-user setup for the public SUZI CONNECT release. No daemon or account.
import { createHash } from "node:crypto";
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { homedir, tmpdir } from "node:os";
import { dirname, join, isAbsolute, parse, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { guide, shellWord } from "./guide.mjs";

export const SHA = "cd76fa94d72fadaaec3425ccb94c1b5ab878914f348df2e92bf27d630f07ba3e";
const url = "https://github.com/AmitShadmi/suzi-connect-public/releases/download/v0.7.0/suzi-connect-setup.zip";
const win = process.platform === "win32";
const home = homedir();
const base = join(home, ".suzi-connect");
const runtime = join(base,"runtime-0.7.0");
const cli = join(runtime,"bin","connect.mjs");
const shortcut = join(base,"ssh-project");
const source = dirname(fileURLToPath(import.meta.url));
const specFor = root => ({command:process.execPath,args:[cli,"local",root]});
const safeFile = {mode:0o600, flag:"wx"};
const execOptions = {encoding:"utf8", windowsHide:true, timeout:40000, stdio:["ignore","pipe","pipe"]};

function extract(archive, target) {
  if (win) return execFileSync(join(process.env.SystemRoot || "C:\\Windows","System32","tar.exe"),
    ["-xf",archive,"-C",target],execOptions);
  if (process.platform === "darwin") return execFileSync("/usr/bin/tar",["-xf",archive,"-C",target],execOptions);
  try { execFileSync("unzip",["-q",archive,"-d",target],execOptions); }
  catch (e) {
    if (e.code!=="ENOENT") throw e;
    try { execFileSync("python3",["-I","-m","zipfile","-e",archive,target],execOptions); }
    catch { throw new Error("Install unzip or Python 3 on Linux, then reopen setup."); }
  }
}

export function checkBundle(data) {
  if(createHash("sha256").update(data).digest("hex")!==SHA)
    throw new Error("The download differs from the verified SUZI release. Setup stopped.");
}

async function install() {
  mkdirSync(base,{recursive:true,mode:0o700});
  if (existsSync(cli)) return;
  const packaged = join(source,"suzi-connect-setup.zip");
  let data;
  if (existsSync(packaged)) data = readFileSync(packaged);
  else {
    console.log("Getting SUZI CONNECT 0.7.0 from GitHub (9 MB)...");
    try {
      const response = await fetch(url,{signal:AbortSignal.timeout(90000)});
      if (!response.ok || new URL(response.url).protocol!=="https:") throw new Error();
      data = Buffer.from(await response.arrayBuffer());
    } catch { throw new Error("GitHub download unavailable. See START HERE.txt for offline setup."); }
  }
  checkBundle(data);
  const temp = mkdtempSync(join(base,"install-"));
  try {
    const archive=join(temp,"release.zip"), dest=join(temp,"runtime");
    mkdirSync(dest,{mode:0o700});
    writeFileSync(archive,data,safeFile);
    extract(archive,dest);
    const v=execFileSync(process.execPath,[join(dest,"bin","connect.mjs"),"--version"],execOptions);
    if (v.trim()!=="0.7.0") throw new Error("Unexpected SUZI version.");
    if(!existsSync(runtime)) renameSync(dest,runtime);
    if(!existsSync(cli)) throw new Error("Incomplete installation. Check your .suzi-connect folder.");
  } finally { rmSync(temp,{force:true,recursive:true}); }
}

export function checkProject(value) {
  if (!isAbsolute(value) || /[\x00-\x1f]/.test(value)) throw new Error("Choose an existing folder using its full path.");
  const root=realpathSync(value);
  if (root===parse(root).root || root===realpathSync(home) || !statSync(root).isDirectory() || /[\x00-\x1f]/.test(root))
    throw new Error("Choose a project folder instead of a drive, home directory or file.");
  return root;
}
function newDemo() {
  const root=mkdtempSync(join(home,"Suzi Demo "));
  writeFileSync(join(root,"welcome.txt"),"The lighthouse is blue.\n",safeFile);
  return root;
}
function remember(root,demo) {
  const temp = mkdtempSync(join(base,"save-"));
  try {
    const file=join(temp,"folder.json");
    writeFileSync(file, JSON.stringify({root,demo}), safeFile);
    renameSync(file,join(base,"last-folder.json"));
  } finally { rmSync(temp,{recursive:true,force:true}); }
}
function previous() {
  try {
    const {root,demo}=JSON.parse(readFileSync(join(base,"last-folder.json"),"utf8"));
    if(checkProject(root)===root) return {root,demo:demo===true};
  } catch { /* missing or moved folder */ }
}
function pickFolder() {
  const opts={...execOptions,timeout:180000};
  try {
    if (win) return execFileSync("powershell.exe",["-NoProfile","-STA","-Command",
      "Add-Type -AssemblyName System.Windows.Forms; $d=New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description='Select a project for SUZI CONNECT'; if($d.ShowDialog() -eq 'OK'){[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Console]::Write($d.SelectedPath)}"],opts).trim();
    if (process.platform==="darwin") return execFileSync("/usr/bin/osascript",["-e",
      'POSIX path of (choose folder with prompt "Choose a project for SUZI CONNECT")'],opts).trim();
    return execFileSync("zenity",["--file-selection","--directory","--title=Choose a project for SUZI CONNECT"],opts).trim();
  } catch { return ""; }
}

export function remoteSpec(alias) {
  if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/.test(alias)) throw new Error("Use a saved SSH host name, such as my-vm.");
  return {command:"ssh",args:["-T","-o","BatchMode=yes","-o","StrictHostKeyChecking=yes","-o","ConnectTimeout=10",
    "-o","ClearAllForwardings=yes",alias,'exec "$HOME/.suzi-connect/ssh-project"']};
}
function prepare(root) {
  if(win) throw new Error("The SSH target must run Linux or macOS.");
  const line=[process.execPath,cli,"local",root].map(x=>shellWord(x,false)).join(" ");
  const content="#!/bin/sh\nexec "+line+"\n";
  if (existsSync(shortcut)) {
    if (readFileSync(shortcut,"utf8")!==content)
      throw new Error("A different SSH project is already configured. Remove ~/.suzi-connect/ssh-project on this host before changing it.");
  } else writeFileSync(shortcut,content,{flag:"wx",mode:0o700});
  console.log("Ready. On your main computer open SUZI, choose S and enter this computer's saved SSH name.");
}

// Check precisely the proposed MCP registration, including a real file read for the demo.
export async function probe(spec,demo) {
  const {createRequire}=await import("node:module");
  const req=createRequire(join(runtime,"package.json"));
  const sdk = part => import(pathToFileURL(req.resolve("@modelcontextprotocol/sdk/client/"+part+".js")).href);
  const {Client}=await sdk("index"), {StdioClientTransport}=await sdk("stdio");
  const c=new Client({name:"suzi-quickstart",version:"1.0.0"},{});
  const transport=new StdioClientTransport({...spec,stderr:"pipe"});
  let stage="connection";
  const timing={timeout:22000};
  try {
    transport.stderr?.on("data",()=>{});
    await c.connect(transport,timing);
    stage="tool discovery";
    const {tools}=await c.listTools({},timing);
    const call=async(name,args={})=>{
      const result=await c.callTool({name,arguments:args},undefined,timing);
      if(result.isError) throw new Error();
      return result.content[0].text;
    };
    stage="device check";
    const devices=JSON.parse(await call("list_devices"));
    if(devices.length!==1 || devices[0].device!=="local" || !devices[0].online) throw new Error();
    stage="folder check";
    if(!Array.isArray(JSON.parse(await call("list_dir",{device:"local"})).entries)) throw new Error();
    if(demo) {
      stage="sample file";
      if((await call("read_file",{device:"local",path:"welcome.txt"})).trim()!=="The lighthouse is blue.") throw new Error();
    }
    return {hostname:devices[0].hostname, count:tools.length};
  } catch {
    throw new Error("SUZI check failed during "+stage+". "+(spec.command==="ssh"?
      "Check that your SSH profile works without prompts and that setup --prepare-ssh was run on that host.":
      "Choose a readable project, or reopen setup and choose D for a fresh demo."));
  } finally { await c.close(); }
}

async function choose() {
  const last=previous();
  if(!process.stdin.isTTY) throw new Error("Run interactively or pass --demo, --reuse, --folder PATH or --ssh NAME.");
  const io=createInterface({input:process.stdin,output:process.stdout});
  try {
    console.log("\n  Enter   "+(last?"Use "+last.root+" again":"Try a sample folder"));
    console.log("  F       Choose a project on this computer\n  D       Try a new sample folder\n  S       Use an existing SSH connection to a prepared Mac or Linux machine");
    for (;;) {
      const answer=(await io.question("\nPress Enter, choose an option or paste a full folder path > ")).trim();
      if(!answer) return last?["--reuse"]:["--demo"];
      if(answer.toUpperCase()==="D") return ["--demo"];
      if(answer.toUpperCase()==="S") return ["--ssh",(await io.question("Your saved SSH host name > ")).trim()];
      const picked=answer.toUpperCase()==="F"?pickFolder():answer.replace(/^"(.*)"$/,"$1").replace(/^'(.*)'$/,"$1");
      if(picked) {
        try { return ["--folder",checkProject(picked)]; } catch { /* try again */ }
      }
      console.log("Paste the full path of a project folder or type D for a demo.");
    }
  } finally { io.close(); }
}
async function run(args) {
  if(args.includes("--help")) return console.log("SUZI CONNECT  [--demo | --reuse | --folder PATH | --ssh NAME | --prepare-ssh PATH] [--no-open]");
  console.log("\nSUZI CONNECT   /   Free setup\nFile tools use your project. Commands can access other files with your account permissions.");
  const show=!args.includes("--no-open");
  let flags=args.filter(a=>a!=="--no-open");
  if (!flags.length) flags=await choose();
  const [mode,value]=flags;
  if(!Object.hasOwn({"--folder":2,"--ssh":2,"--demo":1,"--reuse":1,"--prepare-ssh":2},mode) ||
      flags.length!==(mode==="--demo"||mode==="--reuse"?1:2)) throw new Error("Invalid option. See --help.");
  const alias=mode==="--ssh"?value:null;
  let spec=alias!==null?remoteSpec(alias):null;
  const settings=mode==="--reuse"?previous():null;
  if(mode==="--reuse"&&!settings)throw new Error("Choose a project first.");
  const demo=mode==="--demo"||settings?.demo===true;
  let root=alias?null:settings?.root || (demo?null:checkProject(value));
  await install();
  if(!spec) {
    root??=newDemo();
    spec=specFor(root);
  }
  console.log("Checking the connection...");
  const report=await probe(spec,demo);
  console.log("Connected to "+report.hostname+" · "+report.count+" tools"+(demo?" · Sample file verified":""));
  if(mode==="--prepare-ssh") return prepare(root);
  if(!alias) remember(root,demo);
  const name=alias?"suzi-ssh-"+alias:"suzi-connect";
  const page=guide({spec,report,name,alias,root,demo,win});
  const file=join(mkdtempSync(join(tmpdir(),"suzi-connect-")),"Connect.html");
  writeFileSync(file,page,safeFile);
  console.log("Choose your app in this private guide. Keep local paths private.\n"+pathToFileURL(file).href);
  if(show){
    const opener=win?join(process.env.SystemRoot||"C:\\Windows","explorer.exe"):process.platform==="darwin"?"/usr/bin/open":"xdg-open";
    execFile(opener,[file],{timeout:6000,windowsHide:true},err=>{
      if(err&&!win)console.log("Open the file link above in your browser.");
    });
  }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  run(process.argv.slice(2)).catch(e=>{console.error("SUZI CONNECT:",e.message);process.exitCode=1;});
}
