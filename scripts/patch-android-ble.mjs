// Changes to Capgo BluetoothLowEnergyPlugin.java are subject to MPL 2.0.
// https://mozilla.org/MPL/2.0/  Keep the original plugin and API for Capacitor.
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../node_modules/@capgo/capacitor-bluetooth-low-energy/', import.meta.url);
const file = new URL('android/src/main/java/ee/forgr/plugin/bluetooth_low_energy/BluetoothLowEnergyPlugin.java', root);
if (JSON.parse(readFileSync(new URL('package.json', root))).version !== '9.0.0') throw new Error('Review Cubert BLE patch for this plugin version.');
const previous = '// Cubert BLE callbacks v1 (MPL-2.0)';
const marker = '// Cubert BLE callbacks v2 (MPL-2.0)';
let code = readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
if (code.includes(marker)) process.exit(0);
function edit(before, after, count = 1) {
  if (code.split(before).length !== count + 1) throw new Error('Unexpected BLE source near ' + before);
  code = code.replaceAll(before, after);
}

// RSSI has a dedicated callback slot. Ignore obsolete GATT instances and
// settle a missing callback before the JS queue's optional read times out.
edit('private PluginCall pendingRssiCall;', 'private final java.util.concurrent.atomic.AtomicReference<PluginCall> rssiRead = new java.util.concurrent.atomic.AtomicReference<>();');
edit(`        pendingRssiCall = call;
        try {
            gatt.readRemoteRssi();
        } catch (SecurityException e) {
            call.reject("Permission denied: " + e.getMessage());
        }`, `        if (!rssiRead.compareAndSet(null, call)) { call.reject("RSSI busy"); return; }
        try {
            if (!gatt.readRemoteRssi()) {
                if (rssiRead.compareAndSet(call, null)) call.reject("RSSI unavailable");
                return;
            }
            scanHandler.postDelayed(() -> {
                if (rssiRead.compareAndSet(call, null)) call.reject("RSSI timed out");
            }, 500);
        } catch (SecurityException e) {
            if (rssiRead.compareAndSet(call, null)) call.reject("RSSI permission denied");
        }`);
edit('            if (pendingRssiCall != null) {', `            if (connectedGatts.get(gatt.getDevice().getAddress()) != gatt) return;
            PluginCall pendingRssiCall = rssiRead.getAndSet(null);
            if (pendingRssiCall != null) {`);
edit('                pendingRssiCall = null;\n', '');
if (code.includes(previous)) {
  writeFileSync(file, code.replace(previous, marker));
  process.exit(0);
}

// This app connects to one cube. Ignore callbacks from an obsolete GATT
// instance, even on a reconnect to the very same address.
edit('private final Map<String, BluetoothGatt> connectedGatts = new HashMap<>();',
     'private final Map<String, BluetoothGatt> connectedGatts = new java.util.concurrent.ConcurrentHashMap<>();');
edit('connectedGatts.put(deviceId, gatt);', `if (gatt == null) { pendingConnectCall = null; call.reject("GATT connection failed"); return; }
            connectedGatts.put(deviceId, gatt);
            scanHandler.postDelayed(() -> {
                if (pendingConnectCall != call || connectedGatts.get(deviceId) != gatt) return;
                pendingConnectCall = null;
                connectedGatts.remove(deviceId);
                gatt.close();
                call.reject("GATT connection timed out");
            }, 12000);`);
edit('if (newState == BluetoothProfile.STATE_CONNECTED) {', `if (connectedGatts.get(deviceId) != gatt) return;
            if (newState == BluetoothProfile.STATE_CONNECTED) {`);
const pending = ['Connect', 'Discover', 'Write', 'Read', 'Notify', 'ReadDescriptor', 'WriteDescriptor'];
const rejectPending = pending.map(name => 'if (pending' + name + 'Call != null) { pending' + name + 'Call.reject("GATT disconnected: " + status); pending' + name + 'Call = null; }').join('\n                ');
edit('                notifyListeners("deviceDisconnected", event);', `                event.put("status", status);
                event.put("source", "bluetooth");
                notifyListeners("deviceDisconnected", event);
                ${rejectPending}
                gatt.close();`);
edit('        event.put("deviceId", deviceId);\n        notifyListeners("deviceDisconnected", event);',
     '        event.put("deviceId", deviceId);\n        event.put("source", "local");\n        notifyListeners("deviceDisconnected", event);');

// Android 13+ provides the notification bytes directly. Keep the legacy
// callback on older phones. Timestamp before entering the WebView queue.
const signature = 'public void onCharacteristicChanged(BluetoothGatt gatt, BluetoothGattCharacteristic characteristic) {';
edit(signature, `${signature}
            emitValue(gatt, characteristic, characteristic.getValue());
        }

        @Override
        public void onCharacteristicChanged(BluetoothGatt gatt, BluetoothGattCharacteristic characteristic, byte[] value) {
            emitValue(gatt, characteristic, value);
        }

        private void emitValue(BluetoothGatt gatt, BluetoothGattCharacteristic characteristic, byte[] value) {
            if (value == null || connectedGatts.get(gatt.getDevice().getAddress()) != gatt) return;
            final long receivedMs = android.os.SystemClock.elapsedRealtime();`);
edit('event.put("value", bytesToJsArray(characteristic.getValue()));', `event.put("value", bytesToJsArray(value));
            event.put("receivedMs", receivedMs);`);

// A false return means the operation never started. Waiting for its callback
// would stall all following reads/writes and eventually cause a false timeout.
for (const [operation, slot, count = 1] of [
  ['discoverServices()', 'Discover'], ['readCharacteristic(characteristic)', 'Read'],
  ['writeCharacteristic(characteristic)', 'Write'], ['readDescriptor(descriptor)', 'ReadDescriptor'],
  ['writeDescriptor(descriptor)', 'Notify', 2], ['writeDescriptor(descriptor)', 'WriteDescriptor'],
]) {
  const spacing = slot === 'Notify' ? '                ' : '            ';
  const call = 'gatt.' + operation;
  const prefix = 'pending' + slot + 'Call = call;\n' + (['Discover','Read','ReadDescriptor'].includes(slot) ? '        try {\n' : '') + spacing;
  edit(prefix + call + ';', prefix + 'if (!' + call + ') { pending' + slot + 'Call = null; call.reject("GATT ' + slot + ' did not start"); }', count);
}
for (const setting of ['true', 'false']) {
  const call = 'gatt.setCharacteristicNotification(characteristic, ' + setting + ')';
  edit(call + ';', 'if (!' + call + ') { call.reject("GATT notification change did not start"); return; }');
}
for (const name of ['ServicesDiscovered', 'CharacteristicRead', 'CharacteristicWrite', 'DescriptorRead', 'DescriptorWrite']) {
  const signature = code.split('\n').find(line => line.includes('void on' + name + '(BluetoothGatt gatt,'));
  edit(signature, signature + '\n            if (connectedGatts.get(gatt.getDevice().getAddress()) != gatt) return;');
}
writeFileSync(file, marker + '\n' + code);
