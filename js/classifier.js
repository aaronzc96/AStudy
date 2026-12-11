// 智能分类器：根据 URL 域名和标题关键词将书签归类
const SMART_CATEGORIES = [
  {
    key: 'ai',
    name: 'AI 智能',
    domains: [
      'openai.com', 'chat.openai.com', 'chatgpt.com', 'gemini.google.com', 'aistudio.google.com',
      'deepseek.com', 'chat.deepseek.com', 'claude.ai', 'kimi.moonshot.cn', 'moonshot.cn',
      'tongyi.aliyun.com', 'qianwen.aliyun.com', 'yiyan.baidu.com', 'perplexity.ai',
      'doubao.com', 'yuanbao.tencent.com', 'chatglm.cn', 'xinghuo.xfyun.cn', 'hailuoai.video',
      'coze.cn', 'poe.com', 'you.com', 'copilot.microsoft.com', 'bard.google.com',
      'huggingface.co', 'civitai.com', 'midjourney.com', 'leonardo.ai', 'runwayml.com'
    ],
    titleKeywords: ['ai', 'chatgpt', 'gpt', 'gemini', 'deepseek', 'claude', 'kimi', '通义', '文心', '豆包', '元宝', '智谱', '星火', 'huggingface', 'midjourney']
  },
  {
    key: 'dev',
    name: '开发技术',
    domains: [
      'github.com', 'gitlab.com', 'gitee.com', 'bitbucket.org',
      'stackoverflow.com', 'stackexchange.com', 'segmentfault.com', 'juejin.cn', 'v2ex.com',
      'developer.mozilla.org', 'docs.microsoft.com', 'learn.microsoft.com',
      'nodejs.org', 'npmjs.com', 'pypi.org', 'maven.apache.org', 'gradle.org',
      'react.dev', 'vuejs.org', 'angular.io', 'svelte.dev', 'nextjs.org', 'nuxt.com',
      'webpack.js.org', 'babeljs.io', 'eslint.org', 'prettier.io',
      'docker.com', 'kubernetes.io', 'terraform.io', 'ansible.com',
      'csdn.net', 'cnblogs.com', 'oschina.net', 'coding.net',
      'jenkins.io', 'travis-ci.org', 'circleci.com',
      'swagger.io', 'postman.com', 'apifox.cn', 'apipost.cn',
      'runoob.com', 'w3school.com.cn', 'w3schools.com', 'npmmirror.com', 'python.org', 'go.dev'
    ],
    titleKeywords: ['github', '代码', '开发', 'api', '文档', '教程', '编程', '前端', '后端', '全栈', '框架', '库', '工具', 'git', 'docker', 'k8s', '算法', 'leetcode', 'stackoverflow']
  },
  {
    key: 'video',
    name: '视频娱乐',
    domains: [
      'youtube.com', 'youtu.be', 'bilibili.com', 'douyin.com', 'tiktok.com', 'kuaishou.com',
      'youku.com', 'iqiyi.com', 'v.qq.com', 'mgtv.com', 'pptv.com', 'le.com',
      'netflix.com', 'disneyplus.com', 'hulu.com', 'hbo.com', 'primevideo.com',
      'spotify.com', 'music.163.com', 'y.qq.com', 'kugou.com', 'kuwo.cn', 'xiami.com',
      'twitch.tv', 'douyu.com', 'huya.com', 'cc.163.com'
    ],
    titleKeywords: ['视频', '电影', '电视剧', '综艺', '动漫', '音乐', '直播', '抖音', '快手', 'b站', '哔哩哔哩', 'youtube', 'netflix', 'video', 'movie', 'film', 'music', 'streaming', 'podcast']
  },
  {
    key: 'social',
    name: '社交网络',
    domains: [
      'weibo.com', 'weibo.cn', 'twitter.com', 'x.com', 'facebook.com', 'instagram.com',
      'linkedin.com', 'threads.net', 'snapchat.com', 'pinterest.com', 'reddit.com',
      'zhihu.com', 'tieba.baidu.com', 'douban.com', 'xiaohongshu.com', 'xhslink.com',
      'qq.com', 'weixin.qq.com', 'wx.qq.com', 'im.dingtalk.com'
    ],
    titleKeywords: ['微博', '推特', '知乎', '豆瓣', '小红书', '贴吧', '论坛', '社区', '朋友圈', 'linkedin', 'reddit', 'social', 'community', 'forum']
  },
  {
    key: 'shopping',
    name: '购物生活',
    domains: [
      'taobao.com', 'tmall.com', 'jd.com', 'pdd.com', 'amazon.com', 'ebay.com', 'aliexpress.com',
      'suning.com', 'gome.com.cn', 'dangdang.com', 'vip.com', 'xiaohongshu.com',
      'meituan.com', 'ele.me', 'dianping.com',
      'tmall.hk', 'jd.hk', 'kaola.com', 'yangkeduo.com', 'vancl.com',
      'ikea.com', 'muji.com', 'uniqlo.com', 'zara.com', 'hm.com',
      'ctrip.com', 'qunar.com', '12306.cn', 'fliggy.com', 'tuniu.com', 'ly.com'
    ],
    titleKeywords: ['淘宝', '京东', '天猫', '拼多多', '亚马逊', '外卖', '团购', '酒店', '机票', '购物', '秒杀', '优惠券', '旅行', '火车票', 'shopping', 'shop', 'store', 'travel', 'hotel']
  },
  {
    key: 'news',
    name: '新闻资讯',
    domains: [
      'news.', 'sina.com.cn', 'sohu.com', '163.com', 'ifeng.com', 'thepaper.cn',
      'cctv.com', 'people.com.cn', 'xinhuanet.com', 'china.com.cn', 'guancha.cn',
      'huanqiu.com', 'chinanews.com', 'caixin.com', 'ftchinese.com', 'wallstreetcn.com',
      '36kr.com', 'huxiu.com', 'sspai.com', 'ifanr.com', 'pingwest.com',
      'techcrunch.com', 'theverge.com', 'engadget.com', 'wired.com'
    ],
    titleKeywords: ['新闻', '资讯', '日报', '头条', '热点', '财经', '科技', '媒体', '观察者', '澎湃', 'news', 'magazine', 'journal', 'media']
  },
  {
    key: 'finance',
    name: '金融理财',
    domains: [
      'alipay.com', 'wechatpay', 'tenpay.com', 'pay.weixin.qq.com',
      'bankcomm.com', 'icbc.com.cn', 'ccb.com', 'boc.cn', 'abchina.com', 'bankofchina.com',
      'stock.', 'fund.', 'eastmoney.com', 'xueqiu.com', 'snowballsecurities.com',
      'hexun.com', 'cninfo.com.cn', 'cs.com.cn', 'chinastock.com.cn',
      'webull.com', 'robinhood.com', 'futu5.com', 'longbridge.global', 'tigerbrokers.com'
    ],
    titleKeywords: ['银行', '支付宝', '微信支付', '股票', '基金', '理财', '证券', '期货', '外汇', '比特币', '数字货币', '钱包', 'bank', 'investing', 'stocks', 'finance', 'wallet']
  },
  {
    key: 'productivity',
    name: '效率工具',
    domains: [
      'feishu.cn', 'larksuite.com', 'dingtalk.com', 'qiye.weixin.qq.com', 'wecom.work',
      'notion.so', 'notion.site', 'yuque.com', 'docs.qq.com', 'shimo.im',
      'processon.com', 'boardmix.cn', 'figma.com', 'mastergo.com', '即时设计',
      'docs.google.com', 'drive.google.com', 'office.com', 'onedrive.com', 'dropbox.com',
      'todoist.com', 'ticktick.com', 'omnifocus.com', 'things.apps',
      'mail.google.com', 'outlook.com', 'qq.com', '163.com', '126.com'
    ],
    titleKeywords: ['办公', '文档', '表格', '协作', '笔记', '任务', '待办', '邮箱', '会议', '日程', '流程图', '思维导图', '网盘', 'productivity', 'calendar', 'tasks', 'notes', 'email', 'documents']
  },
  {
    key: 'learning',
    name: '学习提升',
    domains: [
      'mooc.', 'icourse163.org', 'xuetangx.com', 'cnmooc.org',
      'coursera.org', 'edx.org', 'udemy.com', 'khanacademy.org',
      'study.163.com', 'imooc.com', 'jikexueyuan.com',
      'zhihuishu.com', 'chaoxing.com', 'wisdomtree.me', 'unipus.cn',
      'duolingo.com', 'shanbay.com', 'baike.baidu.com', 'wikipedia.org', 'wiki.',
      'leetcode.cn', 'nowcoder.com', 'acwing.com'
    ],
    titleKeywords: ['课程', '学习', '教育', '培训', '考试', '题库', '英语', '单词', '百科', '知识', 'mooc', '公开课', 'course', 'learning', 'education', 'tutorial']
  },
  {
    key: 'cloud',
    name: '云存储',
    domains: [
      'drive.google.com', 'pan.baidu.com', 'pan.xunlei.com', 'yun.139.com',
      'dropbox.com', 'onedrive.com', 'icloud.com', 'box.com', 'mega.nz',
      'aliyundrive.com', 'quark.cn', 'lanzou.com', '123pan.cn', 'cowtransfer.com',
      'wenshushu.cn', 'feijipan.com'
    ],
    titleKeywords: ['网盘', '云盘', '云存储', '上传', '下载', '文件传输', 'cloud storage', 'file sharing', 'online drive']
  },
  {
    key: 'search',
    name: '搜索引擎',
    domains: [
      'google.com', 'bing.com', 'baidu.com', 'sogou.com', 'so.com', 'duckduckgo.com',
      'yahoo.com', 'yandex.com', 'naver.com'
    ],
    titleKeywords: ['搜索', '搜索首页', 'search engine']
  },
  {
    key: 'other',
    name: '其他站点',
    domains: [],
    titleKeywords: []
  }
];

