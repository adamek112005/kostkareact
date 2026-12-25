// Adapter for the drivers in our pinned smartcube-web-bluetooth revision.
// Keep the library's packet decoding and explicit disconnect messages. Serial
// ordering and missing-history retries belong to the timer, including snapshots.
function generation(connection) {
  if (connection.chrMoves && connection.chrState) return 1;
  const command = connection.driver?.createCommandMessage?.({ type: 'REQUEST_FACELETS' });
  if (command?.[0] === 0x68) return 3;
  if (command?.[0] === 0xdd) return 4;
  if (command?.[0] === 0x04) return 2;
  return null;
}

export function installGanMoveStream(connection, record, resumeSerial = null) {
  const gen = generation(connection);
  const driver = connection.driver;
  const transport = { generation: gen };
  const supportsHistory = gen === 3 || gen === 4;
  // During a same-device recovery only, let the decoder pass turns received
  // before the position reply. The recovery buffer verifies them before use.
  if ((supportsHistory || gen === 2) && Number.isInteger(resumeSerial) && resumeSerial >= 0 && resumeSerial < 256 && driver?.lastSerial === -1) {
    driver.lastSerial = resumeSerial;
    record('rejoin_decoder_seeded', { serial: resumeSerial, generation: gen });
  }
  if (supportsHistory) {
    if (!Array.isArray(driver.moveBuffer) || !['evictMoveBuffer', 'injectMissedMoveToBuffer', 'checkIfMoveMissed', 'requestMoveHistory'].every(k => typeof driver[k] === 'function')) {
      throw new Error('Unsupported Bluetooth driver revision.');
    }
    // Drain every decoded frame immediately, even when a lower serial is
    // missing. Never leave a stale head blocking the driver's 16-entry FIFO.
    driver.evictMoveBuffer = function () { return this.moveBuffer.splice(0); };
    driver.injectMissedMoveToBuffer = function (move) { this.moveBuffer.push({ ...move, fromHistory: true }); };
    driver.checkIfMoveMissed = () => {};
    transport.requestHistory = (start, count) => {
      // The response covers pairs in descending order. Ask for the oldest
      // missing part first. Never request across the 255 -> 0 hardware edge.
      const last = Math.min(255, (start & ~1) + 15, start + count - 1) | 1;
      return driver.requestMoveHistory(connection, last, last - (start & ~1) + 1);
    };
  }
  record('protocol', { generation: gen, history: supportsHistory, polling: gen === 1 });
  const decrypt = connection.encrypter?.decrypt;
  if (typeof decrypt === 'function') {
    connection.encrypter.decrypt = function (bytes) {
      try { return decrypt.call(this, bytes); }
      catch (error) {
        record('packet_rejected', { reason: 'decode_bytes', error: error?.name || 'Error' });
        throw error;
      }
    };
  }
  if (gen === 1 && typeof connection.schedulePoll === 'function') {
    const schedule = connection.schedulePoll;
    connection.schedulePoll = function (delay) {
      // Only six turns can be recovered by the next successful poll.
      // A one-second pause on the first read error can overrun that window.
      if (this.pollFailures && !this.teardown) {
        delay = Math.min(delay, 60 * 2 ** Math.min(this.pollFailures - 1, 6));
        record('poll_failed', { failures: this.pollFailures, retryMs: delay });
      }
      return schedule.call(this, delay);
    };
  }
  if (!driver?.handleStateEvent) return transport;

  const validate = connection.validateDecrypted;
  if (typeof validate === 'function') {
    connection.validateDecrypted = function (bytes) {
      const valid = validate.call(this, bytes);
      if (!valid) record('packet_rejected', { reason: 'validation', size: bytes.length });
      return valid;
    };
  }
  const decode = driver.handleStateEvent;
  const missingGen2 = new Set();
  let rebase = false;
  if (gen === 2) transport.reset = () => {
    // The following position establishes the new counter baseline.
    missingGen2.clear();
    rebase = true;
  };
  driver.handleStateEvent = async function (raw, bytes) {
    const nativeTime = connection.stateCharacteristic?.nativeReceiptTime;
    try {
      if (rebase && bytes[0] >> 4 === 4) {
        this.lastSerial = -1;
        this.lastMoveTimestamp = this.cubeTimestamp = 0;
        rebase = false;
      }
      // Gen2 expands up to seven previous turns. A stale packet must not
      // rewind its internal counter and add the same elapsed durations twice.
      if (gen === 2 && bytes[0] >> 4 === 2 && this.lastSerial !== -1) {
        const serial = ((bytes[0] & 15) << 4) | (bytes[1] >> 4);
        const ahead = (serial - this.lastSerial) & 255;
        if (ahead > 128) {
          // A delayed frame can fill a hole older than the seven turns in
          // the latest frame. Decode it without rewinding the live clock.
          if (missingGen2.size) {
            const copy = Object.create(this);
            copy.lastSerial = (serial - 7) & 255;
            const older = await decode.call(copy, raw, bytes);
            const recovered = older.filter(event => missingGen2.delete(event.serial));
            if (recovered.length) return recovered.map(event => ({ ...event, localTimestamp: null, cubeTimestamp: null }));
          }
          record('packet_rejected', { reason: 'old_gen2_frame', serial });
          return [];
        }
        for (const k of missingGen2) if (((serial - k) & 255) >= 128) missingGen2.delete(k);
        for (let i = 1; i <= ahead - 7; i++) missingGen2.add((this.lastSerial + i) & 255);
      }
      const events = await decode.call(this, raw, bytes);
      if (Number.isFinite(nativeTime)) {
        for (const event of events) {
          if (event.type === 'MOVE' && Number.isFinite(event.localTimestamp)) event.localTimestamp = nativeTime;
        }
      }
      if (!events.length && ((supportsHistory && bytes[gen === 3 ? 1 : 0] === 1) || (gen === 2 && bytes[0] >> 4 === 2))) {
        record('packet_rejected', { reason: this.lastSerial === -1 ? 'before_first_position' : 'empty_move_frame' });
      }
      return events;
    } catch (error) {
      record('packet_rejected', { reason: 'decode', error: error?.name || 'Error' });
      return [];
    }
  };
  return transport;
}
