import io
import json
import zipfile
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.responses import Response
from sqlalchemy.orm import Session

from . import crud
from .config import settings
from .crud import patch_space, read_space_payload
from .database import get_db
from .deps import CurrentContext
from .llm_service import (
    diagnose_chain,
    execute_chain,
    persona_from_skeleton_chain,
    run_agent_handoff_bundle,
    run_skeleton_round_question,
    valid_agent_birth,
    valid_diagnose,
    valid_execute,
)
from .models import Space
from .payload import answers_to_identity, finalize_payload
from .text_extract import extract_text_from_bytes

router = APIRouter(prefix="/api")


def ok(data: Any = None, message: str = "success"):
    return {"code": 0, "message": message, "data": data}


def fail(code: int, message: str):
    return {"code": code, "message": message, "data": None}


@router.post("/auth/login")
def auth_login(body: dict, db: Annotated[Session, Depends(get_db)]):
    phone = str(body.get("phone") or "").strip()
    code = str(body.get("code") or "").strip()
    name = str(body.get("name") or body.get("user") or "用户").strip()
    if not phone:
        return fail(400, "phone_required")
    if code != "123456":
        return fail(400, "invalid_code")
    user = crud.ensure_user(db, phone, name)
    space = crud.ensure_default_space(db, user)
    from .auth_util import create_token

    token = create_token(user.id, space.id)
    return ok(
        {
            "token": token,
            "user": user.display_name,
            "phone": user.phone,
            "space_id": space.id,
        }
    )


