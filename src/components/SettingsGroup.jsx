import { useLocalFlag } from '../hooks/useLocalFlag.js';
import HomeIcon from './HomeIcon.jsx';

export default function SettingsGroup({ id, title, icon, preview, children }) {
  const [open, setOpen] = useLocalFlag('cube_settings_open_' + id);
  const panel = 'settings-' + id + '-panel';
  return <section className={icon ? 'settings-group' : 'shortcut-group'}>
    <h3 className="settings-group-heading">
      <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
        {icon}
        <span>{title}</span>
        {preview}
        <HomeIcon name="Chevron" reverse />
      </button>
    </h3>
    <div id={panel} hidden={!open}>{children}</div>
  </section>;
}
