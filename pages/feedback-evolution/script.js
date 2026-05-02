NKS.mountTopbar({ user: "张小北", tag: "反馈迭代" });
NKS.mountSidebar(6);
NKS.mountTimeline(5);

(async function () {
  try {
    var tok = "";
    try {
      tok = localStorage.getItem("nks_token") || "";
    } catch (e0) {}
    if (tok && window.NKS_API && !window.NKS_API._config.USE_MOCK) {
      await window.NKS_API.fetchWorkspace();
    }
  } catch (e1) {}

  function nz(v, fb) {
    var s = v == null ? "" : String(v).trim();
    if (!s || s === "—" || s.indexOf("暂无") >= 0 || s.indexOf("待补") >= 0) return fb;
    return s;
  }

  const st = NKS.getState();
  const sess = st.feedbackSession || {};
  if (sess.last_execute) window.__lastV2Execute = sess.last_execute;
  const data = NKS.getCompanyData() || {};
  const workbench = data.workbench_run || {};
  let v1 = data.v1_output || {};
  const t1 = data.task_v1 || {};
  const outs1 = t1.outputs || [];
  if ((!v1.title && !v1.summary) && outs1.length) {
    v1 = {
      title: (outs1[0] && outs1[0].title) || "V1 执行输出",
      summary: outs1
        .map(function (o) {
          return (o.platform || "输出") + "：" + String(o.body || "").slice(0, 160);
        })
        .join("；"),
      issues: (v1.issues && v1.issues.length ? v1.issues : null) || ["可根据反馈优化语气、结构与事实密度"],
    };
  }
  let v2 = sess.v2_preview || data.v2_output || {};
  let feedbackPrefill =
    sess.feedback_text ||
    data.demand_input?.feedback_text ||
    (data.feedback && data.feedback.raw) ||
    "";
  let memory = sess.memory_preview || data.memory_writeback || {};
  const exportOptions = data.export_options || [];

  function memoryRulesList() {
    const id = data.enterprise_identity || {};
    const base = Array.isArray(id.risk_rules) ? id.risk_rules.slice() : [];
    const extra = Array.isArray(data.memory_rules) ? data.memory_rules : [];
    return base.concat(extra).filter(Boolean);
  }

  function buildAgentPayload() {
    const ab = data.agent_birth_card || {};
    const sk =
      (st.demandDiagnosis && st.demandDiagnosis.seven_skeleton) ||
      data.seven_skeleton ||
      [];
    const red = (ab.red_lines && ab.red_lines.slice()) || [];
    sk.forEach(function (layer) {
      if (layer && String(layer.title || "").indexOf("红线") >= 0 && Array.isArray(layer.items)) {
        layer.items.forEach(function (x) {
          if (red.indexOf(x) < 0) red.push(x);
        });
      }
    });
    return {
      name: ab.name,
      role: ab.role || ab.title,
      department: ab.department,
      agent_id: ab.agent_id || ab.employee_id,
      tasks_i_can_do: ab.tasks_i_can_do || ab.responsibilities || [],
      red_lines: red.slice(0, 16),
      persona_line: ab.persona_line || ab.opening,
      kpi: ab.kpi,
    };
  }

  function buildExecuteInput() {
    const t1 = data.task_v1 || {};
    const parts = [];
    parts.push("任务：" + (workbench.task || t1.input_summary || ""));
    parts.push("V1 要点：" + (v1.summary || ""));
    const outs = t1.outputs || [];
    outs.forEach(function (o, i) {
      parts.push(
        "输出" +
          (i + 1) +
          " [" +
          (o.platform || "项") +
          "] " +
          (o.title || "") +
          "：" +
          String(o.body || "").slice(0, 400)
      );
    });
    return parts.join("\n");
  }

  const statusBar = document.getElementById("status-bar");
  const ab = data.agent_birth_card || {};
  const rd = data.routing_decision || {};
  statusBar.innerHTML = `
      <div class="status-item">
        <div class="status-label">当前 Agent</div>
        <div class="status-value">${NKS.escapeHtml(
          nz(workbench.current_agent, nz(ab.name, "") + (ab.title ? " · " + ab.title : "")) || nz(rd.target_agent, "当前岗位 Agent")
        )}</div>
      </div>
      <div class="status-item">
        <div class="status-label">任务</div>
        <div class="status-value">${NKS.escapeHtml(
          nz(workbench.task, nz(t1.input_summary, (data.raw_demand && data.raw_demand.excerpt) || "工作台任务"))
        )}</div>
      </div>
      <div class="status-item">
        <div class="status-label">记忆状态</div>
        <div class="status-value">${NKS.escapeHtml(
          nz(workbench.memory_state, (data.memory_rules && data.memory_rules.length ? "已加载 " + data.memory_rules.length + " 条规则" : "已接入企业记忆"))
        )}</div>
      </div>
      <div class="status-item">
        <div class="status-label">迭代状态</div>
        <div class="status-value success">${NKS.escapeHtml(
          nz(workbench.iteration_state, data.task_v2 && data.task_v2.outputs ? "已生成 V2 草稿" : "待反馈迭代")
        )}</div>
      </div>
    `;

  const evolutionFlow = document.getElementById("evolution-flow");
  evolutionFlow.innerHTML = `
      <div class="flow-card">
        <div class="flow-card-title">V1 初稿</div>
        <div class="flow-card-content">
          <strong>${NKS.escapeHtml(v1.title || "")}</strong><br/>
          ${NKS.escapeHtml(v1.summary || "")}
        </div>
        <div class="tags-row">
          ${(v1.issues || [])
            .map((issue) => `<span class="tag warning">${NKS.escapeHtml(issue)}</span>`)
            .join("")}
        </div>
      </div>
      <div class="flow-arrow"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9,18 15,12 9,6"/></svg></div>
      <div class="flow-card">
        <div class="flow-card-title">用户反馈</div>
        <div class="flow-card-content" style="font-size:13px;color:var(--muted);">在下方填写反馈，点击生成 V2。</div>
        <textarea class="nks-textarea" id="feedback-ta" placeholder="输入你的反馈..." maxlength="1000" style="min-height: 80px; margin-top: var(--sp-2);">${NKS.escapeHtml(feedbackPrefill || "")}</textarea>
        <div class="char-row"><span id="feedback-char">0 / 1000</span><a href="#" id="feedback-clear">清空</a></div>
        <button class="nks-btn secondary block" style="margin-top: var(--sp-2);" id="generate-v2" type="button">生成 V2（LLM）</button>
      </div>
      <div class="flow-arrow"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9,18 15,12 9,6"/></svg></div>
      <div class="flow-card">
        <div class="flow-card-title">V2 优化后</div>
        <div class="flow-card-content">
          <strong id="v2-title">${NKS.escapeHtml(v2.title || "")}</strong><br/>
          <span id="v2-summary">${NKS.escapeHtml(v2.summary || "")}</span>
        </div>
        <div class="checklist" id="v2-checklist">
          ${(v2.improvements || [])
            .map(
              (item) =>
                `<div class="checklist-item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20,6 9,17 4,12"/></svg>${NKS.escapeHtml(item)}</div>`
            )
            .join("")}
        </div>
      </div>
      <div class="flow-arrow"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9,18 15,12 9,6"/></svg></div>
      <div class="flow-card">
        <div class="flow-card-title">企业记忆写回</div>
        <div class="memory-list" id="mem-writeback">
          <div class="memory-item"><span class="memory-item-label">版本变化</span><span id="mem-ver">${NKS.escapeHtml(memory.version_from || "")} → ${NKS.escapeHtml(memory.version_to || "")}</span></div>
          <div class="memory-item"><span class="memory-item-label">新增限制</span><span id="mem-rules">${(memory.rules || []).map((r) => NKS.escapeHtml(r)).join("；")}</span></div>
        </div>
        <div class="memory-status" id="mem-status">${NKS.escapeHtml(memory.status || "")}</div>
        <div style="color: var(--muted); font-size: 12px; margin-top: var(--sp-1);" id="mem-note">${NKS.escapeHtml(memory.note || "")}</div>
      </div>
    `;

  const exportGrid = document.getElementById("export-grid");
  exportGrid.innerHTML = exportOptions
    .map((option) => {
      let iconSvg = "";
      switch (option.type) {
        case "word":
          iconSvg =
            '<svg class="export-icon word" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14,2 14,8 20,8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>';
          break;
        case "pdf":
          iconSvg =
            '<svg class="export-icon pdf" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14,2 14,8 20,8"/><circle cx="12" cy="16" r="2"/></svg>';
          break;
        case "ppt":
          iconSvg =
            '<svg class="export-icon ppt" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>';
          break;
        case "xiaohongshu":
          iconSvg =
            '<svg class="export-icon xiaohongshu" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21,15 16,10 5,21"/></svg>';
          break;
        case "wechat":
          iconSvg =
            '<svg class="export-icon wechat" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>';
          break;
        case "zhihu":
          iconSvg =
            '<svg class="export-icon zhihu" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
          break;
        default:
          iconSvg =
            '<svg class="export-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14,2 14,8 20,8"/></svg>';
      }
      return `
        <div class="export-card">
          ${iconSvg}
          <div class="export-label">${NKS.escapeHtml(option.label)}</div>
          <div class="export-sublabel">${NKS.escapeHtml(option.description)}</div>
        </div>
      `;
    })
    .join("");

  document.getElementById("bottom-hint").textContent =
    "反馈将持续优化企业记忆，提升 Agent 输出的专业度与稳定性";

  const ei = data.enterprise_identity || {};
  const skqa = data.skeleton_qa || [];
  const skqaBrief =
    skqa.length === 0
      ? "（尚未写入骨架问答）"
      : skqa
          .filter(function (x) {
            return x && String(x.answer || "").trim();
          })
          .map(function (x) {
            return "L" + x.layer_idx + " " + String(x.answer || "").slice(0, 80);
          })
          .slice(0, 5)
          .join("；");
  const contextList = document.getElementById("context-list");
  contextList.innerHTML = `
      <div class="ctx-row"><span class="label">企业</span><span class="value">${NKS.escapeHtml(
        data.display_name || ei.enterprise_name || ei.company_name || ""
      )}</span></div>
      <div class="ctx-row"><span class="label">行业</span><span class="value">${NKS.escapeHtml(ei.industry || "")}</span></div>
      <div class="ctx-row"><span class="label">Agent</span><span class="value">${NKS.escapeHtml(
        nz(ab.name, rd.target_agent || "") + (ab.title ? " · " + ab.title : "")
      )}</span></div>
      <div class="ctx-row"><span class="label">V1 输出项</span><span class="value">${outs1.length} 项</span></div>
      <div class="ctx-row"><span class="label">骨架问答</span><span class="value" style="font-size:12px;line-height:1.4;">${NKS.escapeHtml(skqaBrief)}</span></div>
      <div class="ctx-row"><span class="label">迭代</span><span class="value" style="color:var(--success);">${NKS.escapeHtml(
        nz(workbench.iteration_state, data.task_v2 && data.task_v2.outputs ? "已有 V2" : "待反馈")
      )}</span></div>
    `;
  document.getElementById("context-hint").textContent =
    "保存 V2 后，企业记忆将被更新，下次输出将更符合企业要求";

  const ta = document.getElementById("feedback-ta");
  const charEl = document.getElementById("feedback-char");
  function syncChar() {
    charEl.textContent = ta.value.length + " / 1000";
  }
  ta.addEventListener("input", syncChar);
  syncChar();
  document.getElementById("feedback-clear").addEventListener("click", function (e) {
    e.preventDefault();
    ta.value = "";
    syncChar();
  });

  function applyV2FromExecute(result) {
    const outs = result.outputs || [];
    const title =
      outs[0] && outs[0].title
        ? "V2：" + String(outs[0].title).slice(0, 80)
        : "V2 优化输出";
    const summary =
      outs.length === 1
        ? String((outs[0] && outs[0].body) || "").slice(0, 500)
        : outs
            .map(function (o) {
              return (o.platform || "输出") + "：" + String(o.body || "").slice(0, 200);
            })
            .join("\n");
    const improvements =
      result.feedback_rules_added && result.feedback_rules_added.length
        ? result.feedback_rules_added
        : (v2.improvements || []).slice();
    document.getElementById("v2-title").textContent = title;
    document.getElementById("v2-summary").textContent = summary;
    document.getElementById("v2-checklist").innerHTML = improvements
      .map(function (item) {
        return (
          '<div class="checklist-item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20,6 9,17 4,12"/></svg>' +
          NKS.escapeHtml(item) +
          "</div>"
        );
      })
      .join("");
    const rules = result.feedback_rules_added || [];
    document.getElementById("mem-rules").textContent = rules.join("；");
    document.getElementById("mem-status").textContent = "待保存";
    document.getElementById("mem-note").textContent =
      "已根据反馈生成规则草案，点击「保存」写入会话状态";
    v2 = { title: title, summary: summary, improvements: improvements };
    memory = {
      version_from: "V1",
      version_to: "V2",
      rules: rules,
      status: "待保存",
      note: "演示：规则保存在浏览器 localStorage",
    };
    window.__lastV2Execute = result;
  }

  document.getElementById("generate-v2").addEventListener("click", async function () {
    const fb = ta.value.trim();
    if (!fb) {
      NKS.toast("请先填写反馈", "error");
      return;
    }
    const btn = document.getElementById("generate-v2");
    const restore = NKS.setButtonLoading(btn, "生成中…");
    try {
      const result = await NKS_LLM.executeTask({
        company: NKS.getCompany(),
        agent: buildAgentPayload(),
        input: buildExecuteInput(),
        memory_rules: memoryRulesList(),
        feedback: fb,
      });
      applyV2FromExecute(result);
      NKS.setState({
        feedbackSession: {
          feedback_text: fb,
          v2_preview: v2,
          memory_preview: memory,
          last_execute: result,
        },
      });
      NKS.toast("V2 已生成", "success");
    } catch (err) {
      NKS.toast(String((err && err.message) || err), "error");
    } finally {
      restore();
    }
  });

  document.getElementById("save-v2").addEventListener("click", function () {
    const ex = window.__lastV2Execute;
    const fb = ta.value.trim();
    const curSt = NKS.getState();
    NKS.setState({
      feedbackSession: {
        feedback_text: fb,
        v2_preview: v2,
        memory_preview: Object.assign({}, memory, {
          status: "已写入企业记忆（演示）",
        }),
        saved: true,
        last_execute: ex,
      },
      demand_input: Object.assign({}, typeof curSt.demand_input === "object" && curSt.demand_input ? curSt.demand_input : {}, {
        feedback_text: fb,
      }),
    });
    document.getElementById("mem-status").textContent = "已写入企业记忆（演示）";
    NKS.toast("已保存", "success");
  });

  document.getElementById("back-workbench").addEventListener("click", function () {
    window.location.href = "../job-agent-workbench-prototype/index.html";
  });
})();