const Classifier = {
  // 从 URL 中提取域名
  domainOf(url) {
    try {
      return new URL(url).hostname.toLowerCase();
    } catch {
      return '';
    }
  },

  // 判断域名是否匹配分类
  // 两类模式：普通域名（github.com）精确或子域名匹配；前缀模式（news./mooc./stock.）仅匹配子域前缀
  domainMatch(domain, category) {
    return category.domains.some(d => {
      const pattern = d.trim().toLowerCase();
      if (!pattern) return false;
      if (pattern.endsWith('.')) {
        // 前缀模式：news. 匹配 news.google.com，但不匹配 somenews.com
        return domain.startsWith(pattern) || domain.includes('.' + pattern);
      }
      // 完整域名相等或子域名：github.com 匹配 www.github.com
      return domain === pattern || domain.endsWith('.' + pattern);
    });
  },

  // 判断标题关键词是否匹配分类
  titleMatch(title, category) {
    if (!title || !category.titleKeywords.length) return false;
    const t = title.toLowerCase();
    return category.titleKeywords.some(k => t.includes(k.toLowerCase()));
  },

  classify(bookmark) {
    const domain = this.domainOf(bookmark.url);
    const title = (bookmark.title || '').toLowerCase();

    // 1. 优先域名匹配：多个分类都命中时，取最长匹配模式（更具体者胜出）
    //    e.g. docs.qq.com 命中「效率工具」而非 qq.com 的「社交网络」
    let bestCat = null, bestLen = -1;
    for (const cat of SMART_CATEGORIES) {
      if (cat.key === 'other') continue;
      for (const d of cat.domains) {
        const p = d.trim().toLowerCase();
        if (!p || p.length <= bestLen) continue;
        let matched;
        if (p.endsWith('.')) {
          matched = domain.startsWith(p) || domain.includes('.' + p);
        } else {
          matched = domain === p || domain.endsWith('.' + p);
        }
        if (matched) { bestCat = cat; bestLen = p.length; }
      }
    }
    if (bestCat) return bestCat;

    // 2. 其次标题关键词匹配
    for (const cat of SMART_CATEGORIES) {
      if (cat.key === 'other') continue;
      if (this.titleMatch(title, cat)) return cat;
    }

    // 3. 尝试根据 URL 路径匹配
    for (const cat of SMART_CATEGORIES) {
      if (cat.key === 'other') continue;
      try {
        const url = new URL(bookmark.url);
        const path = (url.pathname + url.search).toLowerCase();
        if (cat.titleKeywords.some(k => path.includes(k.toLowerCase()))) return cat;
      } catch {}
    }

    // 兜底
    return SMART_CATEGORIES.find(c => c.key === 'other');
  },

  // 对书签列表进行智能分组
  group(bookmarks, overrides = {}) {
    const groups = SMART_CATEGORIES.map(cat => ({ name: cat.name, key: cat.key, bookmarks: [] }));
    bookmarks.forEach(bm => {
      const manual = SMART_CATEGORIES.find(cat => cat.key === overrides[bm.id]);
      const cat = manual || this.classify(bm);
      const group = groups.find(g => g.key === cat.key) || groups[groups.length - 1];
      group.bookmarks.push(bm);
    });
    return groups.filter(g => g.bookmarks.length > 0);
  }
};
