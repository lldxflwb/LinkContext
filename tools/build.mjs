import {build} from 'esbuild'
import sharp from 'sharp'
import {copyFile,readFile} from 'node:fs/promises'
import {sources,targets} from '../src/shared/registry.js'

const manifest=JSON.parse(await readFile('extension/manifest.json','utf8'))
const sorted=list=>[...new Set(list)].sort().join('|')
if (sorted(manifest.optional_host_permissions)!==sorted(sources.flatMap(r=>r.origins)) ||
    sorted(manifest.host_permissions)!==sorted(targets.flatMap(r=>r.origins)) ||
    sorted(manifest.content_scripts[0].matches)!==sorted(manifest.host_permissions)) {
  throw Error('规则与 manifest 的站点权限不一致')
}
await copyFile('LICENSE','extension/LICENSE')
await Promise.all(Object.entries(manifest.icons).map(([size,file])=>
  sharp('extension/icons/mark.svg',{density:300}).resize(+size,+size).png().toFile('extension/'+file)))
await build({entryPoints:{
  worker:'src/background/worker.js',content:'src/content/index.js',
  'options/index':'src/options/index.js','offscreen/index':'src/offscreen/index.js'
},bundle:true,format:'iife',charset:'utf8',outdir:'extension',target:'chrome120',loader:{'.css':'text'},
  define:{__LC_TEST__:'false'},legalComments:'none',logLevel:'info'})
