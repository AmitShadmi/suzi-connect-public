// Operations that return snapshots. Process output reads advance a cursor.
const snapshotTools = new Set(['list_devices', 'list_dir', 'read_file']);
const transportCodes = new Set(['ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT']);
function isTransportFailure(error) {
  // JSON-RPC server-error numbers are not globally unique. Match SDK transport
  // messages as well so an ordinary RPC denial is never interpreted as a disconnect.
  if (error?.code === -32000 && /connection closed/i.test(error.message)) return true;
  if (error?.code === -32001 && /request timed out/i.test(error.message)) return true;
  return transportCodes.has(error?.code) || transportCodes.has(error?.cause?.code);
}

export class UpstreamUnavailable extends Error {
  constructor(dispatched, cause) {
    super(dispatched
      ? 'The upstream request failed after dispatch; completion is unknown. Verify any side effect before retrying.'
      : 'The private bridge is not ready. No request was dispatched; retry after reconnect.');
    this.name = 'UpstreamUnavailable';
    this.dispatched = dispatched;
    this.transportFailure = isTransportFailure(cause);
    this.rpcCode = cause?.code;
  }
}

export function reconnectingUpstream(create, { log = () => {} } = {}) {
  let current, stopped = false;
  const generations = new Set();

  function closeGeneration(g, force = false) {
    if ((!force && g.active !== 0) || g.closing) return g.closing;
    g.closing = Promise.resolve().then(() => g.client.close()).catch(() => {}).finally(() => generations.delete(g));
    return g.closing;
  }

  function retire(g, reason) {
    if (!g.retired) {
      g.retired = true;
      if (current === g) current = undefined;
      if (reason && !stopped) log(reason);
    }
    closeGeneration(g);
  }

  function getGeneration() {
    if (stopped) throw new UpstreamUnavailable(false);
    if (current) return current;
    const { client, transport } = create();
    const g = { client, active: 0, retired: false };
    current = g;
    generations.add(g);
    client.onclose = () => retire(g, 'upstream closed');
    // Install the generation before connect begins; concurrent callers await the
    // same initialize + notifications/initialized sequence from the SDK.
    g.ready = Promise.resolve().then(() => client.connect(transport, { timeout: 10000 })).catch(() => {
      retire(g, 'upstream initialization failed');
      throw new UpstreamUnavailable(false);
    });
    return g;
  }

  async function invokeOnce(fn) {
    let g, dispatched = false;
    try {
      g = getGeneration();
      g.active++;
      await g.ready;
      if (g.retired || stopped) throw new UpstreamUnavailable(false);
      dispatched = true;
      return await fn(g.client);
    } catch (error) {
      if (g) retire(g, dispatched ? 'upstream request failed' : 'upstream unavailable');
      throw new UpstreamUnavailable(dispatched, error);
    } finally {
      if (g) {
        g.active--;
        if (g.retired) closeGeneration(g);
      }
    }
  }

  async function invoke(fn, snapshot) {
    try {
      return await invokeOnce(fn);
    } catch (error) {
      if (stopped || !(error instanceof UpstreamUnavailable)) throw error;
      if (error.dispatched && !(snapshot && error.transportFailure)) throw error;
      return invokeOnce(fn);
    }
  }

  return {
    listTools: (...args) => invoke(c => c.listTools(...args), true),
    callTool: (...args) => invoke(c => c.callTool(...args), snapshotTools.has(args[0]?.name)),
    async close() {
      stopped = true;
      current = undefined;
      await Promise.all([...generations].map(g => {
        g.retired = true;
        return closeGeneration(g, true);
      }));
    }
  };
}
