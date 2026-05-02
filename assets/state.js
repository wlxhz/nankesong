/* ============================================================
 * 岗位 Agent 工厂 · 全局状态 + 企业切换
 * 用法：所有页面在 </body> 前 <script src="./assets/state.js"></script>
 * 提供：
 *   window.NKS.getState()
 *   window.NKS.setState(patch)
 *   window.NKS.getCompany()
 *   window.NKS.switchCompany(key)
 *   window.NKS.mountCompanySwitch(elId)  // 顶栏挂载企业切换器
 *   window.NKS.mountTopbar(opts)         // 一行挂顶栏
 *   window.NKS.mountTimeline(activeIndex)// 一行挂底部时间线
 * ============================================================ */
(function () {
  const STATE_KEY = 'nks_state';
  const COMPANY_KEY = 'nks_company';
  const DEFAULT_COMPANY = 'hongke';

  function getCompany() {
    try {
      var t = localStorage.getItem('nks_token');
      if (t) return localStorage.getItem('nks_space_id') || 'api';
    } catch (e) {}
    return localStorage.getItem(COMPANY_KEY) || DEFAULT_COMPANY;
  }
  function switchCompany(key) {
    try {
      if (localStorage.getItem('nks_token')) return;
    } catch (e) {}
    if (!['hongke', 'longxia'].includes(key)) return;
    localStorage.setItem(COMPANY_KEY, key);
    location.reload();
  }
  function getState() {
    try {
      return JSON.parse(localStorage.getItem(STATE_KEY) || '{}');
    } catch { return {}; }
  }
  function setState(patch) {
    const cur = getState();
    const next = Object.assign({}, cur, patch);
    localStorage.setItem(STATE_KEY, JSON.stringify(next));
    return next;
  }

  function getCompanyData() {
    try {
      var t = localStorage.getItem('nks_token');
      if (t) {
        var w = localStorage.getItem('nks_workspace');
        if (w) return JSON.parse(w);
        return null;
      }
    } catch (e) {}
    const c = getCompany();
    return (window.DEMO_DATA && window.DEMO_DATA[c]) || null;
  }

  // —— 企业切换器（顶栏右侧）——
  function mountCompanySwitch(targetId) {
    const el = typeof targetId === 'string' ? document.getElementById(targetId) : targetId;
    if (!el) return;
    let t = '';
    try {
      t = localStorage.getItem('nks_token') || '';
    } catch (e) {}
    if (t) {
      const d = getCompanyData();
      const label = (d && d.display_name) || '我的工作空间';
      el.className = 'nks-company-switch';
      el.innerHTML = `
      <span style="width:8px;height:8px;border-radius:999px;background:#22B77A;"></span>
      <span>企业 · ${label}</span>
    `;
      el.title = '当前登录空间';
      el.onclick = null;
      return;
    }
    const cur = getCompany();
    const labelMap = { hongke: '虹科 · ToB 科技', longxia: '林蔷 · 服装制造' };
    el.className = 'nks-company-switch';
    el.innerHTML = `
      <span style="width:8px;height:8px;border-radius:999px;background:#22B77A;"></span>
      <span>企业 · ${labelMap[cur]}</span>
      <span style="opacity:.6;">▾</span>
    `;
    el.title = '点击切换演示企业';
    el.onclick = () => {
      const next = cur === 'hongke' ? 'longxia' : 'hongke';
      switchCompany(next);
    };
  }

  // —— 顶栏（统一）——
  function mountTopbar(opts) {
    opts = opts || {};
    const tagText = opts.tag || '';
    var userName = opts.user || '张小北';
    try {
      var nu = localStorage.getItem('nks_user');
      if (nu) {
        var ju = JSON.parse(nu);
        if (ju && ju.name) userName = ju.name;
      }
    } catch (e) {}
    let host = document.getElementById('nks-topbar');
    if (!host) {
      host = document.createElement('header');
      host.id = 'nks-topbar';
      document.body.insertBefore(host, document.body.firstChild);
    }
    host.className = 'nks-topbar';
    host.innerHTML = `
      <div class="nks-brand">
        <div class="logo">捏</div>
        <div>企捏捏 <span style="color:var(--muted);font-weight:400;font-size:13px;margin-left:4px;">Agentry</span></div>
      </div>
      <div class="nks-topbar-right">
        <span id="nks-company-switch"></span>
        ${tagText ? `<span class="nks-tag muted">${tagText}</span>` : ''}
        <span style="display:inline-flex;align-items:center;gap:8px;">
          <span style="width:32px;height:32px;border-radius:999px;background:#EAF2FF;color:#173A89;display:grid;place-items:center;font-weight:700;">${userName.slice(0,1)}</span>
          ${userName}
        </span>
      </div>
    `;
    mountCompanySwitch('nks-company-switch');
  }

  // —— 底部 6 步时间线 ——
  const TIMELINE = [
    { n: 1, label: '认知与空间' },
    { n: 2, label: '企业记忆' },
    { n: 3, label: '路由与骨架' },
    { n: 4, label: '执行与迭代' },
    { n: 5, label: '进入工作台执行' },
    { n: 6, label: '反馈后持续迭代' },
  ];
  function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let toastTimer;
  function toast(message, kind) {
    let el = document.getElementById('nks-toast-host');
    if (!el) {
      el = document.createElement('div');
      el.id = 'nks-toast-host';
      document.body.appendChild(el);
    }
    el.className = 'show nks-toast-' + (kind === 'error' ? 'error' : kind === 'success' ? 'success' : 'info');
    el.textContent = message;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
    }, 2400);
  }

  const STEPNAV = [
    { key: 'onboard', n: '1', title: '认知与空间', sub: '理解产品，创建企业空间', href: '../company-onboarding/index.html' },
    { key: 'memory', n: '2', title: '企业记忆', sub: '企业库 / 部门库', href: '../enterprise-memory/index.html' },
    { key: 'route', n: '3', title: '路由与骨架', sub: '需求→路由→七层骨架', href: '../job-agent-workbench-prototype/index.html' },
    { key: 'birth', n: '✦', title: '员工诞生', sub: 'AI 员工生成确认', href: '../agent-birth-card/index.html' },
    { key: 'roster', n: '✦', title: '员工仓库', sub: '浏览 · 搜索 · 派任务', href: '../ai-employee-roster/index.html' },
    { key: 'exec', n: '4', title: '执行与迭代', sub: '任务运行 + 反馈', href: '../job-agent-workbench-prototype/index.html' },
    { key: 'work', n: '5', title: '进入工作台执行', sub: 'V1 输出', href: '../job-agent-workbench-prototype/index.html' },
    { key: 'feedback', n: '6', title: '反馈迭代', sub: 'V2 与记忆写回', href: '../feedback-evolution/index.html' },
  ];
  const LEGACY_STEP_TO_KEY = { 1: 'onboard', 2: 'memory', 3: 'route', 4: 'route', 5: 'roster', 6: 'feedback' };

  function mountSidebar(activeStep) {
    const el = document.getElementById('nks-sidebar');
    if (!el) return;
    const activeKey =
      typeof activeStep === 'string'
        ? activeStep
        : LEGACY_STEP_TO_KEY[activeStep] || 'onboard';
    el.className = 'nks-sidebar';
    const items = STEPNAV.map(function (s) {
      const cls = 'item' + (s.key === activeKey ? ' active' : '');
      return (
        '<a class="' +
        cls +
        '" href="' +
        s.href +
        '"><span class="n">' +
        escapeHtml(s.n) +
        '</span><div><div class="title">' +
        escapeHtml(s.title) +
        '</div><div class="sub">' +
        escapeHtml(s.sub) +
        '</div></div></a>'
      );
    }).join('');
    el.innerHTML = '<div class="nks-card flat"><nav class="nks-stepnav">' + items + '</nav></div>';
  }

  function setButtonLoading(button, text) {
    var orig = button.textContent;
    button.disabled = true;
    button.textContent = text;
    return function restore(t) {
      button.disabled = false;
      button.textContent = t != null ? t : orig;
    };
  }

  function mountTimeline(activeIndex) {
    let host = document.getElementById('nks-timeline');
    if (!host) {
      host = document.createElement('footer');
      host.id = 'nks-timeline';
      document.body.appendChild(host);
    }
    host.className = 'nks-timeline';
    host.innerHTML = TIMELINE.map((s, i) => `
      <div class="step ${i === activeIndex ? 'active' : ''}">
        <span class="n">${s.n}</span><span>${s.label}</span>
      </div>
    `).join('');
  }

  window.NKS = {
    getState, setState,
    getCompany, switchCompany, getCompanyData,
    mountTopbar, mountCompanySwitch, mountTimeline,
    escapeHtml, toast, mountSidebar, setButtonLoading,
  };
  try {
    if (window.NKS_API && !window.NKS_API._config.USE_MOCK && localStorage.getItem('nks_token')) {
      window.NKS_API.fetchWorkspace();
    }
  } catch (e) {}
})();
