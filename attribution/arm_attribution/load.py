"""Read the three inputs into tidy tables, failing loudly on unexpected columns."""
import re
import unicodedata
from pathlib import Path

import pandas as pd

from . import rules

EASTERN = "America/New_York"

# field: (column header, required)
CALLRAIL_COLUMNS = {
    "name": ("Name", True),
    "phone": ("Number", True),
    "created": ("Lead Created Time", True),
    "source": ("Lead Created Source", False),
    "campaign": ("Lead Created Campaign", False),
    "landing_page": ("Lead Created Landing Page", False),
    "lookup_status": ("CRM", False),
}
COSMOLEX_COLUMNS = {
    "created": ("Lead Created Date", True),
    "first_name": ("First Name", True),
    "last_name": ("Last Name", True),
    "phone": ("Phone", True),
    "status": ("Status", True),
    "source": ("Source", True),
    "case_type": ("Type of Case", False),
}
SPEND_COLUMNS = {
    "channel": ("Channel", True),
    "spend": ("Spend", True),
    "month": ("Month", False),
}


class InputError(Exception):
    """A problem with an input file that the person running the command can fix."""


def text(value) -> str:
    if value is None or pd.isna(value):
        return ""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return str(value).strip()


def phone_key(value) -> str:
    """Last 10 digits, or "" when there is no usable phone number."""
    raw = re.sub(r"\s*(x|ext\.?)\s*\d+$", "", text(value), flags=re.I)
    if re.fullmatch(r"\d+\.0+", raw):
        raw = raw.split(".")[0]
    elif re.fullmatch(r"\d(\.\d+)?e\+?\d+", raw, flags=re.I):
        # Excel can save a phone as 1.48455E+10. The missing digits are gone, so
        # use it only when every digit survived.
        if len(re.sub(r"\D", "", raw.lower().split("e")[0])) < 10:
            return ""
        raw = str(int(float(raw)))
    digits = re.sub(r"\D", "", raw)[-10:]
    return digits if len(digits) == 10 and len(set(digits)) > 1 else ""


def name_words(name: str) -> frozenset:
    plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return frozenset(w for w in re.sub(r"[^a-z ]", " ", plain).split() if len(w) > 1)


