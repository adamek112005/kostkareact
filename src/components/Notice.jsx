import { useState } from 'react';

export default function Notice({ children, homeProps, role = 'status' }) {
  const [visible, setVisible] = useState(true);
  if (!visible || !children) return null;
  return <div {...homeProps} className="notice" role={role}><span>{children}</span><button onClick={() => setVisible(false)}>Hide</button></div>;
}
