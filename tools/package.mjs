import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readdir,readFile,rename,rm,mkdir,mkdtemp,utimes,chmod,writeFile} from 'node:fs/promises'
import {resolve,relative,join,dirname} from 'node:path'
import {checkStoreFile,editions,filesFor} from './editions.mjs'

const root=process.cwd()
const work=resolve(root,'.work')
await mkdir(work,{recursive:true})
async function walk(base) {
  const result=[]
  for (const entry of await readdir(base,{withFileTypes:true})) {
    if (entry.name.startsWith('.') || entry.name==='_metadata' || entry.isSymbolicLink()) continue
    const path=join(base,entry.name)
    if (entry.isDirectory()) result.push(...await walk(path))
    else if (entry.isFile()) result.push(path)
  }
  return result
}
const source=['package.json','package-lock.json','README.md','LICENSE']
const licenses=['LICENSE']
for (const {dir,id} of editions) {
  const runtime=(await walk(dir)).sort()
  if (JSON.stringify(filesFor(id))!==JSON.stringify(runtime.map(path=>relative(dir,path)))) throw Error(dir+' 运行文件清单发生变化，请检查打包范围')
  if (!(await readFile('LICENSE')).equals(await readFile(join(dir,'LICENSE')))) throw Error(dir+' 与源码的许可不一致')
  if (id==='store') {
    for (const file of runtime) if (!file.endsWith('.png')) checkStoreFile(file,await readFile(file,'utf8'))
  }
  licenses.push(join(dir,'LICENSE'))
  source.push(...runtime)
}
for (const d of ['src','docs','templates','tools','tests']) source.push(...await walk(d))
for (const f of source) if (!licenses.includes(f) && !/\.(js|mjs|ts|css|json|md|html|svg|png|jpg)$/.test(f)) throw Error('存在未确认的文件 '+f)
const sums=[]
async function pack(cwd,name,files) {
  const temp=await mkdtemp(join(work,'package-'))
  const staging=join(temp,name)
  const names=files.map(f=>relative(cwd,f)).sort()
  // Fix timestamps and modes on temporary copies only. A checkout with
  // different mtimes must produce the same ZIP on the same toolchain.
  try {
    for (const doc of names) {
      if (!/^[a-zA-Z0-9_./-]+$/.test(doc) || doc.startsWith('/') || doc.split('/').some(s=>s.startsWith('.'))) throw Error('归档路径不安全 '+doc)
      const path=join(temp,doc)
      await mkdir(dirname(path),{recursive:true})
      await writeFile(path,await readFile(join(cwd,doc)))
      await chmod(path,0o644)
      await utimes(path,946684800,946684800)
    }
    execFileSync('zip',['-q','-X',staging,'-@'],{cwd:temp,env:{...process.env,TZ:'UTC'},input:names.join('\n')+'\n'})
    execFileSync('unzip',['-tq',staging])
    const listing=execFileSync('unzip',['-Z1',staging],{encoding:'utf8'}).trim().split('\n').sort()
    if (JSON.stringify(names)!==JSON.stringify(listing)) throw Error('归档清单校验失败')
    for (const doc of names) {
      const raw=execFileSync('unzip',['-p',staging,doc],{maxBuffer:5*1024*1024})
      if (!raw.equals(await readFile(join(cwd,doc)))) throw Error('归档内容与源文件不同 '+doc)
    }
    await rename(staging,resolve(root,name))
  } finally { await rm(temp,{recursive:true,force:true}) }
  const bytes=await readFile(name)
  sums.push(createHash('sha256').update(bytes).digest('hex')+'  '+name)
  console.log(name,names.length+' files',bytes.length+' bytes','verified')
}
for (const {dir,zip,id} of editions) await pack(dir,zip,filesFor(id).map(name=>join(dir,name)))
await pack('.','LinkContext-Source.zip',source)
await writeFile('SHA256SUMS.txt',sums.join('\n')+'\n')
