import copy
import json
import uuid
from typing import Any


ONBOARDING_QUESTIONS = [
    {"idx": 1, "q": "请问贵公司的名称是什么？", "field": "enterprise_name"},
    {"idx": 2, "q": "请提供贵公司的官方网站（如暂无可填写\"暂无\"）。", "field": "website"},
    {"idx": 3, "q": "请问贵公司所属的行业是什么？", "field": "industry"},
    {"idx": 4, "q": "贵公司的主要客户群体是谁？（可简要描述）", "field": "main_customers"},
    {"idx": 5, "q": "贵公司当前的业务目标是什么？（可多选或简要描述）", "field": "business_goals"},
    {"idx": 6, "q": "在使用 AI 员工过程中，贵公司的风险红线或合规要求是什么？", "field": "risk_rules"},
]

ONBOARDING_LABELS = {
    "enterprise_name": "企业名称",
    "website": "官方网站",
    "industry": "所属行业",
    "main_customers": "主要客户",
    "business_goals": "业务目标",
    "risk_rules": "风险红线",
}


def _split_lines(s: str) -> list[str]:
    t = (s or "").strip()
    if not t:
        return []
    if "；" in t:
        return [x.strip() for x in t.split("；") if x.strip()]
    if "," in t:
        return [x.strip() for x in t.split(",") if x.strip()]
    return [t]


def blank_routing():
    return {
        "decision": "add_workflow",
        "target_agent": "待补",
        "reason": "待补",
        "action": "待补",
        "not_create_reason": "待补",
        "match_label": "胜任匹配",
        "match_score": "待补",
    }


def blank_skeleton():
    return [
        {"idx": i, "title": t, "items": ["待补"]}
        for i, t in enumerate(
            [
                "岗位边界",
                "工作顺序",
                "质量标准",
                "质量红线",
                "交付契约",
                "工具目录",
                "学习回路",
            ],
            start=1,
        )
    ]


def new_space_id() -> str:
    return str(uuid.uuid4())


def base_payload(space_key: str = "user") -> dict[str, Any]:
    ei = {
        "enterprise_name": "",
        "website": "",
        "industry": "",
        "scale": "",
        "main_customers": [],
        "main_products": [],
        "tone": "",
        "business_goals": [],
        "risk_rules": [],
    }
    return {
        "key": space_key,
        "label": "我的企业",
        "display_name": "",
        "workspace_name": "",
        "enterprise_identity": ei,
        "libraries": [
            {"name": "企业库", "scope": "全公司", "items": [], "status": "待上传"},
            {"name": "部门库", "scope": "部门", "items": [], "status": "待上传"},
            {"name": "当前任务资料", "scope": "本次任务", "items": [], "status": "待上传"},
        ],
        "raw_demand": {"title": "需求标题待补", "excerpt": ""},
        "routing_decision": blank_routing(),
        "diagnosis_metrics": [],
        "seven_skeleton": blank_skeleton(),
        "skeleton_qa": [],
        "agent_birth_card": {
            "avatar_emoji": "员",
            "name": "待命名",
            "employee_id": "AGT-PENDING",
            "title": "岗位待确认",
            "department": "待补",
            "kpi": "待补",
            "tasks_i_can_do": [],
            "red_lines": [],
            "opening": "待生成",
        },
        "task_v1": {"input_summary": "", "memory_used_count": 0, "memory_used": [], "outputs": []},
        "task_v2": {"memory_used_count": 0, "outputs": []},
        "feedback": {"raw": "", "rules_added": []},
        "roster": [],
        "onboarding_answers": {},
        "identity_confirmed": False,
    }


def onboarding_block() -> dict[str, Any]:
    return {
        "eta": "约 1 分钟",
        "collected_hint": "可随时在右侧摘要中核对已填信息。",
        "questions": [
            {
                "id": row["field"],
                "label": ONBOARDING_LABELS[row["field"]],
                "question": row["q"],
            }
            for row in ONBOARDING_QUESTIONS
        ],
    }


