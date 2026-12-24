import { Capacitor, registerPlugin } from '@capacitor/core';

export const NativeUtilities = registerPlugin('NativeUtilities');

export async function readClipboardText() {
  if (Capacitor.getPlatform() === 'android') return (await NativeUtilities.readText()).text;
  return navigator.clipboard.readText();
}

export async function copyText(text, { platform = Capacitor.getPlatform(), plugin = NativeUtilities, navigator = globalThis.navigator } = {}) {
  if (platform === 'android') return plugin.copyText({ text });
  if (!navigator?.clipboard?.writeText) throw new Error('Clipboard is unavailable.');
  await navigator.clipboard.writeText(text);
}