@router.get("/workspace")
def get_workspace(ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    return ok(read_space_payload(space))


@router.post("/workspace/sync")
def workspace_sync(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    patch = body.get("patch") or body
    return ok(patch_space(db, space, patch if isinstance(patch, dict) else {}))


@router.post("/enterprise-spaces")
def create_enterprise_space(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    user, _ = ctx
    from .payload import base_payload, dump_payload, new_space_id

    sid = new_space_id()
    sp = Space(id=sid, user_id=user.id, payload_json=dump_payload(finalize_payload(base_payload(sid[:8]))))
    db.add(sp)
    db.commit()
    db.refresh(sp)
    return ok({"space_id": sid, "enterprise": read_space_payload(sp).get("enterprise_identity")})


@router.post("/enterprise-identities/generate")
def enterprise_id_generate(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    answers = body.get("onboardingAnswers") or body.get("onboarding_answers") or body
    if not isinstance(answers, dict):
        answers = {}
    ei = answers_to_identity(answers)
    p = patch_space(
        db,
        space,
        {"onboarding_answers": answers, "enterprise_identity": ei},
    )
    return ok(p.get("enterprise_identity"))


@router.post("/enterprise-identities/confirm")
def enterprise_id_confirm(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    p = patch_space(db, space, {"identity_confirmed": True})
    return ok({"confirmed": True, "identity": p.get("enterprise_identity")})


@router.post("/libraries/enterprise/upload")
def lib_ent_upload(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    p = read_space_payload(space)
    libs = list(p.get("libraries") or [])
    if libs:
        fn = (body or {}).get("filename") or (body or {}).get("name") or "上传文件"
        items = list(libs[0].get("items") or [])
        items.append(str(fn))
        libs[0] = {**libs[0], "items": items, "status": "已上传"}
    return ok(patch_space(db, space, {"libraries": libs}))


@router.post("/libraries/department/upload")
def lib_dept_upload(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    p = read_space_payload(space)
    libs = list(p.get("libraries") or [])
    if len(libs) > 1:
        fn = (body or {}).get("filename") or "上传文件"
        items = list(libs[1].get("items") or [])
        items.append(str(fn))
        libs[1] = {**libs[1], "items": items, "status": "已上传"}
    return ok(patch_space(db, space, {"libraries": libs}))


@router.post("/demands/upload")
def demands_upload(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    text = str((body or {}).get("text") or (body or {}).get("raw_demand") or "").strip()
    p = read_space_payload(space)
    rd = dict(p.get("raw_demand") or {})
    if text:
        rd["excerpt"] = text
        rd.setdefault("title", "需求材料")
    return ok(patch_space(db, space, {"raw_demand": rd}))


@router.post("/demands/extract-document")
async def demands_extract_document(
    ctx: CurrentContext,
    file: Annotated[UploadFile, File()],
):
    _u, _s = ctx
    raw = await file.read()
    if len(raw) > 6 * 1024 * 1024:
        return fail(400, "file_too_large")
    name = file.filename or "upload"
    low = name.lower()
    if low.endswith(".doc") and not low.endswith(".docx"):
        return fail(400, "use_docx")
    try:
        text = extract_text_from_bytes(name, raw)
    except Exception:
        return fail(400, "extract_failed")
    t = (text or "").strip()
    if not t:
        return fail(400, "empty_or_unsupported")
    return ok({"text": t[:120000], "filename": name})


@router.post("/demands/routing")
def demands_routing(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    p = read_space_payload(space)
    return ok(
        {
            "routing_decision": p.get("routing_decision"),
            "diagnosis_metrics": p.get("diagnosis_metrics"),
            "seven_skeleton": p.get("seven_skeleton"),
        }
    )


@router.post("/agent-skeletons/generate")
def sk_generate(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    p = read_space_payload(space)
    return ok(p.get("seven_skeleton"))


@router.post("/agent-skeletons/layer-answers")
async def sk_layer_answers(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    answers = (body or {}).get("answers") or []
    p = read_space_payload(space)
    qa = list(p.get("skeleton_qa") or [])
    by_idx: dict[int, dict[str, Any]] = {}
    for item in qa:
        if isinstance(item, dict):
            by_idx[int(item.get("layer_idx") or 0)] = item
    for row in answers:
        if not isinstance(row, dict):
            continue
        idx = int(row.get("layer_idx") or 0)
        if idx <= 0:
            continue
        ex = by_idx.get(idx)
        if ex:
            ex["answer"] = str(row.get("answer") or "")
            if row.get("question") is not None:
                ex["question"] = str(row.get("question") or "")
            if row.get("title") is not None:
                ex["title"] = str(row.get("title") or "")
        else:
            nw: dict[str, Any] = {
                "layer_idx": idx,
                "title": str(row.get("title") or ""),
                "question": str(row.get("question") or ""),
                "answer": str(row.get("answer") or ""),
            }
            qa.append(nw)
            by_idx[idx] = nw
    qa.sort(key=lambda x: int(x.get("layer_idx") or 0))
    patch: dict[str, Any] = {"skeleton_qa": qa}
    has_ans = any(str(x.get("answer") or "").strip() for x in qa)
    if settings.openai_api_key and has_ans:
        rd = p.get("raw_demand") or {}
        raw_full = str(rd.get("excerpt") or rd.get("title") or "")
        try:
            ab = await persona_from_skeleton_chain.ainvoke(
                {
                    "seven_skeleton": p.get("seven_skeleton") or [],
                    "skeleton_qa": qa,
                    "raw_demand": raw_full,
                    "enterprise_identity": p.get("enterprise_identity"),
                    "routing_decision": p.get("routing_decision"),
                    "current_agent": p.get("agent_birth_card"),
                }
            )
            if valid_agent_birth(ab):
                patch["agent_birth_card"] = ab
        except Exception:
            pass
    return ok(patch_space(db, space, patch))


@router.post("/agent-skeletons/confirm")
async def sk_confirm(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    p = read_space_payload(space)
    qa = list(p.get("skeleton_qa") or [])
    patch: dict[str, Any] = {}
    if settings.openai_api_key:
        rd = p.get("raw_demand") or {}
        raw_full = str(rd.get("excerpt") or rd.get("title") or "")
        try:
            ab = await persona_from_skeleton_chain.ainvoke(
                {
                    "seven_skeleton": p.get("seven_skeleton") or [],
                    "skeleton_qa": qa,
                    "raw_demand": raw_full,
                    "enterprise_identity": p.get("enterprise_identity"),
                    "routing_decision": p.get("routing_decision"),
                    "current_agent": p.get("agent_birth_card"),
                }
            )
            if valid_agent_birth(ab):
                patch["agent_birth_card"] = ab
        except Exception:
            pass
    if patch:
        patch_space(db, space, patch)
    p2 = read_space_payload(space)
    return ok(
        {
            "confirmed": True,
            "seven_skeleton": p2.get("seven_skeleton"),
            "skeleton_qa": p2.get("skeleton_qa"),
            "agent_birth_card": p2.get("agent_birth_card"),
        }
    )


@router.post("/agent-employees/generate")
def agent_emp_gen(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    p = read_space_payload(space)
    return ok(p.get("agent_birth_card"))


@router.get("/agent-employees")
def agent_emp_list(ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    p = read_space_payload(space)
    return ok({"agents": p.get("roster") or [], "current": p.get("agent_birth_card")})


@router.post("/agent-runs")
async def agent_runs(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    p = read_space_payload(space)
    agent = (body or {}).get("agent") or p.get("agent_birth_card") or {}
    inp = str((body or {}).get("input") or (body or {}).get("input_text") or p.get("raw_demand", {}).get("excerpt") or "")
    mem = (body or {}).get("memory_rules") or []
    if not isinstance(mem, list):
        mem = []
    payload_in = {
        "enterprise_identity": p.get("enterprise_identity"),
        "input_text": inp,
        "memory_rules": mem,
        "feedback_text_or_NONE": "NONE",
    }
    try:
        if settings.openai_api_key:
            out = await execute_chain.ainvoke({"agent": agent, **payload_in})
            if not valid_execute(out):
                raise ValueError("x")
        else:
            raise ValueError("no key")
    except Exception:
        out = {
            "outputs": (p.get("task_v1") or {}).get("outputs") or [],
            "memory_used_count": (p.get("task_v1") or {}).get("memory_used_count") or 0,
            "memory_used": (p.get("task_v1") or {}).get("memory_used") or [],
            "feedback_rules_added": [],
        }
    tv1 = {
        "input_summary": inp[:200],
        "memory_used_count": out.get("memory_used_count"),
        "memory_used": out.get("memory_used"),
        "outputs": out.get("outputs"),
    }
    patch_space(db, space, {"task_v1": tv1})
    return ok(out)


@router.get("/agent-runs/{run_id}")
def agent_run_detail(run_id: str, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    p = read_space_payload(space)
    return ok({"run_id": run_id, "task_v1": p.get("task_v1")})


@router.post("/feedback")
def feedback(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    fb = str((body or {}).get("feedback") or "").strip()
    return ok(patch_space(db, space, {"feedback": {"raw": fb, "rules_added": []}}))


@router.post("/versions/generate-v2")
async def gen_v2(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    p = read_space_payload(space)
    agent = (body or {}).get("agent") or p.get("agent_birth_card") or {}
    inp = str((body or {}).get("input") or build_default_input(p))
    mem = (body or {}).get("memory_rules") or []
    fb = str((body or {}).get("feedback") or (p.get("feedback") or {}).get("raw") or "")
    payload_in = {
        "enterprise_identity": p.get("enterprise_identity"),
        "input_text": inp,
        "memory_rules": mem if isinstance(mem, list) else [],
        "feedback_text_or_NONE": fb if fb else "NONE",
    }
    try:
        if settings.openai_api_key:
            out = await execute_chain.ainvoke({"agent": agent, **payload_in})
            if not valid_execute(out):
                raise ValueError("x")
        else:
            raise ValueError("no key")
    except Exception:
        out = {
            "outputs": (p.get("task_v2") or {}).get("outputs") or (p.get("task_v1") or {}).get("outputs") or [],
            "memory_used_count": (p.get("task_v2") or {}).get("memory_used_count") or 0,
            "memory_used": (p.get("task_v2") or {}).get("memory_used") or [],
            "feedback_rules_added": (p.get("feedback") or {}).get("rules_added") or [],
        }
    rules = out.get("feedback_rules_added") or []
    tv2 = {
        "memory_used_count": out.get("memory_used_count"),
        "memory_used": out.get("memory_used"),
        "outputs": out.get("outputs"),
    }
    patch_space(
        db,
        space,
        {
            "task_v2": tv2,
            "feedback": {"raw": fb, "rules_added": list(rules) if isinstance(rules, list) else []},
        },
    )
    return ok(out)


def build_default_input(p: dict) -> str:
    return str((p.get("raw_demand") or {}).get("excerpt") or "")


@router.post("/versions/save")
def ver_save(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    p = read_space_payload(space)
    return ok(p.get("memory_writeback"))


@router.post("/memory/write-back")
def mem_wb(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    p = read_space_payload(space)
    return ok(p.get("memory_writeback"))


@router.post("/exports")
def exports(body: dict, ctx: CurrentContext):
    t = (body or {}).get("type") or "pdf"
    return ok({"exported": True, "type": t, "label": t, "url": f"/exports/{t}-demo"})


@router.post("/exports/agent-handoff")
async def export_agent_handoff(ctx: CurrentContext):
    from datetime import datetime

    from docx import Document

    _, space = ctx
    p = read_space_payload(space)
    bundle = await run_agent_handoff_bundle(p)
    if isinstance(bundle.get("export_meta"), dict):
        bundle["export_meta"]["generated_at"] = datetime.utcnow().isoformat() + "Z"
    zbuf = io.BytesIO()
    doc = Document()
    doc.add_heading("Agent 交接记录", level=0)
    for sec in bundle.get("doc_sections") or []:
        if not isinstance(sec, dict):
            continue
        h = str(sec.get("heading") or "").strip()
        b = str(sec.get("body") or "")
        if h:
            doc.add_heading(h, level=1)
        doc.add_paragraph(b or "（无）")
    dbuf = io.BytesIO()
    doc.save(dbuf)
    with zipfile.ZipFile(zbuf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(
            "agent_reusable_bundle.json",
            json.dumps(bundle, ensure_ascii=False, indent=2).encode("utf-8"),
        )
        zf.writestr("agent_record.docx", dbuf.getvalue())
    raw = zbuf.getvalue()
    return Response(
        content=raw,
        media_type="application/zip",
        headers={
            "Content-Disposition": 'attachment; filename="agent_handoff.zip"',
        },
    )


@router.post("/llm/diagnose")
async def llm_diagnose(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    p = read_space_payload(space)
    raw = str((body or {}).get("raw_demand") or (body or {}).get("raw") or (p.get("raw_demand") or {}).get("excerpt") or "")
    inp = {
        "enterprise_identity": p.get("enterprise_identity"),
        "existing_agents": p.get("roster") or [],
        "raw_demand": raw,
    }
    out: dict
    try:
        if settings.openai_api_key:
            out = await diagnose_chain.ainvoke(inp)
            if not valid_diagnose(out):
                raise ValueError("schema")
        else:
            raise ValueError("no key")
    except Exception:
        out = {
            "routing_decision": p.get("routing_decision"),
            "diagnosis_metrics": p.get("diagnosis_metrics") or [],
            "seven_skeleton": p.get("seven_skeleton") or [],
        }
    sk = out.get("seven_skeleton") or []
    rd_title = (p.get("raw_demand") or {}).get("title") or "需求材料"
    patch_space(
        db,
        space,
        {
            "routing_decision": out.get("routing_decision"),
            "diagnosis_metrics": out.get("diagnosis_metrics"),
            "seven_skeleton": sk,
            "skeleton_qa": [],
            "raw_demand": {"title": rd_title, "excerpt": raw},
        },
    )
    return ok({**out, "skeleton_qa": []})


@router.post("/llm/skeleton-chat-turn")
async def llm_skeleton_chat_turn(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    p = read_space_payload(space)
    ri = int((body or {}).get("round_index", 0))
    answers = (body or {}).get("answers_so_far") or []
    if not isinstance(answers, list):
        answers = []
    rd = p.get("raw_demand") or {}
    raw = str((body or {}).get("raw_demand") or rd.get("excerpt") or "")
    sk = p.get("seven_skeleton") or []
    out = await run_skeleton_round_question(
        ri,
        seven_skeleton=sk,
        raw_demand=raw,
        enterprise_identity=p.get("enterprise_identity"),
        routing_decision=p.get("routing_decision"),
        diagnosis_metrics=p.get("diagnosis_metrics"),
        answers_so_far=answers,
    )
    return ok(out)


@router.post("/llm/execute")
async def llm_execute(body: dict, ctx: CurrentContext, db: Annotated[Session, Depends(get_db)]):
    _, space = ctx
    p = read_space_payload(space)
    agent = (body or {}).get("agent") or p.get("agent_birth_card") or {}
    inp = str((body or {}).get("input") or "")
    mem = (body or {}).get("memory_rules") or []
    fb = (body or {}).get("feedback")
    has_fb = bool(str(fb or "").strip())
    payload_in = {
        "enterprise_identity": (body or {}).get("enterprise_identity") or p.get("enterprise_identity"),
        "input_text": inp,
        "memory_rules": mem if isinstance(mem, list) else [],
        "feedback_text_or_NONE": str(fb) if has_fb else "NONE",
    }
    try:
        if settings.openai_api_key:
            out = await execute_chain.ainvoke({"agent": agent, **payload_in})
            if not valid_execute(out):
                raise ValueError("schema")
        else:
            raise ValueError("no key")
    except Exception:
        out = {
            "outputs": ((p.get("task_v2") if has_fb else p.get("task_v1")) or {}).get("outputs") or [],
            "memory_used_count": 0,
            "memory_used": [],
            "feedback_rules_added": [],
        }
    return ok(out)
