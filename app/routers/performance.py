from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..schemas import SalesPerformanceResponse
from ..services.performance_service import analyze_sales_performance


router = APIRouter(
    prefix="/api/performance",
    tags=["Sales Performance"],
)


@router.get("/sales", response_model=SalesPerformanceResponse)
def get_sales_performance(
    start_date: date | None = None,
    end_date: date | None = None,
    top_n: int = Query(
        default=10,
        ge=1,
        le=100,
        description="Number of top salespeople to return",
    ),
    db: Session = Depends(get_db),
):
    if start_date and end_date and start_date > end_date:
        raise HTTPException(
            status_code=400,
            detail="start_date cannot be later than end_date",
        )

    return analyze_sales_performance(
        db=db,
        start_date=start_date,
        end_date=end_date,
        top_n=top_n,
    )
