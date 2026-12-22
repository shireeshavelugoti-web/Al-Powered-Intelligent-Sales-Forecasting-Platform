from collections import defaultdict
from datetime import date
from typing import TypedDict

import pandas as pd
from sklearn.linear_model import LinearRegression
from sqlalchemy.orm import Session

from .. import models


class MonthlyRevenuePoint(TypedDict):
    month: str
    revenue: float


def _get_month_start(year: int, month: int) -> date:
    return date(year, month, 1)


def _get_next_month(current: date) -> date:
    if current.month == 12:
        return date(current.year + 1, 1, 1)
    return date(current.year, current.month + 1, 1)


def forecast_revenue(db: Session, months: int = 3) -> dict:
    """Aggregate monthly revenue from SalesRecord and forecast future months via Linear Regression."""
    records = (
        db.query(models.SalesRecord)
        .order_by(models.SalesRecord.sale_date)
        .all()
    )

    if not records:
        raise ValueError("No sales records found for forecasting.")

    monthly_total: dict[date, float] = defaultdict(float)
    for record in records:
        month = _get_month_start(record.sale_date.year, record.sale_date.month)
        monthly_total[month] += float(record.amount)

    first_month = min(monthly_total.keys())
    last_month = max(monthly_total.keys())

    historical_data: list[MonthlyRevenuePoint] = []
    current = first_month
    while current <= last_month:
        revenue = monthly_total.get(current, 0.0)
        historical_data.append(
            {"month": current.strftime("%Y-%m"), "revenue": round(revenue, 2)}
        )
        current = _get_next_month(current)

    if len(historical_data) < 3:
        raise ValueError(
            "At least three months of data are required for forecasting."
        )

    features = pd.DataFrame({"month_index": range(len(historical_data))})
    targets = pd.Series([item["revenue"] for item in historical_data], dtype=float)

    regressor = LinearRegression()
    regressor.fit(features, targets)

    future_features = pd.DataFrame(
        {"month_index": range(len(historical_data), len(historical_data) + months)}
    )
    predictions = regressor.predict(future_features)

    forecast_data: list[MonthlyRevenuePoint] = []
    future_month = last_month
    for raw_prediction in predictions:
        prediction = max(0.0, float(raw_prediction))
        future_month = _get_next_month(future_month)
        forecast_data.append(
            {"month": future_month.strftime("%Y-%m"), "revenue": round(prediction, 2)}
        )

    total_predicted = sum(item["revenue"] for item in forecast_data)

    return {
        "historical_data": historical_data,
        "forecast_data": forecast_data,
        "total_predicted_revenue": round(total_predicted, 2),
        "forecast_months": months,
        "model": "Linear Regression",
    }
