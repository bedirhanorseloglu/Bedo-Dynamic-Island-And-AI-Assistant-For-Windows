import {build} from 'esbuild'
import {writeFile} from 'node:fs/promises'
await build({
  entryPoints:['scripts/store-gallery/Gallery.jsx'],bundle:true,minify:true,
  outfile:'output/store/gallery/gallery.js',
  define:{'import.meta.env.BASE_URL':'"./"','import.meta.env.DEV':'false'},
  loader:{'.js':'jsx','.svg':'dataurl','.png':'dataurl','.webp':'dataurl','.woff2':'dataurl'},
  external:['/fonts/*']
})
await writeFile('output/store/gallery/index.html','<!doctype html><html data-theme="dark"><meta charset="utf-8"><link rel="stylesheet" href="gallery.css"><body><div id="root"></div><script src="gallery.js"></script></body></html>')
