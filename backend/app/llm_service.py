import json
from typing import Any

import httpx
from langchain_core.runnables import RunnableLambda

from .config import settings

def _is_placeholder_text(s: str) -> bool:
    t = (s or "").strip()
    if not t:
        return True
    if t in ("—", "——", "N/A", "n/a"):
        return True
    for x in ("暂无", "待补", "待定"):
        if x in t:
            return True
    return False


def _nz(s: str, fallback: str) -> str:
    t = (s or "").strip()
    return fallback if _is_placeholder_text(t) else t


def sanitize_agent_birth_card(
    obj: dict[str, Any],
    *,
    routing_decision: dict[str, Any] | None = None,
) -> dict[str, Any]:
    o = dict(obj or {})
    rd = routing_decision or {}
    tgt = _nz(str(rd.get("target_agent") or ""), "岗位 Agent")
    o["name"] = _nz(str(o.get("name") or ""), "岗位助手")
    o["title"] = _nz(str(o.get("title") or ""), tgt)
    if o.get("role") is None or _is_placeholder_text(str(o.get("role") or "")):
        o["role"] = o["title"]
    o["department"] = _nz(str(o.get("department") or ""), "待确认部门")
    o["employee_id"] = _nz(str(o.get("employee_id") or ""), "AGT-GEN-001")
    o["kpi"] = _nz(str(o.get("kpi") or ""), f"围绕「{tgt}」完成可验收交付并持续优化质量")
    o["opening"] = _nz(str(o.get("opening") or ""), f"我是{o['name']}，负责{o['title']}相关事项，将遵守企业红线与人审要求。")
    if o.get("persona_line") is None or _is_placeholder_text(str(o.get("persona_line") or "")):
        o["persona_line"] = o["opening"]
    ti = o.get("tasks_i_can_do")
    if not isinstance(ti, list) or not ti or all(_is_placeholder_text(str(x)) for x in ti):
        o["tasks_i_can_do"] = [f"处理与{tgt}相关的结构化任务", "整理输入与输出格式", "对齐企业术语与红线"]
    rl = o.get("red_lines")
    if not isinstance(rl, list) or not rl:
        o["red_lines"] = ["不自动对外发布", "关键决策需人工确认", "不编造未提供的客户或金额事实"]
    else:
        o["red_lines"] = [_nz(str(x), "关键决策需人工确认") for x in rl]
    o["avatar_emoji"] = (str(o.get("avatar_emoji") or "🤖").strip() or "🤖")[:2]
    return o


SYS_DIAGNOSE = (
    "你是一个企业岗位 Agent 治理顾问。\n\n你的任务：基于企业身份证 + 已有 AI 员工编制 + 用户原始混乱需求，判断这个需求应该：\n"
    "  (A) reuse_agent       —— 复用现有岗位 Agent\n"
    "  (B) add_workflow      —— 在现有岗位 Agent 下新增 workflow\n"
    "  (C) new_role_agent    —— 新建一个独立的岗位 Agent\n\n"
    "判断原则（按优先级）：\n"
    "1. 若需求属于现有 Agent 的岗位职责范围内的同类任务 → reuse_agent\n"
    "2. 若需求是现有岗位下的新流程 / 新场景 / 同部门同目标 → add_workflow\n"
    "3. 仅当需求构成独立岗位职责（新部门 / 新目标 / 新责任边界）时 → new_role_agent\n\n"
    "然后基于判断结果，输出：\n"
    "- 4 个核心业务指标（必须可量化、可对比、有 baseline 与 target，单位明确）\n"
    "- 七层岗位骨架：岗位边界 / 工作顺序 / 质量标准 / 质量红线 / 交付契约 / 工具目录 / 学习回路\n\n"
    "硬要求：\n"
    "- 输出严格 JSON，不要 markdown，不要解释，不要前后缀文字。\n"
    "- 所有字段基于输入资料，不要编造数字。无法判断时填 \"待补\"。\n"
    "- 中文输出。\n"
    "- seven_skeleton 必须 7 项，idx 从 1 到 7，title 顺序固定。\n"
    "- 若 raw_demand 含岗位/流程/制度类长文或上传材料全文，每层 items 必须从材料中抽取可追溯要点（各 2～5 条短句），与原文对应；禁止七层全用泛化空话。\n"
    "- diagnosis_metrics 必须 4 项。\n"
    "- 红线必须包含\"不自动发布 / 关键决策需人工\"类条款。"
)

