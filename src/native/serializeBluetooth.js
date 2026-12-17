// Android GATT operations must not overlap. The native plugin keeps pending
// callbacks in single slots, so a second operation could otherwise replace one.
export function serializeBluetooth(plugin, { timeoutMs = 12000 } = {}) {
  const operations = new Set(['discoverServices', 'readCharacteristic', 'writeCharacteristic', 'startCharacteristicNotifications', 'stopCharacteristicNotifications', 'readDescriptor', 'writeDescriptor']);
  let tail = Promise.resolve(), broken = false;
  return new Proxy(plugin, {
    get(target, key) {
      if (key === 'connect') return async options => { await tail.catch(() => {}); broken = false; return target.connect(options); };
      const value = target[key];
      if (!operations.has(key) || typeof value !== 'function') return typeof value === 'function' ? value.bind(target) : value;
      return options => {
        const run = async () => {
          if (broken) throw new Error('Bluetooth operation timed out; reconnect the cube.');
          let timer;
          try {
            return await Promise.race([
              value.call(target, options),
              new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Bluetooth operation timed out; reconnect the cube.')), timeoutMs); }),
            ]);
          } catch (error) {
            if (error?.message === 'Bluetooth operation timed out; reconnect the cube.') {
              broken = true;
              void Promise.resolve(target.disconnect({ deviceId: options.deviceId })).catch(() => {});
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
