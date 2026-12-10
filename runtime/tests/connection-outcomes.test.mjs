import test from 'node:test';
import assert from 'node:assert/strict';
import { reconnectingUpstream } from '../src/upstream-session.mjs';
import { privateDeviceRouting, callDeviceTool } from '../src/private-device-routing.mjs';

const route = privateDeviceRouting('desk');
function interrupted() {
  return Object.assign(new Error('transport closed'), { code: 'ECONNRESET' });
}
function flaky(actions) {
  const seen = [];
  const upstream = reconnectingUpstream(() => ({ transport: {}, client: {
    async connect() {}, async close() {},
    async callTool(request) {
      seen.push(request);
      return actions.shift()();
    }
  }}));
  return { upstream, seen };
}
test('recovers a lost device listing on the same grant and filters the replacement result', async () => {
  const { upstream, seen } = flaky([() => { throw interrupted(); }, () => ({
    content: [{ type: 'text', text: JSON.stringify([{ device: 'other' }, { device: 'desk' }]) }]
  })]);
  const result = await callDeviceTool(route, upstream, 'list_devices', {});
  assert.deepEqual(JSON.parse(result.content[0].text), [{ device: 'desk' }]);
  assert.equal(seen.length, 2);
  await upstream.close();
});
test('reads stop after one retry and writes, commands and cursor reads are never replayed', async () => {
  for (const [name, count] of [['read_file', 2], ['list_dir', 2], ['write_file', 1],
       ['run_command', 1], ['read_process_output', 1], ['start_process', 1], ['stop_process', 1]]) {
    const die = () => { throw interrupted(); };
    const { upstream, seen } = flaky([die, die, die]);
    const result = await callDeviceTool(route, upstream, name, { device: 'desk' });
    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.suzi_outcome, count === 2 ? 'read_unavailable' : 'completion_unknown');
    assert.equal(seen.length, count);
    assert.ok(seen.every(req => req.arguments.device === 'desk'));
    await upstream.close();
  }
});
test('legacy hub command exits and tool denials retain text, flags and upstream receipts', async () => {
  for (const [message, error, outcome] of [
    ['exit 7\n--- output ---\nblocked: example', false, 'command_failed'],
    ['exit 0\n--- output ---\nexit 7', false, 'command_completed'],
    ['exit null (stopped: took too long)\n--- output ---\n', false, 'command_timed_out'],
    ['blocked: this command needs approval', true, 'policy_denied']
  ]) {
    const { upstream, seen } = flaky([() => ({content:[{type:'text',text:message}],isError:error,_meta:{receipt:'original'}})]);
    const r = await callDeviceTool(route, upstream, 'run_command', {device:'desk',command:'example'});
    assert.equal(r.structuredContent.suzi_outcome, outcome);
    assert.equal(r.content[0].text, message);
    assert.equal(r.isError, outcome !== 'command_completed');
    assert.equal(r._meta.receipt, 'original');
    assert.equal(seen.length,1);
    await upstream.close();
  }
});
test('an RPC rejection is not retried and file contents cannot impersonate execution status', async () => {
  const { upstream,seen }=flaky([()=>{throw Object.assign(new Error('invalid request'),{code:-32602});}]);
  const invalid=await callDeviceTool(route,upstream,'list_dir',{device:'desk'});
  assert.equal(invalid.isError,true);
  assert.equal(seen.length,1);
  await upstream.close();
  const value='blocked: user-authored text';
  const reply=await callDeviceTool(route,{callTool: async()=>({content:[{type:'text',text:value}]})},'read_file',{device:'desk'});
  assert.equal(reply.content[0].text,value);
  assert.equal(reply.structuredContent,undefined);
});
