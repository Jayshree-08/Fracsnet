from pathlib import Path
from unittest.mock import patch

from pypdf import PdfWriter

from app.agents.document_agent import DocumentIntelligenceAgent


def _write_blank_pdf(path: Path, pages: int = 1) -> None:
    writer = PdfWriter()
    for _ in range(pages):
        writer.add_blank_page(width=612, height=792)
    with path.open("wb") as fh:
        writer.write(fh)


def test_scanned_pdf_triggers_ocr_fallback_and_tags_page(tmp_path: Path):
    pdf_path = tmp_path / "scanned.pdf"
    _write_blank_pdf(pdf_path, pages=1)

    agent = DocumentIntelligenceAgent()
    with patch.object(
        agent,
        "_ocr_pdf_page",
        return_value="Audited Balance Sheet FY2025: Annual Revenue $3,250,000.",
    ) as mock_ocr:
        full_text, chunks, page_count = agent.parse_and_chunk(pdf_path, "pdf")

    assert page_count == 1
    mock_ocr.assert_called_once_with(pdf_path, 0)
    assert "[Page 1 (OCR)]" in full_text
    assert "$3,250,000" in full_text
    assert chunks[0][0] == "Page 1 (OCR)"


def test_normal_text_pdf_does_not_invoke_ocr():
    sample_pdf = Path(__file__).resolve().parents[2] / "demo_samples" / "1_Real_Audited_Financial_Package_2023_2025.pdf"
    if not sample_pdf.is_file():
        return
    agent = DocumentIntelligenceAgent()
    with patch.object(agent, "_ocr_pdf_page") as mock_ocr:
        full_text, _chunks, _page_count = agent.parse_and_chunk(sample_pdf, "pdf")

    mock_ocr.assert_not_called()
    assert "CLOUDPULSE" in full_text


def test_ocr_degrades_gracefully_when_packages_unavailable(tmp_path: Path):
    pdf_path = tmp_path / "scanned_no_ocr.pdf"
    _write_blank_pdf(pdf_path, pages=1)

    agent = DocumentIntelligenceAgent()
    with patch.dict("sys.modules", {"pypdfium2": None, "pytesseract": None}):
        out = agent._ocr_pdf_page(pdf_path, 0)
    assert out == ""
