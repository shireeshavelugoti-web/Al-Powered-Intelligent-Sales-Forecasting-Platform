from datetime import datetime, timezone
import requests

HUBSPOT_CONTACTS_URL = (
    "https://api.hubapi.com/crm/v3/objects/contacts"
)

HUBSPOT_CONTACT_PROPERTIES = (
    "firstname,lastname,email,phone,company,industry,website,city,country,hs_lead_status"
)

HUBSPOT_TO_LOCAL_STATUS = {
    "NEW": "New",
    "ATTEMPTED_TO_CONTACT": "Contacted",
    "IN_PROGRESS": "Contacted",
    "CONNECTED": "Qualified",
    "OPEN": "Qualified",
    "OPEN_DEAL": "Proposal",
    "UNQUALIFIED": "Lost",
    "BAD_TIMING": "Lost",
}

LOCAL_TO_HUBSPOT_STATUS = {
    "New": "NEW",
    "Contacted": "ATTEMPTED_TO_CONTACT",
    "Qualified": "CONNECTED",
    "Proposal": "OPEN_DEAL",
    "Lost": "UNQUALIFIED",
}


def _text(value) -> str:
    """Normalize HubSpot's nullable property values to trimmed text."""
    return str(value).strip() if value is not None else ""


def _hubspot_headers(access_token: str) -> dict[str, str]:
    """Build standard authorization and JSON headers for HubSpot API calls."""
    return {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
    }


def parse_hubspot_timestamp(value: str | None) -> datetime | None:
    """Parse an ISO-8601 HubSpot timestamp into a naive UTC datetime."""
    raw = _text(value)
    if not raw:
        return None
    normalized = raw[:-1] + "+00:00" if raw.endswith("Z") else raw
    try:
        parsed = datetime.fromisoformat(normalized)
    except ValueError:
        return None
    if parsed.tzinfo is not None:
        return parsed.astimezone(timezone.utc).replace(tzinfo=None)
    return parsed


def _map_hubspot_status(properties: dict) -> str | None:
    """Map HubSpot hs_lead_status (or fallback status) to a local Lead stage."""
    hs_status = _text(properties.get("hs_lead_status")).upper()
    if hs_status in HUBSPOT_TO_LOCAL_STATUS:
        return HUBSPOT_TO_LOCAL_STATUS[hs_status]
    fallback = _text(properties.get("status"))
    if fallback:
        return fallback
    return None


def _compose_location(properties: dict) -> str | None:
    """Combine HubSpot city and country properties into a single location string."""
    city = _text(properties.get("city"))
    country = _text(properties.get("country"))
    combined = ", ".join(part for part in (city, country) if part)
    return combined or None


# fetches data from CRM
def fetch_hubspot_contacts(access_token: str) -> list[dict]:
    headers = _hubspot_headers(access_token)

    params = {
        "limit": 100,
        "properties": HUBSPOT_CONTACT_PROPERTIES,
    }

    contacts = []

    while True:
        response = requests.get(
            HUBSPOT_CONTACTS_URL,
            headers=headers,
            params=params,
            timeout=30,
        )
        response.raise_for_status()
        data = response.json()

        contacts.extend(data.get("results", []))

        paging = data.get("paging", {}).get("next")

        if not paging:
            break

        params["after"] = paging["after"]
    return contacts


# converts fetched CRM contact into local Lead fields
def convert_contact(contact: dict) -> dict:
    properties = contact.get("properties", {})

    first_name = _text(properties.get("firstname"))
    last_name = _text(properties.get("lastname"))

    contact_person = " ".join(part for part in (first_name, last_name) if part)

    return {
        # HubSpot contacts often do not have associated company or industry
        # properties.  Both fields are required by the local Lead schema.
        "company_name": _text(properties.get("company")) or "Unknown company",
        "industry": _text(properties.get("industry")) or "Unknown",
        "contact_person": contact_person,
        "email": _text(properties.get("email")) or None,
        "phone": _text(properties.get("phone")) or None,
        "website": _text(properties.get("website")) or None,
        "location": _compose_location(properties),
        "status": _map_hubspot_status(properties) or "New",
    }


