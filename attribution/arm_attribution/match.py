"""Give each CallRail lead its CosmoLex outcome."""
import re

import pandas as pd

from . import rules
from .load import name_words

OWN_RECORD_DAYS = 1.0
HIRE_WINDOW_DAYS = 30.0
NAME_MATCH_DAYS = 1.1

RULE_HIRED = "Hired record on this phone within 30 days of the call"
RULE_OWN = "CRM record created at the time of the call"
RULE_KEPT = "Kept as hired (lookup); CosmoLex record at the call shows "
RULE_LOOKUP = "Lookup status kept; no CosmoLex record near the call"
RULE_NAME = "Found by exact name and same day (phone differs)"
RULE_CRM_ONLY = "CosmoLex-only hire; no CallRail lead on this phone"

# Caller ID that is a place, not a person, such as "Pittston Pa"
_CITY_CALLER_ID = re.compile(r"[a-z .]+,? (pa|nj|ny|md|de|ct|fl|oh|va)", re.I)


def _gap_days(records: pd.DataFrame, created) -> pd.Series:
    """Days from the call to each record; negative when the record came first."""
    return (records.created - created).dt.total_seconds() / 86400


def _closest(records: pd.DataFrame, gaps: pd.Series):
    return records.loc[gaps.abs().idxmin()] if len(gaps) else None


def _match_phone(lead, records: pd.DataFrame) -> tuple:
    """(status, rule, CRM row id) for a lead whose phone is in CosmoLex."""
    gaps = _gap_days(records, lead.created)
    in_window = gaps.between(-OWN_RECORD_DAYS, HIRE_WINDOW_DAYS)
    hire = _closest(records, gaps[in_window & (records.bucket == rules.HIRED)])
    if hire is not None:
        return hire.status, RULE_HIRED, hire.name
    own = _closest(records, gaps[gaps.abs() <= OWN_RECORD_DAYS])
    if own is None:
        return lead.lookup_status, "", None
    if rules.bucket(lead.lookup_status) == rules.HIRED:
        # Never subtract a reported hire.
        return lead.lookup_status, RULE_KEPT + own.status, None
    return own.status, RULE_OWN, own.name


def _match_name(lead, crm: pd.DataFrame, by_words: dict) -> int | None:
    """CRM row id with the same full name on the same day, only if unambiguous."""
    words = name_words(lead.name_)
    if len(words) < 2 or _CITY_CALLER_ID.fullmatch(lead.name_):
        return None
    records = crm.loc[by_words.get(words, [])]
    if records.empty:
        return None
    near = records[_gap_days(records, lead.created).abs() <= NAME_MATCH_DAYS]
    return near.index[0] if len(near) == 1 else None


def _why_not_found(lead, by_phone: dict) -> str:
    if not lead.phone:
        return "No usable phone, and no exact name match that day"
    if lead.phone in by_phone:
        return "Phone is in CosmoLex, but no record near this call"
    return "Phone is not in CosmoLex, and no exact name match that day"


def match_leads(leads: pd.DataFrame, crm: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Return (leads with outcomes, hires on a lead's phone that were not credited).

    Match every lead before filtering by date, so that a call just before the
    period still claims its own CRM record.
    """
    by_phone = {phone: rows for phone, rows in crm[crm.phone != ""].groupby("phone")}
    by_words = crm.groupby("words").groups

    outcomes = []
    for lead in leads.rename(columns={"name": "name_"}).itertuples(index=False):
        status, rule, crm_id = lead.lookup_status, "", None
        if lead.phone in by_phone:
            status, rule, crm_id = _match_phone(lead, by_phone[lead.phone])
        if rules.bucket(status) == rules.NOT_FOUND:
            crm_id = _match_name(lead, crm, by_words)
            if crm_id is not None:
                status, rule = crm.status[crm_id], RULE_NAME
            else:
                rule = _why_not_found(lead, by_phone)
        outcomes.append((status, rule or RULE_LOOKUP, crm_id,
                         crm.case_type[crm_id] if crm_id is not None else ""))

    matched = leads.copy()
    matched[["status", "rule", "crm_id", "case_type"]] = pd.DataFrame(
        outcomes, index=leads.index, columns=["status", "rule", "crm_id", "case_type"], dtype=object)
    matched["crm_only"] = False

    lead_phones = set(leads.phone) - {""}
    credited = set(matched.crm_id.dropna())
    uncredited = crm[(crm.bucket == rules.HIRED) & ~crm.index.isin(credited)]
    on_lead_phone = uncredited.phone.isin(lead_phones)

    crm_only = uncredited[~on_lead_phone].copy()
    crm_only["channel"] = crm_only.source.map(rules.crm_only_channel)
    crm_only = crm_only[crm_only.channel.notna()]
    extra = pd.DataFrame({
        "name": (crm_only.first_name + " " + crm_only.last_name).str.strip(),
        "phone": crm_only.phone, "created": crm_only.created, "source": crm_only.source,
        "campaign": "(CRM-only hire)", "landing_page": "", "lookup_status": "",
        "channel": crm_only.channel, "status": crm_only.status, "rule": RULE_CRM_ONLY,
        "crm_id": crm_only.index, "case_type": crm_only.case_type, "crm_only": True,
    })
    if len(extra):
        matched = pd.concat([matched, extra], ignore_index=True)
    matched["bucket"] = matched.status.map(rules.bucket)
    matched["signed"] = matched.status.map(rules.is_signed)
    return matched, uncredited[on_lead_phone]
