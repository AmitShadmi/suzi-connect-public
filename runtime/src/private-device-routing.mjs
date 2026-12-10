import { deviceOutcome, withOutcome } from './connection-outcome.mjs';
import { UpstreamUnavailable } from './upstream-session.mjs';

const legacyDevice = 'hermes-vm';
const targetDescription = 'Exact paired device ID from list_devices. Use the target chosen in this conversation.';

export function privateDeviceRouting(setting) {
  // Read only from the private launcher's environment, never from an MCP request.
  const legacy = setting === undefined;
  const ids = legacy ? [legacyDevice] : setting.split(',').map(id => id.trim());
  if (ids.some(id => !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id))) {
    throw new Error('Invalid device ID in SUZI_CONTROL_DEVICES.');
  }
  const allowed = new Set(ids);
  return {
    describe(tool) {
      const { device: _upstreamDevice, ...properties } = tool.inputSchema.properties ?? {};
      const required = (tool.inputSchema.required ?? []).filter(key => key !== 'device');
      if (!legacy && tool.name !== 'list_devices') {
        properties.device = { type: 'string', enum: [...allowed], description: targetDescription };
        required.push('device');
      }
      return { ...tool, inputSchema: { ...tool.inputSchema, properties, required, additionalProperties: false } };
    },

    visible(rows) {
      if (!Array.isArray(rows)) throw new Error('Invalid device list from the private hub.');
      return rows.filter(row => row && allowed.has(row.device));
    },

    target(args) {
      if (legacy) {
        if (Object.hasOwn(args, 'device')) throw new Error('Only the local VM device is available here.');
        return legacyDevice;
      }
      if (!Object.hasOwn(args, 'device') || !allowed.has(args.device)) {
        throw new Error('Select an authorized device ID from list_devices.');
      }
      return args.device;
    }
  };
}

const failure = message => ({ isError: true, content: [{ type: 'text', text: message }] });

export async function callDeviceTool(routing, upstream, name, args) {
  let device;
  if (name === 'list_devices') {
    if (Object.keys(args).length) return failure('list_devices takes no arguments.');
  } else {
    try {
      device = routing.target(args);
    } catch (error) {
      return withOutcome(failure(error.message), 'device_selection_required');
    }
  }

  try {
    if (name === 'list_devices') {
      const result = await upstream.callTool({ name, arguments: {} });
      if (result.isError) return failure('Could not query device status.');
      const rows = routing.visible(JSON.parse(result.content[0].text));
      return { content: [{ type: 'text', text: JSON.stringify(rows) }] };
    }
    const result = await upstream.callTool({ name, arguments: { ...args, device } }, undefined, { timeout: 640000 });
    return deviceOutcome(name, result);
  } catch (error) {
    if (error instanceof UpstreamUnavailable) {
      if (!error.dispatched) return withOutcome(failure(error.message), 'not_dispatched');
      if (error.rpcCode === -32602) return withOutcome(failure('The hub rejected the tool arguments.'), 'invalid_arguments');
      if (error.rpcCode === -32601) return withOutcome(failure('This tool is unavailable on the connected hub.'), 'tool_unavailable');
      if (['list_devices', 'list_dir', 'read_file'].includes(name)) {
        return withOutcome(failure('No fresh result from the device. Recheck the same device connection.'), 'read_unavailable');
      }
      return withOutcome(failure(error.message), 'completion_unknown');
    }
    return failure('The private bridge could not complete the request. If a side effect may have started, verify it before retrying.');
  }
}
