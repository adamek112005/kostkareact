import Modal from './Modal.jsx';
import { lazy, Suspense } from 'react';
import { SOLVED_FACELETS } from '../domain/cubeEngine.js';

const stayOpen = () => {};
const subscribeNoMoves = () => () => {};
const Cube3D = lazy(() => import('./Cube3D.jsx'));

export default function CubeInactivityDialog({ seconds, onConfirm, onDisconnect, running }) {
  return <Modal title="Are you still here?" onClose={stayOpen} showHeader={false} className="inactivity-window" backdropClassName="inactivity-backdrop">
    <div className="inactivity-cubert"><Suspense fallback={<div className="inactivity-cubert-loading" />}><Cube3D facelets={SOLVED_FACELETS} subscribeMoves={subscribeNoMoves} texture="cubert" mood="yawning" interactive={false} /></Suspense></div>
    <h2>Are you still here?</h2>
    <div className="idle-countdown"><span>Cube disconnects in</span>
      <strong style={{ '--remaining': Math.max(0, Math.min(1, seconds / 30)) }}>{seconds}s</strong></div>
    {running && <p>The current solve will be marked DNF.</p>}
    <div className="inactivity-actions"><button className="inactivity-yes" onClick={onConfirm}>Yes</button><button className="inactivity-disconnect" onClick={onDisconnect}>Disconnect</button></div>
  </Modal>;
}
