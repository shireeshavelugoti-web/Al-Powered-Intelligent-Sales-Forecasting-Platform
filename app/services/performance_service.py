from datetime import date

from sqlalchemy import func
from sqlalchemy.orm import Session

from .. import models


def analyze_sales_performance(
    db: Session,
    start_date: date | None = None,
    end_date: date | None = None,
    top_n: int = 10,
) -> dict:
    """Rank salespeople by closed revenue and compute overall sales KPIs."""
    base_filters = [
        models.SalesRecord.salesperson_name.isnot(None),
        models.SalesRecord.salesperson_name != "",
    ]
    if start_date:
        base_filters.append(models.SalesRecord.sale_date >= start_date)
    if end_date:
        base_filters.append(models.SalesRecord.sale_date <= end_date)

    results = (
        db.query(
            models.SalesRecord.salesperson_name.label("salesperson_name"),
            func.sum(models.SalesRecord.amount).label("total_revenue"),
            func.count(models.SalesRecord.id).label("total_sales"),
            func.avg(models.SalesRecord.amount).label("average_sale_value"),
        )
        .filter(*base_filters)
        .group_by(models.SalesRecord.salesperson_name)
        .order_by(func.sum(models.SalesRecord.amount).desc())
        .limit(top_n)
        .all()
    )

    rankings = [
        {
            "rank": index,
            "salesperson_name": row.salesperson_name,
            "total_revenue": round(float(row.total_revenue), 2),
            "total_sales": int(row.total_sales),
            "average_sale_value": round(float(row.average_sale_value), 2),
        }
        for index, row in enumerate(results, start=1)
    ]

    summary = (
        db.query(
            func.sum(models.SalesRecord.amount),
            func.count(models.SalesRecord.id),
            func.count(func.distinct(models.SalesRecord.salesperson_name)),
        )
        .filter(*base_filters)
        .one()
    )

    return {
        "total_revenue": round(float(summary[0]), 2) if summary[0] else 0.0,
        "total_sales": int(summary[1] or 0),
        "total_salespeople": int(summary[2] or 0),
        "top_performer": rankings[0]["salesperson_name"] if rankings else None,
        "rankings": rankings,
    }
