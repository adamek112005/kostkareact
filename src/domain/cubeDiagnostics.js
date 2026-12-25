// Bounded ring plus totals that survive eviction. No raw packets or identifiers.
function counters() {
  return {
    received: 0, processed: 0, recovered: 0, missingBothClocks: 0,
    rejectedMoves: 0, rejectedPackets: 0, resolvedGaps: 0, unresolvedGaps: 0,
    maxQueue: 0, maxQueueDelayMs: 0, estimatedSolveTimes: 0, disconnects: 0,
    clockRegressions: 0, resumeAttempts: 0, successfulResumes: 0, failedResumes: 0, resumedTurns: 0, signalSamples: 0,
    pollFailures: 0, historyWriteFailures: 0, reconnects: 0, reconnectFailures: 0, restoredClocks: 0,
  };
}

export function createCubeDiagnostics({ limit = 1000, now = () => Date.now() } = {}) {
  let entries = [];
  let discarded = 0;
  let summary = counters();
  return {
    record(type, details = {}) {
      const entry = { time: new Date(now()).toISOString(), type };
      for (const [key, value] of Object.entries(details)) {
        if (/^(deviceId|deviceName|mac|deviceMAC|packet|rawData)$/i.test(key)) continue;
        if (value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) entry[key] = value;
        else if (typeof value === 'string') entry[key] = value.replace(/\b(?:[\da-f]{2}[:-]){5}[\da-f]{2}\b/gi, '[redacted]').slice(0, 120);
      }
      switch (type) {
        case 'protocol':
          summary.generation = entry.generation;
          summary.lastRssiDbm = summary.lastBatteryLevel = null;
          break;
        case 'signal_sample': summary.signalSamples++; summary.lastRssiDbm = entry.rssiDbm; break;
        case 'cube_clock_regression':
          summary.clockRegressions++;
          summary.lastClockBefore = entry.previous;
          summary.lastClockAfter = entry.current;
          break;
        case 'rejoin_started': summary.resumeAttempts++; break;
        case 'rejoin_verified':
          summary.successfulResumes++;
          summary.resumedTurns += entry.turns || 0;
          summary.lastRejoin = 'verified';
          break;
        case 'rejoin_failed': summary.failedResumes++; summary.lastRejoin = entry.reason; break;
        case 'battery':
          if (entry.level != null && entry.level >= 0 && entry.level <= 100) summary.lastBatteryLevel = entry.level;
          break;
        case 'connect_success': if (entry.reconnect) summary.reconnects++; break;
        case 'connect_failed': if (entry.reconnect) summary.reconnectFailures++; break;
        case 'poll_failed': summary.pollFailures++; break;
        case 'move_clock_restored': summary.restoredClocks++; break;
        case 'history_write_failed': summary.historyWriteFailures++; break;
        case 'move_received':
          summary.received++;
          if (entry.localTimestamp == null && entry.cubeTimestamp == null) summary.missingBothClocks++;
          break;
        case 'move_processed':
          summary.processed++;
          if (entry.recovered) summary.recovered++;
          summary.maxQueueDelayMs = Math.max(summary.maxQueueDelayMs, entry.lagMs || 0);
          break;
        case 'move_queued': summary.maxQueue = Math.max(summary.maxQueue, entry.pending || 0); break;
        case 'solve_timing': summary.estimatedSolveTimes += entry.estimated || 0; break;
        case 'move_rejected': summary.rejectedMoves++; break;
        case 'packet_rejected': summary.rejectedPackets++; break;
        case 'move_gap_resolved': summary.resolvedGaps++; break;
        case 'facelets_gap_timeout':
        case 'move_gap_timeout': summary.unresolvedGaps++; break;
        case 'disconnect': summary.disconnects++; summary.lastDisconnect = entry.reason; break;
        case 'gatt_disconnect_event':
          summary.lastGattStatus = entry.gattStatus ?? null;
          summary.lastLinkSource = entry.linkSource ?? entry.source;
          summary.lastSignalGapMs = entry.sinceRawNotificationMs ?? null;
          summary.lastBridgeDelayMs = entry.maxBridgeDelayMs ?? null;
          summary.disconnectRssiDbm = entry.rssiDbm ?? null;
          summary.disconnectRssiAgeMs = entry.rssiAgeMs ?? null;
          summary.disconnectBatteryLevel = entry.batteryLevel ?? null;
          summary.disconnectBatteryAgeMs = entry.batteryAgeMs ?? null;
          break;
      }
      if (entries.length < limit) entries.push(entry);
      else if (limit > 0) entries[discarded++ % limit] = entry;
    },
    snapshot() {
      const start = limit ? discarded % limit : 0;
      return { format: 'cube-diagnostics', version: 1, discarded, summary: { ...summary },
        entries: entries.slice(start).concat(entries.slice(0, start)).map(entry => ({ ...entry })) };
    },
    clear() { entries = []; discarded = 0; summary = counters(); },
  };
}
