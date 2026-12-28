"""Every name and phone number here is made up."""
from pathlib import Path

import pandas as pd
import pytest

from arm_attribution import rules
from arm_attribution.__main__ import main
from arm_attribution.load import load_callrail, load_cosmolex, load_spend, phone_key, InputError
from arm_attribution.match import match_leads
from arm_attribution.summary import summarise, unique_hires

SAMPLES = Path(__file__).parent.parent / "samples"
PHONE = "5705550101"


@pytest.fixture
def match(tmp_path):
    """Run matching on short rows and return (matched leads, uncredited hires, notes)."""
    def _match(leads, records):
        # lead: name, phone, UTC time, source, campaign, lookup status
        pd.DataFrame(leads, columns=[
            "Name", "Number", "Lead Created Time", "Lead Created Source",
            "Lead Created Campaign", "CRM"]).to_csv(tmp_path / "leads.csv", index=False)
        # record: Eastern time, first, last, phone, status, source
        pd.DataFrame(records, columns=[
            "Lead Created Date", "First Name", "Last Name", "Phone", "Status",
            "Source"]).to_csv(tmp_path / "crm.csv", index=False)
        notes = []
        matched, uncredited = match_leads(
            load_callrail([str(tmp_path / "leads.csv")], notes),
            load_cosmolex(tmp_path / "crm.csv", notes))
        return matched, uncredited, notes
    return _match


def lead(name="Ana Sample", phone=PHONE, time="2026-03-02 15:00", source="Google Ads",
         campaign="Estate", lookup=""):
    return [name, phone, time, source, campaign, lookup]


def record(time="2026-03-02 10:00", first="Ana", last="Sample", phone=PHONE,
           status="1) NEW LEAD", source="Website"):
    return [time, first, last, phone, status, source]


# --- matching

@pytest.mark.parametrize("hired_on, expected", [
    ("2026-03-01 11:00", rules.HIRED),       # 23 hours before the call
    ("2026-02-27 10:00", rules.IN_PROGRESS),  # 3 days before
    ("2026-04-01 09:00", rules.HIRED),       # just under 30 days after
    ("2026-04-02 10:00", rules.IN_PROGRESS),  # 31 days after
])
def test_hire_counts_only_within_window(match, hired_on, expected):
    matched, uncredited, _ = match(
        [lead()], [record(), record(time=hired_on, status="5) HIRED-Signed")])
    assert matched.bucket.tolist() == [expected]
    assert len(uncredited) == (0 if expected == rules.HIRED else 1)


def test_own_record_beats_stale_lookup_status(match):
    matched, _, _ = match([lead(lookup="1) NEW LEAD")], [record(status="4) LOST-Price")])
    assert matched.bucket.tolist() == [rules.LOST]


def test_lookup_hire_is_never_downgraded(match):
    matched, _, _ = match([lead(lookup="5) HIRED-Signed")], [record(status="4) LOST-Price")])
    assert matched.bucket.tolist() == [rules.HIRED]
    assert "LOST-Price" in matched.rule[0]


def test_lookup_status_is_kept_when_phone_is_not_in_export(match):
    matched, _, _ = match([lead(lookup="4) LOST-Price")], [record(phone="5705550199", last="Other")])
    assert matched.bucket.tolist() == [rules.LOST]


def test_callrail_utc_time_is_compared_in_eastern(match):
    # 03:30 UTC on Apr 1 is 23:30 on Mar 31. Unconverted, the gap would be over a day.
    matched, _, _ = match([lead(time="2026-04-01 03:30")], [record(time="2026-03-31 01:00")])
    assert matched.bucket.tolist() == [rules.IN_PROGRESS]
    assert matched.created[0] == pd.Timestamp("2026-03-31 23:30")


def test_name_recovery_needs_exact_name_same_day_and_one_candidate(match):
    form_fill = lead(name="Sample, Ana", phone="")
    other_phone = "5705550199"
    found, _, _ = match([form_fill], [record(phone=other_phone)])
    assert found.bucket.tolist() == [rules.IN_PROGRESS]
    for records in (
        [record(phone=other_phone, last="Sampler")],
        [record(phone=other_phone, time="2026-03-05 10:00")],
        [record(phone=other_phone), record(phone="5705550198")],
    ):
        missed, _, _ = match([form_fill], records)
        assert missed.bucket.tolist() == [rules.NOT_FOUND]


