import os

os.environ.setdefault("DATABASE_URL", "sqlite://")

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app import models
from app.main import app


test_engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestSession = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
Base.metadata.create_all(bind=test_engine)


def override_get_db():
    db = TestSession()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def setup_db():
    app.dependency_overrides[get_db] = override_get_db
    with TestSession() as db:
        db.query(models.SalesRecord).delete()
        db.commit()
    yield


client = TestClient(app)


def _post_sale(sale_date: str, amount: float, salesperson_name: str, description: str = "Deal"):
    res = client.post(
        "/api/revenue/records",
        json={
            "sale_date": sale_date,
            "amount": amount,
            "salesperson_name": salesperson_name,
            "description": description,
        },
    )
    return res


def test_sales_record_crud_and_validation():
    empty_res = client.get("/api/revenue/records")
    assert empty_res.status_code == 200
    assert empty_res.json() == []

    bad_amt = _post_sale("2026-10-15", -50, "Priya")
    assert bad_amt.status_code == 422

    blank_rep = _post_sale("2026-10-15", 12000, "   ")
    assert blank_rep.status_code == 422

    ok = _post_sale("2026-10-15", 24500.50, "  Priya Sharma  ", "Enterprise renewal")
    assert ok.status_code == 200
    body = ok.json()
    assert body["sale_date"] == "2026-10-15"
    assert body["amount"] == pytest.approx(24500.5)
    assert body["salesperson_name"] == "Priya Sharma"

    listed = client.get("/api/revenue/records")
    assert listed.status_code == 200
    assert len(listed.json()) == 1


def test_revenue_forecast_requires_three_months_and_projects_linear_trend():
    no_data = client.get("/api/revenue/forecast?months=3")
    assert no_data.status_code == 400

    assert _post_sale("2026-07-10", 10000, "Arjun").status_code == 200
    assert _post_sale("2026-08-12", 20000, "Arjun").status_code == 200

    too_short = client.get("/api/revenue/forecast?months=3")
    assert too_short.status_code == 400

    # Add 3rd month (gap-free linear sequence: 10k, 20k, 30k -> next 3 should be 40k, 50k, 60k)
    assert _post_sale("2026-09-18", 30000, "Maya").status_code == 200

    forecast = client.get("/api/revenue/forecast?months=3")
    assert forecast.status_code == 200
    data = forecast.json()
    assert data["model"] == "Linear Regression"
    assert data["forecast_months"] == 3
    assert data["historical_data"] == [
        {"month": "2026-07", "revenue": 10000.0},
        {"month": "2026-08", "revenue": 20000.0},
        {"month": "2026-09", "revenue": 30000.0},
    ]
    assert [row["month"] for row in data["forecast_data"]] == [
        "2026-10",
        "2026-11",
        "2026-12",
    ]
    assert data["forecast_data"][0]["revenue"] == pytest.approx(40000.0, abs=0.1)
    assert data["forecast_data"][1]["revenue"] == pytest.approx(50000.0, abs=0.1)
    assert data["forecast_data"][2]["revenue"] == pytest.approx(60000.0, abs=0.1)
    assert data["total_predicted_revenue"] == pytest.approx(150000.0, abs=0.2)


def test_sales_performance_leaderboard_and_date_filtering():
    empty_perf = client.get("/api/performance/sales")
    assert empty_perf.status_code == 200
    assert empty_perf.json() == {
        "total_revenue": 0.0,
        "total_sales": 0,
        "total_salespeople": 0,
        "top_performer": None,
        "rankings": [],
    }

    _post_sale("2026-09-01", 15000, "Arjun Mehta")
    _post_sale("2026-10-05", 25000, "Arjun Mehta")
    _post_sale("2026-10-12", 52000, "Priya Sharma")
    _post_sale("2026-11-02", 18000, "Samir Patel")

    all_perf = client.get("/api/performance/sales?top_n=2")
    assert all_perf.status_code == 200
    body = all_perf.json()
    assert body["total_revenue"] == pytest.approx(110000.0)
    assert body["total_sales"] == 4
    assert body["total_salespeople"] == 3
    assert body["top_performer"] == "Priya Sharma"
    assert len(body["rankings"]) == 2
    assert body["rankings"][0] == {
        "rank": 1,
        "salesperson_name": "Priya Sharma",
        "total_revenue": 52000.0,
        "total_sales": 1,
        "average_sale_value": 52000.0,
    }
    assert body["rankings"][1] == {
        "rank": 2,
        "salesperson_name": "Arjun Mehta",
        "total_revenue": 40000.0,
        "total_sales": 2,
        "average_sale_value": 20000.0,
    }

    oct_perf = client.get(
        "/api/performance/sales?start_date=2026-10-01&end_date=2026-10-31"
    )
    assert oct_perf.status_code == 200
    oct_body = oct_perf.json()
    assert oct_body["total_revenue"] == pytest.approx(77000.0)
    assert oct_body["total_sales"] == 2
    assert oct_body["total_salespeople"] == 2

    invalid_range = client.get(
        "/api/performance/sales?start_date=2026-11-01&end_date=2026-10-01"
    )
    assert invalid_range.status_code == 400
