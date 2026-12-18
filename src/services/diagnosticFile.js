import { Capacitor, registerPlugin } from '@capacitor/core';

const DiagnosticFile = registerPlugin('DiagnosticFile');

let savingOnAndroid = false;

async function saveFile(contents, { fileName, mimeType, saveToDownloads }, { platform = Capacitor.getPlatform(), plugin = DiagnosticFile, browser = globalThis } = {}) {
  if (platform === 'android') {
    if (savingOnAndroid) throw new Error('Another file is being saved.');
    savingOnAndroid = true;
    try {
      return await plugin.save({ contents, fileName, mimeType, ...(saveToDownloads && { saveToDownloads }) });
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
  return { cancelled: false };
}

export async function saveTextFile(contents, format, options) {
  const result = await saveFile(contents, format, options);
  return !result.cancelled;
}

export function saveDiagnosticFile(contents, options) {
  return saveFile(contents, {
    fileName: 'cube-diagnostics.json',
    mimeType: 'application/json',
    saveToDownloads: true,
  }, options);
}
