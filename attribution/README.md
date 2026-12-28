# ARM lead attribution

One command that joins CallRail leads to CosmoLex statuses and spend, and reports leads, hires,
signed cases and cost per hire by channel.

CallRail decides which channel a lead came from. CosmoLex decides what happened to it.

## Run it

Needs Python 3.10 or newer. From this folder:

```bash
pip install -r requirements.txt

# Try it on the made-up sample files
python -m arm_attribution --callrail samples/callrail_leads.csv \
  --cosmolex samples/cosmolex_leads.csv --spend samples/spend.csv \
  --start 2026-03-01 --end 2026-03-31
```

For a real run, put the exports in `input/` and swap in their names. `--callrail` takes several
files at once. `--start` and `--end` are Eastern dates and are both included.

**This repository is public.** `input/`, `output/`, and every spreadsheet or CSV outside `samples/`
are git-ignored, because they hold client names and phone numbers. Do not force-add them.

## Inputs

Files can be `.xlsx` or `.csv`. Column names are matched ignoring case, and extra columns are ignored.
In a workbook, the first sheet with the required columns is used, so cover sheets are fine.

| File | Required columns | Optional columns |
|---|---|---|
| CallRail lead attribution export (Lead Creation model) | Name, Number, Lead Created Time | Lead Created Source, Lead Created Campaign, Lead Created Landing Page, CRM |
| CosmoLex custom report, every lead and **all statuses including 6** | Lead Created Date, First Name, Last Name, Phone, Status, Source | Type of Case |
| Spend file you fill in (see `samples/spend.csv`) | Channel, Spend | Month |

- **CallRail source:** if an export has no Lead Created Source column, name the source:
  `--callrail "Google Ads=input/google_ads.xlsx" "Direct=input/direct.xlsx"`.
- **CRM** is the status the phone lookup tool adds. Without it, only the CosmoLex report is used.
- **CosmoLex dates:** run the report to at least 30 days after the last lead when you can, so later
  hires are credited.
- **Spend:** one row per channel per month, such as `2026-03`. A row with no month is a lump sum and is
  always counted in full. Google LSA and Meta totals have to be typed in.
- **Channel names:** Google Ads, Google LSA, Meta, Direct mail, Microsoft Ads, Google Business Profile,
  Organic search, Direct / website, Legal directories, Organic social, Other CallRail sources. Recruiting
  (not marketing) is accepted and left out.

## Outputs

| File in `output/` | What it holds |
|---|---|
| `summary.csv` | One row per channel, then all channels with spend, then all leads |
| `unmatched_leads.csv` | Leads not found in CosmoLex, and why |
| `leads.csv` | Every lead with its status and the rule that set it |
| `uncredited_hires.csv` | Hires on a lead's phone that fell outside the hire window |
| `run_notes.txt` | Date range, rows removed, missing spend and other things to check |

## Matching rules

1. Phones are compared on their last 10 digits. CallRail times are converted from UTC to Eastern.
2. A lead is hired if a hired record on its phone was created from 1 day before to 30 days after the call.
3. Otherwise it takes the status of the record created within 1 day of the call.
4. Otherwise it keeps its CRM lookup status. A lead the lookup marks hired is never downgraded.
5. A lead still not found is matched by exact full name within 1.1 days, if exactly one record fits.
6. CosmoLex hires with source Google Ads or LSA and no CallRail lead on that phone are added to
   that channel, as both a lead and a hire. `crm_only_hires` shows how many.

**Signed cases** are hires with a case opened or signed, so consult-only hires are left out.
**Duplicates:** the same lead in two exports counts once. Two calls from one person are two leads, and
both can be credited with the same hire. `run_notes.txt` gives the count with each hire once.
**Job applicants** (careers page and hiring campaigns) are not leads.

The channel and status lists are in `arm_attribution/rules.py`.

## Tests

```bash
pip install -r requirements-dev.txt
python -m pytest
```
