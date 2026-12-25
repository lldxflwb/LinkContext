import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readdir,readFile,rename,rm,mkdir,writeFile} from 'node:fs/promises'
import {resolve,relative,join} from 'node:path'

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
const runtime=(await walk('extension')).sort()
const allowed=['LICENSE','manifest.json','worker.js','content.js','offscreen/index.html','offscreen/index.js','options/index.js','options/index.css','options/index.html','icons/mark.svg','icons/16.png','icons/32.png','icons/48.png','icons/128.png'].sort()
if (JSON.stringify(allowed)!==JSON.stringify(runtime.map(path=>relative('extension',path)))) throw Error('运行文件清单发生变化，请检查打包范围')
if (!(await readFile('LICENSE')).equals(await readFile('extension/LICENSE'))) throw Error('扩展与源码的许可不一致')
const source=['package.json','package-lock.json','README.md','LICENSE',...runtime]
for (const d of ['src','docs','templates','tools','tests']) source.push(...await walk(d))
for (const f of source) if (!['LICENSE','extension/LICENSE'].includes(f) && !/\.(js|mjs|ts|css|json|md|html|svg|png|jpg)$/.test(f)) throw Error('存在未确认的文件 '+f)
const sums=[]
async function pack(cwd,name,files) {
  const staging=join(work,name)
  await rm(staging,{force:true})
  const names=files.map(f=>relative(cwd,f)).sort()
  execFileSync('zip',['-q','-X',staging,'-@'],{cwd,input:names.join('\n')+'\n'})
  execFileSync('unzip',['-tq',staging])
  const listing=execFileSync('unzip',['-Z1',staging],{encoding:'utf8'}).trim().split('\n').sort()
  if (JSON.stringify(names)!==JSON.stringify(listing)) throw Error('归档清单校验失败')
  for (const doc of names) {
    const raw=execFileSync('unzip',['-p',staging,doc],{maxBuffer:5*1024*1024})
    if (!raw.equals(await readFile(join(cwd,doc)))) throw Error('归档内容与源文件不同 '+doc)
  }
  await rename(staging,resolve(root,name))
  const bytes=await readFile(name)
  sums.push(createHash('sha256').update(bytes).digest('hex')+'  '+name)
  console.log(name,names.length+' files',bytes.length+' bytes','verified')
}
await pack('extension','LinkContext-Chrome.zip',runtime)
await pack('.','LinkContext-Source.zip',source)
await writeFile('SHA256SUMS.txt',sums.join('\n')+'\n')
