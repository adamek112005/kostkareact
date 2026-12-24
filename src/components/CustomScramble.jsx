import { useCallback, useEffect, useRef, useState } from 'react';
import Modal from './Modal.jsx';
import HomeIcon from './HomeIcon.jsx';
import MoveKeyboard from './MoveKeyboard.jsx';
import Cube2D from './Cube2D.jsx';
import { scrambleKeyError } from '../domain/moveKeyboard.js';
import { scrambleState } from '../domain/scramble.js';
import { MAX_SCRAMBLE_MOVES } from '../domain/customScramble.js';

export default function CustomScramble({ timer, onClose }) {
  const [text,setText] = useState('');
  const [following,setFollowing] = useState(false);
  const [error,setError] = useState('');
  const output = useRef(null);
  const moves = timer.followMoves;
  const connected = timer.status === 'connected';
  const lost = following && (!connected || !moves || timer.needsReset);
  const close = useCallback(() => {
    timer.cancelFollow();
    onClose();
  },[timer.cancelFollow,onClose]);
  useEffect(() => {
    if (output.current) output.current.scrollTop = output.current.scrollHeight;
  }, [moves]);
  function follow() {
    const problem = timer.beginFollow();
    setError(problem || '');
    if (!problem) setFollowing(true);
  }
  function confirm() {
    if (!following && scrambleKeyError(text)) return setError(scrambleKeyError(text));
    const problem = timer.confirmCustom(text,following);
    if (problem) setError(problem);
    else onClose();
  }
  const tooLong = moves?.length > MAX_SCRAMBLE_MOVES;
  const message = lost ? 'Recording interrupted. Reconnect or reset your cube and try again.'
    : tooLong ? 'Recording limit reached. Cancel and start again.' : error;
  return <Modal title="Custom scramble" className={following ? 'custom-scramble' : 'custom-scramble move-dialog'} onClose={close}>
    <div className="scramble-modes">
      <button aria-pressed={!following} onClick={() => {
        if (!following) return;
        timer.cancelFollow();
        setFollowing(false);
        setError('');
      }}><HomeIcon name="Pencil" />Enter moves</button>
      <button aria-pressed={following} disabled={!connected || following || timer.syncing} onClick={follow}>
        <HomeIcon name="Bluetooth" />Follow moves
      </button>
    </div>
    {following ? <>
      <p>Turn your cube, then confirm. Start solving when the timer is ready.</p>
      <strong>{moves?.length ?? 0} moves</strong>
      <div className="recorded-scramble" ref={output} tabIndex={0}>{moves?.join(' ') || 'Waiting for moves…'}</div>
    </> : <>
      <MoveKeyboard value={text} onChange={next => { setText(next); setError(''); }}>
        <div className="mk-preview">{scrambleKeyError(text) || <Cube2D facelets={scrambleState(text)}/>}</div>
      </MoveKeyboard>
    </>}
    {message && <p className="error" role="alert">{message}</p>}
    <div className="disconnect-actions">
      <button onClick={close}>Cancel</button>
      <button className="confirm-scramble" disabled={lost || tooLong || (following ? !moves?.length : !text.trim())}
        onClick={confirm}>{following ? 'Confirm' : 'Use scramble'}</button>
    </div>
  </Modal>;
}
