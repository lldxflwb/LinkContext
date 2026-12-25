import { xRule } from '../sources/x-rule.js'
import { chatgptMeta } from '../targets/chatgpt-meta.js'
import { geminiMeta } from '../targets/gemini-meta.js'
import {siteRules} from '../sources/sites.js'
import {moreTargets} from '../targets/more-meta.js'

export function ordered(rules) {
  const ids = new Set()
  for (const r of rules) {
    if (!/^[a-z][a-z0-9-]*$/.test(r.id) || ids.has(r.id)) throw Error('规则 ID 无效或重复')
    ids.add(r.id)
  }
  // Array.sort is stable. Registration order breaks priority ties.
  return [...rules].sort((a,b) => b.priority - a.priority)
}

export const sources = ordered([xRule,...siteRules])
export const targets = ordered([chatgptMeta, geminiMeta,...moreTargets])
export const active = (prefs, id) => prefs?.enabled?.[id] !== false

export function preferences(raw) {
  const mode = v => ['confirm','auto'].includes(v) ? v : 'ask'
  const timing = v => v === 'paste' ? 'paste' : 'send'
  return {
    global: mode(raw?.global),
    trigger: timing(raw?.trigger),
    presentation: raw?.presentation==='inline' ? 'inline' : 'markdown',
    xResolver: raw?.xResolver==='tgx'?'tgx':'local',
    redditComments: raw?.redditComments===true,
    fallbackInline: raw?.fallbackInline!==false,
    enabled: Object.fromEntries([...sources,...targets].map(r=>[r.id, active(raw,r.id)])),
    overrides: Object.fromEntries(targets.map(({id})=>{
      const entry = raw?.overrides?.[id]
      return [id, {
        mode: ['ask','confirm','auto'].includes(entry?.mode) ? entry.mode : 'inherit',
        trigger: ['send','paste'].includes(entry?.trigger) ? entry.trigger : 'inherit',
        presentation: ['inline','markdown'].includes(entry?.presentation) || (entry?.presentation==='zip' && ['chatgpt','gemini'].includes(id)) ? entry.presentation : 'inherit'
      }]
    }))
  }
}

export function effective(prefs,id) {
  const local = prefs.overrides[id]
  const mode = ['ask','confirm','auto'].includes(local?.mode) ? local.mode : prefs.global
  const trigger = local?.trigger === 'send' || local?.trigger === 'paste' ? local.trigger : prefs.trigger
  const presentation = ['inline','markdown','zip'].includes(local?.presentation) ? local.presentation : prefs.presentation
  return {
    mode, trigger, presentation, fallbackInline:prefs.fallbackInline,
    label: mode === 'ask' ? '仅提示' : mode === 'confirm' ? '先读后确认' : trigger === 'paste' ? '粘贴后自动发送' : '发送时自动附加'
  }
}

export async function getSettings() {
  return preferences((await chrome.storage.local.get('settings')).settings)
}
