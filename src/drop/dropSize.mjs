export function dropSize(bytes,lang) {
  const size = Math.max(0, Number(bytes) || 0);
  const power = size >= 1024 ** 3 ? 3 : size >= 1024 ** 2 ? 2 : size >= 1024 ? 1 : 0;
  const amount = (size / 1024 ** power).toFixed([0,1,1,2][power]);
  return (lang === 'tr' ? amount.replace('.', ',') : amount) + ' ' + ['B','KB','MB','GB'][power];
}
