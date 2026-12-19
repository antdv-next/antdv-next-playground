// 注入沙箱 <head> 的依赖加载守卫(App.vue previewOptions.headHTML)。
// 模块脚本的依赖从 CDN 加载失败(偶发 4xx/5xx、网络中断)时,@vue/repl 上报的
// 错误信息为空,且后续脚本不再执行:预览停在空白页,没有任何提示。
// 此处捕获失败并通知宿主页,由宿主页决定是否自动重建沙箱;不重试时在预览区显示错误。
;(() => {
  const ERROR_STYLE = `
#__preview-load-error {
  position: fixed;
  top: 16px;
  left: 16px;
  right: 16px;
  z-index: 10000;
  padding: 12px 16px;
  border: 1px solid #ffccc7;
  border-radius: 6px;
  background: #fff2f0;
  color: #cf1322;
  font-size: 13px;
  line-height: 1.6;
}
#__preview-load-error p { margin: 4px 0; }
#__preview-load-error code { display: block; font-size: 12px; word-break: break-all; opacity: .85; }
html.dark #__preview-load-error { border-color: #58181c; background: #2c1618; color: #ff7875; }
`
  const failed = []
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.responseStatus >= 400)
          failed.push(`${entry.responseStatus} ${entry.name}`)
      }
    }).observe({ type: 'resource', buffered: true })
  } catch {}

  // 加载失败只在 <script> 元素上派发 error 事件(不冒泡),需在捕获阶段监听;
  // 用户代码的运行时错误走 ErrorEvent,不在此处理
  window.addEventListener(
    'error',
    (event) => {
      const el = event.target
      if (!(el instanceof HTMLScriptElement) || el.type !== 'module') return
      // 失败请求的 resource timing 条目可能晚于 error 事件送达
      setTimeout(
        () => parent.postMessage({ action: 'playground:load-error' }, '*'),
        100,
      )
    },
    true,
  )

  window.addEventListener('message', (event) => {
    if (
      event.source !== parent ||
      event.data?.action !== 'playground:load-error-reply'
    )
      return
    showError(event.data.retrying)
  })

  function showError(retrying) {
    document.getElementById('__preview-load-error')?.remove()
    // 样式必须放在 <head>:@vue/repl 每次运行前会重置 body,
    // 而 headHTML 中 <div> 之后的 <style> 会被解析进 body,随之丢失
    if (!document.getElementById('__preview-load-error-style')) {
      const style = document.createElement('style')
      style.id = '__preview-load-error-style'
      style.textContent = ERROR_STYLE
      document.head.append(style)
    }
    const box = document.createElement('div')
    box.id = '__preview-load-error'
    const title = document.createElement('strong')
    title.textContent = retrying
      ? 'Failed to load dependencies from the CDN. Retrying…'
      : 'Failed to load dependencies from the CDN.'
    box.append(title)
    if (!retrying) {
      const tip = document.createElement('p')
      tip.textContent =
        'Click "Refresh sandbox" in the header to retry, or switch the CDN in Settings.'
      box.append(tip)
    }
    for (const item of failed.slice(-5)) {
      const code = document.createElement('code')
      code.textContent = item
      box.append(code)
    }
    // 下一次运行重置 body 时一并清除
    document.body.append(box)
    if (!retrying)
      console.error(
        `[playground] Failed to load dependencies from the CDN.${
          failed.length ? `\n${failed.slice(-5).join('\n')}` : ''
        }`,
      )
  }
})()
