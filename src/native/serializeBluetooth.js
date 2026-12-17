// Android GATT operations must not overlap. The native plugin keeps pending
// callbacks in single slots, so a second operation could otherwise replace one.
export function serializeBluetooth(plugin, { timeoutMs = 12000 } = {}) {
  const operations = new Set(['discoverServices', 'readCharacteristic', 'writeCharacteristic', 'startCharacteristicNotifications', 'stopCharacteristicNotifications', 'readDescriptor', 'writeDescriptor']);
  let tail = Promise.resolve(), blocked = null, lastPacket = null;
  return new Proxy(plugin, {
    get(target, key) {
      if (key === 'addListener') return (name, handler) => target.addListener(name, event => {
        if (name === 'characteristicChanged') lastPacket = { deviceId: event.deviceId, at: performance.now() };
        handler(event);
      });
      if (key === 'connect') return async options => {
        await tail.catch(() => {});
        blocked = lastPacket = null;
        return target.connect(options);
      };
      const value = target[key];
      if (!operations.has(key) || typeof value !== 'function') return typeof value === 'function' ? value.bind(target) : value;
      return options => {
        const run = async () => {
          if (blocked) throw new Error('A previous Bluetooth operation has not completed.');
          const started = performance.now();
          const operation = Promise.resolve(value.call(target, options));
          let timer;
          try {
            return await Promise.race([
              operation,
              new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Bluetooth operation timed out; reconnect the cube.')), timeoutMs); }),
            ]);
          } catch (error) {
            if (error?.message === 'Bluetooth operation timed out; reconnect the cube.') {
              // Never overlap writes after a timeout. A live notification
              // stream can continue while we wait for the late callback.
              blocked = operation;
              const release = () => { if (blocked === operation) blocked = null; };
              operation.then(release, release);
              if (!lastPacket || lastPacket.deviceId !== options.deviceId || lastPacket.at < started || performance.now() - lastPacket.at > 3000) {
                void Promise.resolve(target.disconnect({ deviceId: options.deviceId })).catch(() => {});
              }
            }
            throw error;
          } finally { clearTimeout(timer); }
        };
        const result = tail.then(run, run);
        tail = result.catch(() => {});
        return result;
      };
    },
  });
}
