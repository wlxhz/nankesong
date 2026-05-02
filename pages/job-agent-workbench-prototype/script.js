NKS.mountTopbar({ user: '张小北', tag: '执行工作台' });
    NKS.mountSidebar(4);
    NKS.mountTimeline(3);

    let currentData = null;

    /* ── 工具函数 ── */
    function gd(v, d = '—') {
      return (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) ? d : v;
    }

    function getIconSVG(name) {
      const m = {
        target:    '<svg class="icon-svg lg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polygon points="12 6 16 12 12 18 8 12"/></svg>',
        list:      '<svg class="icon-svg lg" viewBox="0 0 24 24"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>',
        check:     '<svg class="icon-svg lg" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>',
        ban:       '<svg class="icon-svg lg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
        handshake: '<svg class="icon-svg lg" viewBox="0 0 24 24"><path d="M20 7H4a2 2 0 00-2 2v6a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2z"/><path d="M16 21V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v16"/></svg>',
        wrench:    '<svg class="icon-svg lg" viewBox="0 0 24 24"><path d="M14.7 6.3a1 1 0 00-1.4 0l-8 8A1 1 0 005 16l3 3a1 1 0 001.4 0l8-8a1 1 0 000-1.4l-2.7-3.3zM19 2l-2 2 3 3 2-2a2 2 0 00-3-3z"/></svg>',
        refresh:   '<svg class="icon-svg lg" viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/></svg>',
      };
      return m[name] || m.target;
    }

    /* ── 初始化上下文 ── */
    function initContext() {
      const data = NKS.getCompanyData();
      const companyName = gd(data.company?.name || data.enterprise_identity?.enterprise_name);
      const industry    = gd(data.identity?.industry || data.enterprise_identity?.industry);
      const rosterLen   = (data.roster || data.employee_roster || []).length;
      const libCount    = Array.isArray(data.libraries)
        ? data.libraries.reduce((s, l) => s + (l.items ? l.items.length : 1), 0)
        : (data.memory_rules ? data.memory_rules.length : 0);

      setText('ctx-company', companyName);
      setText('ctx-industry', industry);
      setText('ctx-agents', rosterLen + ' 个');
      setText('ctx-memory', libCount + ' 条');
      ['ctx-company','ctx-industry','ctx-agents','ctx-memory'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.remove('empty');
      });

      // 恢复已存的需求输入
      const state = NKS.getState();
      var di = state.demand_input;
      if (typeof di === 'string' && di) {
        document.getElementById('demand-input').value = di;
        updateCharCount();
      } else if (state.demand && state.demand.raw_demand) {
        document.getElementById('demand-input').value = state.demand.raw_demand;
        updateCharCount();
      }
    }

    function setText(id, val) {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    }
    function updateCharCount() {
      const v = document.getElementById('demand-input').value;
      document.getElementById('char-count').textContent = v.length;
    }
    function updateProgress(p) {
      document.getElementById('progress-bar').style.width = p + '%';
      document.getElementById('progress-demand').textContent = p + '%';
    }

    /* ── Demo 填充 ── */
    function fillDemo() {
      const data = NKS.getCompanyData();
      const demo =
        (data.demand_input && data.demand_input.sample_text) ||
        (data.raw_demand && data.raw_demand.excerpt) ||
        '我们市场部每周要产大量技术内容，需要发布到公众号、知乎、LinkedIn、小红书四个平台。现在全靠人工改写，效率太低，而且术语不统一、语气不一致。想用 AI 解决。';
      document.getElementById('demand-input').value = demo;
      updateCharCount();
      NKS.setState({ demand_input: demo });
    }

    /* ── 文件上传（触发文件选择） ── */
    function handleFileUpload() {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.pdf,.doc,.docx,.txt,.md';
      input.onchange = e => {
        const file = e.target.files[0];
        if (file) {
          const ta = document.getElementById('demand-input');
          ta.value += '\n\n[上传文件: ' + file.name + ']';
          updateCharCount();
          NKS.setState({ demand_input: ta.value });
        }
      };
      input.click();
    }

    function renderRouteFromDecision(rd) {
      rd = rd || {};
      setText('route-agent-name', gd(rd.target_agent));
      setText('route-handling', rd.action ? '处理方式：' + rd.action : '—');
      setText('route-reason', gd(rd.reason));
      setText('company-type', gd(currentData.enterprise_identity && currentData.enterprise_identity.industry));
      setText('recommended-role', gd(rd.target_agent));
      const el = document.getElementById('pain-type');
      if (el) el.innerHTML = '<span class="nks-tag warn">需求已结构化</span>';
      const roster = currentData.roster || [];
      const hit = roster[0];
      if (hit && rd.target_agent && String(rd.target_agent).indexOf(hit.title.slice(0, 2)) !== -1) {
        document.getElementById('existing-agent-box').style.display = 'flex';
        document.getElementById('existing-agent-fallback').style.display = 'none';
        document.getElementById('existing-avatar').textContent = (hit.name || '员').slice(-1);
        setText('existing-agent-name', hit.name + ' · ' + hit.title);
        setText('existing-agent-meta', gd(hit.id) + ' · ' + gd(hit.status));
      } else {
        document.getElementById('existing-agent-box').style.display = 'none';
        document.getElementById('existing-agent-fallback').style.display = 'block';
      }
      document.getElementById('route-section').style.display = 'block';
    }

    function renderMetricsFromList(metrics) {
      const list = (metrics || []).map(function (m, i) {
        return {
          icon: ['list', 'target', 'check', 'ban'][i % 4],
          value: gd(m.baseline) + ' → ' + gd(m.target),
          label: gd(m.name),
        };
      });
      document.getElementById('metrics-grid').innerHTML = list.map(function (m, i) {
        return '<div class="metric-card nks-fade-up" style="animation-delay:' + (i * 0.08) + 's">' +
          '<div class="metric-icon-wrapper">' + getIconSVG(m.icon) + '</div>' +
          '<div class="metric-value">' + m.value + '</div>' +
          '<div class="metric-label">' + m.label + '</div></div>';
      }).join('');
      document.getElementById('automatable-list').innerHTML =
        '<li>资料解析与字段对齐</li><li>多平台内容草稿生成</li><li>红线与术语校验</li>';
      document.getElementById('requires-human-list').innerHTML =
        '<li>技术参数与对外口径复核</li><li>正式发布审批</li>';
      document.getElementById('metrics-section').style.display = 'block';
    }

    function renderSkeletonFromSeven(sk) {
      const rows = sk || [];
      document.getElementById('skeleton-grid').innerHTML = rows.map(function (item, i) {
        var layer = item.idx != null ? item.idx : item.layer;
        var desc = (item.items || []).join('；') || item.desc || '';
        var layerClass = (layer === 4 || layer === 7) ? ('layer-' + layer) : '';
        return '<div class="skeleton-card nks-fade-up delay-' + (i + 1) + ' ' + layerClass + '">' +
          '<div class="skeleton-card-header">' +
          '<div class="skeleton-icon-wrapper">' + getIconSVG('list') + '</div><div>' +
          '<div class="skeleton-layer-num">第 ' + gd(layer, '') + ' 层</div>' +
          '<div class="skeleton-title">' + gd(item.title) + '</div></div></div>' +
          '<div class="skeleton-desc">' + gd(desc) + '</div></div>';
      }).join('');
      const libs = Array.isArray(currentData.libraries)
        ? currentData.libraries.reduce(function (s, l) { return s + (l.items ? l.items.length : 1); }, 0)
        : 0;
      document.getElementById('memory-pill-container').innerHTML =
        '<div class="nks-memory-pill">已读取 ' + libs + ' 条企业记忆</div>';
      document.getElementById('skeleton-section').style.display = 'block';
    }

    async function handleDiagnose() {
      const demandInput = document.getElementById('demand-input').value.trim();
      if (!demandInput) { alert('请先输入需求'); return; }
      NKS.setState({ demand_input: demandInput, demand: { raw_demand: demandInput } });

      const loading = document.getElementById('loading');
      const loadingText = document.getElementById('loading-text');
      loading.classList.add('active');
      updateProgress(10);
      loadingText.textContent = '调用模型：路由判断 + 七层骨架…';

      const base = NKS.getCompanyData();
      const company = NKS.getCompany();
      var effective = null;
      try {
        if (window.NKS_LLM && NKS_LLM.diagnose) {
          effective = await NKS_LLM.diagnose({
            company: company,
            enterprise_identity: base.enterprise_identity,
            existing_agents: base.roster,
            raw_demand: demandInput,
          });
        }
      } catch (e) {
        effective = null;
      }
      if (!effective || !effective.routing_decision) {
        effective = {
          routing_decision: base.routing_decision,
          diagnosis_metrics: base.diagnosis_metrics,
          seven_skeleton: base.seven_skeleton,
        };
      }

      currentData = Object.assign({}, base, {
        routing_decision: effective.routing_decision,
        diagnosis_metrics: effective.diagnosis_metrics,
        seven_skeleton: effective.seven_skeleton,
        llm_diagnosis: effective,
      });
      NKS.setState({ demandDiagnosis: effective, demand_input: demandInput });

      updateProgress(100);
      loading.classList.remove('active');

      renderRouteFromDecision(effective.routing_decision || {});
      renderMetricsFromList(effective.diagnosis_metrics || []);
      renderSkeletonFromSeven(effective.seven_skeleton || []);
    }

    function handleConfirm() {
      if (!currentData || !currentData.seven_skeleton || !currentData.seven_skeleton.length) {
        alert('请先完成诊断');
        return;
      }
      NKS.setState({
        currentAgent: {
          skeleton: currentData.seven_skeleton,
          diagnosis: currentData.diagnosis_metrics,
          route: currentData.routing_decision,
        },
      });
      location.href = '../agent-birth-card/index.html';
    }

    /* ── 输入监听 ── */
    document.getElementById('demand-input').addEventListener('input', function() {
      updateCharCount();
      NKS.setState({ demand_input: this.value });
    });

    initContext();
    (function restoreFromState() {
      var st = NKS.getState();
      if (st.demandDiagnosis && st.demandDiagnosis.routing_decision) {
        var base = NKS.getCompanyData();
        currentData = Object.assign({}, base, {
          routing_decision: st.demandDiagnosis.routing_decision,
          diagnosis_metrics: st.demandDiagnosis.diagnosis_metrics,
          seven_skeleton: st.demandDiagnosis.seven_skeleton,
          llm_diagnosis: st.demandDiagnosis,
        });
        renderRouteFromDecision(st.demandDiagnosis.routing_decision || {});
        renderMetricsFromList(st.demandDiagnosis.diagnosis_metrics || []);
        renderSkeletonFromSeven(st.demandDiagnosis.seven_skeleton || []);
      }
    })();