def test_city_caller_id_is_not_matched_by_name(match):
    matched, _, _ = match([lead(name="Pittston Pa", phone="")],
                          [record(first="Pittston", last="Pa")])
    assert matched.bucket.tolist() == [rules.NOT_FOUND]


# --- unmatched

def test_unmatched_reasons(match):
    matched, _, _ = match(
        [lead(name="No Phone", phone=""), lead(name="New Caller", phone="5705550150"),
         lead(name="Old Client", phone="5705550160", lookup="NOT FOUND IN CRM")],
        [record(first="Old", last="Client", phone="5705550160", time="2025-06-01 10:00")])
    assert matched.bucket.tolist() == [rules.NOT_FOUND] * 3
    assert "No usable phone" in matched.rule[0]
    assert "not in CosmoLex" in matched.rule[1]
    assert "no record near" in matched.rule[2]


def test_crm_only_hires_join_google_channels_only(match):
    hired = "5) HIRED-CaseOpened"
    matched, _, _ = match([lead()], [
        record(),
        record(first="Ads", phone="5705550120", status=hired, source="Google Ads"),
        record(first="Lsa", phone="5705550121", status=hired, source="Google LSA"),
        record(first="Friend", phone="5705550122", status=hired, source="Referral from Past Client"),
        record(first="Open", phone="5705550123", source="Google Ads"),
    ])
    assert matched[matched.crm_only].channel.tolist() == [rules.GOOGLE_ADS, rules.LSA]


# --- duplicates

def test_same_row_in_two_exports_is_one_lead_and_keeps_its_status(match):
    matched, _, notes = match(
        [lead(lookup="NOT FOUND IN CRM"), lead(lookup="4) LOST-Price")],
        [record(phone="5705550199", last="Other")])
    assert matched.bucket.tolist() == [rules.LOST]
    assert any("duplicate" in n for n in notes)


def test_repeat_caller_is_two_leads_but_one_unique_hire(match):
    matched, _, _ = match([lead(), lead(time="2026-03-05 15:00", source="Direct", campaign="")],
                          [record(status="5) HIRED-Signed", time="2026-03-06 10:00")])
    assert matched.bucket.tolist() == [rules.HIRED] * 2
    assert unique_hires(matched) == 1


def test_job_applicants_are_excluded(tmp_path):
    pd.DataFrame({"Name": ["A B", "C D"], "Number": [PHONE, "5705550102"],
                  "Lead Created Time": ["2026-03-02"] * 2, "Lead Created Source": ["Facebook Ads"] * 2,
                  "Lead Created Landing Page": ["https://example.com/careers/", "https://example.com/"],
                  }).to_csv(tmp_path / "x.csv", index=False)
    assert load_callrail([str(tmp_path / "x.csv")], []).name.tolist() == ["C D"]


# --- rules

@pytest.mark.parametrize("source, campaign, expected", [
    ("Google Ads", "GGads-LSA-Bethlehem", rules.LSA),
    ("Google Ads", "GGads-Local-Palmerton", rules.GOOGLE_ADS),
    ("GGads-LSA-Family-Cranberry", "", rules.LSA),
    ("KW-Pool-Palmerton", "", rules.GOOGLE_ADS),
    ("Google Local Services Ads", "", rules.LSA),
    ("Landing: utm_medium=local", "Local-Palmerton", rules.GBP),
    ("Local-Pittston", "", rules.GBP),
    ("Facebook Organic", "", rules.SOCIAL),
    ("DirectMail-Debt", "", rules.DIRECT_MAIL),
    ("Something New", "", rules.OTHER),
])
def test_channels(source, campaign, expected):
    assert rules.channel_for(source, campaign) == expected


@pytest.mark.parametrize("status, expected, signed", [
    ("5) HIRED-CaseOpened", rules.HIRED, True),
    ("5) HIRED-CONSULT ONLY", rules.HIRED, False),
    ("3) PNC", rules.IN_PROGRESS, False),
    ("2) UNQ-Spam", rules.NOT_VALID, False),
    ("2)UNQ-CONFLICT", rules.UNQUALIFIED, False),
    ("NOT A LEAD - Existing Client", rules.NOT_VALID, False),
    ("ERROR: lookup failed", rules.NOT_FOUND, False),
    ("", rules.NOT_FOUND, False),
    ("9) Something new", rules.UNKNOWN, False),
])
def test_status_buckets(status, expected, signed):
    assert (rules.bucket(status), rules.is_signed(status)) == (expected, signed)


