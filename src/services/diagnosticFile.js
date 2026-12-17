import { Capacitor, registerPlugin } from '@capacitor/core';

const DiagnosticFile = registerPlugin('DiagnosticFile');

let savingOnAndroid = false;

export async function saveTextFile(contents, { fileName, mimeType }, { platform = Capacitor.getPlatform(), plugin = DiagnosticFile, browser = globalThis } = {}) {
  if (platform === 'android') {
    if (savingOnAndroid) throw new Error('Another file is being saved.');
    savingOnAndroid = true;
    try {
      const result = await plugin.save({ contents, fileName, mimeType });
      return !result.cancelled;
    } finally { savingOnAndroid = false; }
  }

  const url = browser.URL.createObjectURL(new Blob([contents], { type: mimeType }));
  try {
    const link = browser.document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
  } finally {
    browser.setTimeout(() => browser.URL.revokeObjectURL(url), 1000);
  }
  return true;
}

export function saveDiagnosticFile(contents, options) {
  return saveTextFile(contents, { fileName: 'cube-diagnostics.json', mimeType: 'application/json' }, options);
}
