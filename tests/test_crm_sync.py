from datetime import datetime, timedelta, timezone
import os

os.environ.setdefault("DATABASE_URL", "sqlite://")

from fastapi.testclient import TestClient
import pytest
import requests
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app import models
from app.main import app
import app.routers.crm as crm_router
from app.services import crm_service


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
def setup_db_and_env(monkeypatch):
    app.dependency_overrides[get_db] = override_get_db
    monkeypatch.setenv("HUBSPOT_SERVICE_KEY", "test-hubspot-token")
    with TestSession() as db:
        db.query(models.CRMSyncLog).delete()
        db.query(models.CRMConnection).delete()
        db.query(models.Lead).delete()
        db.commit()
    yield


client = TestClient(app)


def _connect_hubspot():
    res = client.post("/api/crm/connect?provider=hubspot")
    assert res.status_code == 200


def _create_lead(**values) -> int:
    with TestSession() as db:
        lead = models.Lead(
            company_name=values.pop("company_name", "Acme Corp"),
            industry=values.pop("industry", "Software"),
            status=values.pop("status", "New"),
            **values,
        )
        db.add(lead)
        db.commit()
        db.refresh(lead)
        return lead.id


def test_pull_sync_creates_updates_and_preserves_missing_fields(monkeypatch):
    _connect_hubspot()
    _create_lead(
        company_name="Preserved Co",
        industry="FinTech",
        contact_person="Jane Doe",
        email="Jane@Example.com",
        phone="+1-555-9999",
        status="Proposal",
    )

    hubspot_contacts = [
        {
            "id": "101",
            "properties": {
                "firstname": "Jane",
                "lastname": "Doe",
                "email": "jane@example.com",
                "company": "Updated Corp",
                "industry": None,
                "phone": None,
                "website": "https://updated.example.com",
                "city": "Austin",
                "country": "USA",
            },
        },
        {
            "id": "102",
            "properties": {
                "firstname": "Bob",
                "lastname": "Smith",
                "email": "bob@example.com",
                "company": "Beta Inc",
                "industry": "Finance",
                "hs_lead_status": "CONNECTED",
            },
        },
    ]

    monkeypatch.setattr(
        crm_router,
        "fetch_hubspot_contacts",
        lambda token: hubspot_contacts,
    )

    res = client.post("/api/crm/sync?provider=hubspot&direction=pull")
    assert res.status_code == 200
    body = res.json()
    assert body["direction"] == "pull"
    assert body["total_contacts"] == 2
    assert body["created"] == 1
    assert body["updated"] == 1
    assert body["skipped"] == 0

    with TestSession() as db:
        leads = db.query(models.Lead).all()
        assert len(leads) == 2

        by_email = {lead.email.lower(): lead for lead in leads}
        bob = by_email["bob@example.com"]
        jane = by_email["jane@example.com"]
        assert bob.email == "bob@example.com"
        assert bob.company_name == "Beta Inc"
        assert bob.status == "Qualified"

        assert jane.company_name == "Updated Corp"
        # Existing local fields preserved when HubSpot returned None
        assert jane.industry == "FinTech"
        assert jane.phone == "+1-555-9999"
        assert jane.status == "Proposal"
        assert jane.location == "Austin, USA"
        assert jane.website == "https://updated.example.com"


def test_push_sync_creates_updates_and_skips_leads_without_email(monkeypatch):
    _connect_hubspot()
    _create_lead(
        company_name="Existing Co",
        industry="Retail",
        contact_person="Alice Wonder",
        email="alice@example.com",
        phone="555-1111",
        status="Qualified",
    )
    _create_lead(
        company_name="New Co",
        industry="Healthcare",
        contact_person="Carlos Ray",
        email="carlos@example.com",
        website="https://newco.example.com",
        location="Boston, USA",
        status="Proposal",
    )
    _create_lead(
        company_name="No Email Co",
        industry="Logistics",
        contact_person="No Email",
        email=None,
    )

    monkeypatch.setattr(
        crm_router,
        "fetch_hubspot_contacts",
        lambda token: [
            {
                "id": "hs-1",
                "properties": {"email": "ALICE@example.com"},
            }
        ],
    )

    created_calls = []
    updated_calls = []

    def fake_create(token, properties):
        created_calls.append(properties)
        return {"id": "hs-new-2", "properties": properties}

    def fake_update(token, contact_id, properties):
        updated_calls.append((contact_id, properties))
        return {"id": contact_id, "properties": properties}

    monkeypatch.setattr(crm_router, "create_hubspot_contact", fake_create)
    monkeypatch.setattr(crm_router, "update_hubspot_contact", fake_update)

    res = client.post("/api/crm/sync?provider=hubspot&direction=push")
    assert res.status_code == 200
    body = res.json()
    assert body["direction"] == "push"
    assert body["total_contacts"] == 3
    assert body["created"] == 1
    assert body["updated"] == 1
    assert body["skipped"] == 1

    assert len(updated_calls) == 1
    assert updated_calls[0][0] == "hs-1"
    assert updated_calls[0][1]["firstname"] == "Alice"
    assert updated_calls[0][1]["lastname"] == "Wonder"
    assert updated_calls[0][1]["company"] == "Existing Co"
    assert updated_calls[0][1]["hs_lead_status"] == "CONNECTED"

    assert len(created_calls) == 1
    assert created_calls[0]["email"] == "carlos@example.com"
    assert created_calls[0]["city"] == "Boston"
    assert created_calls[0]["country"] == "USA"
    assert created_calls[0]["hs_lead_status"] == "OPEN_DEAL"

    logs_res = client.get("/api/crm/logs?provider=hubspot")
    assert logs_res.status_code == 200
    logs = logs_res.json()
    assert len(logs) == 3
    statuses = {entry["sync_status"] for entry in logs}
    assert statuses == {"completed", "skipped"}