def finalize_payload(c: dict[str, Any]) -> dict[str, Any]:
    c = copy.deepcopy(c)
    id_ = c.get("enterprise_identity") or {}
    id_.setdefault("industry_judgement", id_.get("industry") or "待补")
    mc = id_.get("main_customers")
    if isinstance(mc, str):
        id_["main_customers"] = _split_lines(mc) if mc else []
    if not isinstance(id_.get("main_customers"), list):
        id_["main_customers"] = []
    bg = id_.get("business_goals")
    if isinstance(bg, str):
        id_["business_goals"] = _split_lines(bg) if bg else []
    if not isinstance(id_.get("business_goals"), list):
        id_["business_goals"] = []
    rr = id_.get("risk_rules")
    if isinstance(rr, str):
        id_["risk_rules"] = _split_lines(rr) if rr else []
    if not isinstance(id_.get("risk_rules"), list):
        id_["risk_rules"] = []
    id_["customer_type"] = list(id_["main_customers"])
    id_["business_goal"] = list(id_["business_goals"])
    id_.setdefault("status", "已生成" if id_.get("enterprise_name") else "待生成")
    id_.setdefault("confidence", "高" if id_.get("enterprise_name") else "待补")
    c["enterprise_identity"] = id_
    en = id_.get("enterprise_name") or "我的企业"
    c["display_name"] = en
    c["workspace_name"] = f"{en} · 企捏捏空间"
    c["onboarding"] = onboarding_block()
    rd = c.get("raw_demand") or {}
    c["demand_input"] = {
        "recommended_title": "推荐：粘贴会议纪要或需求片段",
        "sample_text": rd.get("excerpt") or "",
        "upload_title": "上传需求文档",
        "upload_hint": "支持 Word / PDF / 飞书妙记导出",
        "formats": "Word · PDF · TXT",
        "limit": "单文件 ≤ 20MB",
        "memory_hint": "系统将结合企业库与部门库进行归类",
        "feedback_text": (c.get("feedback") or {}).get("raw") or "",
    }
    c["enterprise_library"] = {
        "name": "企业库",
        "description": "企业级通用资产与红线",
        "upload_hint": "拖拽或点击上传",
        "formats": "PDF · Word · MD",
        "limit": "单文件 ≤ 20MB",
        "tags": ["产品介绍", "品牌规范", "红线"],
    }
    c["department_library"] = {
        "name": "部门库",
        "description": "部门专属模板与语料",
        "upload_hint": "拖拽或点击上传",
        "formats": "Excel · PDF · MD",
        "limit": "单文件 ≤ 20MB",
        "tags": ["模板", "样例", "术语表"],
    }
    rdec = c.get("routing_decision") or {}
    rdec.setdefault("match_label", "胜任匹配")
    rdec.setdefault("match_score", rdec.get("match_score") or "待补")
    c["routing_decision"] = rdec
    c["route_options"] = [
        {"title": "在现有 Agent 下新增 workflow", "status": "推荐", "tone": "recommended", "reason": "与路由结论一致，改动最小。"},
        {"title": "合并到邻近岗位职责", "status": "备选", "tone": "warning", "reason": "需评估职责边界清晰度。"},
        {"title": "新建独立岗位 Agent", "status": "不推荐", "tone": "danger", "reason": "除非出现全新岗位职责，否则不建议。"},
    ]
    c["evidence"] = {
        "recognized_info": [id_.get("enterprise_name"), id_.get("industry")],
        "key_problems": [str(rd.get("excerpt") or "")[:120] + "…"] if rd.get("excerpt") else [],
        "memory_refs": ["企业身份证", "部门红线", "历史样例"],
    }
    tv1 = c.get("task_v1") or {}
    c["workbench_run"] = {
        "current_agent": rdec.get("target_agent") or "",
        "task": tv1.get("input_summary") or "",
        "memory_state": "已读取企业库",
        "iteration_state": "V2 已生成" if (c.get("task_v2") or {}).get("outputs") else "待运行",
    }
    fb = c.get("feedback") or {}
    c["v1_output"] = {
        "title": "V1 初稿概览",
        "summary": fb.get("raw") or "待用户反馈",
        "issues": ["语气偏营销", "部分表述需核对事实"],
    }
    rules = fb.get("rules_added") or []
    c["v2_output"] = {
        "title": "V2 优化概览",
        "summary": "已按反馈收紧语气与事实表述",
        "improvements": list(rules) if isinstance(rules, list) else [],
    }
    c["memory_writeback"] = {
        "version_from": "V1",
        "version_to": "V2",
        "rules": list(rules) if isinstance(rules, list) else [],
        "status": "已写入企业记忆",
        "note": "全员 Agent 下次运行自动生效",
    }
    c["export_options"] = [
        {"type": "pdf", "label": "导出 PDF", "description": "含对比与审批流"},
        {"type": "doc", "label": "导出 Word", "description": "便于法务留存"},
    ]
    ab = c.get("agent_birth_card") or {}
    ab.setdefault("agent_id", ab.get("employee_id"))
    ab.setdefault("status", "已就绪")
    ab.setdefault("role", ab.get("title"))
    ab.setdefault("persona_line", ab.get("opening"))
    ab.setdefault("responsibilities", ab.get("tasks_i_can_do") or [])
    ab.setdefault(
        "memory_status",
        {
            "read_count": tv1.get("memory_used_count") or 0,
            "read_items": list(tv1.get("memory_used") or []),
        },
    )
    c["agent_birth_card"] = ab
    return c


def merge_payload(cur: dict[str, Any], patch: dict[str, Any]) -> dict[str, Any]:
    out = copy.deepcopy(cur)
    for k, v in patch.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            inner = copy.deepcopy(out[k])
            inner.update(v)
            out[k] = inner
        else:
            out[k] = copy.deepcopy(v)
    return finalize_payload(out)


def answers_to_identity(answers: dict[str, Any]) -> dict[str, Any]:
    def g(key):
        return (answers.get(key) or "").strip()

    mc = g("main_customers")
    bg = g("business_goals")
    rr = g("risk_rules")
    return {
        "enterprise_name": g("enterprise_name"),
        "website": g("website"),
        "industry": g("industry"),
        "scale": "",
        "main_customers": _split_lines(mc) if mc else [],
        "main_products": [],
        "tone": "专业、克制",
        "business_goals": _split_lines(bg) if bg else [],
        "risk_rules": _split_lines(rr) if rr else [],
    }


def load_payload(raw: str | None) -> dict[str, Any]:
    if not raw or raw == "{}":
        return finalize_payload(base_payload())
    try:
        return finalize_payload(json.loads(raw))
    except json.JSONDecodeError:
        return finalize_payload(base_payload())


def dump_payload(p: dict[str, Any]) -> str:
    return json.dumps(p, ensure_ascii=False)
