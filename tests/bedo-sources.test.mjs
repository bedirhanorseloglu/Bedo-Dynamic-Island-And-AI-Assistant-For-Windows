import test from 'node:test'
import assert from 'node:assert/strict'
import { splitSources } from '../src/bedo/sources.mjs'

test('inline text citation moves below the answer without inventing a URL', () => {
  const answer = 'Ay, Dünya’dan ortalama **384.400 km** uzakta.'
  assert.deepEqual(splitSources(answer + ' Kaynak — NASA Science, Moon Facts'), {
    body: answer, title: 'Kaynak', items: [{ id: undefined, label: 'NASA Science, Moon Facts' }],
  })
})

test('real hybrid RAG references preserve attribution, date, page and memory', () => {
  const { body, title, items } = splitSources([
    'Yanıt [W1, L1].', '### Kaynaklar',
    '- **[W1]** [NASA Science](https://science.nasa.gov/moon/facts/) (2025-01-01)',
    '- **[L1]** [Plan.pdf](file:///C:/Plan.pdf) — *s. 2*',
    '- **[M1]** Kalıcı Hafıza: Tercihler',
  ].join('\r\n'))
  assert.equal(body, 'Yanıt [W1, L1].')
  assert.equal(title, 'Kaynaklar')
  assert.deepEqual(items.map(i => i.id), ['W1','L1','M1'])
  assert.equal(items[0].meta, '(2025-01-01)')
  assert.equal(items[1].meta, 's. 2')
  assert.equal(items[1].url, 'file:///C:/Plan.pdf')
  assert.equal(items[2].url, undefined)
})

test('English markdown, bare URLs and duplicate links', () => {
  const { title, items } = splitSources('Reply. **Sources:** [Example](https://example.org)\n- [Example](https://example.org)\nhttps://www.nasa.gov/')
  assert.equal(title, 'Sources')
  assert.deepEqual(items.map(item => item.label), ['Example', 'nasa.gov'])
})

test('code, regular text, unsupported links and partial output remain intact', () => {
  for (const body of ['Kaynak kodu açık.', 'Sources of energy', '~~~\nKaynak: NASA\n~~~',
    'Yanıt.\nKaynaklar:\n[unfinished](https://example', 'Kaynak: [X](javascript:alert(1))',
    'Kaynak: NASA\n\nBir sonraki paragraf.', 'Yanıt.\n### Kaynaklar']) {
    assert.deepEqual(splitSources(body), { body, items: [] })
  }
})
