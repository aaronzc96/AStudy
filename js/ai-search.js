// AI 入口逻辑：点击圆形按钮展开下拉，选择模型后直接跳转
const AISearch = {
  init() {
    const select = document.getElementById('aiSelect');
    if (!select) return;

    const options = select.querySelectorAll('.cs-option');

    // 点击圆形按钮展开/收起
    select.addEventListener('click', (e) => {
      e.stopPropagation();
      document.querySelectorAll('.custom-select.open').forEach(el => {
        if (el !== select) el.classList.remove('open');
      });
      // 关闭历史下拉框和引擎下拉框
      if (window.Search) {
        Search.hideHistory();
        const enginePopover = document.getElementById('enginePopover');
        if (enginePopover) enginePopover.classList.remove('show');
      }
      select.classList.toggle('open');
    });

    // 点击选项直接跳转
    options.forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        select.classList.remove('open');
        const site = AI_SITES[opt.dataset.value];
        if (site && site.home) {
          chrome.tabs.create({ url: site.home });
          App.toast(`正在打开 ${site.name}...`, 'ok');
        }
      });
    });
  }
};
