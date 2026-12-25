import HomeIcon from './HomeIcon.jsx';
import { useState } from 'react';

export default function Notice({ children, homeProps, role = 'status', title, icon,
  tone = role === 'alert' ? 'error' : 'info' }) {
  const [visible, setVisible] = useState(true);
  if (!visible || !children) return null;
  const symbol = icon || { success:'Check', warning:'Alert', error:'Alert', info:'Info' }[tone];
  return <div {...homeProps} className="notice" data-tone={tone} role={role}>
    <span className="notice-symbol"><HomeIcon name={symbol} /></span>
    <div className="notice-copy">{title && <strong>{title}</strong>}{children}</div>
    <button type="button" aria-label="Dismiss notification" data-dismiss-notice onClick={() => setVisible(false)}>
      <HomeIcon name="Close" />
    </button>
  </div>;
}

export function CubeNotice({ message, homeProps }) {
  const synced = message === 'Cube position synchronized.';
  const disconnected = message.startsWith('Cube disconnected. ');
  return <Notice homeProps={homeProps} role={synced ? 'status' : 'alert'}
    tone={synced ? 'success' : 'warning'} icon={synced ? 'Check' : disconnected ? 'Bluetooth' : 'Cube'}
    title={disconnected ? 'Cube disconnected' : undefined}>
    {disconnected ? message.slice('Cube disconnected. '.length) : message}
  </Notice>;
}
