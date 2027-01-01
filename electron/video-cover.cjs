const provider = /^(?:netflix|disney(?:\s*plus|\+)?|prime\s*video|amazon prime video|apple tv\+?|hbo(?: max)?|max|tv(?:\+|plus(?:\.com\.tr)?)|blutv|exxen|mubi|hulu|paramount\+|peacock|gain)(?:\.com)?$/i;
const episode = /(?:^|[\s:|–—-])(?:s\d{1,3}\s*[:.-]?\s*(?:e|b)\d{1,4}|\d{1,2}x\d{1,3}|(?:season|episode)\s+\d+|\d+\.?\s*(?:sezon|bölüm))(?!\d)/i;
const key = value => String(value || '').toLowerCase().normalize('NFD')
  .replace(/ı/g, 'i').replace(/[^\p{L}\p{N}]/gu, '');

function identifyVideo(data, browser = false) {
  const title = String(data.title || '').trim();
  if (!title || /https?:\/\//i.test(title) || /spotify|applemusic|deezer|tidal/i.test(data.sourceApp)) return null;
  const parts = title.replace(/^(?:watch|izle|İzle)\s+/i, '').split(/\s*[|–—]\s*|\s+-\s+/);
  const tagged = [...parts, data.artist, data.album].some(p => provider.test(String(p || '').trim()))
    || /netflix|disneyplus|primevideo|appletv|hbomax|blutv|tvplus|hulu/i.test(data.sourceApp);
  const series = episode.test(title);
  // Browsers can report only the film title and duration, without a service name.
  const longVideo = browser && !data.artist && !/youtube/i.test(title) &&
    (Number(data.duration) >= 1200 || /\s+[İiI]zle$/i.test(title));
  if (!tagged && !series && !longVideo) return null;
  let name = parts.filter(p => !provider.test(p)).join(' - ')
    .split(episode)[0].replace(/^watch\s+|\s+[İiI]zle$/gi, '').replace(/[\s:|-]+$/, '');
  if (!name && (series || tagged)) name = [data.album, data.artist].find(p => p && !provider.test(p) && !/https?:\/\//i.test(p)) || '';
  const year = name.match(/\((\d{4})\)$/)?.[1];
  name = name.replace(/\(\d{4}\)$/, '').trim();
  if (provider.test(name) || !key(name) || name.length > 150) name = '';
  return { name, year, series, duration: Number(data.duration) || 0, tentative: !tagged && !series };
}

async function searchCatalog(type, name, year, request) {
  try {
    const url = 'https://v3-cinemeta.strem.io/catalog/' + type + '/top/search=' + encodeURIComponent(name) + '.json';
    const response = await request(url, { signal: AbortSignal.timeout(5000), redirect: 'error' });
    if (!response.ok) return [];
    const { metas } = await response.json();
    return metas.filter(item => item.type === type &&
      /^https:\/\/images\.metahub\.space\/poster\/\w+\/tt\d+\/img$/.test(item.poster) &&
      (!year || String(item.releaseInfo).startsWith(year)));
  } catch {
    return [];
  }
}

async function fetchVideoCover({ name, year, series, tentative, duration }, request = fetch) {
  if (!name) return '';
  const shows = searchCatalog('series', name, year, request);
  if (series) {
    // Cinemeta searches local titles but returns the international title.
    const results = await shows;
    return (results.find(item => key(item.name) === key(name)) || results[0])?.poster || '';
  }
  const [movies, programs] = await Promise.all([searchCatalog('movie', name, year, request), shows]);
  const exact = item => key(item.name) === key(name);
  const match = movies.find(exact) || programs.find(exact);
  if (match) return match.poster;

  // For translated film titles require corroboration before displaying a different name.
  const film = movies[0];
  if (!film || !duration || (tentative && duration < 3600)) return '';
  try {
    const id = film.poster.split('/').at(-2);
    const response = await request('https://v3-cinemeta.strem.io/meta/movie/' + id + '.json',
      { signal: AbortSignal.timeout(3500), redirect: 'error' });
    if (!response.ok) return '';
    const { meta } = await response.json();
    const minutes = Number(/^(\d+)\s*min/.exec(meta.runtime)?.[1]);
    return Math.abs(minutes * 60 - duration) <= 180 ? film.poster : '';
  } catch {
    return '';
  }
}

module.exports = { identifyVideo, fetchVideoCover };
