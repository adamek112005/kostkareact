import { Capacitor } from '@capacitor/core';
import { UPDATE_APK_URL } from '../domain/appUpdates.js';

export function SlidersIcon({ className = '' }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 6h3m4 0h9M4 12h9m4 0h3M4 18h3m4 0h9"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="18" r="2"/></svg>;
}

function MenuIcon({ name }) {
  if (name === 'layout') return <svg className="main-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></svg>;
  if (name === 'personalization') return <svg className="main-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 22a10 10 0 0 1 0-20c5.5 0 10 3.8 10 8.5a5 5 0 0 1-5 5h-2.3a1.8 1.8 0 0 0-1.4 2.9l.3.4A1.8 1.8 0 0 1 12.2 22z"/><circle cx="7.5" cy="10" r=".8" fill="currentColor" stroke="none"/><circle cx="10.5" cy="6.8" r=".8" fill="currentColor" stroke="none"/><circle cx="14.7" cy="7" r=".8" fill="currentColor" stroke="none"/><circle cx="17.5" cy="10.2" r=".8" fill="currentColor" stroke="none"/></svg>;
  if (name === 'account') return <svg className="main-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2z"/></svg>;
  if (name === 'download') return <svg className="main-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" /></svg>;
  return <svg className="main-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="6.7"/><circle cx="12" cy="12" r="2.7"/><path d="M12 2.7v2.6M12 18.7v2.6M2.7 12h2.6M18.7 12h2.6M5.42 5.42l1.84 1.84m9.48 9.48 1.84 1.84M18.58 5.42l-1.84 1.84m-9.48 9.48-1.84 1.84" strokeWidth="2.6"/></svg>;
}

const items = [
  { id: 'account', title: 'Account', description: 'Account and sync' },
  { id: 'settings', title: 'Settings', description: 'Cube, timer and diagnostics' },
  { id: 'personalization', title: 'Personalization', description: 'Themes, text and backgrounds' },
  { id: 'layout', title: 'Edit home screen', description: 'Layout, timer and tiles' },
  { id: 'download', title: 'Download app', description: 'Download Cubert for Android', href: UPDATE_APK_URL },
];

export default function MainMenu({ onSelect }) {
  const isInstalled = Capacitor.isNativePlatform()
    || globalThis.window?.matchMedia?.('(display-mode: standalone)').matches
    || globalThis.navigator?.standalone === true;
  return <div className="main-menu-grid">{items.filter(item => item.id !== 'download' || !isInstalled).map(item => {
    const Tile = item.href ? 'a' : 'button';
    const props = item.href ? { href: item.href } : { type: 'button', onClick: () => onSelect(item.id) };
    return <Tile {...props} className="main-menu-tile" key={item.id}><span className="main-menu-icon-wrap"><MenuIcon name={item.id} /></span><span className="main-menu-copy"><strong>{item.title}</strong><span>{item.description}</span></span><svg className="main-menu-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></Tile>;
  })}</div>;
}
