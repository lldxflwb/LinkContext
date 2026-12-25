// Additional sites are optional. Only install their content scripts after
// the user grants that particular site's origins from the settings page.
const sites=[
  ['kimi','Kimi',['www.kimi.com','kimi.com','kimi.moonshot.cn'],'https://www.kimi.com/'],
  ['deepseek','DeepSeek',['chat.deepseek.com'],'https://chat.deepseek.com/'],
  ['doubao','豆包',['www.doubao.com','doubao.com'],'https://www.doubao.com/chat/'],
  ['grok','Grok',['grok.com','www.grok.com'],'https://grok.com/'],
  ['aistudio','Google AI Studio',['aistudio.google.com'],'https://aistudio.google.com/prompts/new_chat'],
  ['claude','Claude',['claude.ai'],'https://claude.ai/new']
]
export const moreTargets=sites.map(([id,name,hosts,home])=>({
  id,name,home,scope:hosts[0]+' · 当前提问框',priority:80,version:'2.0.0',optional:true,
  origins:hosts.map(h=>'https://'+h+'/*'),match:page=>page.protocol==='https:' && !page.port && hosts.includes(page.hostname) &&
    !/^\/(?:(?:auth|login|logout|signup|register|settings|account|billing|feedback|privacy|help|support)(?:\/|$))/i.test(page.pathname)
}))
