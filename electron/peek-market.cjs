'use strict';

const https = require('node:https');

// This host intermittently resets HTTP/2 streams mid-response.
function fetchRetailJson(url, options) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, options, response => {
      response.on('error', reject);
      if (response.statusCode !== 200) {
        response.resume();
        resolve(null);
        return;
      }
      let text = '';
      response.setEncoding('utf8');
      response.on('data', chunk => {
        text += chunk;
        if (text.length > 256000) request.destroy(new Error('Oversized quote feed'));
      });
      response.on('end', () => {
        try { resolve(JSON.parse(text)); } catch { resolve(null); }
      });
    });
    request.on('error', reject);
  });
}

const DAY = 86400000;

function recent(timestamp, now, maxAge = 7 * DAY) {
  return Number.isFinite(timestamp) && timestamp <= now + 300000 && now - timestamp <= maxAge;
}

function parseTcmb(xml, now) {
  if (typeof xml !== 'string' || !xml.includes('</Tarih_Date>')) return null;
  const date = xml.match(/<Tarih_Date\b[^>]*\bTarih="(\d{2})\.(\d{2})\.(\d{4})"/);
  if (!date) return null;
  const asOf = date[3] + '-' + date[2] + '-' + date[1];
  if (!recent(Date.parse(asOf + 'T00:00:00+03:00'), now)) return null;
  const ratesToTry = { TRY: 1 };
  for (const [, code, body] of xml.matchAll(/<Currency\b[^>]*\bCurrencyCode="([A-Z]{3})"[^>]*>([\s\S]*?)<\/Currency>/g)) {
    const unit = Number(body.match(/<Unit>\s*(\d+)\s*<\/Unit>/)?.[1]);
    const price = Number(body.match(/<ForexSelling>\s*([\d.]+)\s*<\/ForexSelling>/)?.[1]);
    if (unit > 0 && price > 0 && Number.isFinite(price)) ratesToTry[code] = price / unit;
  }
  return ratesToTry.USD && ratesToTry.EUR ? { source: 'TCMB', asOf, ratesToTry } : null;
}

function parseSpotGold(data, now) {
  if (data?.symbol !== 'XAU' || data.currency !== 'USD' || !recent(Date.parse(data.updatedAt), now, 4 * DAY)) return null;
  if (!Number.isFinite(data.price) || data.price <= 0) return null;
  return { source: 'gold-api.com', asOf: data.updatedAt, goldToTry: { ONS_USD: data.price } };
}

module.exports = { fetchRetailJson, parseTcmb, parseSpotGold, recent };
