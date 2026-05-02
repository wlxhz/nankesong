NKS.mountTopbar({ user: '张小北', tag: '执行工作台' });
    NKS.mountSidebar(4);
    NKS.mountTimeline(3);

    let currentData = null;
    var skeletonChatRound = 0;
    var skeletonChatAnswers = [];
    var skeletonChatStarted = false;
    var skeletonCurrentTurn = null;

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

    /* ── 文件上传：文本直读 / 登录后 docx·pdf 服务端解析 ── */
    async function handleFileUpload() {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.pdf,.doc,.docx,.txt,.md,.csv,.json';
      input.onchange = async function (e) {
        const file = e.target.files[0];
        if (!file) return;
        const ta = document.getElementById('demand-input');
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        var block = '';
        try {
          if (['txt', 'md', 'csv', 'json', 'log'].indexOf(ext) >= 0) {
            block = await file.text();
          } else if (window.NKS_API) {
            var er = await window.NKS_API.extractDemandDocument(file);
            if (er.code !== 0 || !er.data || !er.data.text) {
              NKS.toast((er && er.message) || '文档解析失败（需登录且支持 docx/pdf）', 'error');
              return;
            }
            block = er.data.text;
          } else {
            NKS.toast('无法解析该格式', 'error');
            return;
          }
        } catch (err) {
          NKS.toast(String((err && err.message) || err), 'error');
          return;
        }
        const head = '\n\n---《' + file.name + '》---\n';
        const cap = 100000;
        const body = block.length > cap ? block.slice(0, cap) + '\n…（已截断）' : block;
        ta.value += head + body;
        updateCharCount();
        NKS.setState({ demand_input: ta.value });
        NKS.toast('文档内容已写入需求区', 'success');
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

    function resetSkeletonChatUi() {
      skeletonChatRound = 0;
      skeletonChatAnswers = [];
      skeletonChatStarted = false;
      skeletonCurrentTurn = null;
      var log = document.getElementById('skeleton-chat-log');
      if (log) log.innerHTML = '';
      var row = document.getElementById('skeleton-chat-input-row');
      if (row) row.style.display = 'flex';
    }

    function appendSkeletonChat(role, text) {
      var log = document.getElementById('skeleton-chat-log');
      if (!log) return;
      var wrap = document.createElement('div');
      wrap.style.marginBottom = '12px';
      wrap.style.fontSize = '13px';
      wrap.innerHTML =
        '<div class="nks-muted" style="font-size:11px;margin-bottom:4px;">' +
        (role === 'assistant' ? '引导' : '你') +
        '</div><div style="line-height:1.55;">' +
        NKS.escapeHtml(text).replace(/\n/g, '<br/>') +
        '</div>';
      log.appendChild(wrap);
      log.scrollTop = log.scrollHeight;
    }

    function setSkeletonChatProgress() {
      var el = document.getElementById('skeleton-chat-progress');
      if (!el) return;
      if (skeletonChatRound >= 7) el.textContent = '已完成 7/7 轮';
      else el.textContent = '第 ' + (skeletonChatRound + 1) + ' / 7 轮';
    }

    async function fetchSkeletonChatTurn() {
      if (window.NKS_API && !window.NKS_API._config.USE_MOCK) {
        var r = await window.NKS_API.skeletonChatTurn({
          round_index: skeletonChatRound,
          answers_so_far: skeletonChatAnswers.slice(),
        });
        if (r.code !== 0) throw new Error(r.message || 'chat_turn');
        return r.data;
      }
      var sk = (currentData && currentData.seven_skeleton) || [];
      var layer = sk[skeletonChatRound] || {};
      return {
        layer_idx: skeletonChatRound + 1,
        title: layer.title || '第' + (skeletonChatRound + 1) + '层',
        question:
          '请具体说明「' +
          (layer.title || '该层') +
          '」与你的需求如何衔接？可补充对象、频率、验收口径或反例。',
      };
    }

    async function loadNextSkeletonQuestion() {
      var pending = document.createElement('div');
      pending.className = 'sk-pending-msg';
      pending.style.marginBottom = '10px';
      pending.style.fontSize = '12px';
      pending.style.color = 'var(--muted)';
      pending.textContent = '正在生成本轮问题…';
      var log = document.getElementById('skeleton-chat-log');
      if (log) log.appendChild(pending);
      if (log) log.scrollTop = log.scrollHeight;
      try {
        var data = await fetchSkeletonChatTurn();
        skeletonCurrentTurn = data;
        if (log && pending.parentNode) log.removeChild(pending);
        appendSkeletonChat('assistant', (data.title || '') + '\n\n' + (data.question || ''));
      } catch (e) {
        if (log && pending.parentNode) log.removeChild(pending);
        appendSkeletonChat('assistant', '问题生成失败：' + String((e && e.message) || e));
      }
      setSkeletonChatProgress();
    }

    async function beginSkeletonChatFlow() {
      skeletonChatStarted = true;
      skeletonChatRound = 0;
      skeletonChatAnswers = [];
      skeletonCurrentTurn = null;
      await loadNextSkeletonQuestion();
    }

    function padSkeletonAnswersToSeven() {
      var sk = (currentData && currentData.seven_skeleton) || [];
      var map = {};
      skeletonChatAnswers.forEach(function (a) {
        map[a.layer_idx] = a;
      });
      var out = [];
      sk.forEach(function (layer, i) {
        var idx =
          parseInt(String(layer.idx != null ? layer.idx : layer.layer != null ? layer.layer : i + 1), 10) ||
          i + 1;
        var ex = map[idx];
        if (ex) out.push(ex);
        else {
          out.push({
            layer_idx: idx,
            title: layer.title || '',
            question: '',
            answer: '（未逐轮补充，沿用诊断生成的该层骨架要点）',
          });
        }
      });
      skeletonChatAnswers = out;
    }

    async function processSkeletonRound(rawText) {
      var v = rawText != null ? String(rawText).trim() : '';
      if (!v) v = '（本轮跳过）';
      var turn = skeletonCurrentTurn || {};
      appendSkeletonChat('user', v);
      var ta = document.getElementById('skeleton-chat-input');
      if (ta) ta.value = '';
      skeletonChatAnswers.push({
        layer_idx:
          parseInt(String(turn.layer_idx != null ? turn.layer_idx : skeletonChatRound + 1), 10) ||
          skeletonChatRound + 1,
        title: turn.title || '',
        question: turn.question || '',
        answer: v,
      });
      if (window.NKS_API && !window.NKS_API._config.USE_MOCK) {
        var r = await window.NKS_API.saveSkeletonLayerAnswers({ answers: skeletonChatAnswers.slice() });
        if (r.code !== 0) NKS.toast(r.message || '保存失败', 'error');
      }
      skeletonChatRound += 1;
      skeletonCurrentTurn = null;
      if (skeletonChatRound >= 7) {
        var row = document.getElementById('skeleton-chat-input-row');
        if (row) row.style.display = 'none';
        appendSkeletonChat('assistant', '七轮补充已完成，可确认骨架生成 Agent。');
        setSkeletonChatProgress();
        return;
      }
      await loadNextSkeletonQuestion();
    }

    function restoreSkeletonChatFromWorkspace(skqa) {
      skqa = skqa || [];
      var answered = skqa.filter(function (r) {
        return r && String(r.answer || '').trim();
      });
      if (!answered.length) return false;
      var sec = document.getElementById('skeleton-qa-section');
      var wrap = document.getElementById('skeleton-chat-wrap');
      if (sec) sec.style.display = 'block';
      if (wrap) wrap.style.display = 'block';
      skeletonChatStarted = true;
      skeletonChatAnswers = answered.map(function (r) {
        return {
          layer_idx: parseInt(r.layer_idx, 10) || 0,
          title: r.title || '',
          question: r.question || '',
          answer: r.answer || '',
        };
      });
      skeletonChatRound = answered.length;
      var log = document.getElementById('skeleton-chat-log');
      if (log) log.innerHTML = '';
      answered.forEach(function (a) {
        appendSkeletonChat('assistant', (a.title || '') + '\n\n' + (a.question || ''));
        appendSkeletonChat('user', a.answer || '');
      });
      if (skeletonChatRound >= 7) {
        var row = document.getElementById('skeleton-chat-input-row');
        if (row) row.style.display = 'none';
        appendSkeletonChat('assistant', '七轮补充已完成，可确认骨架生成 Agent。');
        skeletonCurrentTurn = null;
      } else {
        skeletonCurrentTurn = null;
        loadNextSkeletonQuestion();
      }
      setSkeletonChatProgress();
      return true;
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
      var sec = document.getElementById('skeleton-qa-section');
      var wrap = document.getElementById('skeleton-chat-wrap');
      if (rows.length && sec && wrap) {
        sec.style.display = 'block';
        wrap.style.display = 'block';
      }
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
        skeleton_qa: Array.isArray(effective.skeleton_qa) ? effective.skeleton_qa : [],
        llm_diagnosis: effective,
      });
      NKS.setState({ demandDiagnosis: effective, demand_input: demandInput });

      updateProgress(100);
      loading.classList.remove('active');

      renderRouteFromDecision(effective.routing_decision || {});
      renderMetricsFromList(effective.diagnosis_metrics || []);
      resetSkeletonChatUi();
      renderSkeletonFromSeven(effective.seven_skeleton || []);
      beginSkeletonChatFlow();
    }

    document.getElementById('skeleton-chat-send').addEventListener('click', async function () {
      var ta = document.getElementById('skeleton-chat-input');
      await processSkeletonRound(ta ? ta.value : '');
    });
    document.getElementById('skeleton-chat-skip').addEventListener('click', async function () {
      await processSkeletonRound('（本轮跳过）');
    });

    function handleConfirm() {
      if (!currentData || !currentData.seven_skeleton || !currentData.seven_skeleton.length) {
        alert('请先完成诊断');
        return;
      }
      padSkeletonAnswersToSeven();
      (async function () {
        if (window.NKS_API && !window.NKS_API._config.USE_MOCK) {
          await window.NKS_API.saveSkeletonLayerAnswers({ answers: skeletonChatAnswers.slice() });
          await window.NKS_API.confirmSevenSkeleton({});
        }
        NKS.setState({
          currentAgent: {
            skeleton: currentData.seven_skeleton,
            diagnosis: currentData.diagnosis_metrics,
            route: currentData.routing_decision,
          },
        });
        location.href = '../agent-birth-card/index.html';
      })();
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
          skeleton_qa: (base && base.skeleton_qa) || [],
        });
        renderRouteFromDecision(st.demandDiagnosis.routing_decision || {});
        renderMetricsFromList(st.demandDiagnosis.diagnosis_metrics || []);
        renderSkeletonFromSeven(st.demandDiagnosis.seven_skeleton || []);
        var d = NKS.getCompanyData();
        var skqa = (d && d.skeleton_qa) || st.demandDiagnosis.skeleton_qa || [];
        if (!restoreSkeletonChatFromWorkspace(skqa)) {
          var sec = document.getElementById('skeleton-qa-section');
          var wrap = document.getElementById('skeleton-chat-wrap');
          if (sec && wrap && st.demandDiagnosis.seven_skeleton && st.demandDiagnosis.seven_skeleton.length) {
            sec.style.display = 'block';
            wrap.style.display = 'block';
            beginSkeletonChatFlow();
          }
        }
      }
    })();
