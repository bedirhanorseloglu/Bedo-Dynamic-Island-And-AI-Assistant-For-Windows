const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'gbraid',
  'wbraid',
  'dclid',
  'msclkid',
  'yclid',
  'ttclid',
  'twclid',
  'li_fat_id',
  'mc_cid',
  'mc_eid',
  'igshid',
  'igsh',
  'ref_src',
  'ref_url',
  'spm',
  '_hsenc',
  '_hsmi',
  'mkt_tok',
  'vero_id',
  'wickedid',
  'oly_enc_id',
  'oly_anon_id',
  's_kwcid',
  'rb_clickid',
  'epik',
  'scid',
]);

const SI_TRACKING_HOSTS = [
  'youtube.com',
  'youtu.be',
  'spotify.com',
  'spoti.fi',
];

function isSiTrackingHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  return SI_TRACKING_HOSTS.some(
    (domain) => host === domain || host.endsWith(`.${domain}`),
  );
}

function isTrackingParam(paramName, hostname) {
  const lower = String(paramName || '').toLowerCase();
  if (!lower) return false;
  if (lower.startsWith('utm_')) return true;
  if (TRACKING_PARAMS.has(lower)) return true;
  if (lower === 'si' && isSiTrackingHost(hostname)) return true;
  return false;
}

function formatTrackerBadge(count, lang) {
  if (lang === 'en') {
    return count === 1 ? '1 tracker removed' : `${count} trackers removed`;
  }
  return `${count} takipçi silindi`;
}

function shortenDisplayUrl(urlObj) {
  const host = urlObj.hostname.replace(/^www\./i, '');
  const pathAndQuery = `${urlObj.pathname === '/' ? '' : urlObj.pathname}${urlObj.search}${urlObj.hash}`;
  const full = `${host}${pathAndQuery}`;
  if (full.length <= 54) return full;
  return `${full.slice(0, 51)}...`;
}

export function parseUrlPeek(text, options = {}) {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (!/^https?:\/\//i.test(trimmed)) return null;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  if (!parsed.hostname || !parsed.hostname.includes('.')) {
    return null;
  }

  const removedParams = [];
  const keptEntries = [];

  for (const [key, value] of parsed.searchParams.entries()) {
    if (isTrackingParam(key, parsed.hostname)) {
      removedParams.push(key);
    } else {
      keptEntries.push([key, value]);
    }
  }

  if (removedParams.length === 0) {
    return null;
  }

  const cleanObj = new URL(parsed.toString());
  cleanObj.search = '';
  for (const [key, value] of keptEntries) {
    cleanObj.searchParams.append(key, value);
  }

  const cleanUrl = cleanObj.toString();
  const lang = options.lang === 'en' ? 'en' : 'tr';
  const uniqueRemoved = [...new Set(removedParams)];
  const removedList = uniqueRemoved.slice(0, 3).join(', ') +
    (uniqueRemoved.length > 3 ? ` +${uniqueRemoved.length - 3}` : '');

  return {
    id: `peek_url_${cleanUrl}`,
    kind: 'url',
    sourceText: trimmed,
    title: shortenDisplayUrl(cleanObj),
    subtitle: lang === 'en' ? `Cleaned: ${removedList}` : `Temizlendi: ${removedList}`,
    badge: formatTrackerBadge(removedParams.length, lang),
    actions: [
      {
        id: 'copy-url',
        labelTr: 'Temiz URL Kopyala',
        labelEn: 'Copy Clean URL',
        value: cleanUrl,
      },
    ],
    meta: {
      originalUrl: trimmed,
      cleanUrl,
      host: parsed.hostname,
      removedParams,
      removedCount: removedParams.length,
    },
  };
}
