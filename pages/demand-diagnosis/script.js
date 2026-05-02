NKS.mountTopbar({ user: "张小北", tag: "需求诊断" });
    NKS.mountTimeline(2);

    (function () {
      const company = NKS.getCompany();
      const data = NKS.getCompanyData();
      let diagnosis = {
        routing_decision: data.routing_decision,
        diagnosis_metrics: data.diagnosis_metrics,
        seven_skeleton: data.seven_skeleton
      };

      const refs = {
        app: document.getElementById("app"),
        demandTitle: document.getElementById("demandTitle"),
        demandExcerpt: document.getElementById("demandExcerpt"),
        sourceList: document.getElementById("sourceList"),
        decisionHeadline: document.getElementById("decisionHeadline"),
        statusPill: document.getElementById("statusPill"),
        decisionTag: document.getElementById("decisionTag"),
        decisionList: document.getElementById("decisionList"),
        nextStepText: document.getElementById("nextStepText"),
        metricGrid: document.getElementById("metricGrid"),
        skeletonGrid: document.getElementById("skeletonGrid"),
        rosterMini: document.getElementById("rosterMini"),
        memoryLine: document.getElementById("memoryLine"),
        memoryCount: document.getElementById("memoryCount"),
        bottomTitle: document.getElementById("bottomTitle"),
        bottomHint: document.getElementById("bottomHint"),
        confirmBtn: document.getElementById("confirmBtn"),
        rerunBtn: document.getElementById("rerunBtn")
      };

      function esc(value) {
        return String(value == null ? "" : value)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;");
      }

      function decisionLabel(decision) {
        return {
          reuse_agent: "复用已有岗位 Agent",
          add_workflow: "不新建 Agent，新增 workflow",
          new_role_agent: "新建岗位 Agent"
        }[decision] || "待判断";
      }

      function isTargetRosterItem(item, targetAgent) {
        if (!targetAgent) return false;
        const title = String(item.title || "");
        const compactTitle = title.replace(/专员|助理|Agent|\s/g, "");
        const compactTarget = String(targetAgent).replace(/专员|助理|Agent|\s/g, "");
        return compactTarget.includes(compactTitle) || compactTitle.includes(compactTarget);
      }

      function renderStatic() {
        refs.demandTitle.textContent = data.raw_demand.title;
        refs.demandExcerpt.textContent = data.raw_demand.excerpt;

        refs.sourceList.innerHTML = (data.libraries || []).map((lib) => `
          <div class="source-item">
            <span class="source-dot"></span>
            <span><b>${esc(lib.name)}</b> · ${esc(lib.status)} · ${esc(lib.items.length)} 项</span>
          </div>
        `).join("");

        refs.rosterMini.innerHTML = (data.roster || []).map((item) => {
          const active = isTargetRosterItem(item, data.routing_decision && data.routing_decision.target_agent);
          return `
            <div class="roster-item ${active ? "active" : ""}">
              <strong>${esc(item.name)} · ${esc(item.title)}</strong>
              <span class="muted">${esc(item.department)} · ${esc(item.status)} · 已完成 ${esc(item.tasks_done)} 件</span>
            </div>
          `;
        }).join("");

        const memoryItems = Array.from(new Set(
          (data.task_v1 && data.task_v1.memory_used)
            ? data.task_v1.memory_used
            : (data.libraries || []).map((item) => item.name)
        )).slice(0, 6);

        refs.memoryCount.textContent = `已读取 ${memoryItems.length} 条`;
        refs.memoryLine.innerHTML = memoryItems.map((item, index) => `
          <div class="memory-item">
            <span>${esc(item)}</span>
            <span class="nks-tag ${index < 3 ? "success" : "muted"}">${index < 3 ? "已接入" : "可追溯"}</span>
          </div>
        `).join("");
      }

      function renderDiagnosis() {
        const route = diagnosis.routing_decision || {};
        const label = decisionLabel(route.decision);
        refs.decisionHeadline.textContent = label;
        refs.decisionTag.textContent = route.decision || "fallback";
        refs.statusPill.textContent = route.decision === "new_role_agent" ? "待确认新岗位" : "可归入编制";

        refs.decisionList.innerHTML = [
          ["建议归属", route.target_agent || "待补"],
          ["处理方式", route.action || "待补"],
          ["判断原因", route.reason || "待补"],
          ["不新建原因", route.not_create_reason || (route.decision === "new_role_agent" ? "已形成独立岗位职责" : "待补")]
        ].map(([k, v]) => `
          <div class="decision-row">
            <b>${esc(k)}</b>
            <span>${esc(v)}</span>
          </div>
        `).join("");

        const next = route.decision === "new_role_agent"
          ? `下一步会生成「${route.target_agent || data.agent_birth_card.title}」的入职卡，并把七层骨架写成岗位说明。`
          : `下一步会更新「${route.target_agent || data.agent_birth_card.title}」的员工卡，把新增 workflow 和学习规则写进去。`;
        refs.nextStepText.textContent = next;

        refs.bottomTitle.textContent = route.decision === "new_role_agent"
          ? "确认后生成新的 AI 员工卡"
          : "确认后更新并生成 AI 员工卡";
        refs.bottomHint.textContent = route.decision === "new_role_agent"
          ? "这是一个新岗位，员工卡会继承本页七层骨架和指标。"
          : "不是每个需求都新建员工；本次会把需求沉淀到现有岗位 Agent 的 workflow。";

        refs.metricGrid.innerHTML = (diagnosis.diagnosis_metrics || []).slice(0, 4).map((metric) => `
          <div class="metric-card">
            <strong>${esc(metric.name)}</strong>
            <div class="metric-change">
              <span>现状：${esc(metric.baseline)}</span>
              <b>目标：${esc(metric.target)}</b>
            </div>
          </div>
        `).join("");

        refs.skeletonGrid.innerHTML = (diagnosis.seven_skeleton || []).slice(0, 7).map((item) => {
          const title = item.title || "";
          const cls = title.includes("红线") ? "redline" : title.includes("学习") ? "learning" : "";
          const items = Array.isArray(item.items) ? item.items : [];
          return `
            <section class="skeleton-card ${cls}">
              <h3><span class="idx">${esc(item.idx)}</span>${esc(title)}</h3>
              <ul class="clean-list">
                ${items.slice(0, 3).map((text) => `<li>${esc(text)}</li>`).join("")}
              </ul>
            </section>
          `;
        }).join("");
      }

      function buildAgentProfile() {
        const agent = data.agent_birth_card || {};
        const route = diagnosis.routing_decision || {};
        const memoryItems = (data.task_v1 && data.task_v1.memory_used)
          ? data.task_v1.memory_used
          : (data.libraries || []).map((item) => item.name);

        return {
          agent_id: agent.employee_id,
          version: route.decision === "new_role_agent" ? "新岗位待确认" : "新增 workflow 待确认",
          name: agent.name,
          role: agent.title,
          department: agent.department,
          reports_to: company === "hongke" ? "张经理" : "商品部负责人",
          status: "待确认",
          employment_stage: route.decision === "new_role_agent" ? "试用期" : "编制内更新",
          source_items: ["需求诊断", route.target_agent, route.action, "七层岗位骨架"].filter(Boolean).slice(0, 6),
          tasks_i_can_do: agent.tasks_i_can_do || [],
          work_boundaries: agent.red_lines || [],
          available_resources: Array.from(new Set((data.libraries || []).map((item) => item.name).concat(["当前任务资料"]))).slice(0, 6),
          learning_items: ["已接入本次需求诊断", "已保存路由判断", "下次优先复用已确认 workflow"],
          memory_status: {
            read_count: Math.max(3, memoryItems.length),
            completion: 82,
            read_items: memoryItems.slice(0, 6)
          },
          routing_decision: route,
          diagnosis_metrics: diagnosis.diagnosis_metrics,
          seven_skeleton: diagnosis.seven_skeleton
        };
      }

      async function runDiagnosis() {
        refs.app.classList.add("loading");
        refs.statusPill.textContent = "诊断中";
        try {
          const result = await NKS_LLM.diagnose({
            company,
            enterprise_identity: data.enterprise_identity,
            existing_agents: data.roster,
            raw_demand: data.raw_demand.excerpt
          });
          if (result && result.routing_decision && result.seven_skeleton) {
            diagnosis = result;
          }
        } catch (error) {
          diagnosis = {
            routing_decision: data.routing_decision,
            diagnosis_metrics: data.diagnosis_metrics,
            seven_skeleton: data.seven_skeleton
          };
        } finally {
          refs.app.classList.remove("loading");
          renderDiagnosis();
        }
      }

      refs.confirmBtn.addEventListener("click", () => {
        const agentProfile = buildAgentProfile();
        NKS.setState({
          demandDiagnosis: diagnosis,
          routingDecision: diagnosis.routing_decision,
          diagnosisMetrics: diagnosis.diagnosis_metrics,
          sevenSkeleton: diagnosis.seven_skeleton,
          currentAgent: data.agent_birth_card,
          agentProfile,
          demandConfirmedAt: new Date().toISOString()
        });
        location.href = "../job-agent-workbench-prototype/index.html";
      });

      refs.rerunBtn.addEventListener("click", runDiagnosis);

      renderStatic();
      renderDiagnosis();
      runDiagnosis();
    })();
