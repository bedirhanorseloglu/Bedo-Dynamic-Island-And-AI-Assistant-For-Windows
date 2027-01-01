const types = {
  image: ['jpg','jpeg','png','gif','webp'],
  word: ['doc','docx'], sheet: ['xls','xlsx'], slides: ['ppt','pptx'],
  pdf: ['pdf'], text: ['txt'], archive: ['zip'],
  video: ['mp4','mov'], audio: ['mp3','ogg','m4a'],
};
const extensions = new Map(Object.entries(types).flatMap(([kind, list]) => list.map(ext => [ext, kind])));
export const fileKind = name => extensions.get(name.split('.').pop().toLowerCase()) || 'other';
const documents = new Set(['word','sheet','slides','pdf','text']);
const normalize = text => text.normalize('NFC').toLowerCase().replace(/i\u0307/g,'i').replaceAll('ı','i');

export function transferRows(rows, filter, query) {
  const search = normalize(query.trim());
  return rows.filter(({name,sourceLabel}) => {
    const kind = fileKind(name);
    return (filter === 'all' || (filter === 'docs' ? documents.has(kind) : kind === filter)) &&
      (normalize(name).includes(search) || normalize(sourceLabel || '').includes(search));
  }).sort((a,b)=>b.time-a.time);
}

export function transferTitle(name, tr) {
  const match = /^WhatsApp Image (\d{4})-(\d\d)-(\d\d) at (\d\d)\.(\d\d)\.(\d\d)(.*)\.(?:jpe?g|png|webp)$/i.exec(name);
  if (!match) {
    const attachment=/^WhatsApp \d{4}-\d\d-\d\d at (\d\d)\.(\d\d)\.(\d\d)\.(\w+)$/.exec(name);
    if(!attachment)return name;
    const kind=fileKind(name);
    const label=kind==='image'?(tr?'Fotoğraf':'Photo'):kind==='audio'?(tr?'Ses':'Audio'):
      kind==='video'?'Video':attachment[4].toUpperCase();
    return label+' '+attachment.slice(1,4).join(':');
  }
  return (tr ? 'Fotoğraf ' : 'Photo ') + match.slice(4,7).join(':') + match[7];
}
