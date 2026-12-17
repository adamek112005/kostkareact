// Native-only chooser. Device names are inserted as text, never as HTML.
export function createBluetoothChooser(onSelect, onCancel) {
  const overlay = document.createElement('div');
  Object.assign(overlay.style, { position: 'fixed', inset: '0', zIndex: '2147483647', background: 'rgba(0,0,0,.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' });
  const panel = document.createElement('section');
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-label', 'Choose cube');
  Object.assign(panel.style, { width: '100%', maxWidth: '420px', maxHeight: '75vh', overflow: 'auto', border: '1px solid #62578f', borderRadius: '16px', background: '#111328', color: '#fff', padding: '20px' });
  const title = document.createElement('h2'); title.textContent = 'Choose a cube';
  const message = document.createElement('p'); message.textContent = 'Searching for nearby cubes…';
  const list = document.createElement('div');
  const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Cancel'; cancel.addEventListener('click', onCancel);
  panel.append(title, message, list, cancel); overlay.append(panel); document.body.append(overlay);
  const devices = new Set();
  return {
    add(device) {
      if (devices.has(device.id)) return;
      devices.add(device.id); message.textContent = 'Select your cube:';
      const button = document.createElement('button'); button.type = 'button';
      button.textContent = `${device.name || 'Smart cube'} · ${device.id.slice(-5)}`;
      Object.assign(button.style, { display: 'block', width: '100%', marginBottom: '8px', textAlign: 'left' });
      button.addEventListener('click', () => onSelect(device)); list.append(button);
    },
    close() { overlay.remove(); },
  };
}