def _read_tables(path: Path) -> list[pd.DataFrame]:
    if path.suffix.lower() in (".xlsx", ".xlsm"):
        return list(pd.read_excel(path, sheet_name=None, dtype=object).values())
    encoding = "utf-16" if path.read_bytes()[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig"
    return [pd.read_csv(path, dtype=str, encoding=encoding, sep=None, engine="python")]


def _read(path: Path, columns: dict) -> pd.DataFrame:
    """Return the first sheet with every required column, renamed to field names."""
    if not path.is_file():
        raise InputError(f"File not found: {path}")
    try:
        tables = _read_tables(path)
    except Exception as error:
        raise InputError(f"Could not read {path.name}: {error}") from error
    required = [header for header, needed in columns.values() if needed]
    for table in tables:
        by_header = {str(c).strip().lower(): c for c in table.columns}
        if all(header.lower() in by_header for header in required):
            table = table.dropna(how="all").reset_index(drop=True)
            return pd.DataFrame({
                field: table[by_header[header.lower()]] if header.lower() in by_header else None
                for field, (header, _) in columns.items()
            }, index=table.index)
    seen = "; ".join(", ".join(map(str, t.columns)) or "(empty sheet)" for t in tables)
    raise InputError(f"{path.name} needs columns {', '.join(required)}. Found: {seen}")


def _drop_undated(table: pd.DataFrame, path: Path, notes: list) -> pd.DataFrame:
    undated = table.created.isna()
    if undated.any():
        notes.append(f"{path.name}: skipped {undated.sum()} rows with no readable created date.")
    return table[~undated]


def load_callrail(specs: list[str], notes: list) -> pd.DataFrame:
    """Load CallRail exports. A spec is a path, or "Source name=path" for an
    export that has no Lead Created Source column."""
    frames = []
    for spec in specs:
        label, path = "", Path(spec)
        if not path.exists() and "=" in spec:
            # rpartition: a source name may itself hold "=", e.g. utm_medium=local
            label, _, file = spec.rpartition("=")
            path = Path(file)
        table = _read(path, CALLRAIL_COLUMNS)
        for field in ("name", "source", "campaign", "landing_page", "lookup_status"):
            table[field] = table[field].map(text)
        table.loc[table.source == "", "source"] = label.strip()
        # CallRail writes UTC with no marker, even when its cover sheet says Eastern.
        table["created"] = (pd.to_datetime(table.created, utc=True, errors="coerce", format="mixed")
                            .dt.tz_convert(EASTERN).dt.tz_localize(None))
        table = _drop_undated(table, path, notes)
        if (table.source == "").any():
            raise InputError(
                f'{path.name} has leads with no Lead Created Source. Name the source '
                f'on the command line: --callrail "Google Ads={path}"')
        frames.append(table)
    leads = pd.concat(frames, ignore_index=True)
    leads["phone"] = leads.phone.map(phone_key)

    # The same lead in two overlapping exports is one lead. Separate calls from
    # one person have different times and stay separate leads. The copy that
    # has a lookup status wins.
    key = ["name", "phone", "created", "source", "campaign"]
    has_status = leads.lookup_status.map(rules.bucket) != rules.NOT_FOUND
    order = has_status.sort_values(ascending=False, kind="stable").index
    kept = leads.loc[order].drop_duplicates(key).sort_index()
    if len(kept) < len(leads):
        notes.append(f"Removed {len(leads) - len(kept)} duplicate CallRail rows "
                     "(same name, phone, time, source and campaign).")
    leads = kept

    applicant = [rules.is_job_applicant(c, p) for c, p in zip(leads.campaign, leads.landing_page)]
    if any(applicant):
        notes.append(f"Excluded {sum(applicant)} job applicants from leads.")
    leads = leads[[not a for a in applicant]].reset_index(drop=True)
    leads["channel"] = [rules.channel_for(s, c) for s, c in zip(leads.source, leads.campaign)]
    return leads


def load_cosmolex(path: Path, notes: list) -> pd.DataFrame:
    crm = _read(path, COSMOLEX_COLUMNS)
    for field in ("first_name", "last_name", "status", "source", "case_type"):
        crm[field] = crm[field].map(text)
    crm["created"] = pd.to_datetime(crm.created, errors="coerce", format="mixed")  # Eastern
    crm = _drop_undated(crm, path, notes)
    crm["phone"] = crm.phone.map(phone_key)
    before = len(crm)
    crm = crm.drop_duplicates().reset_index(drop=True)
    if len(crm) < before:
        notes.append(f"Removed {before - len(crm)} identical CosmoLex rows.")
    crm["status"] = crm.status.replace("", "(blank)")
    crm["bucket"] = crm.status.map(rules.bucket)
    crm["words"] = [name_words(f"{f} {l}") for f, l in zip(crm.first_name, crm.last_name)]
    unknown = sorted(set(crm.status[crm.bucket == rules.UNKNOWN]))
    if unknown:
        notes.append(f"CosmoLex statuses not in the rules, counted as unknown: {', '.join(unknown)}")
    if not crm.status.str.match(r"\s*6\s*\)").any():
        notes.append("The CosmoLex export has no status 6 (not a valid lead) records. Use the "
                     "all-status export, or those leads will show as not found.")
    return crm


def load_spend(path: Path) -> pd.DataFrame:
    spend = _read(path, SPEND_COLUMNS)
    known = {c.lower(): c for c in [*rules.CHANNELS, rules.RECRUITING]}
    names = spend.channel.map(text)
    spend["channel"] = names.str.lower().map(known)
    if spend.channel.isna().any():
        raise InputError(f"{path.name} has unknown channels: "
                         f"{', '.join(sorted(set(names[spend.channel.isna()])))}. "
                         f"Use: {', '.join(known.values())}")
    amounts = spend.spend.map(text).str.replace(r"[$,\s]", "", regex=True)
    spend["spend"] = pd.to_numeric(amounts, errors="coerce")
    months = spend.month.map(text)
    spend["month"] = pd.to_datetime(months.where(months != ""), errors="coerce", format="mixed")
    bad = spend.spend.isna() | (spend.month.isna() & (months != ""))
    if bad.any():
        rows = ", ".join(str(i + 2) for i in spend.index[bad])
        raise InputError(f"{path.name} has an unreadable Spend or Month on row(s) {rows}.")
    return spend
