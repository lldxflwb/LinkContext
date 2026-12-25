import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'

// Register the two delivered templates in a disposable copy. The production
// X/ChatGPT/Gemini implementations are bundled unmodified.
export const registerTemplates={
  name:'template-registrations',
  setup(build) {
    const source=resolve('templates/source.js')
    const target=resolve('templates/target.js')
    const registrations=new Map([
      [resolve('src/shared/registry.js'),[
        ['[xRule,...siteRules]','[xRule,...siteRules,noteSource]'],
        ['[chatgptMeta, geminiMeta,...moreTargets]','[chatgptMeta, geminiMeta,...moreTargets,demoMeta]']
      ]],
      [resolve('src/targets/index.js'),[['[chatgpt,gemini,...moreAdapters]','[chatgpt,gemini,...moreAdapters,demoTarget]']]],
      [resolve('src/background/worker.js'),[['[xSource,...siteSources].map','[xSource,...siteSources,noteSource].map']]]
    ])
    build.onLoad({filter:/\.js$/},async({path})=>{
      if (!registrations.has(path)) return
      let js=await readFile(path,'utf8')
      for (const [before,after] of registrations.get(path)) {
        if (!js.includes(before)) throw Error('注册表已变更，请更新测试注册 '+before)
        js=js.replace(before,after)
      }
      let extra='import {noteSource} from '+JSON.stringify(source)+';\nimport {demoMeta} from '+JSON.stringify(resolve('templates/target-meta.js'))+';\n'
      if (path.endsWith('/targets/index.js')) extra+='import {demoTarget} from '+JSON.stringify(target)+';\n'
      return {contents:extra+js,loader:'js'}
    })
  }
}