@pytest.mark.parametrize("value, expected", [
    ("+1 (570) 555-0101", PHONE), (15705550101.0, PHONE), ("15705550101.0", PHONE),
    ("1.5705550101E+10", PHONE), ("1.57056E+10", ""), ("570-555-0101 x12", PHONE),
    ("555-0101", ""), ("0000000000", ""), (None, ""),
])
def test_phone_key(value, expected):
    assert phone_key(value) == expected


# --- inputs and output files

def test_free_channels_get_no_cost_and_paid_total_excludes_them(match):
    matched, _, _ = match(
        [lead(lookup="5) HIRED-Signed"), lead(phone="5705550102", source="Direct", campaign="")],
        [record(phone="5705550199", last="Other")])
    spend = pd.DataFrame({"channel": [rules.GOOGLE_ADS, rules.RECRUITING], "spend": [500.0, 99.0]})
    rows = summarise(matched, spend).set_index("channel")
    assert rows.cost_per_hire["Google Ads"] == 500
    assert pd.isna(rows.cost_per_hire["Direct / website"])
    assert rows.spend["All channels with spend"] == 500
    assert rows.leads["All leads"] == 2


def test_source_can_be_named_when_the_export_has_no_source_column(tmp_path):
    file = tmp_path / "gbp.xlsx"
    with pd.ExcelWriter(file) as book:
        pd.DataFrame({"Report": ["Attributed leads"]}).to_excel(book, sheet_name="Cover", index=False)
        pd.DataFrame({"Name": ["A B"], "Number": [15705550101.0],
                      "Lead Created Time": [pd.Timestamp("2026-03-02 15:00")]}
                     ).to_excel(book, sheet_name="Attributed leads", index=False)
    with pytest.raises(InputError, match="Name the source"):
        load_callrail([str(file)], [])
    leads = load_callrail([f"Landing: utm_medium=local={file}"], [])
    assert (leads.channel[0], leads.phone[0]) == (rules.GBP, PHONE)


@pytest.mark.parametrize("row, message", [
    ("2026-03,Gogle Ads,5", "unknown channels"), ("2026-03,Google Ads,lots", "row")])
def test_bad_spend_is_an_error(tmp_path, row, message):
    (tmp_path / "s.csv").write_text(f"Month,Channel,Spend\n{row}\n")
    with pytest.raises(InputError, match=message):
        load_spend(tmp_path / "s.csv")


def test_command_on_sample_files(tmp_path):
    args = ["--callrail", str(SAMPLES / "callrail_leads.csv"),
            "--cosmolex", str(SAMPLES / "cosmolex_leads.csv"),
            "--spend", str(SAMPLES / "spend.csv"),
            "--start", "2026-03-01", "--end", "2026-03-31", "--out", str(tmp_path)]
    assert main(args) == 0
    rows = pd.read_csv(tmp_path / "summary.csv").set_index("channel")
    assert rows.loc["Google Ads", ["leads", "hires", "signed_cases", "spend", "cost_per_hire"]
                    ].tolist() == [3, 2, 2, 1000, 500]  # February spend is left out
    assert rows.loc["Google LSA", ["leads", "hires", "cost_per_hire"]].tolist() == [2, 1, 600]
    assert rows.loc["Direct mail", ["hires", "signed_cases"]].tolist() == [1, 0]
    assert rows.loc["All leads", ["leads", "hires", "not_found"]].tolist() == [10, 6, 1]
    assert pd.read_csv(tmp_path / "unmatched_leads.csv").name.tolist() == ["Pittston Pa"]


def test_lead_names_cannot_run_as_formulas(tmp_path):
    (tmp_path / "leads.csv").write_text(
        "Name,Number,Lead Created Time,Lead Created Source\n=1+1,,2026-03-02,Direct\n")
    assert main(["--callrail", str(tmp_path / "leads.csv"),
                 "--cosmolex", str(SAMPLES / "cosmolex_leads.csv"),
                 "--spend", str(SAMPLES / "spend.csv"), "--out", str(tmp_path / "out")]) == 0
    assert pd.read_csv(tmp_path / "out" / "unmatched_leads.csv").name[0] == "'=1+1"