SYS_SKELETON_QUESTIONS = (
    "你是企业岗位 Agent 治理顾问，擅长把「模糊需求」拆成可追问的澄清点。\n"
    "你会收到：用户原始需求全文、企业身份证摘要、路由结论、诊断指标、以及当前七层岗位骨架（每层 title + items）。\n"
    "任务：为第 1～7 层各写 1 个「追问式」中文引导问题，帮助用户把模棱两可的表述落实为可执行约束。\n"
    "写作要求：\n"
    "- 每个问题必须点名该层职责（岗位边界/工作顺序/质量标准/质量红线/交付契约/工具目录/学习回路之一），并与用户原文中的缺口对应（例如目标不清、对象不明、指标缺失、红线未述、交付形态未定、工具范围未定、反馈闭环未说清等）。\n"
    "- 禁止泛泛问「还有补充吗」「是否确认」；要具体到场景、对象、频率、边界、失败条件之一。\n"
    "- 单句为主，必要时用分号串 2 个小追问，总长度建议 ≤120 字。\n"
    "硬要求：输出严格 JSON，不要 markdown。格式："
    '{"questions":[{"layer_idx":1,"question":"..."},...]}，必须恰好 7 条，layer_idx 依次为 1～7。'
)

SYS_AGENT_BIRTH_FROM_QA = (
    "你是 AI 员工「诞生卡」设计师。根据企业上下文、需求原文、路由结论、七层骨架，以及用户对七层引导问题的回答（可能不完整），"
    "生成一名拟人化「岗位 Agent」的对外展示信息。\n"
    "硬要求：\n"
    "- 输出严格 JSON，不要 markdown，不要解释。\n"
    "- 必须消化 skeleton_qa 中已有回答；未回答的层用 seven_skeleton 对应层 items 合理推断，禁止编造企业未提及的敏感数据或具体客户名。\n"
    "- avatar_emoji：恰好 1 个常见 UTF 表情符号，贴合岗位气质。\n"
    "- name：2～3 个汉字花名。\n"
    "- employee_id：形如 AGT-部门缩写-三位数。\n"
    "- title：岗位全称，与 routing_decision.target_agent 或骨架语义一致。\n"
    "- department：部门名，可从企业身份证或路由中推断，无法则填「待确认部门」。\n"
    "- kpi：一句可量化或可验收的目标；禁止「暂无」「待补」「—」等占位，用可执行方向句。\n"
    "- tasks_i_can_do：3～6 条短动词短语。\n"
    "- red_lines：3～6 条，必须含不自动发布或关键决策需人工之意。\n"
    "- opening：第一人称自我介绍，≤120 字，专业克制。\n"
    'JSON 键：avatar_emoji,name,employee_id,title,department,kpi,tasks_i_can_do,red_lines,opening。\n'
    "- 禁止在任何字段输出「暂无」「待补」「—」；缺信息时用简短业务默认句。\n"
)

SYS_SKELETON_ROUND = (
    "你是企业岗位 Agent 治理顾问。根据企业上下文、七层骨架、以及用户在前几轮的回答，"
    "仅为「当前层」写 1 条追问式中文引导问题，帮助落实可执行约束。\n"
    "要求：具体可答；不重复前序问题要点；单句或两句，总长度≤180字。\n"
    '硬要求：输出严格 JSON：{"layer_idx":1-7的整数,"title":"该层标题","question":"..."}，不要 markdown。'
)

