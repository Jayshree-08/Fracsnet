from datetime import date

from app.agents.document_agent import DocumentIntelligenceAgent


def test_currency_extraction_preserves_leading_digits_and_signs():
    agent = DocumentIntelligenceAgent()
    sample = (
        "Summary: Annual Revenue $2,100,100, Deferred Revenue $18,333, "
        "Credit Facility $450,000, Unit Price $1,250.75, "
        "Net Loss -$450,000, Operating Adjustment ($120,500), "
        "Spaced PDF $2,\u00a0100,100, UK Turnover £1,850,000, EU Fee €95,000.50."
    )
    amounts = agent.extract_currency_amounts(sample)
    assert "$2,100,100" in amounts
    assert "$18,333" in amounts
    assert "$450,000" in amounts
    assert "$1,250.75" in amounts
    assert "-$450,000" in amounts
    assert "-$120,500" in amounts
    assert "£1,850,000" in amounts
    assert "€95,000.50" in amounts
    # Ensure no truncated leading-digit tokens exist
    assert not any(tok.startswith(",") for tok in amounts)

    metrics = agent.extract_financial_metrics(sample)
    assert metrics["annual_revenue"] == 2100100.0
    assert metrics["deferred_revenue"] == 18333.0
    assert metrics["debt"] == 450000.0

    neg_metrics = agent.extract_financial_metrics("EBITDA: -$450,000 in FY2025")
    assert neg_metrics["ebitda"] == -450000.0


def test_certificate_old_issue_date_without_expiry_is_not_expired():
    agent = DocumentIntelligenceAgent()
    text = (
        "Certificate of Incorporation\n"
        "Issued on: March 15, 2023\n"
        "This certifies that Example Corp is duly incorporated and in good standing."
    )
    res = agent.classify_document_validity("cert_of_inc.pdf", text, today=date(2026, 12, 21))
    assert res["validity_status"] == "Unknown / Requires Review"
    assert res["is_expired"] is False
    assert res["issue_date"] == "2023-03-15"
    assert res["expiry_date"] is None

    _, is_expired, _ = agent.detect_doc_type_and_expiry("cert_of_inc.pdf", text)
    assert is_expired is False


def test_certificate_with_past_expiry_date_is_expired():
    agent = DocumentIntelligenceAgent()
    text = (
        "SOC 2 Compliance Certificate\n"
        "Issue Date: January 10, 2023\n"
        "Valid Until: January 10, 2024\n"
    )
    res = agent.classify_document_validity("soc2_cert.pdf", text, today=date(2026, 12, 21))
    assert res["validity_status"] == "Expired"
    assert res["is_expired"] is True
    assert res["issue_date"] == "2023-01-10"
    assert res["expiry_date"] == "2024-01-10"


def test_certificate_with_future_expiry_date_is_valid():
    agent = DocumentIntelligenceAgent()
    text = (
        "Cyber Liability Insurance Policy\n"
        "Issue Date: March 15, 2023\n"
        "Effective Date: April 1, 2023\n"
        "Expiry Date: December 31, 2028\n"
    )
    res = agent.classify_document_validity("insurance.pdf", text, today=date(2026, 12, 21))
    assert res["validity_status"] == "Valid"
    assert res["is_expired"] is False
    assert res["issue_date"] == "2023-03-15"
    assert res["effective_date"] == "2023-04-01"
    assert res["expiry_date"] == "2028-12-31"


def test_certificate_not_expired_text_is_not_flagged_expired():
    agent = DocumentIntelligenceAgent()
    text = "Certificate Status: not expired. Issued on March 15, 2023."
    res = agent.classify_document_validity("cert.pdf", text, today=date(2026, 12, 21))
    assert res["validity_status"] == "Unknown / Requires Review"
    assert res["is_expired"] is False
