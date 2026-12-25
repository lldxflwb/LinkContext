import {build} from 'esbuild'
import sharp from 'sharp'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {dirname,join,relative} from 'node:path'
import {sources,targets} from '../src/shared/registry.js'
import {buildOptions,checkStoreFile,editions,extensionPolicy,filesFor,staticFiles,storeManifest} from './editions.mjs'

const manifest=JSON.parse(await readFile('extension/manifest.json','utf8'))
const pkg=JSON.parse(await readFile('package.json','utf8'))
const sorted=list=>[...new Set(list)].sort().join('|')
if (pkg.version!==manifest.version ||
    sorted(manifest.optional_host_permissions)!==sorted([...sources,...targets.filter(t=>t.optional)].flatMap(r=>r.origins)) ||
    sorted(manifest.host_permissions)!==sorted(targets.filter(t=>!t.optional).flatMap(r=>r.origins)) ||
    manifest.content_security_policy.extension_pages!==extensionPolicy(false).extension_pages ||
    sorted(manifest.content_scripts[0].matches)!==sorted(manifest.host_permissions)) {
  throw Error('版本或站点权限与 manifest 不一致')
}
const requested=process.argv[2]
const selected=editions.filter(e=>!requested || e.id===requested)
if (!selected.length) throw Error('未知构建版本 '+requested)
const icons=await Promise.all(Object.entries(manifest.icons).map(async([size,file])=>
  [file,await sharp('extension/icons/mark.svg',{density:300}).resize(+size,+size).png().toBuffer()]))
for (const {id,dir} of selected) {
  const store=id==='store'
  const entryPoints={worker:'src/background/worker.js',content:'src/content/index.js','options/index':'src/options/index.js'}
  if (!store) entryPoints['offscreen/index']='src/offscreen/index.js'
  const {outputFiles,metafile}=await build({...buildOptions(store),entryPoints,outdir:dir,write:false,metafile:true})
  // Return the promise to scripting.executeScript without leaving a global
  // in the page's isolated world or installing a second content script.
  const probe=await build({...buildOptions(store),entryPoints:['src/targets/probe.js'],outfile:join(dir,'probe.js'),
    write:false,metafile:true,globalName:'report',banner:{js:'(() => {'},footer:{js:'return report.inspect()\n})()'}})
  const files=new Map(icons)
  for (const {path,contents} of [...outputFiles,...probe.outputFiles]) files.set(relative(dir,path),Buffer.from(contents))
  files.set('LICENSE',await readFile('LICENSE'))
  if (store) {
    for (const output of [...Object.values(metafile.outputs),...Object.values(probe.metafile.outputs)]) {
      for (const [name,input] of Object.entries(output.inputs)) {
        if (input.bytesInOutput && /src\/(offscreen\/|background\/offscreen\.js|sources\/x-video\.js)/.test(name)) throw Error('图文版不应包含视频模块 '+name)
      }
    }
    files.set('manifest.json',Buffer.from(JSON.stringify(storeManifest(manifest),null,2)+'\n'))
    for (const name of staticFiles) if (name!=='LICENSE') files.set(name,await readFile(join('extension',name)))
    if (sorted([...files.keys()])!==sorted(filesFor(id))) throw Error('图文版构建文件清单不一致')
    for (const [name,bytes] of files) if (!name.endsWith('.png')) checkStoreFile(name,bytes.toString())
  }
  for (const [name,bytes] of files) {
    const path=join(dir,name)
    await mkdir(dirname(path),{recursive:true})
    if (!(await readFile(path).catch(()=>null))?.equals(bytes)) await writeFile(path,bytes)
  }
  console.log(dir,pkg.version,'built')
}
