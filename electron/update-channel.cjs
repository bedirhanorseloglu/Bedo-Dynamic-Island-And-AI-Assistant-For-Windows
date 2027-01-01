'use strict';

async function checkUpdates({ store, packaged, openExternal, updater, status }) {
  if (!packaged) return { ok: false, status: { state: 'idle' } };
  try {
    if (store) {
      await openExternal('ms-windows-store://downloadsandupdates');
      return { ok: true, status: { state: 'store' } };
    }
    if (!updater) return { ok: false, status: { state: 'error' } };
    await updater.checkForUpdates();
    return { ok: true, status: status() };
  } catch (error) {
    return { ok: false, error: error.message, status: { state: 'error' } };
  }
}

module.exports = { checkUpdates };