def test_selective_push_only_pushes_requested_leads(monkeypatch):
    _connect_hubspot()
    lead1 = _create_lead(
        company_name="Selected Co",
        industry="AI",
        contact_person="Sam Lee",
        email="sam@selected.example.com",
    )
    _create_lead(
        company_name="Unselected Co",
        industry="AI",
        contact_person="Pat Kim",
        email="pat@unselected.example.com",
    )

    monkeypatch.setattr(crm_router, "fetch_hubspot_contacts", lambda token: [])
    created_calls = []
    monkeypatch.setattr(
        crm_router,
        "create_hubspot_contact",
        lambda token, props: created_calls.append(props) or {"id": "hs-sel-1"},
    )

    res = client.post(
        "/api/crm/sync?provider=hubspot&direction=push",
        json={"lead_ids": [lead1]},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["total_contacts"] == 1
    assert body["created"] == 1
    assert [c["email"] for c in created_calls] == ["sam@selected.example.com"]


def test_bidirectional_sync_reconciles_conflicts_by_timestamp(monkeypatch):
    _connect_hubspot()
    now = datetime.now(timezone.utc).replace(tzinfo=None)

    # 1. Local lead is newer than HubSpot -> local wins and pushes to HubSpot
    newer_local_id = _create_lead(
        company_name="Local Newer Co",
        industry="Software",
        contact_person="Ava Brooks",
        email="ava@conflict.example.com",
        status="Proposal",
    )
    # 2. HubSpot contact is newer than local lead -> HubSpot wins and pulls locally
    older_local_id = _create_lead(
        company_name="Old Local Co",
        industry="Retail",
        contact_person="Dan Cole",
        email="dan@conflict.example.com",
        status="New",
    )
    # 3. Local-only lead -> pushed as new contact in HubSpot
    _create_lead(
        company_name="Local Only Co",
        industry="EdTech",
        contact_person="Maya Lin",
        email="maya@local.example.com",
    )

    with TestSession() as db:
        newer_lead = db.get(models.Lead, newer_local_id)
        older_lead = db.get(models.Lead, older_local_id)
        newer_lead.updated_at = now + timedelta(hours=2)
        older_lead.updated_at = now - timedelta(hours=5)
        db.commit()

    hubspot_contacts = [
        {
            "id": "hs-ava",
            "updatedAt": (now - timedelta(hours=1)).isoformat() + "Z",
            "properties": {
                "firstname": "Ava",
                "lastname": "Brooks",
                "email": "ava@conflict.example.com",
                "company": "Stale HubSpot Co",
                "phone": "+1-555-2222",
                "hs_lead_status": "NEW",
            },
        },
        {
            "id": "hs-dan",
            "updatedAt": (now + timedelta(hours=1)).isoformat() + "Z",
            "properties": {
                "firstname": "Dan",
                "lastname": "Cole",
                "email": "dan@conflict.example.com",
                "company": "Fresh HubSpot Co",
                "industry": "E-Commerce",
                "hs_lead_status": "CONNECTED",
            },
        },
        {
            "id": "hs-liam",
            "updatedAt": now.isoformat() + "Z",
            "properties": {
                "firstname": "Liam",
                "lastname": "Ng",
                "email": "liam@hubspot.example.com",
                "company": "HubSpot Only Co",
                "industry": "Cloud",
            },
        },
    ]

    monkeypatch.setattr(
        crm_router,
        "fetch_hubspot_contacts",
        lambda token: hubspot_contacts,
    )

    created_calls = []
    updated_calls = []

    monkeypatch.setattr(
        crm_router,
        "create_hubspot_contact",
        lambda token, props: created_calls.append(props) or {"id": "hs-created-1"},
    )
    monkeypatch.setattr(
        crm_router,
        "update_hubspot_contact",
        lambda token, cid, props: updated_calls.append((cid, props)) or {"id": cid},
    )

    res = client.post("/api/crm/sync?provider=hubspot&direction=bidirectional")
    assert res.status_code == 200
    body = res.json()
    assert body["direction"] == "bidirectional"
    assert body["pulled"] == {
        "total_contacts": 3,
        "created": 1,
        "updated": 1,
        "skipped": 0,
    }
    assert body["pushed"] == {
        "total_contacts": 2,
        "created": 1,
        "updated": 1,
        "skipped": 0,
    }

    # Maya was created in HubSpot; Ava was pushed to HubSpot with backfilled phone
    assert [c["email"] for c in created_calls] == ["maya@local.example.com"]
    assert updated_calls[0][0] == "hs-ava"
    assert updated_calls[0][1]["company"] == "Local Newer Co"
    assert updated_calls[0][1]["hs_lead_status"] == "OPEN_DEAL"
    assert updated_calls[0][1]["phone"] == "+1-555-2222"

    with TestSession() as db:
        ava = db.get(models.Lead, newer_local_id)
        dan = db.get(models.Lead, older_local_id)
        liam = (
            db.query(models.Lead)
            .filter(models.Lead.email == "liam@hubspot.example.com")
            .first()
        )
        assert ava.company_name == "Local Newer Co"
        assert ava.phone == "+1-555-2222"
        assert dan.company_name == "Fresh HubSpot Co"
        assert dan.status == "Qualified"
        assert liam is not None
        assert liam.company_name == "HubSpot Only Co"


def test_disconnect_prevents_sync_and_upstream_error_returns_502(monkeypatch):
    _connect_hubspot()

    def raise_hubspot_error(token):
        raise requests.HTTPError("401 Unauthorized")

    monkeypatch.setattr(crm_router, "fetch_hubspot_contacts", raise_hubspot_error)
    err_res = client.post("/api/crm/sync?provider=hubspot&direction=pull")
    assert err_res.status_code == 502

    disc_res = client.post("/api/crm/disconnect?provider=hubspot")
    assert disc_res.status_code == 200
    assert disc_res.json()["connection"] is False

    blocked_res = client.post("/api/crm/sync?provider=hubspot&direction=push")
    assert blocked_res.status_code == 400


def test_sync_rejects_invalid_direction():
    _connect_hubspot()
    res = client.post("/api/crm/sync?provider=hubspot&direction=invalid")
    assert res.status_code == 422


def test_crm_service_http_helpers_handle_pagination_create_and_update(monkeypatch):
    class FakeResponse:
        def __init__(self, payload):
            self._payload = payload

        def raise_for_status(self):
            return None

        def json(self):
            return self._payload

    get_calls = []

    def fake_get(url, headers=None, params=None, timeout=None):
        get_calls.append((url, headers, dict(params or {}), timeout))
        if len(get_calls) == 1:
            return FakeResponse(
                {
                    "results": [{"id": "1", "properties": {"email": "one@example.com"}}],
                    "paging": {"next": {"after": "cursor-2"}},
                }
            )
        return FakeResponse(
            {
                "results": [{"id": "2", "properties": {"email": "two@example.com"}}],
            }
        )

    post_calls = []

    def fake_post(url, headers=None, json=None, timeout=None):
        post_calls.append((url, headers, json, timeout))
        return FakeResponse({"id": "new-1", "properties": json["properties"]})

    patch_calls = []

    def fake_patch(url, headers=None, json=None, timeout=None):
        patch_calls.append((url, headers, json, timeout))
        return FakeResponse({"id": "1", "properties": json["properties"]})

    monkeypatch.setattr(crm_service.requests, "get", fake_get)
    monkeypatch.setattr(crm_service.requests, "post", fake_post)
    monkeypatch.setattr(crm_service.requests, "patch", fake_patch)

    contacts = crm_service.fetch_hubspot_contacts("secret-tok")
    assert [c["id"] for c in contacts] == ["1", "2"]
    assert get_calls[0][1]["Authorization"] == "Bearer secret-tok"
    assert "phone,company" in get_calls[0][2]["properties"]
    assert get_calls[1][2]["after"] == "cursor-2"

    created = crm_service.create_hubspot_contact("secret-tok", {"email": "a@b.com"})
    assert created["id"] == "new-1"
    assert post_calls[0][0] == crm_service.HUBSPOT_CONTACTS_URL
    assert post_calls[0][2] == {"properties": {"email": "a@b.com"}}

    updated = crm_service.update_hubspot_contact("secret-tok", "1", {"company": "New"})
    assert updated["id"] == "1"
    assert patch_calls[0][0] == f"{crm_service.HUBSPOT_CONTACTS_URL}/1"
    assert patch_calls[0][2] == {"properties": {"company": "New"}}
