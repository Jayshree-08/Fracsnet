"""Initial ClariDue schema baseline

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-20
"""
from typing import Sequence, Union

from alembic import op

from app.database import Base
import app.models  # noqa: F401 - register all ORM tables

revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create all baseline ClariDue tables (idempotent for fresh PostgreSQL/SQLite DBs)."""
    Base.metadata.create_all(bind=op.get_bind())


def downgrade() -> None:
    """Drop all baseline ClariDue tables."""
    Base.metadata.drop_all(bind=op.get_bind())
