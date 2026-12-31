export function filterInstalledApps(installedApps, query = '') {
  if (!Array.isArray(installedApps) || installedApps.length === 0) {
    return [];
  }
  const normalizedQuery = typeof query === 'string' ? query.trim().toLowerCase() : '';
  if (!normalizedQuery) {
    return installedApps;
  }
  return installedApps.filter((item) => {
    const name = typeof item?.name === 'string' ? item.name.toLowerCase() : '';
    return name.includes(normalizedQuery);
  });
}

export function isInstalledAppPinned(item, pinnedApps) {
  if (!item || !Array.isArray(pinnedApps) || pinnedApps.length === 0) {
    return false;
  }
  const itemName = typeof item.name === 'string' ? item.name.toLowerCase() : '';
  return pinnedApps.some((app) => {
    const appName = typeof app?.name === 'string' ? app.name.toLowerCase() : '';
    return (
      (itemName && appName === itemName) ||
      (Boolean(item.path) && app?.path === item.path) ||
      (Boolean(item.aumid) && app?.aumid === item.aumid)
    );
  });
}

export function createDockAppFromInstalled(
  item,
  idFactory = () => `app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
) {
  return {
    id: idFactory(),
    name: item?.name || '',
    url: item?.path || item?.aumid || '',
    path: item?.path || '',
    aumid: item?.aumid || '',
    type: item?.type,
    iconUrl: item?.iconDataUrl || '',
  };
}
