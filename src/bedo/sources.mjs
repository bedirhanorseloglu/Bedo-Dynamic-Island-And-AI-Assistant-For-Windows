const heading = /^(?:#{1,4}\s*)?(?:\*\*)?(Kaynaklar|Kaynak|Referanslar|Sources?|References?)\b(?:\*\*)?\s*([:—–-]?)(?:\*\*)?\s*(.*)$/i
const link = /\[([^\]]+)\]\(((?:https?|file):\/\/(?:[^\s()]+|\([^\s()]*\))+)\)/gi

function parseRow(row) {
  const text = row.replace(/^(?:[-*+•]|\d+[.)])\s+/, '').trim()
  const ref = text.match(/^(?:\*\*)?\[([WLM]\d+)\](?:\*\*)?\s+/i)
  const value = text.slice(ref?.[0].length || 0).trim()
  const id = ref?.[1]
  const matches = [...value.matchAll(link)]
  if (matches.length) {
    const meta = value.replace(link, '').replace(/^[\s—–,|;*-]+|[\s,;*]+$/g, '').trim()
    if (meta.length > 120 || (matches.length > 1 && meta)) return null
    return matches.map(([, label, url]) => ({ id, label: label.trim(), url, meta }))
  }
  if (/^https?:\/\/\S+$/i.test(value)) {
    const url = value.replace(/[.,;!?]+$/, '')
    try { return [{ id, url, label: new URL(url).hostname.replace(/^www\./, '') }] }
    catch { return null }
  }
  if (!value || value.length > 180 || /[\[\]<>]|\w+:\/\//.test(value)) return null
  if (!id && !/^[-*+•] |^\d+[.)] /.test(row) && /[.!?]$/.test(value)) return null
  return [{ id, label: value.replace(/[*~\x60]/g, '') }]
}

// Only consume a terminal citation block. Keep code and ambiguous prose intact.
export function splitSources(input) {
  const body = String(input ?? '').replace(/\r\n?/g, '\n')
  const unchanged = { body, items: [] }
  const lines = body.split('\n')
  let fence = '', start = -1, header, prefix
  for (const [i, line] of lines.entries()) {
    const marker = line.trim().match(/^(?:\x60{3}|~~~)/)?.[0]
    if (marker) {
      if (!fence || marker === fence) fence = fence ? '' : marker
      start = -1
      continue
    }
    if (fence) continue
    const pos = line.search(/(?<=[.!?])\s+(?=(?:\*\*)?(?:Kaynaklar|Kaynak|Referanslar|Sources?|References?)(?:\*\*)?\s*[:—–-])/i)
    const candidate = (pos < 0 ? line : line.slice(pos)).trim()
    const match = candidate.match(heading)
    if (!match || (!match[2] && match[3] && !/^(?:\[|https?:\/\/)/i.test(match[3]))) continue
    start = i
    prefix = pos < 0 ? '' : line.slice(0, pos)
    header = match
  }
  if (start < 0) return unchanged
  const items = [], seen = new Set()
  const rows = [header[3], ...lines.slice(start + 1)].map(r => r.trim()).filter(Boolean)
  for (const [index, row] of rows.entries()) {
    if (index && !/^(?:[-*+•] |[0-9]+[.)] |\[|https?:\/\/|\*\*\[)/i.test(row)) return unchanged
    const parsed = parseRow(row)
    if (!parsed) return unchanged
    for (const item of parsed) {
      const key = JSON.stringify([item.id, item.url || item.label, item.meta])
      if (!seen.has(key)) items.push(item)
      seen.add(key)
    }
  }
  if (!items.length) return unchanged
  const english = /^(source|reference)/i.test(header[1])
  return {
    body: [...lines.slice(0, start), prefix].join('\n').trimEnd(),
    title: english ? (items.length === 1 ? 'Source' : 'Sources') : (items.length === 1 ? 'Kaynak' : 'Kaynaklar'),
    items,
  }
}