SYS_AGENT_HANDOFF = (
    "你是企业 AI 岗位治理顾问。根据输入的工作区资料，整理「可复用 Agent 包」JSON，供迁移或二次开发。\n"
    "硬要求：输出严格 JSON，不要 markdown。键：\n"
    "agent_profile（name,title,department,employee_id,tasks_i_can_do,red_lines,opening,kpi）,\n"
    "routing_summary（字符串）,\n"
    "seven_skeleton_brief（每层 title+要点数组）,\n"
    "skeleton_qa_digest（字符串，压缩问答要点）,\n"
    "memory_and_feedback_rules（字符串数组）,\n"
    "doc_sections（数组，每项含 heading 与 body 两段中文，用于写入 Word 文档正文，3～6 项）,\n"
    "export_meta（generated_at,version）。\n"
    "内容须来自输入，禁止编造客户名与金额。"
)

SYS_EXECUTE_PREFIX = "你是一个已上岗的企业岗位 Agent，按以下身份工作：\n"
SYS_EXECUTE_SUFFIX = (
    "\n\n你的任务：基于企业身份证 + 用户输入的真实素材，输出岗位交付物。\n\n"
    "如果用户提供了反馈（feedback），你必须：\n"
    "1. 把反馈翻译成 1-3 条可复用规则（feedback_rules_added），写入企业记忆。\n"
    "2. 在本次输出中明显应用这些规则，使结果与上一版有可见差异。\n"
    "3. 在每个 output 上标注 diff 字段，列出\"和上一版相比改了哪里\"。\n\n"
    "硬要求：\n"
    "- 严格遵守 agent.red_lines（不能违反）。\n"
    "- 输出严格 JSON，不要 markdown，不要解释。\n"
    "- outputs 数量 = agent.tasks_i_can_do 范围内最多 4 项。\n"
    "- 每个 output 的 body 不超过 300 字（demo 用，给评委扫读）。\n"
    "- 中文输出。"
)


def _build_diagnose_user(p: dict[str, Any]) -> str:
    return (
        "【企业身份证】\n"
        + json.dumps(p.get("enterprise_identity") or {}, ensure_ascii=False, indent=2)
        + "\n\n【企业已有 AI 员工编制】\n"
        + json.dumps(p.get("existing_agents") or [], ensure_ascii=False, indent=2)
        + "\n\n【本次原始需求（来自会议记录 / 流程梳理表 / 邮件等混乱输入）】\n"
        + str(p.get("raw_demand") or "")
        + "\n\n请按系统规则输出 JSON。"
    )


def _build_execute_user(p: dict[str, Any]) -> str:
    return (
        "【企业身份证】\n"
        + json.dumps(p.get("enterprise_identity") or {}, ensure_ascii=False, indent=2)
        + "\n\n【本次输入素材】\n"
        + str(p.get("input_text") or "")
        + "\n\n【企业记忆规则（之前累积，本次必须遵守）】\n"
        + json.dumps(p.get("memory_rules") or [], ensure_ascii=False, indent=2)
        + "\n\n【本次用户反馈（如有）】\n"
        + (str(p.get("feedback_text_or_NONE")) if p.get("feedback_text_or_NONE") else "NONE")
        + "\n\n请按系统规则输出 JSON。"
    )


def _responses_output_text(data: dict[str, Any]) -> str:
    if data.get("output_text"):
        return str(data["output_text"])
    out = data.get("output")
    if not isinstance(out, list):
        return ""
    parts: list[str] = []
    for item in out:
        if not isinstance(item, dict) or item.get("type") != "message":
            continue
        for c in item.get("content") or []:
            if not isinstance(c, dict):
                continue
            if c.get("type") in ("output_text", "text") and isinstance(c.get("text"), str):
                parts.append(c["text"])
            elif c.get("type") == "refusal" and isinstance(c.get("refusal"), str):
                parts.append(c["refusal"])
    return "".join(parts)


