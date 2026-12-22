import os
from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import (
    APIRouter,
    Body,
    Depends,
    HTTPException,
    Query,
)
from pydantic import BaseModel
import requests
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models
from ..services.crm_service import (
    apply_contact_update,
    backfill_missing_lead_fields,
    build_hubspot_email_index,
    convert_contact,
    create_hubspot_contact,
    fetch_hubspot_contacts,
    lead_to_hubspot_properties,
    missing_hubspot_properties,
    parse_hubspot_timestamp,
    update_hubspot_contact,
)

router = APIRouter(
    prefix="/api/crm",
    tags=["CRM Integration"],
)

HUBSPOT_SERVICE_KEY_ENV = "HUBSPOT_SERVICE_KEY"
ENVIRONMENT_MANAGED_TOKEN = "environment-managed"
VALID_SYNC_DIRECTIONS = {"pull", "push", "bidirectional"}


def _utc_now_naive() -> datetime:
    """Return current UTC time as a naive datetime matching SQLAlchemy columns."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


class CRMSyncRequest(BaseModel):
    lead_ids: Optional[list[int]] = None


def get_crm_access_token(provider: str) -> str:
    """Return a CRM token from the server environment, never from the client."""
    if provider != "hubspot":
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported CRM provider '{provider}'",
        )

    access_token = os.getenv(HUBSPOT_SERVICE_KEY_ENV, "").strip()
    if not access_token:
        raise HTTPException(
            status_code=503,
            detail=(
                f"HubSpot is not configured. Set {HUBSPOT_SERVICE_KEY_ENV} "
                "in the server environment."
            ),
        )
    return access_token


def _require_connected(db: Session, provider: str) -> models.CRMConnection:
    connection = (
        db.query(models.CRMConnection)
        .filter(models.CRMConnection.provider == provider)
        .first()
    )

    if not connection or not connection.is_connected:
        raise HTTPException(
            status_code=400,
            detail=f"CRM provider '{provider}' is not connected",
        )
    return connection


def _log_sync(
    db: Session,
    *,
    lead_id: Optional[int],
    provider: str,
    sync_status: str,
    message: str,
    previous_stage: Optional[str] = None,
    current_stage: Optional[str] = None,
) -> None:
    db.add(
        models.CRMSyncLog(
            lead_id=lead_id,
            crm_platform=provider,
            sync_status=sync_status,
            message=message,
            previous_stage=previous_stage,
            current_stage=current_stage,
        )
    )


def _find_lead_by_email(db: Session, email: Optional[str]) -> Optional[models.Lead]:
    normalized = (email or "").strip().lower()
    if not normalized:
        return None
    return (
        db.query(models.Lead)
        .filter(func.lower(models.Lead.email) == normalized)
        .first()
    )


def _pull_hubspot_contacts(
    db: Session,
    provider: str,
    contacts: list[dict],
) -> dict[str, int]:
    """Upsert HubSpot contacts into the local Lead table and log each sync."""
    created = 0
    updated = 0

    for contact in contacts:
        data = convert_contact(contact)
        existing = _find_lead_by_email(db, data["email"])

        if existing:
            previous_stage = existing.status
            apply_contact_update(existing, contact)
            lead = existing
            sync_message = "Updated from HubSpot CRM sync"
            updated += 1
        else:
            lead = models.Lead(**data)
            db.add(lead)
            # Assign an ID before creating the log row.  The deployed
            # crm_sync_logs table requires lead_id to be non-null.
            db.flush()
            previous_stage = None
            sync_message = "Created from HubSpot CRM sync"
            created += 1

        _log_sync(
            db,
            lead_id=lead.id,
            provider=provider,
            sync_status="completed",
            message=sync_message,
            previous_stage=previous_stage,
            current_stage=lead.status,
        )

    return {
        "total_contacts": len(contacts),
        "created": created,
        "updated": updated,
        "skipped": 0,
    }


def _push_single_lead(
    db: Session,
    provider: str,
    access_token: str,
    lead: models.Lead,
    email_index: dict[str, dict],
    *,
    action_label: str = "CRM push",
) -> str:
    """Push one Lead to HubSpot, returning 'created', 'updated', or 'skipped'."""
    email = (lead.email or "").strip().lower()
    if not email:
        _log_sync(
            db,
            lead_id=lead.id,
            provider=provider,
            sync_status="skipped",
            message=f"Skipped {action_label}: lead has no email address",
            previous_stage=lead.status,
            current_stage=lead.status,
        )
        return "skipped"

    properties = lead_to_hubspot_properties(lead)
    existing_contact = email_index.get(email)

    if existing_contact:
        contact_id = str(existing_contact["id"])
        update_hubspot_contact(access_token, contact_id, properties)
        existing_contact["properties"] = {
            **existing_contact.get("properties", {}),
            **properties,
        }
        _log_sync(
            db,
            lead_id=lead.id,
            provider=provider,
            sync_status="completed",
            message=f"Updated in HubSpot from {action_label}",
            previous_stage=lead.status,
            current_stage=lead.status,
        )
        return "updated"

    created_contact = create_hubspot_contact(access_token, properties)
    new_id = str(created_contact.get("id", "")).strip()
    if new_id:
        email_index[email] = {"id": new_id, "properties": properties}
    _log_sync(
        db,
        lead_id=lead.id,
        provider=provider,
        sync_status="completed",
        message=f"Created in HubSpot from {action_label}",
        previous_stage=lead.status,
        current_stage=lead.status,
    )
    return "created"


def _push_leads_to_hubspot(
    db: Session,
    provider: str,
    access_token: str,
    contacts: list[dict],
    lead_ids: Optional[list[int]] = None,
) -> dict[str, int]:
    """Push local Lead records back to HubSpot, creating or updating by email."""
    email_index = build_hubspot_email_index(contacts)
    query = db.query(models.Lead).order_by(models.Lead.id.asc())
    if lead_ids is not None:
        if not lead_ids:
            return {"total_contacts": 0, "created": 0, "updated": 0, "skipped": 0}
        query = query.filter(models.Lead.id.in_(lead_ids))

    leads = query.all()
    if lead_ids is not None and not leads:
        raise HTTPException(
            status_code=404,
            detail="No matching leads found to push to HubSpot",
        )

    counts = {"created": 0, "updated": 0, "skipped": 0}
    for lead in leads:
        outcome = _push_single_lead(db, provider, access_token, lead, email_index)
        counts[outcome] += 1

    return {
        "total_contacts": len(leads),
        **counts,
    }


def _bidirectional_sync(
    db: Session,
    provider: str,
    access_token: str,
    contacts: list[dict],
    lead_ids: Optional[list[int]] = None,
) -> tuple[dict[str, int], dict[str, int]]:
    """Reconcile HubSpot contacts and local Leads in both directions."""
    email_index = build_hubspot_email_index(contacts)
    pulled_created = 0
    pulled_updated = 0
    pushed_created = 0
    pushed_updated = 0
    pushed_skipped = 0
    reconciled_lead_ids: set[int] = set()

    for contact in contacts:
        data = convert_contact(contact)
        existing = _find_lead_by_email(db, data["email"])

        if not existing:
            lead = models.Lead(**data)
            db.add(lead)
            db.flush()
            reconciled_lead_ids.add(lead.id)
            pulled_created += 1
            _log_sync(
                db,
                lead_id=lead.id,
                provider=provider,
                sync_status="completed",
                message="Created from HubSpot two-way sync",
                previous_stage=None,
                current_stage=lead.status,
            )
            continue

        reconciled_lead_ids.add(existing.id)
        hs_updated_at = parse_hubspot_timestamp(contact.get("updatedAt"))
        local_updated_at = existing.updated_at
        local_is_newer = bool(
            hs_updated_at and local_updated_at and local_updated_at > hs_updated_at
        )

        if local_is_newer:
            backfill_missing_lead_fields(existing, contact)
            properties = lead_to_hubspot_properties(existing)
            update_hubspot_contact(access_token, str(contact["id"]), properties)
            pushed_updated += 1
            _log_sync(
                db,
                lead_id=existing.id,
                provider=provider,
                sync_status="completed",
                message="Pushed newer local lead to HubSpot (two-way sync)",
                previous_stage=existing.status,
                current_stage=existing.status,
            )
            continue

        previous_stage = existing.status
        local_changed = apply_contact_update(existing, contact)
        extra_props = missing_hubspot_properties(
            contact,
            lead_to_hubspot_properties(existing),
        )

        if extra_props:
            update_hubspot_contact(access_token, str(contact["id"]), extra_props)
            pushed_updated += 1

        if local_changed:
            pulled_updated += 1

        if local_changed or extra_props:
            _log_sync(
                db,
                lead_id=existing.id,
                provider=provider,
                sync_status="completed",
                message=(
                    "Synced HubSpot and local lead updates (two-way sync)"
                    if local_changed and extra_props
                    else (
                        "Updated local lead from HubSpot (two-way sync)"
                        if local_changed
                        else "Enriched HubSpot contact from local lead (two-way sync)"
                    )
                ),
                previous_stage=previous_stage,
                current_stage=existing.status,
            )

    local_only_query = db.query(models.Lead).order_by(models.Lead.id.asc())
    if reconciled_lead_ids:
        local_only_query = local_only_query.filter(
            models.Lead.id.notin_(reconciled_lead_ids)
        )
    if lead_ids is not None:
        local_only_query = local_only_query.filter(models.Lead.id.in_(lead_ids))

    for lead in local_only_query.all():
        outcome = _push_single_lead(
            db,
            provider,
            access_token,
            lead,
            email_index,
            action_label="two-way sync",
        )
        if outcome == "created":
            pushed_created += 1
        elif outcome == "updated":
            pushed_updated += 1
        else:
            pushed_skipped += 1

    pulled = {
        "total_contacts": len(contacts),
        "created": pulled_created,
        "updated": pulled_updated,
        "skipped": 0,
    }
    pushed = {
        "total_contacts": pushed_created + pushed_updated + pushed_skipped,
        "created": pushed_created,
        "updated": pushed_updated,
        "skipped": pushed_skipped,
    }
    return pulled, pushed


@router.post("/connect")
def connect_crm(
    provider: str,
    db: Session = Depends(get_db),
):
    get_crm_access_token(provider)

    connection = (
        db.query(models.CRMConnection)
        .filter(models.CRMConnection.provider == provider)
        .first()
    )

    if connection:
        connection.encrypted_access_token = ENVIRONMENT_MANAGED_TOKEN
        connection.is_connected = True
        connection.connected_at = _utc_now_naive()
    else:
        connection = models.CRMConnection(
            provider=provider,
            encrypted_access_token=ENVIRONMENT_MANAGED_TOKEN,
        )
        db.add(connection)

    db.commit()

    return {
        "message": "Connected successfully",
        "provider": provider,
        "connection": True,
    }


@router.post("/disconnect")
def disconnect_crm(
    provider: str,
    db: Session = Depends(get_db),
):
    connection = (
        db.query(models.CRMConnection)
        .filter(models.CRMConnection.provider == provider)
        .first()
    )

    if not connection:
        raise HTTPException(
            status_code=404,
            detail=f"No CRM connection found for provider '{provider}'",
        )

    connection.is_connected = False
    db.commit()

    return {
        "message": "Disconnected successfully",
        "provider": provider,
        "connection": False,
    }


@router.get("/status")
def crm_status(
    provider: str,
    db: Session = Depends(get_db),
):
    connection = (
        db.query(models.CRMConnection)
        .filter(models.CRMConnection.provider == provider)
        .first()
    )

    if not connection:
        raise HTTPException(
            status_code=404,
            detail=f"No CRM connection found for provider '{provider}'",
        )

    return {
        "provider": connection.provider,
        "is_connected": connection.is_connected,
        "connected_at": connection.connected_at,
        "last_synced_at": connection.last_synced_at,
    }


@router.get("/logs")
def get_crm_logs(
    provider: str = "hubspot",
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(models.CRMSyncLog, models.Lead)
        .outerjoin(models.Lead, models.CRMSyncLog.lead_id == models.Lead.id)
        .filter(models.CRMSyncLog.crm_platform == provider)
        .order_by(models.CRMSyncLog.timestamp.desc(), models.CRMSyncLog.id.desc())
        .limit(limit)
        .all()
    )

    return [
        {
            "id": log.id,
            "lead_id": log.lead_id,
            "company_name": lead.company_name if lead else None,
            "contact_person": lead.contact_person if lead else None,
            "email": lead.email if lead else None,
            "crm_platform": log.crm_platform,
            "sync_status": log.sync_status,
            "message": log.message,
            "previous_stage": log.previous_stage,
            "current_stage": log.current_stage,
            "timestamp": log.timestamp,
        }
        for log, lead in rows
    ]


@router.post("/sync")
def sync_crm(
    provider: str,
    direction: Literal["pull", "push", "bidirectional"] = "pull",
    payload: Optional[CRMSyncRequest] = Body(default=None),
    db: Session = Depends(get_db),
):
    if direction not in VALID_SYNC_DIRECTIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported sync direction '{direction}'",
        )

    connection = _require_connected(db, provider)
    access_token = get_crm_access_token(provider)
    lead_ids = payload.lead_ids if payload else None

    try:
        contacts = fetch_hubspot_contacts(access_token)

        if direction == "pull":
            result = _pull_hubspot_contacts(db, provider, contacts)
            response_payload = {
                "message": "CRM Sync completed",
                "direction": direction,
                **result,
            }
        elif direction == "push":
            result = _push_leads_to_hubspot(
                db,
                provider,
                access_token,
                contacts,
                lead_ids=lead_ids,
            )
            response_payload = {
                "message": "CRM Push completed",
                "direction": direction,
                **result,
            }
        else:
            pulled, pushed = _bidirectional_sync(
                db,
                provider,
                access_token,
                contacts,
                lead_ids=lead_ids,
            )
            response_payload = {
                "message": "Bidirectional CRM Sync completed",
                "direction": direction,
                "total_contacts": pulled["total_contacts"] + pushed["total_contacts"],
                "created": pulled["created"] + pushed["created"],
                "updated": pulled["updated"] + pushed["updated"],
                "skipped": pushed["skipped"],
                "pulled": pulled,
                "pushed": pushed,
            }
    except requests.RequestException as exc:
        db.rollback()
        raise HTTPException(
            status_code=502,
            detail=f"HubSpot API request failed: {exc}",
        ) from exc

    connection.last_synced_at = _utc_now_naive()
    db.commit()

    return response_payload
