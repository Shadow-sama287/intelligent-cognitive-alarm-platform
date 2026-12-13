"""repair_missing_tables_and_coach_role

Revision ID: c3a1f9e4b201
Revises: 994f71a02b1c
Create Date: 2026-12-13 13:40:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "c3a1f9e4b201"
down_revision: Union[str, Sequence[str], None] = "994f71a02b1c"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    # Ensure PostgreSQL enum 'role' contains 'COACH'
    if bind.dialect.name == "postgresql":
        op.execute("ALTER TYPE role ADD VALUE IF NOT EXISTS 'COACH'")

    # Ensure solve_telemetry table exists
    if "solve_telemetry" not in existing_tables:
        op.create_table(
            "solve_telemetry",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
            sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("category", sa.String(length=50), nullable=False),
            sa.Column("difficulty", sa.String(length=20), nullable=False),
            sa.Column("solve_time_seconds", sa.Float(), nullable=False),
            sa.Column("attempts", sa.Integer(), nullable=True, server_default="1"),
            sa.Column("snooze_count", sa.Integer(), nullable=True, server_default="0"),
            sa.Column("created_at", sa.DateTime(), nullable=True, server_default=sa.text("NOW()")),
        )
        op.create_index(op.f("ix_solve_telemetry_user_id"), "solve_telemetry", ["user_id"], unique=False)

    # Ensure coach_advice table exists
    if "coach_advice" not in existing_tables:
        op.create_table(
            "coach_advice",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
            sa.Column("coach_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("client_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("message", sa.String(length=1000), nullable=False),
            sa.Column("is_acknowledged", sa.Boolean(), nullable=True, server_default=sa.text("false")),
            sa.Column("created_at", sa.DateTime(), nullable=True, server_default=sa.text("NOW()")),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "coach_advice" in existing_tables:
        op.drop_table("coach_advice")

    if "solve_telemetry" in existing_tables:
        op.drop_index(op.f("ix_solve_telemetry_user_id"), table_name="solve_telemetry")
        op.drop_table("solve_telemetry")
