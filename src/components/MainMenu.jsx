import { UPDATE_APK_URL } from '../domain/appUpdates.js';

export function SlidersIcon({ className = '' }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 6h3m4 0h9M4 12h9m4 0h3M4 18h3m4 0h9"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="18" r="2"/></svg>;
}

function MenuIcon({ name }) {
  if (name === 'personalization') return <SlidersIcon className="main-menu-icon" />;
  if (name === 'account') return <svg className="main-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2z"/></svg>;
  if (name === 'download') return <svg className="main-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" /></svg>;
  return <svg className="main-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.2 13.4a7.7 7.7 0 0 0 0-2.8l1.5-1.2-1.5-2.6-1.8.7a8.3 8.3 0 0 0-2.4-1.4l-.3-1.9h-3l-.3 1.9a8.3 8.3 0 0 0-2.4 1.4l-1.8-.7-1.5 2.6 1.5 1.2a7.7 7.7 0 0 0 0 2.8l-1.5 1.2 1.5 2.6 1.8-.7a8.3 8.3 0 0 0 2.4 1.4l.3 1.9h3l.3-1.9a8.3 8.3 0 0 0 2.4-1.4l1.8.7 1.5-2.6z" transform="translate(-1.5 -1.5) scale(1.13)"/></svg>;
}

const items = [
  { id: 'account', title: 'Account', description: 'Account and sync' },
  { id: 'settings', title: 'Settings', description: 'Cube, timer and diagnostics' },
  { id: 'personalization', title: 'Personalization', description: 'Themes, colors and layout' },
  { id: 'download', title: 'Download app', description: 'Download Cubert for Android', href: UPDATE_APK_URL },
];

export default function MainMenu({ onSelect }) {
  return <div className="main-menu-grid">{items.map(item => {
    const Tile = item.href ? 'a' : 'button';
    const props = item.href ? { href: item.href } : { type: 'button', onClick: () => onSelect(item.id) };
    return <Tile {...props} className="main-menu-tile" key={item.id}><span className="main-menu-icon-wrap"><MenuIcon name={item.id} /></span><span className="main-menu-copy"><strong>{item.title}</strong><span>{item.description}</span></span><svg className="main-menu-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></Tile>;
  })}</div>;
}
