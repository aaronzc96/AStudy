// 搜索引擎配置：icon 为 SVG 字符串，仅显示图标
const SEARCH_ENGINES = {
  google: {
    name: 'Google',
    url: 'https://www.google.com/search?q=',
    icon: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09a7.68 7.68 0 0 1 0-4.18V7.07H2.18a11 11 0 0 0 0 9.86l3.66-2.84z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z"/></svg>'
  },
  bing: {
    name: 'Bing',
    url: 'https://www.bing.com/search?q=',
    icon: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="#008373" d="M5 3v15.5l5-2.4v-5.6l3.5 1.7L19 9.7 5 3z"/><path fill="#00A98F" d="M10 16.1l5 2.4v-5.6l-5 3.2z"/></svg>'
  },
  baidu: {
    name: '百度',
    url: 'https://www.baidu.com/s?wd=',
    icon: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="#2932E1" d="M9.5 3.5c1.2 0 2.2 1.3 2.2 2.9s-1 2.9-2.2 2.9-2.2-1.3-2.2-2.9 1-2.9 2.2-2.9zm5 0c1.2 0 2.2 1.3 2.2 2.9s-1 2.9-2.2 2.9-2.2-1.3-2.2-2.9 1-2.9 2.2-2.9zM5 10c1 0 1.8 1 1.8 2.3S6 14.6 5 14.6s-1.8-1-1.8-2.3S4 10 5 10zm14 0c1 0 1.8 1 1.8 2.3s-.8 2.3-1.8 2.3-1.8-1-1.8-2.3S18 10 19 10zm-7 3c2.5 0 6 3.6 6 6.2 0 1.4-1 1.8-3 1.8-1 0-2-.5-3-.5s-2 .5-3 .5c-2 0-3-.4-3-1.8 0-2.6 3.5-6.2 6-6.2z"/></svg>'
  },
  duckduckgo: {
    name: 'DuckDuckGo',
    url: 'https://duckduckgo.com/?q=',
    icon: '<svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="10" fill="#DE5833"/><path fill="#fff" d="M14.8 14.5c-.3-.5-1-.6-1.5-.4-.3.1-.6.4-.9.6-.4.2-.8.2-1.2.1-.6-.2-1-.7-1.2-1.3-.1-.3-.3-.5-.6-.4-.3 0-.5.3-.4.6.3 1 1 1.7 1.9 2 .5.2 1.1.2 1.6 0 .5-.1.9-.4 1.3-.7.4-.3.6-.8.4-1.2-.1-.1-.2-.2-.4-.3z"/><circle cx="9" cy="10" r="1.2" fill="#fff"/><circle cx="15" cy="10" r="1.2" fill="#fff"/></svg>'
  }
};

// 用户自定义搜索引擎（可通过编辑界面增删改，存储在 chrome.storage.local）
// 结构与 SEARCH_ENGINES 相同，加载时合并覆盖


// AI 站点配置：url 模板中使用 {q} 占位符代表 URL 编码后的提问内容
// mode: 'query' 直接拼接 URL；'copy' 仅打开站点并提示复制（无 URL 参数支持）
const AI_SITES = {
  gemini: {
    name: 'Gemini',
    home: 'https://gemini.google.com/app',
    url: 'https://gemini.google.com/app',
    mode: 'open',  // gemini 不支持 URL 直问，仅打开
    color: '#4fd8ff'
  },
  chatgpt: {
    name: 'ChatGPT',
    home: 'https://chat.openai.com/',
    url: 'https://chat.openai.com/?q={q}',
    mode: 'query',
    color: '#5cffaf'
  },
  deepseek: {
    name: 'DeepSeek',
    home: 'https://chat.deepseek.com/',
    url: 'https://chat.deepseek.com/?q={q}',
    mode: 'query',
    color: '#7db9a8'
  },
  claude: {
    name: 'Claude',
    home: 'https://claude.ai/',
    url: 'https://claude.ai/?q={q}',
    mode: 'query',
    color: '#8aa8b8'
  },
  kimi: {
    name: 'Kimi',
    home: 'https://kimi.moonshot.cn/',
    url: 'https://kimi.moonshot.cn/search?q={q}',
    mode: 'query',
    color: '#a8c4b0'
  },
  qwen: {
    name: '通义千问',
    home: 'https://tongyi.aliyun.com/qianwen',
    url: 'https://tongyi.aliyun.com/qianwen?query={q}',
    mode: 'query',
    color: '#6ed4ff'
  },
  yiyan: {
    name: '文心一言',
    home: 'https://yiyan.baidu.com/',
    url: 'https://yiyan.baidu.com/',
    mode: 'open',
    color: '#8fb8a0'
  },
  perplexity: {
    name: 'Perplexity',
    home: 'https://www.perplexity.ai/',
    url: 'https://www.perplexity.ai/search?q={q}',
    mode: 'query',
    color: '#5cffaf'
  },
  doubao: {
    name: '豆包',
    home: 'https://www.doubao.com/chat/',
    url: 'https://www.doubao.com/chat/',
    mode: 'open',
    color: '#a8c4b0'
  },
  yuanbao: {
    name: '元宝',
    home: 'https://yuanbao.tencent.com/chat/',
    url: 'https://yuanbao.tencent.com/chat/',
    mode: 'open',
    color: '#4fd8ff'
  }
};
