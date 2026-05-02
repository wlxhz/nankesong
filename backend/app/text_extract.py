from io import BytesIO


def extract_text_from_bytes(filename: str, data: bytes) -> str:
    fn = (filename or "").lower()
    if not data:
        return ""
    if fn.endswith((".txt", ".md", ".csv", ".json", ".log")):
        for enc in ("utf-8", "gbk", "utf-16", "latin-1"):
            try:
                return data.decode(enc)
            except Exception:
                continue
        return data.decode("utf-8", errors="replace")
    if fn.endswith(".docx"):
        from docx import Document

        doc = Document(BytesIO(data))
        return "\n".join(p.text for p in doc.paragraphs if p.text and p.text.strip())
    if fn.endswith(".pdf"):
        from pypdf import PdfReader

        reader = PdfReader(BytesIO(data))
        parts: list[str] = []
        for page in reader.pages:
            t = page.extract_text()
            if t:
                parts.append(t)
        return "\n".join(parts)
    return ""
