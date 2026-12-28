"""Command line entry point: python -m arm_attribution --help"""
import argparse
import sys
from pathlib import Path

import pandas as pd

from . import rules
from .load import InputError, load_callrail, load_cosmolex, load_spend
from .match import match_leads
from .summary import summarise, unique_hires


def _in_period(dates: pd.Series, start, end) -> pd.Series:
    keep = pd.Series(True, index=dates.index)
    if start is not None:
        keep &= dates >= start
    if end is not None:
        keep &= dates < end + pd.Timedelta(days=1)
    return keep


def _period_spend(spend: pd.DataFrame, start, end, notes: list) -> pd.DataFrame:
    """Keep spend for months in the period, and undated lump sums."""
    dated = spend.month.notna()
    if (~dated).any() and (start is not None or end is not None):
        notes.append("Spend rows with no Month are counted in full. Check that they cover "
                     "the same dates as the leads.")
    for day, partial in ((start, start is not None and start.day != 1),
                         (end, end is not None and not end.is_month_end)):
        if partial and (spend.month.dt.to_period("M") == day.to_period("M")).any():
            notes.append(f"The period covers part of {day:%B %Y}, but that month's spend is "
                         "counted in full. Check that the spend stops on the same day.")
    month_start = start.replace(day=1) if start is not None else None
    return spend[~dated | _in_period(spend.month, month_start, end)]


def _write_csv(table: pd.DataFrame, path: Path) -> None:
    """Write a CSV that Excel opens as text: lead names come from web forms, and
    a cell that starts with = would otherwise run as a formula."""
    def safe(value):
        return "'" + value if isinstance(value, str) and value[:1] in tuple("=+-@\t\r") else value

    table.map(safe).to_csv(path, index=False, encoding="utf-8-sig", date_format="%Y-%m-%d %H:%M:%S")


def run(callrail: list[str], cosmolex: Path, spend_file: Path, out: Path,
        start=None, end=None) -> tuple[pd.DataFrame, list[str]]:
    notes: list[str] = []
    leads = load_callrail(callrail, notes)
    crm = load_cosmolex(cosmolex, notes)
    spend = _period_spend(load_spend(spend_file), start, end, notes)

    matched, uncredited = match_leads(leads, crm)
    matched = matched[_in_period(matched.created, start, end)]
    uncredited = uncredited[_in_period(uncredited.created, start, end)]
    if matched.empty:
        raise InputError("No leads in this period.")
    summary = summarise(matched, spend)

    first, last = matched.created.min(), matched.created.max()
    notes.insert(0, f"Leads created {first:%b %d, %Y} to {last:%b %d, %Y}, Eastern time.")
    if first.year != last.year and start is None:
        notes.append("The leads cover more than one year. Use --start and --end to pick a period.")
    if crm.created.max() < last - pd.Timedelta(days=1):
        notes.append(f"The CosmoLex export ends {crm.created.max():%b %d, %Y}, before the last lead.")
    hires = int((matched.bucket == rules.HIRED).sum())
    unique = unique_hires(matched)
    if unique != hires:
        notes.append(f"{hires} hires are reported by lead. Counting each hire once gives {unique}.")
    unmapped = sorted(set(matched.source[matched.channel == rules.OTHER]))
    if unmapped:
        notes.append(f"Counted under {rules.OTHER}: {', '.join(unmapped)}")
    odd = sorted(set(matched.status[matched.bucket == rules.UNKNOWN]))
    if odd:
        notes.append(f"Leads with a status not in the rules: {', '.join(odd)}")
    no_spend = [c for c in rules.PAID_CHANNELS
                if c not in set(spend.channel) and (matched.channel == c).any()]
    if no_spend:
        notes.append(f"No spend supplied, so no cost per hire: {', '.join(no_spend)}")
    if len(uncredited):
        notes.append(f"{len(uncredited)} CosmoLex hires share a phone with a lead but were not "
                     "credited. See uncredited_hires.csv.")
    pending = int((matched.bucket == rules.IN_PROGRESS).sum())
    if pending:
        notes.append(f"{pending} leads are still in progress, so recent hires are understated.")

    out.mkdir(parents=True, exist_ok=True)
    detail = ["created", "name", "phone", "source", "campaign", "channel"]
    _write_csv(summary, out / "summary.csv")
    _write_csv(matched[[*detail, "status", "bucket", "signed", "case_type", "lookup_status",
                        "rule"]].sort_values("created"), out / "leads.csv")
    _write_csv(matched.loc[matched.bucket == rules.NOT_FOUND, [*detail, "rule"]]
               .rename(columns={"rule": "why"}).sort_values("created"), out / "unmatched_leads.csv")
    _write_csv(uncredited[["created", "first_name", "last_name", "phone", "source", "status",
                           "case_type"]].sort_values("created"), out / "uncredited_hires.csv")
    (out / "run_notes.txt").write_text("\n".join(notes) + "\n", encoding="utf-8")
    return summary, notes


def _date(value: str) -> pd.Timestamp:
    try:
        return pd.to_datetime(value, format="%Y-%m-%d")
    except ValueError:
        raise argparse.ArgumentTypeError(f"{value!r} is not a date like 2026-01-31") from None


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m arm_attribution",
        description="Leads, hires, signed cases and cost per hire by marketing channel.")
    parser.add_argument("--callrail", nargs="+", required=True, metavar="FILE",
                        help='CallRail lead export(s), .xlsx or .csv. Write "Google Ads=FILE" '
                             "for an export with no Lead Created Source column")
    parser.add_argument("--cosmolex", type=Path, required=True, metavar="FILE",
                        help="CosmoLex custom report with every lead and status")
    parser.add_argument("--spend", type=Path, required=True, metavar="FILE",
                        help="Channel, Spend and optional Month")
    parser.add_argument("--start", type=_date, help="first lead date to count, YYYY-MM-DD")
    parser.add_argument("--end", type=_date, help="last lead date to count, YYYY-MM-DD")
    parser.add_argument("--out", type=Path, default=Path("output"), help="default: output")
    args = parser.parse_args(argv)
    if args.start is not None and args.end is not None and args.end < args.start:
        parser.error("--end is before --start")
    try:
        summary, notes = run(args.callrail, args.cosmolex, args.spend, args.out,
                             args.start, args.end)
    except InputError as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1
    print(summary.astype(object).where(summary.notna(), "").to_string(index=False))
    print("\n" + "\n".join(f"- {note}" for note in notes))
    print(f"\nFiles written to {args.out}/")
    return 0


if __name__ == "__main__":
    sys.exit(main())
