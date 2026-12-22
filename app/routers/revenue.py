from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from .. import models, schemas
from ..database import get_db
from ..services.revenue_service import forecast_revenue


router = APIRouter(
    prefix="/api/revenue",
    tags=["Revenue Forecasting"],
)


@router.post("/records", response_model=schemas.SalesRecordResponse)
def create_sales_record(
    data: schemas.SalesRecordCreate,
    db: Session = Depends(get_db),
):
    salesperson_name = data.salesperson_name.strip()
    if not salesperson_name:
        raise HTTPException(
            status_code=422,
            detail="salesperson_name must not be blank",
        )

    sales_record = models.SalesRecord(
        sale_date=data.sale_date,
        amount=data.amount,
        salesperson_name=salesperson_name,
        description=data.description.strip() if data.description else None,
    )

    db.add(sales_record)
    db.commit()
    db.refresh(sales_record)

    return sales_record


@router.get("/records", response_model=list[schemas.SalesRecordResponse])
def get_sales_records(
    limit: int = Query(default=200, ge=1, le=500),
    db: Session = Depends(get_db),
):
    return (
        db.query(models.SalesRecord)
        .order_by(models.SalesRecord.sale_date.desc(), models.SalesRecord.id.desc())
        .limit(limit)
        .all()
    )


@router.get("/forecast", response_model=schemas.RevenueForecastingResponse)
def get_revenue_forecast(
    months: int = Query(
        3, ge=1, le=12, description="Number of months to forecast (1-12)"
    ),
    db: Session = Depends(get_db),
):
    try:
        return forecast_revenue(db, months)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
