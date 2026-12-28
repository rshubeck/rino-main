"""Turn matched leads and spend into the per-channel table."""
import pandas as pd

from . import rules

COLUMNS = ["channel", "leads", "hires", "signed_cases", "in_progress", "not_found",
           "crm_only_hires", "spend", "cost_per_lead", "cost_per_hire", "cost_per_signed_case"]


def _row(label: str, leads: pd.DataFrame, spend: float | None) -> dict:
    counts = {
        "leads": len(leads),
        "hires": int((leads.bucket == rules.HIRED).sum()),
        "signed_cases": int(leads.signed.sum()),
    }

    def per(count):
        return round(spend / count, 2) if spend is not None and count else None

    return {
        "channel": label, **counts,
        "in_progress": int((leads.bucket == rules.IN_PROGRESS).sum()),
        "not_found": int((leads.bucket == rules.NOT_FOUND).sum()),
        "crm_only_hires": int(leads.crm_only.sum()),
        "spend": None if spend is None else round(spend, 2),
        "cost_per_lead": per(counts["leads"]),
        "cost_per_hire": per(counts["hires"]),
        "cost_per_signed_case": per(counts["signed_cases"]),
    }


def summarise(leads: pd.DataFrame, spend: pd.DataFrame) -> pd.DataFrame:
    """One row per channel, then a row for channels with spend and one for all leads.

    Free channels are never blended into a cost, so the last row has none.
    """
    totals = spend.groupby("channel").spend.sum().drop(rules.RECRUITING, errors="ignore")
    rows = [_row(channel, leads[leads.channel == channel], totals.get(channel))
            for channel in rules.CHANNELS
            if channel in totals.index or (leads.channel == channel).any()]
    if len(totals):
        rows.append(_row("All channels with spend", leads[leads.channel.isin(totals.index)],
                         totals.sum()))
    rows.append(_row("All leads", leads, None))
    return pd.DataFrame(rows, columns=COLUMNS)


def unique_hires(leads: pd.DataFrame) -> int:
    """Hires counting each CosmoLex record once, or each caller if there is no record."""
    hired = leads[leads.bucket == rules.HIRED]
    no_record = hired[hired.crm_id.isna()]
    callers = no_record.phone.where(no_record.phone != "", no_record.name)
    return hired.crm_id.nunique() + callers.nunique()
