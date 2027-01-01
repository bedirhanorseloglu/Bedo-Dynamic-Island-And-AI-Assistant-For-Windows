/**
 * Computes the presentation metadata for the Control Center menu's Updates tile.
 */
export function resolveUpdateTilePresentation({
  updateState,
  langCode = 'en',
  defaultLabel = 'Updates',
} = {}) {
  const isTr = langCode === 'tr';
  const state = updateState?.state || 'idle';

  if (state === 'store' || state === 'error') {
    return {
      statusClass: '',
      iconKind: 'refresh',
      spinning: false,
      label: state === 'store' ? 'Microsoft Store' : (isTr ? 'Tekrar dene' : 'Retry'),
    };
  }

  if (state === 'downloaded') {
    const version = updateState?.version || '';
    return {
      statusClass: 'is-update-ready',
      iconKind: 'refresh',
      spinning: false,
      label: isTr ? `v${version} Kur` : `Install v${version}`,
    };
  }

  if (state === 'downloading') {
    return {
      statusClass: 'is-update-busy',
      iconKind: 'refresh',
      spinning: true,
      label: `%${updateState?.percent || 0}`,
    };
  }

  if (state === 'checking') {
    return {
      statusClass: 'is-update-busy',
      iconKind: 'refresh',
      spinning: true,
      label: isTr ? 'Kontrol...' : 'Checking...',
    };
  }

  if (state === 'up-to-date') {
    return {
      statusClass: 'is-update-current',
      iconKind: 'check',
      spinning: false,
      label: isTr ? 'Güncel' : 'Up to date',
    };
  }

  return {
    statusClass: '',
    iconKind: 'refresh',
    spinning: false,
    label: defaultLabel,
  };
}
