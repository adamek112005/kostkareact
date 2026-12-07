import { useState } from 'react';
import Modal from './Modal.jsx';
import { forgetCube, normalizeMac, readSavedCubes, saveCube } from '../services/cubeRegistry.js';

export default function CubePicker({ onClose, onConnect }) {
  const [cubes, setCubes] = useState(readSavedCubes);
  const [error, setError] = useState('');

  function editMac(cube) {
    const input = window.prompt(`Bluetooth MAC address for ${cube.name}:`, cube.mac);
    if (input === null) return;
    const mac = normalizeMac(input);
    if (!mac) { setError('Enter a valid Bluetooth MAC address, for example AA:BB:CC:DD:EE:FF.'); return; }
    if (!saveCube(cube, mac)) { setError('Could not save this address on this device.'); return; }
    setError('');
    setCubes(readSavedCubes());
  }

  function forget(cube) {
    if (!forgetCube(cube.id)) { setError('Could not remove this cube from the list.'); return; }
    setError('');
    setCubes(readSavedCubes());
  }

  return <Modal title="Choose a cube" onClose={onClose}>
    <p className="cube-picker-note">Select the same cube in the Bluetooth window that opens next.</p>
    {error && <p className="cube-picker-error" role="alert">{error}</p>}
    {cubes.length > 0 && <ul className="cube-picker-list">{cubes.map(cube => <li key={cube.id}>
      <div className="cube-picker-info"><strong>{cube.name}</strong><span>{cube.mac}</span></div>
      <div className="cube-picker-actions"><button onClick={() => onConnect(cube.id)}>Connect</button><button onClick={() => editMac(cube)}>Edit MAC</button><button onClick={() => forget(cube)}>Forget</button></div>
    </li>)}</ul>}
    {!cubes.length && <p className="cube-picker-note">No saved cubes yet. Connect a cube to add it to this list.</p>}
    <button className="cube-picker-new" onClick={() => onConnect(null)}>{cubes.length ? 'Find another cube' : 'Find a cube'}</button>
  </Modal>;
}
