import { useEffect } from 'react';
import { startScreenWakeLock } from '../services/screenWakeLock.js';

export function useScreenWakeLock(enabled) {
  useEffect(() => startScreenWakeLock(enabled), [enabled]);
}
