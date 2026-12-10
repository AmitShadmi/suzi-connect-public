import test from 'node:test';
import assert from 'node:assert/strict';
import { reconnectingUpstream, UpstreamUnavailable } from '../src/upstream-session.mjs';

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((ok, bad) => { resolve = ok; reject = bad; });
  return { promise, resolve, reject };
};

function fake() {
  const ready = deferred();
  let connects = 0, calls = 0, closes = 0;
  const client = {
    async connect() { connects++; await ready.promise; },
    async listTools() { calls++; return { tools: [] }; },
    async callTool() { calls++; return 'ok'; },
    async close() { closes++; client.onclose?.(); }
  };
  return { client, transport: {}, ready, counts: () => ({ connects, calls, closes }) };
}

test('concurrent requests await exactly one initialization before dispatch', async () => {
  const f = fake();
  let generations = 0;
  const upstream = reconnectingUpstream(() => { generations++; return f; });
  const calls = [upstream.listTools(), upstream.callTool({ name: 'one' }), upstream.callTool({ name: 'two' })];
  await Promise.resolve();
  assert.equal(generations, 1);
  assert.equal(f.counts().connects, 1);
  assert.equal(f.counts().calls, 0);
  f.ready.resolve();
  await Promise.all(calls);
  assert.equal(f.counts().calls, 3);
  await upstream.close();
});

test('one failed initialization is retried before dispatching the original write once', async () => {
  const a = fake(), b = fake();
  const queue = [a, b];
  const upstream = reconnectingUpstream(() => queue.shift());
  const result = upstream.callTool({ name: 'write' });
  a.ready.reject(new Error('offline'));
  b.ready.resolve();
  assert.equal(await result, 'ok');
  assert.equal(a.counts().calls, 0);
  assert.equal(b.counts().calls, 1);
  await upstream.close();
});

test('two failed handshakes leave a write undispatched', async () => {
  const a = fake(), b = fake();
  const queue = [a, b];
  for (const item of queue) item.client.connect = async () => { throw new Error('offline'); };
  const upstream = reconnectingUpstream(() => queue.shift());
  await assert.rejects(upstream.callTool({ name: 'write' }), e => e instanceof UpstreamUnavailable && !e.dispatched);
  assert.equal(queue.length, 0);
  assert.equal(a.counts().calls + b.counts().calls, 0);
  await upstream.close();
});

test('failed request after side effect is not replayed; next call reconnects', async () => {
  const a = fake(), b = fake();
  let effects = 0;
  a.client.callTool = async () => { effects++; throw new Error('response lost'); };
  const queue = [a, b];
  const upstream = reconnectingUpstream(() => queue.shift());
  a.ready.resolve();
  await assert.rejects(upstream.callTool({ name: 'write' }), e => e.dispatched && /unknown/.test(e.message));
  assert.equal(effects, 1);
  assert.equal(queue.length, 1);
  b.ready.resolve();
  await upstream.listTools();
  assert.equal(effects, 1);
  assert.equal(b.counts().connects, 1);
  await upstream.close();
});

test('retiring a generation does not close another in-flight request', async () => {
  const a = fake(), b = fake(), running = deferred(), started = deferred();
  a.client.callTool = async ({ name }) => {
    if (name === 'slow') { started.resolve(); return running.promise; }
    throw new Error('request failed');
  };
  const queue = [a, b];
  const upstream = reconnectingUpstream(() => queue.shift());
  a.ready.resolve();
  const pending = upstream.callTool({ name: 'slow' });
  await started.promise;
  await assert.rejects(upstream.callTool({ name: 'fail' }));
  assert.equal(a.counts().closes, 0);
  b.ready.resolve();
  await upstream.listTools();
  running.resolve('finished');
  assert.equal(await pending, 'finished');
  await Promise.resolve();
  assert.equal(a.counts().closes, 1);
  await upstream.close();
});

test('transport close invalidates session and shutdown rejects further requests', async () => {
  const a = fake(), b = fake();
  const queue = [a, b];
  const upstream = reconnectingUpstream(() => queue.shift());
  a.ready.resolve();
  await upstream.listTools();
  a.client.onclose();
  b.ready.resolve();
  await upstream.listTools();
  assert.equal(b.counts().connects, 1);
  await upstream.close();
  await assert.rejects(upstream.listTools(), e => !e.dispatched);
});

test('concurrent requests share one retry after a 409 during initialization', async () => {
  const rejected = fake(), recovered = fake();
  const sessions = [rejected, recovered];
  let generations = 0;
  const commands = [];
  const callRecovered = recovered.client.callTool;
  recovered.client.callTool = async (args) => {
    commands.push(args.name);
    return callRecovered(args);
  };
  const upstream = reconnectingUpstream(() => sessions[generations++]);

  try {
    const results = Promise.all([
      upstream.listTools(),
      upstream.callTool({ name: 'first-write' }),
      upstream.callTool({ name: 'second-write' })
    ]);
    await Promise.resolve();
    assert.equal(rejected.counts().connects, 1);
    assert.equal(rejected.counts().calls, 0);

    rejected.ready.reject(new Error('HTTP 409 during initialization'));
    recovered.ready.resolve();
    assert.deepEqual(await results, [{ tools: [] }, 'ok', 'ok']);
    assert.equal(generations, 2);
    assert.equal(rejected.counts().calls, 0);
    assert.equal(recovered.counts().connects, 1);
    assert.equal(recovered.counts().calls, 3);
    assert.deepEqual(commands.sort(), ['first-write', 'second-write']);
  } finally {
    await upstream.close();
  }
  assert.equal(rejected.counts().closes, 1);
  assert.equal(recovered.counts().closes, 1);
});
