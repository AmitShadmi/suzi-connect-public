import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { setupPage, shellWord } from "../src/setup-page.mjs";
import { VERSION } from "../src/version.mjs";

const cli = fileURLToPath(new URL("../bin/connect.mjs", import.meta.url));
function setup(t, project) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "setup home "));
  t.after(() => fs.rmSync(home,{recursive:true,force:true}));
  const env = {...process.env, HOME:home, USERPROFILE:home, TEMP:home, TMP:home, TMPDIR:home};
  const folder = project === "existing" ? path.join(home,"My project אב") : project;
  if (project === "existing") fs.mkdirSync(folder);
  const result = spawnSync(process.execPath,[cli,"setup",folder,"--no-open"],
    {encoding:"utf8",env,timeout:60000});
  return {...result,home,folder};
}
function readGuide(result) {
  assert.equal(result.status,0,result.stderr);
  const url = result.stdout.split(/\r?\n/).find(line=>line.startsWith("file:"));
  const file = fileURLToPath(url);
  assert.ok(path.resolve(file).startsWith(fs.realpathSync(result.home)+path.sep)
      || path.resolve(file).startsWith(result.home+path.sep));
  return fs.readFileSync(file,"utf8");
}
test("demo confirms the real MCP connection and leaves an answer to verify", t=>{
  const result=setup(t,"--demo");
  const page=readGuide(result);
  assert.match(page,/The local check passed/);
  assert.match(page,/welcome.txt/);
  assert.match(page,/lighthouse/);
  const demo=fs.readdirSync(result.home).find(f=>f.startsWith("Suzi Demo "));
  assert.match(fs.readFileSync(path.join(result.home,demo,"welcome.txt"),"utf8"),/blue/);
});
test("an existing project stays untouched and sees only the folder prompt", t=>{
  const result=setup(t,"existing");
  const page=readGuide(result);
  assert.match(page,/My project אב/);
  assert.doesNotMatch(page,/welcome\.txt/);
  assert.deepEqual(fs.readdirSync(result.folder),[]);
  for(const label of ["Claude Desktop","ChatGPT","VS Code","Codex CLI","Other MCP apps"])
    assert.ok(page.includes(label));
});
test("an invalid path never reports success or generates a guide",t=>{
  const failed=setup(t,"relative/path");
  assert.equal(failed.status,1);
  assert.doesNotMatch(failed.stdout,/passed|file:/);
});
test("device metadata and paths are text and cannot add HTML",()=>{
  const root="A </pre><script>console.log('text')</script> & B";
  const page=setupPage({version:VERSION,root,demo:false,
    spec:{command:"node",args:["connect.mjs","local",root]},
    report:{hostname:"<i>x</i>",platform:"linux",toolCount:29}});
  assert.doesNotMatch(page,/<i>x|<script>console|public-public/);
  assert.match(page,/&lt;i&gt;/);
  assert.equal(page.match(/<script>/g).length,1);
  assert.match(page,/connect-src 'none'|default-src 'none'/);
});
test("space and apostrophe quoting for Codex",()=>{
  assert.equal(shellWord("Sam's PC",false),"'Sam'\\''s PC'");
  assert.equal(shellWord("Sam's PC",true),"'Sam''s PC'");
});
