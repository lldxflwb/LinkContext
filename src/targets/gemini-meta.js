export const geminiMeta = {
  id: 'gemini', name: 'Gemini', version: '1.1.0', priority: 100,
  scope: 'gemini.google.com · 当前对话输入框', origins: ['https://gemini.google.com/*'],
  match: page => page.origin === 'https://gemini.google.com'
}
