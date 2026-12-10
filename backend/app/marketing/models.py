"""marketing_reports (step44)."""

from sqlalchemy import BigInteger, Column, DateTime, Enum, ForeignKey, Integer, JSON, String, func

from app.database import Base


class MarketingReport(Base):
    __tablename__ = "marketing_reports"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    user_id = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    name = Column(String(100), nullable=False)
    kind = Column(Enum("product", "store", "service", "event", name="mkt_kind_enum"),
                  nullable=False, default="product")
    input_json = Column(JSON, nullable=True)
    report_json = Column(JSON, nullable=True)
    status = Column(Enum("draft", "queued", "running", "done", "failed", name="mkt_status_enum"),
                    nullable=False, default="draft")
    error = Column(String(300), nullable=True)
    packets_charged = Column(Integer, nullable=False, default=0)
    packet_tx_id = Column(BigInteger, nullable=True)
    cost_krw = Column(Integer, nullable=True)
    created_at = Column(DateTime, nullable=False, server_default=func.now())
    updated_at = Column(DateTime, nullable=False, server_default=func.now(), onupdate=func.now())
    deleted_at = Column(DateTime, nullable=True)