async def post_responses_json(system: str, user: str) -> dict[str, Any]:
    key = settings.openai_api_key
    if not key:
        raise RuntimeError("NO_API_KEY")
    url = settings.openai_base_url.rstrip("/") + "/responses"
    body = {
        "model": settings.openai_model,
        "max_output_tokens": 4096,
        "text": {"format": {"type": "json_object"}},
        "input": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
    }
    async with httpx.AsyncClient(timeout=120.0) as client:
        r = await client.post(
            url,
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
            json=body,
        )
        if r.status_code >= 400:
            raise RuntimeError(f"HTTP_{r.status_code}")
        raw = r.json()
    text = _responses_output_text(raw).strip()
    if not text:
        raise RuntimeError("EMPTY_OUTPUT")
    return json.loads(text)


def valid_diagnose(obj: dict[str, Any]) -> bool:
    return bool(
        obj
        and obj.get("routing_decision")
        and isinstance(obj.get("seven_skeleton"), list)
        and len(obj["seven_skeleton"]) == 7
        and isinstance(obj.get("diagnosis_metrics"), list),
    )


def valid_execute(obj: dict[str, Any]) -> bool:
    return bool(obj and isinstance(obj.get("outputs"), list))


async def run_diagnose(inputs: dict[str, Any]) -> dict[str, Any]:
    user = _build_diagnose_user(inputs)
    return await post_responses_json(SYS_DIAGNOSE, user)


async def run_skeleton_questions(
    seven_skeleton: list[dict[str, Any]],
    *,
    raw_demand: str = "",
    enterprise_identity: dict[str, Any] | None = None,
    routing_decision: dict[str, Any] | None = None,
    diagnosis_metrics: list[Any] | None = None,
) -> list[dict[str, Any]]:
    block = {
        "用户原始需求全文": raw_demand or "（未填写）",
        "企业身份证": enterprise_identity or {},
        "路由结论": routing_decision or {},
        "诊断指标": diagnosis_metrics or [],
        "七层岗位骨架": seven_skeleton,
    }
    user = json.dumps(block, ensure_ascii=False, indent=2) + "\n\n请输出 questions JSON。"
    try:
        obj = await post_responses_json(SYS_SKELETON_QUESTIONS, user)
    except Exception:
        obj = {}
    qs = obj.get("questions") if isinstance(obj, dict) else None
    by_idx: dict[int, dict[str, Any]] = {}
    if isinstance(qs, list):
        for x in qs:
            if isinstance(x, dict) and x.get("layer_idx") is not None:
                by_idx[int(x["layer_idx"])] = x
    out = []
    for sk in seven_skeleton:
        idx = int(sk.get("idx") or sk.get("layer") or 0)
        row = by_idx.get(idx) or {}
        qtext = str(row.get("question") or "")
        out.append(
            {
                "layer_idx": idx,
                "title": sk.get("title") or "",
                "question": qtext or f"请补充说明「{sk.get('title')}」层的关键细节与约束。",
                "answer": "",
            }
        )
    return out