def apply_contact_update(lead, contact: dict) -> bool:
    """Update an existing Lead from a HubSpot contact while preserving non-empty local data."""
    properties = contact.get("properties", {})
    changed = False

    first_name = _text(properties.get("firstname"))
    last_name = _text(properties.get("lastname"))
    contact_person = " ".join(part for part in (first_name, last_name) if part)
    if contact_person and contact_person != _text(lead.contact_person):
        lead.contact_person = contact_person
        changed = True

    company = _text(properties.get("company"))
    if company and company != _text(lead.company_name):
        lead.company_name = company
        changed = True

    industry = _text(properties.get("industry"))
    if industry and industry != _text(lead.industry):
        lead.industry = industry
        changed = True

    email = _text(properties.get("email"))
    if email and email.lower() != _text(lead.email).lower():
        lead.email = email
        changed = True

    phone = _text(properties.get("phone"))
    if phone and phone != _text(lead.phone):
        lead.phone = phone
        changed = True

    website = _text(properties.get("website"))
    if website and website != _text(lead.website):
        lead.website = website
        changed = True

    location = _compose_location(properties)
    if location and location != _text(lead.location):
        lead.location = location
        changed = True

    mapped_status = _map_hubspot_status(properties)
    if mapped_status and mapped_status != _text(lead.status):
        lead.status = mapped_status
        changed = True

    return changed


def backfill_missing_lead_fields(lead, contact: dict) -> bool:
    """Fill only empty or placeholder fields on a Lead from a HubSpot contact."""
    properties = contact.get("properties", {})
    changed = False

    if not _text(lead.contact_person):
        full_name = " ".join(
            part
            for part in (_text(properties.get("firstname")), _text(properties.get("lastname")))
            if part
        )
        if full_name:
            lead.contact_person = full_name
            changed = True

    company = _text(properties.get("company"))
    if company and (not _text(lead.company_name) or _text(lead.company_name).lower() == "unknown company"):
        lead.company_name = company
        changed = True

    industry = _text(properties.get("industry"))
    if industry and (not _text(lead.industry) or _text(lead.industry).lower() == "unknown"):
        lead.industry = industry
        changed = True

    for field, prop_val in (
        ("phone", _text(properties.get("phone"))),
        ("website", _text(properties.get("website"))),
        ("location", _compose_location(properties) or ""),
    ):
        if prop_val and not _text(getattr(lead, field, None)):
            setattr(lead, field, prop_val)
            changed = True

    return changed


def lead_to_hubspot_properties(lead) -> dict[str, str]:
    """Convert a local Lead record into HubSpot contact properties."""
    properties: dict[str, str] = {}

    contact_person = _text(getattr(lead, "contact_person", None))
    if contact_person:
        parts = contact_person.split(None, 1)
        properties["firstname"] = parts[0]
        if len(parts) > 1:
            properties["lastname"] = parts[1]

    email = _text(getattr(lead, "email", None))
    if email:
        properties["email"] = email

    phone = _text(getattr(lead, "phone", None))
    if phone:
        properties["phone"] = phone

    company_name = _text(getattr(lead, "company_name", None))
    if company_name and company_name.lower() != "unknown company":
        properties["company"] = company_name

    industry = _text(getattr(lead, "industry", None))
    if industry and industry.lower() != "unknown":
        properties["industry"] = industry

    website = _text(getattr(lead, "website", None))
    if website:
        properties["website"] = website

    location = _text(getattr(lead, "location", None))
    if location:
        if "," in location:
            city_part, country_part = [p.strip() for p in location.split(",", 1)]
            if city_part:
                properties["city"] = city_part
            if country_part:
                properties["country"] = country_part
        else:
            properties["city"] = location

    local_status = _text(getattr(lead, "status", None))
    hs_status = LOCAL_TO_HUBSPOT_STATUS.get(local_status)
    if hs_status:
        properties["hs_lead_status"] = hs_status

    return properties


def missing_hubspot_properties(contact: dict, desired_properties: dict[str, str]) -> dict[str, str]:
    """Return desired properties that are currently empty or unset on a HubSpot contact."""
    existing_props = contact.get("properties", {})
    return {
        key: value
        for key, value in desired_properties.items()
        if not _text(existing_props.get(key)) and _text(value)
    }


def build_hubspot_email_index(contacts: list[dict]) -> dict[str, dict]:
    """Index HubSpot contact payloads by lowercase email address."""
    index: dict[str, dict] = {}
    for contact in contacts:
        contact_id = _text(contact.get("id"))
        email = _text(contact.get("properties", {}).get("email")).lower()
        if contact_id and email:
            index[email] = contact
    return index


def create_hubspot_contact(access_token: str, properties: dict[str, str]) -> dict:
    """Create a new contact in HubSpot CRM."""
    response = requests.post(
        HUBSPOT_CONTACTS_URL,
        headers=_hubspot_headers(access_token),
        json={"properties": properties},
        timeout=30,
    )
    response.raise_for_status()
    return response.json()


def update_hubspot_contact(
    access_token: str,
    contact_id: str,
    properties: dict[str, str],
) -> dict:
    """Update an existing contact in HubSpot CRM by contact ID."""
    response = requests.patch(
        f"{HUBSPOT_CONTACTS_URL}/{contact_id}",
        headers=_hubspot_headers(access_token),
        json={"properties": properties},
        timeout=30,
    )
    response.raise_for_status()
    return response.json()
