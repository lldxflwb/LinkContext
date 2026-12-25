export const chatgptMeta = {
  id: 'chatgpt', name: 'ChatGPT', version: '1.2.0', priority: 100,
  scope: 'chatgpt.com · 当前对话输入框', origins: ['https://chatgpt.com/*'],
  match: page => page.origin === 'https://chatgpt.com'
}