async def run_skeleton_round_question(
    round_index: int,
    *,
    seven_skeleton: list[dict[str, Any]],
    raw_demand: str = "",
    enterprise_identity: dict[str, Any] | None = None,
    routing_decision: dict[str, Any] | None = None,
    diagnosis_metrics: list[Any] | None = None,
    answers_so_far: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    ri = max(0, min(6, int(round_index)))
    layers = sorted(
        list(seven_skeleton),
        key=lambda x: int(x.get("idx") or x.get("layer") or 0),
    )
    layer_at: dict[str, Any] = layers[ri] if ri < len(layers) else {}
    idx = int(layer_at.get("idx") or layer_at.get("layer") or ri + 1)
    title = str(layer_at.get("title") or f"第{idx}层")
    block = {
        "当前轮次_从0开始": ri,
        "当前层索引": idx,
        "当前层骨架": layer_at,
        "七层骨架": seven_skeleton,
        "用户原始需求": raw_demand or "",
        "企业身份证": enterprise_identity or {},
        "路由结论": routing_decision or {},
        "诊断指标": diagnosis_metrics or [],
        "前几轮问答": list(answers_so_far or []),
    }
    user = json.dumps(block, ensure_ascii=False, indent=2) + "\n\n请输出 JSON。"
    obj: dict[str, Any] = {}
    try:
        if settings.openai_api_key:
            obj = await post_responses_json(SYS_SKELETON_ROUND, user)
    except Exception:
        obj = {}
    if not isinstance(obj, dict):
        obj = {}
    out_idx = int(obj.get("layer_idx") or idx)
    out_title = str(obj.get("title") or title)
    q = str(obj.get("question") or "").strip()
    if not q:
        items = layer_at.get("items") or []
        hint = ("；".join(str(x) for x in items[:3])) if isinstance(items, list) else str(layer_at.get("desc") or "")
        q = f"结合你的需求原文，请具体说明「{out_title}」这一层：{hint[:80] or '关键约束、对象与验收方式'}？"
    return {"layer_idx": out_idx, "title": out_title, "question": q}


def _fallback_handoff_bundle(p: dict[str, Any]) -> dict[str, Any]:
    ab = p.get("agent_birth_card") or {}
    ei = p.get("enterprise_identity") or {}
    sk = p.get("seven_skeleton") or []
    qa = p.get("skeleton_qa") or []
    rd = p.get("routing_decision") or {}
    rules: list[str] = []
    if isinstance(ei.get("risk_rules"), list):
        rules.extend(str(x) for x in ei["risk_rules"] if x)
    if isinstance(p.get("memory_rules"), list):
        rules.extend(str(x) for x in p["memory_rules"] if x)
    fb = p.get("feedback") or {}
    if isinstance(fb.get("rules_added"), list):
        rules.extend(str(x) for x in fb["rules_added"] if x)
    brief = []
    for row in sk:
        if isinstance(row, dict):
            brief.append(
                {
                    "title": row.get("title"),
                    "points": (row.get("items") or [])[:6],
                }
            )
    digest = "\n".join(
        f"L{x.get('layer_idx')}：{str(x.get('answer') or '')[:120]}"
        for x in qa
        if isinstance(x, dict)
    )
    return {
        "agent_profile": {
            "name": ab.get("name"),
            "title": ab.get("title") or ab.get("role"),
            "department": ab.get("department"),
            "employee_id": ab.get("employee_id"),
            "tasks_i_can_do": ab.get("tasks_i_can_do") or [],
            "red_lines": ab.get("red_lines") or [],
            "opening": ab.get("opening") or ab.get("persona_line"),
            "kpi": ab.get("kpi"),
        },
        "routing_summary": str(rd.get("reason") or rd.get("target_agent") or ""),
        "seven_skeleton_brief": brief,
        "skeleton_qa_digest": digest[:2000],
        "memory_and_feedback_rules": rules[:40],
        "doc_sections": [
            {"heading": "Agent 概览", "body": str(ab.get("opening") or ab.get("persona_line") or "")},
            {"heading": "岗位职责与任务", "body": "；".join(str(t) for t in (ab.get("tasks_i_can_do") or [])[:12])},
            {"heading": "质量红线", "body": "；".join(str(t) for t in (ab.get("red_lines") or [])[:12])},
            {"heading": "七层骨架摘要", "body": json.dumps(brief, ensure_ascii=False)[:1500]},
        ],
        "export_meta": {"generated_at": "", "version": "1.0"},
    }


async def run_agent_handoff_bundle(p: dict[str, Any]) -> dict[str, Any]:
    block = {
        "enterprise_identity": p.get("enterprise_identity"),
        "raw_demand": p.get("raw_demand"),
        "routing_decision": p.get("routing_decision"),
        "seven_skeleton": p.get("seven_skeleton"),
        "skeleton_qa": p.get("skeleton_qa"),
        "agent_birth_card": p.get("agent_birth_card"),
        "diagnosis_metrics": p.get("diagnosis_metrics"),
        "task_v1": p.get("task_v1"),
        "task_v2": p.get("task_v2"),
        "memory_rules": p.get("memory_rules"),
        "feedback": p.get("feedback"),
    }
    user = json.dumps(block, ensure_ascii=False, indent=2) + "\n\n请输出交接 JSON。"
    try:
        obj = await post_responses_json(SYS_AGENT_HANDOFF, user)
    except Exception:
        obj = {}
    if not isinstance(obj, dict) or not obj.get("agent_profile"):
        return _fallback_handoff_bundle(p)
    return obj


def valid_agent_birth(obj: dict[str, Any]) -> bool:
    if not obj or not isinstance(obj.get("name"), str):
        return False
    if not isinstance(obj.get("tasks_i_can_do"), list) or not isinstance(obj.get("red_lines"), list):
        return False
    return bool(str(obj.get("opening") or "").strip())


async def run_agent_birth_from_skeleton(
    *,
    seven_skeleton: list[dict[str, Any]],
    skeleton_qa: list[dict[str, Any]],
    raw_demand: str,
    enterprise_identity: dict[str, Any] | None,
    routing_decision: dict[str, Any] | None,
    current_agent: dict[str, Any] | None,
) -> dict[str, Any]:
    block = {
        "用户原始需求全文": raw_demand or "（未填写）",
        "企业身份证": enterprise_identity or {},
        "路由结论": routing_decision or {},
        "七层岗位骨架": seven_skeleton,
        "七层引导问答": skeleton_qa,
        "当前诞生卡草稿": current_agent or {},
    }
    user = json.dumps(block, ensure_ascii=False, indent=2) + "\n\n请输出诞生卡 JSON。"
    obj = await post_responses_json(SYS_AGENT_BIRTH_FROM_QA, user)
    if not isinstance(obj, dict):
        raise ValueError("birth_schema")
    ti = obj.get("tasks_i_can_do")
    if isinstance(ti, str):
        obj["tasks_i_can_do"] = [x.strip() for x in ti.replace("；", ";").split(";") if x.strip()]
    rl = obj.get("red_lines")
    if isinstance(rl, str):
        obj["red_lines"] = [x.strip() for x in rl.replace("；", ";").split(";") if x.strip()]
    cur = dict(current_agent or {})
    for k in (
        "avatar_emoji",
        "name",
        "employee_id",
        "title",
        "department",
        "kpi",
        "tasks_i_can_do",
        "red_lines",
        "opening",
    ):
        if k in obj and obj[k] is not None:
            cur[k] = obj[k]
    if isinstance(cur.get("title"), str) and cur.get("role") is None:
        cur["role"] = cur["title"]
    if isinstance(cur.get("opening"), str) and cur.get("persona_line") is None:
        cur["persona_line"] = cur["opening"]
    if isinstance(cur.get("tasks_i_can_do"), list) and cur.get("responsibilities") is None:
        cur["responsibilities"] = list(cur["tasks_i_can_do"])
    return sanitize_agent_birth_card(cur, routing_decision=routing_decision)


async def _persona_chain_wrapper(d: dict[str, Any]) -> dict[str, Any]:
    return await run_agent_birth_from_skeleton(
        seven_skeleton=list(d.get("seven_skeleton") or []),
        skeleton_qa=list(d.get("skeleton_qa") or []),
        raw_demand=str(d.get("raw_demand") or ""),
        enterprise_identity=d.get("enterprise_identity"),
        routing_decision=d.get("routing_decision"),
        current_agent=d.get("current_agent"),
    )


async def run_execute(inputs: dict[str, Any]) -> dict[str, Any]:
    agent = inputs.get("agent") or {}
    sys = SYS_EXECUTE_PREFIX + json.dumps(agent, ensure_ascii=False, indent=2) + SYS_EXECUTE_SUFFIX
    user = _build_execute_user(inputs)
    obj = await post_responses_json(sys, user)
    if not isinstance(obj.get("memory_used"), list):
        obj["memory_used"] = []
    if not isinstance(obj.get("feedback_rules_added"), list):
        obj["feedback_rules_added"] = []
    if obj.get("memory_used_count") is None:
        obj["memory_used_count"] = len(obj["memory_used"])
    return obj


diagnose_chain = RunnableLambda(run_diagnose)
execute_chain = RunnableLambda(run_execute)
persona_from_skeleton_chain = RunnableLambda(_persona_chain_wrapper)
