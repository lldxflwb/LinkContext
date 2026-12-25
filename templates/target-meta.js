// 元信息与 DOM 实现分开，供管理页和后台使用。
export const demoMeta={
  id:'notebook', name:'模拟对话', version:'1.0.0', priority:50,
  scope:'chat.example.org · 演示提问表单', origins:['https://chat.example.org/*'],
  match:page=>page.origin==='https://chat.example.org'
}
