(function () {
  function apiBaseUrl() {
    var b = window.NKS_API_BASE_URL;
    if (b) return String(b).replace(/\/$/, "");
    if (typeof location !== "undefined" && (location.protocol === "http:" || location.protocol === "https:")) {
      return location.origin.replace(/\/$/, "") + "/api";
    }
    return "http://127.0.0.1:8010/api";
  }
  const USE_MOCK = window.NKS_USE_MOCK !== false;
  const ENDPOINTS = {
    authLogin: "/auth/login",
    enterpriseSpaces: "/enterprise-spaces",
    enterpriseSpaceDetail: "/enterprise-spaces/:spaceId",
    enterpriseIdentityGenerate: "/enterprise-identities/generate",
    enterpriseIdentityConfirm: "/enterprise-identities/confirm",
    enterpriseLibraryUpload: "/libraries/enterprise/upload",
    departmentLibraryUpload: "/libraries/department/upload",
    libraries: "/libraries",
    demandUpload: "/demands/upload",
    demandExtractDocument: "/demands/extract-document",
    demandRouting: "/demands/routing",
    skeletonGenerate: "/agent-skeletons/generate",
    skeletonConfirm: "/agent-skeletons/confirm",
    skeletonLayerAnswers: "/agent-skeletons/layer-answers",
    agentEmployeeGenerate: "/agent-employees/generate",
    agentEmployees: "/agent-employees",
    agentRuns: "/agent-runs",
    agentRunDetail: "/agent-runs/:runId",
    feedback: "/feedback",
    versionGenerateV2: "/versions/generate-v2",
    versionSave: "/versions/save",
    memoryWriteBack: "/memory/write-back",
    exports: "/exports",
    exportsAgentHandoff: "/exports/agent-handoff",
    skeletonChatTurn: "/llm/skeleton-chat-turn",
    workspace: "/workspace",
  };

  function clone(value) {
    if (value === undefined) return {};
    return JSON.parse(JSON.stringify(value));
  }

  function mockResponse(data, delay) {
    return new Promise(function (resolve) {
      window.setTimeout(function () {
        resolve({ code: 0, message: "success", data: clone(data) });
      }, delay || 420);
    });
  }

  async function request(path, options) {
    try {
      var headers = { "Content-Type": "application/json" };
      var t = "";
      try {
        t = localStorage.getItem("nks_token") || "";
      } catch (e) {}
      if (t && path.indexOf("/auth/login") === -1) {
        headers.Authorization = "Bearer " + t;
      }
      var response = await fetch(apiBaseUrl() + path, Object.assign({ headers: headers }, options || {}));
      var payload = await response.json();
      if (payload && typeof payload.code === "number") {
        return payload;
      }
      return {
        code: response.ok ? 0 : response.status,
        message: response.ok ? "success" : "request failed",
        data: payload || null,
      };
    } catch (error) {
      return { code: 500, message: (error && error.message) || "网络请求失败", data: null };
    }
  }

  async function fetchWorkspace() {
    if (USE_MOCK) return { code: 0, message: "mock", data: null };
    var r = await request(ENDPOINTS.workspace, { method: "GET" });
    if (r.code === 0 && r.data) {
      try {
        localStorage.setItem("nks_workspace", JSON.stringify(r.data));
      } catch (e) {}
    }
    return r;
  }

  window.__NKS_pullWorkspace = fetchWorkspace;

  function currentData() {
    if (window.NKS && window.NKS.getCompanyData) return window.NKS.getCompanyData();
    return null;
  }

  async function authLogin(payload) {
    if (USE_MOCK) {
      if (window.NKS && window.NKS.setState) {
        window.NKS.setState({ user: (payload && payload.user) || "张小北" });
      }
      return mockResponse({ token: "demo-token", user: (payload && payload.user) || "张小北" });
    }
    var r = await request(ENDPOINTS.authLogin, { method: "POST", body: JSON.stringify(payload || {}) });
    if (r.code === 0 && r.data && r.data.token) {
      try {
        localStorage.setItem("nks_token", r.data.token);
        localStorage.setItem("nks_space_id", r.data.space_id || "");
        localStorage.setItem("nks_user", JSON.stringify({ name: r.data.user, phone: r.data.phone }));
      } catch (e) {}
      await fetchWorkspace();
    }
    return r;
  }

  async function createEnterpriseSpace(payload) {
    if (USE_MOCK) {
      window.NKS.setState({ enterprise: { spacePayload: payload || {}, created: true } });
      return mockResponse({ space_id: window.NKS.getCompany(), enterprise: currentData().enterprise_identity });
    }
    var r = await request(ENDPOINTS.enterpriseSpaces, { method: "POST", body: JSON.stringify(payload || {}) });
    await fetchWorkspace();
    return r;
  }

  async function generateEnterpriseIdentity(payload) {
    if (USE_MOCK) {
      var identity = currentData().enterprise_identity;
      window.NKS.setState({ enterprise: { identity: identity } });
      return mockResponse(identity);
    }
    var r = await request(ENDPOINTS.enterpriseIdentityGenerate, { method: "POST", body: JSON.stringify(payload || {}) });
    await fetchWorkspace();
    return r;
  }

  async function confirmEnterpriseIdentity(payload) {
    if (USE_MOCK) {
      window.NKS.setState({ enterprise: { identityConfirmed: true, identity: currentData().enterprise_identity } });
      return mockResponse({ confirmed: true, identity: currentData().enterprise_identity });
    }
    var r = await request(ENDPOINTS.enterpriseIdentityConfirm, { method: "POST", body: JSON.stringify(payload || {}) });
    await fetchWorkspace();
    return r;
  }

  async function uploadEnterpriseLibrary(payload) {
    if (USE_MOCK) {
      window.NKS.setState({ uploads: { enterpriseLibrary: { uploaded: true, payload: payload || {} } } });
      return mockResponse(currentData().enterprise_library);
    }
    var r = await request(ENDPOINTS.enterpriseLibraryUpload, { method: "POST", body: JSON.stringify(payload || {}) });
    await fetchWorkspace();
    return r;
  }

  async function uploadDepartmentLibrary(payload) {
    if (USE_MOCK) {
      window.NKS.setState({ uploads: { departmentLibrary: { uploaded: true, payload: payload || {} } } });
      return mockResponse(currentData().department_library);
    }
    var r = await request(ENDPOINTS.departmentLibraryUpload, { method: "POST", body: JSON.stringify(payload || {}) });
    await fetchWorkspace();
    return r;
  }

  async function extractDemandDocument(file) {
    if (USE_MOCK) {
      var ext = ((file && file.name && file.name.split(".").pop()) || "").toLowerCase();
      if (["txt", "md", "csv", "json", "log"].indexOf(ext) < 0) {
        return { code: 400, message: "mock_text_only", data: null };
      }
      try {
        return { code: 0, data: { text: await file.text(), filename: file.name } };
      } catch (e) {
        return { code: 500, message: "read_failed", data: null };
      }
    }
    var fd = new FormData();
    fd.append("file", file, file.name);
    var headers = {};
    try {
      var t = localStorage.getItem("nks_token") || "";
      if (t) headers.Authorization = "Bearer " + t;
    } catch (e) {}
    var r = await fetch(apiBaseUrl() + ENDPOINTS.demandExtractDocument, { method: "POST", headers: headers, body: fd });
    var j = null;
    try {
      j = await r.json();
    } catch (e2) {
      j = null;
    }
    if (!r.ok) {
      var det = (j && j.detail) || (j && j.message) || "request_failed";
      return { code: r.status, message: typeof det === "string" ? det : "request_failed", data: null };
    }
    if (j && typeof j.code === "number") return j;
    return { code: 0, message: "bad_response", data: j };
  }

  async function uploadDemandMaterial(payload) {
    if (USE_MOCK) {
      window.NKS.setState({ demand: { material: payload || {}, uploaded: true } });
      return mockResponse({ uploaded: true, demand_input: currentData().demand_input });
    }
    var r = await request(ENDPOINTS.demandUpload, { method: "POST", body: JSON.stringify(payload || {}) });
    await fetchWorkspace();
    return r;
  }

  async function runDemandRouting(payload) {
    if (USE_MOCK) {
      var data = currentData();
      window.NKS.setState({
        routing: {
          decision: data.routing_decision,
          diagnosis_metrics: data.diagnosis_metrics,
          seven_skeleton: data.seven_skeleton,
        },
      });
      return mockResponse({
        routing_decision: data.routing_decision,
        diagnosis_metrics: data.diagnosis_metrics,
        seven_skeleton: data.seven_skeleton,
      });
    }
    var r = await request(ENDPOINTS.demandRouting, { method: "POST", body: JSON.stringify(payload || {}) });
    await fetchWorkspace();
    return r;
  }

  async function generateSevenSkeleton(payload) {
    if (USE_MOCK) {
      window.NKS.setState({ routing: { seven_skeleton: currentData().seven_skeleton } });
      return mockResponse(currentData().seven_skeleton);
    }
    var r = await request(ENDPOINTS.skeletonGenerate, { method: "POST", body: JSON.stringify(payload || {}) });
    await fetchWorkspace();
    return r;
  }

  async function confirmSevenSkeleton(payload) {
    if (USE_MOCK) {
      var data = currentData();
      window.NKS.setState({
        currentAgent: data.agent_birth_card,
        routing: { sevenSkeletonConfirmed: true, seven_skeleton: data.seven_skeleton },
      });
      return mockResponse({ confirmed: true, seven_skeleton: data.seven_skeleton });
    }
    var r = await request(ENDPOINTS.skeletonConfirm, { method: "POST", body: JSON.stringify(payload || {}) });
    await fetchWorkspace();
    return r;
  }

  async function saveSkeletonLayerAnswers(payload) {
    if (USE_MOCK) {
      return mockResponse({ saved: true });
    }
    var r = await request(ENDPOINTS.skeletonLayerAnswers, { method: "POST", body: JSON.stringify(payload || {}) });
    await fetchWorkspace();
    return r;
  }

  async function generateAgentEmployee(payload) {
    if (USE_MOCK) {
      window.NKS.setState({ currentAgent: currentData().agent_birth_card });
      return mockResponse(currentData().agent_birth_card);
    }
    var r = await request(ENDPOINTS.agentEmployeeGenerate, { method: "POST", body: JSON.stringify(payload || {}) });
    await fetchWorkspace();
    return r;
  }

  async function runAgentTask(payload) {
    if (USE_MOCK) {
      window.NKS.setState({ task: { v1: currentData().v1_output, v1Ready: true } });
      return mockResponse(currentData().v1_output);
    }
    var r = await request(ENDPOINTS.agentRuns, { method: "POST", body: JSON.stringify(payload || {}) });
    await fetchWorkspace();
    return r;
  }

  async function submitFeedback(payload) {
    if (USE_MOCK) {
      window.NKS.setState({
        task: {
          feedback: (payload && payload.feedback) || currentData().demand_input.feedback_text,
        },
      });
      return mockResponse({
        received: true,
        feedback: (payload && payload.feedback) || currentData().demand_input.feedback_text,
      });
    }
    var r = await request(ENDPOINTS.feedback, { method: "POST", body: JSON.stringify(payload || {}) });
    await fetchWorkspace();
    return r;
  }

  async function generateV2(payload) {
    if (USE_MOCK) {
      window.NKS.setState({ task: { v2: currentData().v2_output, v2Ready: true } });
      return mockResponse(currentData().v2_output);
    }
    var r = await request(ENDPOINTS.versionGenerateV2, { method: "POST", body: JSON.stringify(payload || {}) });
    await fetchWorkspace();
    return r;
  }

  async function saveMemoryVersion(payload) {
    if (USE_MOCK) {
      window.NKS.setState({
        memory: {
          saved: true,
          version: currentData().memory_writeback.version_to,
          writeback: currentData().memory_writeback,
        },
      });
      return mockResponse(currentData().memory_writeback);
    }
    var r = await request(ENDPOINTS.versionSave, { method: "POST", body: JSON.stringify(payload || {}) });
    await fetchWorkspace();
    return r;
  }

  async function skeletonChatTurn(payload) {
    if (USE_MOCK) {
      var d = currentData() || {};
      var sk = d.seven_skeleton || [];
      var ri = (payload && payload.round_index) || 0;
      var layer = sk[ri] || {};
      return mockResponse({
        layer_idx: ri + 1,
        title: layer.title || "第" + (ri + 1) + "层",
        question: "请具体说明「" + (layer.title || "该层") + "」与你的需求如何衔接？可举例对象、频率与验收口径。",
      });
    }
    return request(ENDPOINTS.skeletonChatTurn, {
      method: "POST",
      body: JSON.stringify(payload || {}),
    });
  }

  async function exportAgentHandoffZip() {
    var headers = { "Content-Type": "application/json" };
    var t = "";
    try {
      t = localStorage.getItem("nks_token") || "";
    } catch (e) {}
    if (t) headers.Authorization = "Bearer " + t;
    var r = await fetch(apiBaseUrl() + ENDPOINTS.exportsAgentHandoff, { method: "POST", headers: headers });
    if (!r.ok) throw new Error("export_" + r.status);
    return r.blob();
  }

  async function exportResult(payload) {
    if (USE_MOCK) {
      var type = payload && payload.type;
      var option =
        currentData().export_options.find(function (item) {
          return item.type === type;
        }) || currentData().export_options[0];
      return mockResponse({ exported: true, type: option.type, label: option.label, url: "./exports/" + option.type + "-demo" }, 280);
    }
    return request(ENDPOINTS.exports, { method: "POST", body: JSON.stringify(payload || {}) });
  }

  window.NKS_API = {
    authLogin: authLogin,
    createEnterpriseSpace: createEnterpriseSpace,
    generateEnterpriseIdentity: generateEnterpriseIdentity,
    confirmEnterpriseIdentity: confirmEnterpriseIdentity,
    uploadEnterpriseLibrary: uploadEnterpriseLibrary,
    uploadDepartmentLibrary: uploadDepartmentLibrary,
    uploadDemandMaterial: uploadDemandMaterial,
    extractDemandDocument: extractDemandDocument,
    runDemandRouting: runDemandRouting,
    generateSevenSkeleton: generateSevenSkeleton,
    confirmSevenSkeleton: confirmSevenSkeleton,
    saveSkeletonLayerAnswers: saveSkeletonLayerAnswers,
    generateAgentEmployee: generateAgentEmployee,
    runAgentTask: runAgentTask,
    submitFeedback: submitFeedback,
    generateV2: generateV2,
    saveMemoryVersion: saveMemoryVersion,
    exportResult: exportResult,
    skeletonChatTurn: skeletonChatTurn,
    exportAgentHandoffZip: exportAgentHandoffZip,
    fetchWorkspace: fetchWorkspace,
    _config: { getApiBaseUrl: apiBaseUrl, USE_MOCK: USE_MOCK, ENDPOINTS: ENDPOINTS },
  };
})();
