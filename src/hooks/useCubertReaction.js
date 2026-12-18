import { useEffect, useRef, useState } from 'react';
import { solveReaction } from '../domain/cubertReactions.js';

export function useCubertReaction(solve, solves, status, phase) {
  const previous = useRef(null);
  const [reaction, setReaction] = useState(null);
  useEffect(() => {
    if (status === 'disconnected' || phase === 'running') {
      setReaction(current => phase === 'running' || !current?.manual ? null : current);
    }
    if (!solve || previous.current === solve.id) return;
    previous.current = solve.id;
    const mood = solveReaction(solve, solves);
    if (mood && (status !== 'disconnected' || solve.manual)) {
      setReaction({ mood, manual: Boolean(solve.manual) });
    }
  }, [solve, solves, status, phase]);
  useEffect(() => {
    if (!reaction) return;
    const timeout = setTimeout(() => setReaction(null), 5500);
    return () => clearTimeout(timeout);
  }, [reaction]);
  return reaction;
}
