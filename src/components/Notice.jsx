import HomeIcon from './HomeIcon.jsx';
import { useState } from 'react';

export default function Notice({ children, homeProps, role = 'status' }) {
  const [visible, setVisible] = useState(true);
  if (!visible || !children) return null;
  return <div {...homeProps} className="notice" role={role}><HomeIcon name={role === 'alert' ? 'Alert' : 'Info'} /><span>{children}</span><button type="button" data-dismiss-notice onClick={() => setVisible(false)}>Hide</button></div>;
}
