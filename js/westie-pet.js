// 西高地电子宠物：仅走路和自主奔跑时运行 requestAnimationFrame。
const WestiePet = {
  storageKey: 'westie_pet_state_v1',
  size: 144,
  groundBottom: 16,
  x: 24,
  lift: 0,
  tilt: 0,
  direction: -1,
  state: '',
  lastActivity: 0,
  awakeUntil: 0,
  lastZzz: 0,
  walkFrameId: 0,
  runFrameId: 0,
  runTimer: 0,
  curiousTimer: 0,
  fallFrameId: 0,
  stateTimer: 0,
  happyTimer: 0,
  feedTimer: 0,
  playTimer: 0,
  stretchTimer: 0,
  press: null,
  pinned: false,
  growthThresholds: [0, 20, 55, 100, 160],
  growthTitles: ['初见', '亲近伙伴', '活力玩伴', '贴心伙伴', '挚友'],
  growthUnlocks: ['双爱心', '玩球音符', '每日迎接', '三连爱心'],

  init() {
    if (this.root) return;
    this.restoreData();
    const root = document.createElement('div');
    root.className = 'westie-pet';
    root.tabIndex = 0;
    root.setAttribute('role', 'button');
    root.setAttribute('aria-label', this.petAriaLabel());
    root.innerHTML = '<span class="westie-body"><span class="westie-sprite"></span></span>';
    this.sprite = root.querySelector('.westie-sprite');
    document.body.appendChild(root);
    this.root = root;
    root.dataset.level = String(this.level());
    root.dataset.outfit = this.petData.outfit;
    this.loadSleepHitMask();
    this.size = root.offsetWidth || this.size;
    if (this.pinned) {
      this.x = this.clamp(this.petData.x, 0, this.maxX());
      this.fixedTop = this.clamp(this.petData.top, 0, Math.max(0, window.innerHeight - this.size));
      this.lift = this.groundTop() - this.fixedTop;
    } else {
      this.x = Math.min(24, this.maxX());
    }
    root.hidden = !this.petData.visible;
    this.lastActivity = Date.now();
    this.renderPosition();
    if (this.petData.visible) this.setState(this.isNight() ? 'sleep' : 'idle');
    else { this.state = 'idle'; root.dataset.state = 'idle'; this.updateSpriteImage(); }
    this.createMenu();
    this.bindEvents();
    this.scheduleState();
    this.scheduleRun();
    this.routineTimer = setInterval(() => this.checkRoutine(), 3000);
    setTimeout(() => this.maybeGreet(), 900);
    setTimeout(() => {
      this.preloadedImages = ['extra', 'play', 'stretch', 'curious', 'run'].map(sheet => {
        const image = new Image();
        image.src = this.spritePath(sheet);
        return image;
      });
    }, 1200);
  },

  restoreData() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(this.storageKey) || '{}') || {}; } catch (e) { /* 存储不可用 */ }
    const satiety = Number(saved.satiety);
    const mood = Number(saved.mood);
    const bondXp = Number(saved.bondXp);
    this.petData = {
      visible: saved.visible !== false,
      pinned: saved.pinned === true,
      x: Number(saved.x),
      top: Number(saved.top),
      satiety: Number.isFinite(satiety) ? this.clamp(satiety, 0, 100) : 70,
      mood: Number.isFinite(mood) ? this.clamp(mood, 0, 100) : 70,
      moodUpdatedAt: Number.isFinite(saved.moodUpdatedAt) ? saved.moodUpdatedAt : Date.now(),
      bondXp: Number.isFinite(bondXp) ? this.clamp(bondXp, 0, 160) : 0,
      name: this.cleanName(saved.name),
      outfit: saved.outfit === 'vest' ? 'vest' : 'scarf',
      careDay: typeof saved.careDay === 'string' ? saved.careDay : '',
      dailyCare: saved.dailyCare && typeof saved.dailyCare === 'object' ? {
        feed: saved.dailyCare.feed === true,
        play: saved.dailyCare.play === true,
        pet: saved.dailyCare.pet === true
      } : { feed: false, play: false, pet: false },
      greetedDay: typeof saved.greetedDay === 'string' ? saved.greetedDay : '',
      feedCount: Number.isInteger(saved.feedCount) && saved.feedCount >= 0 ? saved.feedCount : 0,
      playCount: Number.isInteger(saved.playCount) && saved.playCount >= 0 ? saved.playCount : 0,
      petCount: Number.isInteger(saved.petCount) && saved.petCount >= 0 ? saved.petCount : 0,
      lastFedAt: Number.isFinite(saved.lastFedAt) ? saved.lastFedAt : 0,
      updatedAt: Number.isFinite(saved.updatedAt) ? saved.updatedAt : Date.now()
    };
    this.pinned = this.petData.pinned && Number.isFinite(this.petData.x) &&
      Number.isFinite(this.petData.top);
  },

  satietyNow() {
    const elapsedHours = Math.min(24, Math.max(0, Date.now() - this.petData.updatedAt) / 3600000);
    return this.clamp(this.petData.satiety - elapsedHours * 2, 20, 100);
  },

  moodNow() {
    const elapsedHours = Math.min(24, Math.max(0, Date.now() - this.petData.moodUpdatedAt) / 3600000);
    return this.clamp(this.petData.mood - elapsedHours * 1.5, 30, 100);
  },

  todayKey() {
    const date = new Date();
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  },

  cleanName(value) {
    const name = Array.from(typeof value === 'string' ? value.trim() : '')
      .filter(char => !/[\u0000-\u001f\u007f]/.test(char)).slice(0, 10).join('');
    return name || '西高地';
  },

  level() {
    return this.growthThresholds.reduce((level, threshold, index) =>
      this.petData.bondXp >= threshold ? index + 1 : level, 1);
  },

  dailyCare() {
    return this.petData.careDay === this.todayKey()
      ? this.petData.dailyCare : { feed: false, play: false, pet: false };
  },

  applyCare(kind, gains) {
    const now = Date.now();
    const previousLevel = this.level();
    this.petData.satiety = this.clamp(this.satietyNow() + (gains.satiety || 0), 20, 100);
    this.petData.mood = this.clamp(this.moodNow() + (gains.mood || 0), 30, 100);
    this.petData.updatedAt = now;
    this.petData.moodUpdatedAt = now;
    if (this.petData.careDay !== this.todayKey()) {
      this.petData.careDay = this.todayKey();
      this.petData.dailyCare = { feed: false, play: false, pet: false };
    }
    if (!this.petData.dailyCare[kind]) {
      this.petData.dailyCare[kind] = true;
      this.petData.bondXp = Math.min(160, this.petData.bondXp + gains.xp);
    }
    this.saveData();
    this.root.dataset.level = String(this.level());
    this.updateMenu();
    if (this.level() > previousLevel) this.emitBubble(`Lv.${this.level()}`);
  },

  saveData() {
    this.petData.satiety = this.satietyNow();
    this.petData.mood = this.moodNow();
    this.petData.updatedAt = Date.now();
    this.petData.moodUpdatedAt = this.petData.updatedAt;
    this.petData.pinned = this.pinned;
    this.petData.x = this.x;
    this.petData.top = this.groundTop() - this.lift;
    try { localStorage.setItem(this.storageKey, JSON.stringify(this.petData)); } catch (e) { /* 存储不可用 */ }
  },

  createMenu() {
    const trigger = document.getElementById('petMenuBtn');
    if (!trigger) return;
    this.menuTrigger = trigger;
    const menu = document.createElement('div');
    menu.id = 'westieMenu';
    menu.className = 'westie-menu';
    menu.hidden = true;
    menu.innerHTML = `
      <div class="westie-menu-heading"><strong id="westiePetName"></strong><span id="westieLevel"></span></div>
      <div class="westie-menu-status" id="westieStatus"></div>
      <div class="westie-name-row">
        <input id="westieNameInput" type="text" maxlength="20" aria-label="给西高地取名" />
        <button type="button" id="westieSaveName">保存名字</button>
      </div>
      <div class="westie-stat"><span>饱腹</span><span id="westieSatietyText"></span></div>
      <div class="westie-stat-track"><span id="westieSatiety"></span></div>
      <div class="westie-stat"><span>心情</span><span id="westieMoodText"></span></div>
      <div class="westie-stat-track"><span id="westieMood"></span></div>
      <div class="westie-stat"><span>亲密度</span><span id="westieBondText"></span></div>
      <div class="westie-stat-track"><span id="westieBond"></span></div>
      <div class="westie-menu-hint" id="westieNextUnlock"></div>
      <div class="westie-care-tip">每天首次喂粮、陪玩、摸摸可增加亲密度</div>
      <div class="westie-menu-actions">
        <button type="button" id="westieFeed">喂粮</button>
        <button type="button" id="westiePlay">陪玩</button>
      </div>
      <div class="westie-outfit-title">动作</div>
      <div class="westie-menu-actions westie-motion-actions" role="group" aria-label="让西高地做动作">
        <button type="button" data-action="happy">摸摸</button>
        <button type="button" data-action="idle">待机</button>
        <button type="button" data-action="curious">好奇</button>
        <button type="button" data-action="stretch">伸懒腰</button>
        <button type="button" data-action="held">抱抱</button>
        <button type="button" data-action="sleep">睡觉</button>
        <button type="button" data-action="walk">巡逻</button>
        <button type="button" data-action="run">跑圈</button>
        <button type="button" id="westieReset">回到底部</button>
      </div>
      <div class="westie-outfit-title">换装</div>
      <div class="westie-outfits" role="group" aria-label="选择西高地服装">
        <button type="button" data-outfit="scarf">红格围巾</button>
        <button type="button" data-outfit="vest">绿色针织背心</button>
      </div>`;
    document.body.appendChild(menu);
    this.menu = menu;
    this.renderMenuLabels();
    trigger.addEventListener('click', () => this.setVisible(!this.petData.visible));
    menu.addEventListener('click', e => e.stopPropagation());
    menu.querySelector('#westieFeed').addEventListener('click', () => this.feed());
    menu.querySelector('#westiePlay').addEventListener('click', () => this.play());
    menu.querySelector('#westieReset').addEventListener('click', () => this.resetPosition());
    menu.querySelectorAll('[data-action]').forEach(button => {
      button.addEventListener('click', () => this.triggerAction(button.dataset.action));
    });
    menu.querySelector('#westieSaveName').addEventListener('click', () => this.saveName());
    menu.querySelector('#westieNameInput').addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); this.saveName(); }
    });
    menu.querySelectorAll('[data-outfit]').forEach(button => {
      button.addEventListener('click', () => this.selectOutfit(button.dataset.outfit));
    });
    document.addEventListener('click', () => this.closeMenu());
    document.addEventListener('keydown', e => { if (e.key === 'Escape') this.closeMenu(); });
    this.updateMenu();
  },

  openMenuAt(x, y) {
    if (!this.menu || !this.petData.visible) return;
    if (typeof App !== 'undefined') App.closeFooterMenus?.();
    this.updateMenu();
    this.menu.hidden = false;
    const width = this.menu.offsetWidth;
    const height = this.menu.offsetHeight;
    const pet = this.root.getBoundingClientRect();
    const margin = 12;
    const right = pet.right + margin;
    const left = pet.left - width - margin;
    const above = pet.top - height - margin;
    const below = pet.bottom + margin;
    const sideTop = this.clamp(y - height / 2, margin, Math.max(margin, window.innerHeight - height - margin));
    let menuLeft;
    let menuTop;
    if (right + width <= window.innerWidth - margin) {
      menuLeft = right; menuTop = sideTop;
    } else if (left >= margin) {
      menuLeft = left; menuTop = sideTop;
    } else if (above >= margin) {
      menuLeft = this.clamp(x - width / 2, margin, Math.max(margin, window.innerWidth - width - margin));
      menuTop = above;
    } else {
      menuLeft = this.clamp(x - width / 2, margin, Math.max(margin, window.innerWidth - width - margin));
      menuTop = this.clamp(below, margin, Math.max(margin, window.innerHeight - height - margin));
    }
    this.menu.style.left = `${menuLeft}px`;
    this.menu.style.top = `${menuTop}px`;
  },

  closeMenu() {
    if (!this.menu || this.menu.hidden) return;
    this.menu.hidden = true;
  },

  saveName() {
    const input = this.menu.querySelector('#westieNameInput');
    this.petData.name = this.cleanName(input.value);
    this.root.setAttribute('aria-label', this.petAriaLabel());
    this.saveData();
    this.updateMenu();
  },

  selectOutfit(outfit) {
    if (!['scarf', 'vest'].includes(outfit)) return;
    this.petData.outfit = outfit;
    this.root.dataset.outfit = outfit;
    this.updateSpriteImage();
    this.loadSleepHitMask();
    this.saveData();
    this.updateMenu();
  },

  updateMenu() {
    if (!this.menu) return;
    this.menu.querySelector('#westiePetName').textContent = this.displayName();
    const nameInput = this.menu.querySelector('#westieNameInput');
    if (document.activeElement !== nameInput) nameInput.value = this.displayName();
    this.menu.querySelectorAll('[data-outfit]').forEach(button => {
      const active = button.dataset.outfit === this.petData.outfit;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    const level = this.level();
    const care = this.dailyCare();
    const done = Object.values(care).filter(Boolean).length;
    const current = this.growthThresholds[level - 1];
    const next = this.growthThresholds[level];
    const progress = next == null ? 100 : (this.petData.bondXp - current) / (next - current) * 100;
    this.menu.querySelector('#westieLevel').textContent = `Lv.${level}`;
    this.menu.querySelector('#westieStatus').textContent =
      I18n.t(`${this.growthTitles[level - 1]} · 今日照顾 ${done}/3 · 已喂 ${this.petData.feedCount} 次`,
        `${['New friend', 'Close companion', 'Playful pal', 'Trusted friend', 'Best friend'][level - 1]} · Care today ${done}/3 · Fed ${this.petData.feedCount} times`);
    this.menu.querySelector('#westieSatietyText').textContent = `${Math.round(this.satietyNow())}%`;
    this.menu.querySelector('#westieSatiety').style.width = `${this.satietyNow()}%`;
    this.menu.querySelector('#westieMoodText').textContent = `${Math.round(this.moodNow())}%`;
    this.menu.querySelector('#westieMood').style.width = `${this.moodNow()}%`;
    this.menu.querySelector('#westieBondText').textContent = next == null
      ? I18n.t('已满级', 'Max level') : `${this.petData.bondXp}/${next}`;
    this.menu.querySelector('#westieBond').style.width = `${progress}%`;
    this.menu.querySelector('#westieNextUnlock').textContent = next == null
      ? I18n.t('已经成为最亲近的伙伴', 'You are the closest of friends')
      : I18n.t(`下一级解锁：${this.growthUnlocks[level - 1]}`,
        `Next unlock: ${['Double hearts', 'Play notes', 'Daily greeting', 'Triple hearts'][level - 1]}`);
    this.menu.querySelector('#westieFeed').textContent = care.feed
      ? I18n.t('喂粮 · 今日已成长', 'Feed · cared for today')
      : I18n.t('喂粮 · +8 亲密', 'Feed · +8 bond');
    this.menu.querySelector('#westiePlay').textContent = care.play
      ? I18n.t('陪玩 · 今日已成长', 'Play · cared for today')
      : I18n.t('陪玩 · +12 亲密', 'Play · +12 bond');
    this.menuTrigger.textContent = this.petData.visible
      ? I18n.t('宠物：开', 'Pet: On') : I18n.t('宠物：关', 'Pet: Off');
    this.menuTrigger.classList.toggle('on', this.petData.visible);
    this.menu.querySelector('#westieReset').hidden = !this.pinned;
  },

  displayName() {
    return I18n.lang === 'en' && this.petData.name === '西高地' ? 'Westie' : this.petData.name;
  },

  petAriaLabel() {
    return I18n.t(`${this.petData.name}，左击摸摸，右击打开养成菜单`,
      `${this.displayName()}. Left click to pet; right click for care menu`);
  },

  renderMenuLabels() {
    if (!this.menu) return;
    const set = (selector, zh, en) => {
      const element = this.menu.querySelector(selector);
      if (element) element.textContent = I18n.t(zh, en);
    };
    set('#westieSaveName', '保存名字', 'Save name');
    set('.westie-care-tip', '每天首次喂粮、陪玩、摸摸可增加亲密度',
      'The first feed, play, and pet each day grow your bond');
    this.menu.querySelectorAll('.westie-stat > span:first-child').forEach((element, index) => {
      element.textContent = I18n.t(['饱腹', '心情', '亲密度'][index],
        ['Fullness', 'Mood', 'Bond'][index]);
    });
    this.menu.querySelectorAll('.westie-outfit-title').forEach((element, index) => {
      element.textContent = I18n.t(['动作', '换装'][index], ['Actions', 'Outfits'][index]);
    });
    const actions = {
      happy: ['摸摸', 'Pet'], idle: ['待机', 'Rest'], curious: ['好奇', 'Curious'],
      stretch: ['伸懒腰', 'Stretch'], held: ['抱抱', 'Pick up'], sleep: ['睡觉', 'Sleep'],
      walk: ['巡逻', 'Walk'], run: ['跑圈', 'Run around']
    };
    for (const [action, [zh, en]] of Object.entries(actions)) {
      set(`[data-action="${action}"]`, zh, en);
    }
    set('#westieReset', '回到底部', 'Move to bottom');
    set('[data-outfit="scarf"]', '红格围巾', 'Red plaid scarf');
    set('[data-outfit="vest"]', '绿色针织背心', 'Green knit vest');
    this.menu.querySelector('#westieNameInput').setAttribute('aria-label',
      I18n.t('给西高地取名', 'Name your Westie'));
    this.menu.querySelector('.westie-motion-actions').setAttribute('aria-label',
      I18n.t('让西高地做动作', 'Westie actions'));
    this.menu.querySelector('.westie-outfits').setAttribute('aria-label',
      I18n.t('选择西高地服装', 'Choose a Westie outfit'));
  },

  refreshLanguage() {
    if (!this.root) return;
    this.root.setAttribute('aria-label', this.petAriaLabel());
    this.renderMenuLabels();
    this.updateMenu();
  },

  setVisible(visible) {
    this.petData.visible = visible;
    this.root.hidden = !visible;
    if (!visible) {
      clearTimeout(this.feedTimer);
      clearTimeout(this.playTimer);
      clearTimeout(this.stretchTimer);
      this.closeMenu();
      this.setState('idle');
    } else {
      this.lastActivity = Date.now();
      this.setState(this.isNight() ? 'sleep' : 'idle');
    }
    this.saveData();
    this.updateMenu();
  },

  resetPosition() {
    this.pinned = false;
    this.fixedTop = null;
    this.x = Math.min(24, this.maxX());
    this.lift = 0;
    this.tilt = 0;
    this.renderPosition();
    this.setState(this.isNight() ? 'sleep' : 'idle');
    this.saveData();
    this.updateMenu();
    this.closeMenu();
  },

  triggerAction(action) {
    if (!this.petData.visible) this.setVisible(true);
    this.closeMenu();
    if (action === 'happy') { this.clickHappy(); return; }
    clearTimeout(this.happyTimer);
    clearTimeout(this.feedTimer);
    clearTimeout(this.playTimer);
    clearTimeout(this.stretchTimer);
    clearTimeout(this.curiousTimer);
    if (this.fallFrameId) cancelAnimationFrame(this.fallFrameId);
    this.fallFrameId = 0;
    this.noteActivity();

    if (action === 'walk') {
      this.direction = this.x <= 1 ? 1 : this.x >= this.maxX() - 1 ? -1
        : Math.random() < .5 ? -1 : 1;
      this.renderPosition();
      this.setState('walk');
      return;
    }
    if (action === 'run') {
      this.pinned = false;
      this.fixedTop = null;
      this.lift = 0;
      this.tilt = 0;
      this.renderPosition();
      this.saveData();
      this.updateMenu();
      this.startRun();
      return;
    }

    if (!['idle', 'curious', 'stretch', 'held', 'sleep'].includes(action)) return;
    if (action === 'sleep') {
      this.awakeUntil = 0;
      this.setState('sleep');
      return;
    }
    this.lastActivity = Date.now();
    this.awakeUntil = this.lastActivity + 15000;
    this.setState(action);
    if (action !== 'idle') {
      const duration = action === 'stretch' ? 1200 : 2200;
      this.curiousTimer = setTimeout(() => {
        if (this.state === action) this.setState(this.shouldSleep() ? 'sleep' : 'idle');
      }, duration);
    }
  },

  feed() {
    if (!this.petData.visible) this.setVisible(true);
    this.noteActivity();
    clearTimeout(this.happyTimer);
    clearTimeout(this.feedTimer);
    clearTimeout(this.playTimer);
    clearTimeout(this.stretchTimer);
    if (this.fallFrameId) cancelAnimationFrame(this.fallFrameId);
    this.fallFrameId = 0;
    const now = Date.now();
    this.petData.lastFedAt = now;
    this.petData.feedCount += 1;
    this.applyCare('feed', { satiety: 25, mood: 5, xp: 8 });
    this.closeMenu();
    this.setState('eat');
    this.feedTimer = setTimeout(() => {
      if (this.state !== 'eat') return;
      if (!this.pinned && this.lift > 0) this.beginFall();
      else this.setState(this.isNight() ? 'sleep' : 'idle');
    }, 2800);
  },

  play() {
    if (!this.petData.visible) this.setVisible(true);
    this.noteActivity();
    clearTimeout(this.happyTimer);
    clearTimeout(this.feedTimer);
    clearTimeout(this.playTimer);
    clearTimeout(this.stretchTimer);
    if (this.fallFrameId) cancelAnimationFrame(this.fallFrameId);
    this.fallFrameId = 0;
    this.petData.playCount += 1;
    this.applyCare('play', { mood: 18, xp: 12 });
    this.closeMenu();
    this.setState('play');
    if (this.level() >= 3) this.emitBubble('♪');
    this.playTimer = setTimeout(() => {
      if (this.state !== 'play') return;
      if (!this.pinned && this.lift > 0) this.beginFall();
      else this.setState(this.shouldSleep() ? 'sleep' : 'idle');
    }, 2600);
  },

  maybeGreet() {
    if (this.level() < 4 || !this.petData.visible || this.isNight() ||
        this.petData.greetedDay === this.todayKey() || this.state !== 'idle') return;
    this.petData.greetedDay = this.todayKey();
    this.saveData();
    this.setState('happy');
    this.emitBubble('♥');
    clearTimeout(this.happyTimer);
    this.happyTimer = setTimeout(() => {
      if (this.state === 'happy') this.setState('idle');
    }, 1800);
  },

  maxX() { return Math.max(0, window.innerWidth - this.size); },
  groundTop() { return window.innerHeight - this.groundBottom - this.size; },
  clamp(value, min, max) { return Math.min(Math.max(value, min), max); },
  isNight() { const hour = new Date().getHours(); return hour >= 23 || hour < 6; },
  shouldSleep() {
    const now = Date.now();
    return this.isNight() ? now >= this.awakeUntil : now - this.lastActivity >= 45000;
  },

  renderPosition() {
    this.root.style.setProperty('--westie-x', `${this.x.toFixed(1)}px`);
    this.root.style.setProperty('--westie-lift', `${this.lift.toFixed(1)}px`);
    this.root.style.setProperty('--westie-tilt', `${this.tilt.toFixed(1)}deg`);
    this.root.dataset.facing = this.direction > 0 ? 'right' : 'left';
  },

  setState(next) {
    if (this.state === next) { this.updateSpriteImage(); return; }
    if (this.walkFrameId) cancelAnimationFrame(this.walkFrameId);
    this.walkFrameId = 0;
    if (this.runFrameId) cancelAnimationFrame(this.runFrameId);
    this.runFrameId = 0;
    if (this.state === 'run' && next !== 'held') {
      this.lift = 0;
      this.renderPosition();
    }
    this.state = next;
    this.root.dataset.state = next;
    this.updateSpriteImage();
    if (next === 'walk') {
      this.lastWalkFrame = 0;
      this.walkFrameId = requestAnimationFrame(time => this.walk(time));
    } else if (next === 'sleep') {
      this.emitBubble('Zzz');
      this.lastZzz = Date.now();
    }
  },

  spritePath(sheet) {
    const name = sheet === 'main' ? 'sprite' : sheet;
    const suffix = this.petData.outfit === 'vest' ? '-vest' : '';
    return `images/westie-${name}${suffix}.png`;
  },

  updateSpriteImage() {
    const sheet = this.state === 'held' || this.state === 'eat' ? 'extra'
      : ['play', 'stretch', 'curious', 'run'].includes(this.state) ? this.state : 'main';
    const path = this.spritePath(sheet);
    if (this.usingPath === path) return;
    this.sprite.style.backgroundImage = `url("${path}")`;
    this.usingPath = path;
  },

  walk(time) {
    if (this.state !== 'walk' || document.hidden) return;
    const dt = this.lastWalkFrame ? Math.min((time - this.lastWalkFrame) / 1000, .05) : 0;
    this.lastWalkFrame = time;
    // 一次巡逻从当前位置走到所选方向的视口边界。
    this.x += this.direction * 110 * dt;
    if ((this.direction < 0 && this.x <= 0) ||
        (this.direction > 0 && this.x >= this.maxX())) {
      this.x = this.clamp(this.x, 0, this.maxX());
      this.renderPosition();
      this.setState('idle');
      if (this.pinned) this.saveData();
      return;
    }
    this.renderPosition();
    this.walkFrameId = requestAnimationFrame(next => this.walk(next));
  },

  scheduleState() {
    clearTimeout(this.stateTimer);
    this.stateTimer = setTimeout(() => {
      if (this.petData.visible && !document.hidden &&
          !['held', 'eat', 'fall', 'happy', 'sleep', 'play', 'stretch', 'run', 'curious', 'walk'].includes(this.state)) {
        if (this.shouldSleep()) {
          this.setState('sleep');
        } else if (this.pinned || this.isNight() || this.moodNow() < 40) {
          this.setState('idle');
        } else if (Math.random() < .12) {
          this.setState('curious');
          clearTimeout(this.curiousTimer);
          this.curiousTimer = setTimeout(() => {
            if (this.state === 'curious') this.setState('idle');
          }, 2200);
        } else if (Math.random() < .65) {
          this.direction = this.x <= 1 ? 1 : this.x >= this.maxX() - 1 ? -1
            : Math.random() < .5 ? -1 : 1;
          this.renderPosition();
          this.setState('walk');
        } else {
          this.setState('idle');
        }
      }
      this.scheduleState();
    }, 5000 + Math.random() * 3000);
  },

  uiBusy() {
    return Boolean(document.querySelector(
      '.search-box:focus-within, .history-popover.show, .engine-popover.show, ' +
      '.bm-search-wrap:focus-within, .bm-suggest.show, .ai-circle.open, ' +
      '.bookmark-panel.open, .daily-quote.expanded, .footer-popover:not([hidden]), ' +
      '.modal-mask[style*="display: grid"]'
    ));
  },

  scheduleRun() {
    clearTimeout(this.runTimer);
    this.runTimer = setTimeout(() => {
      if (this.petData.visible && !this.pinned && !document.hidden && !this.shouldSleep() &&
          this.moodNow() >= 50 && !this.uiBusy() && ['idle', 'walk'].includes(this.state)) {
        this.startRun();
      }
      this.scheduleRun();
    }, 65000 + Math.random() * 55000);
  },

  startRun() {
    if (this.state === 'run') this.setState('idle');
    this.runOriginX = this.x;
    this.runStart = 0;
    this.runRadiusX = Math.min(190, Math.max(40, this.maxX() / 3));
    this.runRadiusY = Math.min(180, Math.max(50, window.innerHeight / 3));
    this.setState('run');
    this.runFrameId = requestAnimationFrame(time => this.runLoop(time));
  },

  runLoop(time) {
    if (this.state !== 'run' || document.hidden || this.uiBusy()) {
      if (this.state === 'run') this.setState('idle');
      return;
    }
    if (!this.runStart) this.runStart = time;
    const progress = Math.min(1, (time - this.runStart) / 5600);
    const angle = progress * Math.PI * 2;
    const dx = this.runRadiusX * Math.sin(angle);
    this.x = this.clamp(this.runOriginX + dx, 0, this.maxX());
    this.lift = this.runRadiusY * (1 - Math.cos(angle)) / 2;
    this.direction = Math.cos(angle) >= 0 ? 1 : -1;
    this.renderPosition();
    if (progress < 1) {
      this.runFrameId = requestAnimationFrame(next => this.runLoop(next));
    } else {
      this.x = this.runOriginX;
      this.setState('play');
      this.playTimer = setTimeout(() => {
        if (this.state === 'play') this.setState('idle');
      }, 1800);
    }
  },

  checkRoutine() {
    if (!this.petData.visible || document.hidden ||
        ['held', 'eat', 'fall', 'happy', 'play', 'stretch', 'curious'].includes(this.state)) return;
    if (this.state === 'run' && this.uiBusy()) { this.setState('idle'); return; }
    if (this.state === 'run') return;
    if (this.state !== 'sleep' && this.shouldSleep()) this.setState('sleep');
    if (this.state === 'sleep' && Date.now() - this.lastZzz > 9000) {
      this.emitBubble('Zzz');
      this.lastZzz = Date.now();
    }
  },

  noteActivity() {
    const now = Date.now();
    if (now - this.lastActivity < 250) return;
    this.lastActivity = now;
  },

  wakeFromHover() {
    const now = Date.now();
    this.lastActivity = now;
    this.awakeUntil = now + 15000;
    if (this.state === 'sleep') {
      this.setState('stretch');
      clearTimeout(this.stretchTimer);
      this.stretchTimer = setTimeout(() => {
        if (this.state === 'stretch') this.setState('idle');
      }, 1200);
    }
  },

  loadSleepHitMask() {
    this.sleepHitMask = null;
    this.sleepHitMaskFailed = false;
    const path = this.spritePath('main');
    const image = new Image();
    image.onload = () => {
      if (path !== this.spritePath('main')) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 128;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(image, 0, 1536, 512, 512, 0, 0, 128, 128);
        const rgba = ctx.getImageData(0, 0, 128, 128).data;
        this.sleepHitMask = Uint8Array.from({ length: 128 * 128 }, (_, i) => rgba[i * 4 + 3]);
      } catch (e) {
        this.sleepHitMaskFailed = true;
      }
    };
    image.onerror = () => { if (path === this.spritePath('main')) this.sleepHitMaskFailed = true; };
    image.src = path;
  },

  isOnVisibleSleepingPet(e) {
    const rect = this.root.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    let x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    if (x < 0 || x >= 1 || y < 0 || y >= 1) return false;
    if (this.direction > 0) x = 1 - x;
    if (this.sleepHitMask) {
      return this.sleepHitMask[Math.floor(y * 128) * 128 + Math.min(127, Math.floor(x * 128))] >= 80;
    }
    // 图片尚未解码时不提前唤醒；加载失败时保留一个较小的备用命中区。
    return this.sleepHitMaskFailed && x > .15 && x < .85 && y > .55 && y < .9;
  },

  bindEvents() {
    this.root.addEventListener('pointerdown', e => this.onPointerDown(e));
    this.root.addEventListener('pointermove', e => this.onPointerMove(e));
    this.root.addEventListener('pointerup', e => this.onPointerUp(e));
    this.root.addEventListener('pointercancel', e => this.onPointerUp(e, true));
    this.root.addEventListener('contextmenu', e => {
      e.preventDefault();
      e.stopPropagation();
      this.openMenuAt(e.clientX, e.clientY);
    });
    this.root.addEventListener('keydown', e => {
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        e.preventDefault();
        const rect = this.root.getBoundingClientRect();
        this.openMenuAt(rect.right, rect.top + rect.height / 2);
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.clickHappy();
      }
    });
    document.addEventListener('mousemove', () => this.noteActivity(), { passive: true });
    document.addEventListener('keydown', () => this.noteActivity(), { passive: true });
    window.addEventListener('resize', () => {
      const pinnedTop = this.pinned ? this.fixedTop : null;
      this.size = this.root.offsetWidth || this.size;
      this.x = this.clamp(this.x, 0, this.maxX());
      if (this.pinned) {
        this.fixedTop = this.clamp(pinnedTop, 0, Math.max(0, window.innerHeight - this.size));
        this.lift = this.groundTop() - this.fixedTop;
      } else {
        this.lift = this.clamp(this.lift, 0, Math.max(0, this.groundTop()));
      }
      this.renderPosition();
      if (this.pinned) this.saveData();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'run') {
        this.setState('idle');
        return;
      }
      if (document.hidden && this.walkFrameId) {
        cancelAnimationFrame(this.walkFrameId);
        this.walkFrameId = 0;
      } else if (!document.hidden && this.state === 'walk' && !this.walkFrameId) {
        this.lastWalkFrame = 0;
        this.walkFrameId = requestAnimationFrame(time => this.walk(time));
      }
    });
    document.addEventListener('focusin', () => {
      if (this.state === 'run' && this.uiBusy()) this.setState('idle');
    });
  },

  syncPositionFromRect() {
    const rect = this.root.getBoundingClientRect();
    this.x = this.clamp(rect.left, 0, this.maxX());
    this.lift = this.clamp(this.groundTop() - rect.top, -this.groundBottom,
      Math.max(0, this.groundTop()));
    this.renderPosition();
  },

  beginFall() {
    if (this.fallFrameId) cancelAnimationFrame(this.fallFrameId);
    this.setState('fall');
    this.fallVelocity = 0;
    this.lastFallFrame = 0;
    this.fallFrameId = requestAnimationFrame(time => this.fall(time));
  },

  fall(time) {
    if (this.state !== 'fall') return;
    const dt = this.lastFallFrame ? Math.min((time - this.lastFallFrame) / 1000, .04) : 0;
    this.lastFallFrame = time;
    this.fallVelocity += 1800 * dt;
    this.lift = Math.max(0, this.lift - this.fallVelocity * dt);
    this.tilt *= .82;
    this.renderPosition();
    if (this.lift > 0) {
      this.fallFrameId = requestAnimationFrame(next => this.fall(next));
    } else {
      this.fallFrameId = 0;
      this.tilt = 0;
      this.renderPosition();
      this.root.classList.remove('is-landing');
      void this.root.offsetWidth;
      this.root.classList.add('is-landing');
      setTimeout(() => this.root.classList.remove('is-landing'), 440);
      this.setState(this.isNight() || Date.now() - this.lastActivity >= 45000 ? 'sleep' : 'idle');
    }
  },

  onPointerDown(e) {
    if (e.button !== 0) return;
    this.noteActivity();
    this.syncPositionFromRect();
    this.root.classList.remove('is-settling');
    if (this.fallFrameId) cancelAnimationFrame(this.fallFrameId);
    this.fallFrameId = 0;
    clearTimeout(this.happyTimer);
    clearTimeout(this.feedTimer);
    clearTimeout(this.playTimer);
    clearTimeout(this.stretchTimer);
    if (['walk', 'run', 'curious', 'fall', 'happy', 'eat', 'play', 'stretch'].includes(this.state)) this.setState('idle');
    this.root.setPointerCapture(e.pointerId);
    this.press = {
      id: e.pointerId,
      startX: e.clientX, startY: e.clientY,
      offsetX: e.clientX - this.x,
      offsetY: e.clientY - (this.groundTop() - this.lift),
      lastX: e.clientX, lastTime: e.timeStamp,
      moved: false
    };
    e.preventDefault();
  },

  onPointerMove(e) {
    if (e.pointerType === 'mouse' && !this.press &&
        (this.state !== 'sleep' || this.isOnVisibleSleepingPet(e))) this.wakeFromHover();
    const press = this.press;
    if (!press || e.pointerId !== press.id) return;
    if (!press.moved && Math.hypot(e.clientX - press.startX, e.clientY - press.startY) > 6) {
      press.moved = true;
        clearTimeout(this.happyTimer);
      this.root.classList.add('is-dragging');
      this.setState('held');
    }
    if (!press.moved) return;
    const dt = Math.max(1, e.timeStamp - press.lastTime);
    const vx = (e.clientX - press.lastX) / dt;
    this.x = this.clamp(e.clientX - press.offsetX, 0, this.maxX());
    const top = this.clamp(e.clientY - press.offsetY, 0, window.innerHeight - this.size);
    this.lift = this.groundTop() - top;
    this.tilt = this.clamp(vx * 18, -18, 18);
    press.lastX = e.clientX;
    press.lastTime = e.timeStamp;
    this.renderPosition();
  },

  onPointerUp(e, cancelled = false) {
    const press = this.press;
    if (!press || e.pointerId !== press.id) return;
    this.press = null;
    if (this.root.hasPointerCapture(e.pointerId)) this.root.releasePointerCapture(e.pointerId);
    this.root.classList.remove('is-dragging');
    if (press.moved) {
      this.pinned = true;
      this.fixedTop = this.groundTop() - this.lift;
      this.root.classList.add('is-settling');
      this.tilt = 0;
      this.renderPosition();
      setTimeout(() => this.root.classList.remove('is-settling'), 300);
      this.setState(this.isNight() ? 'sleep' : 'idle');
      this.saveData();
      this.updateMenu();
    }
    else if (!cancelled) this.clickHappy();
  },

  clickHappy() {
    this.noteActivity();
    clearTimeout(this.happyTimer);
    clearTimeout(this.feedTimer);
    clearTimeout(this.playTimer);
    clearTimeout(this.stretchTimer);
    this.petData.petCount += 1;
    this.applyCare('pet', { mood: 6, xp: 4 });
    this.setState('happy');
    this.emitBubble('♥');
    if (this.level() >= 2) {
      setTimeout(() => { if (this.state === 'happy') this.emitBubble('♥', -18); }, 220);
    }
    if (this.level() >= 5) {
      setTimeout(() => { if (this.state === 'happy') this.emitBubble('♥', 18); }, 440);
    }
    this.happyTimer = setTimeout(() => {
      if (this.state !== 'happy') return;
      if (this.pinned) this.setState(this.isNight() ? 'sleep' : 'idle');
      else if (this.lift > 0) this.beginFall();
      else this.setState(this.isNight() ? 'sleep' : 'idle');
    }, 2000);
  },

  emitBubble(text, offset = 0) {
    const bubble = document.createElement('span');
    bubble.className = `westie-bubble ${text === '♥' ? 'heart' : text === 'Zzz' ? 'sleep' : 'sparkle'}`;
    bubble.textContent = text;
    if (offset) bubble.style.left = `calc(50% + ${offset}px)`;
    this.root.appendChild(bubble);
    setTimeout(() => bubble.remove(), 1500);
  }
};
