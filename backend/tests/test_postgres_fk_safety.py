"""Regression test enforcing real SQLite foreign keys (matching PostgreSQL behavior)."""
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from app.agents.orchestrator import orchestrator
from app.database import Base
from app.models import Assessment, Company, CompanyProfile, User


def test_recalculate_assessment_twice_with_foreign_keys_enabled(tmp_path):
    db_url = f"sqlite:///{tmp_path / 'fk_test.db'}"
    engine = create_engine(db_url, connect_args={"check_same_thread": False})
    Session = sessionmaker(bind=engine)
    Base.metadata.create_all(bind=engine)

    with engine.connect() as conn:
        conn.execute(text("PRAGMA foreign_keys = ON"))
        conn.commit()

    db = Session()
    db.execute(text("PRAGMA foreign_keys = ON"))
    try:
        company = Company(name="FK Test Co")
        db.add(company)
        db.flush()
        user = User(
            email="fk@example.com",
            full_name="FK Owner",
            hashed_password="x",
            role="owner",
            company_id=company.id,
        )
        profile = CompanyProfile(
            company_id=company.id,
            country="United States",
            industry="Software / IT",
            company_size="Startup",
            year_established=2023,
            employee_count=10,
            annual_revenue_range="$1M - $5M",
            business_model="B2B SaaS",
        )
        assessment = Assessment(
            company_id=company.id,
            title="Fundraising Readiness",
            transaction_purpose="Fundraising",
            expected_timeline="3-6 months",
        )
        db.add_all([user, profile, assessment])
        db.commit()
        db.refresh(company)
        db.refresh(profile)
        db.refresh(assessment)

        # First run creates GapFinding rows AND Recommendation rows pointing to gap_findings.id
        orchestrator.generate_questionnaire_and_assess(db, company, profile, assessment)

        # Second run MUST succeed without ForeignKeyViolation on PostgreSQL / FK-enabled SQLite
        score = orchestrator.recalculate_assessment(db, assessment)
        assert score is not None
    finally:
        db.close()
        engine.dispose()
