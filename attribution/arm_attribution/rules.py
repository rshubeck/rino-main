"""Business rules: status buckets, channel names, and who is not a lead."""
import re

HIRED = "Hired"
IN_PROGRESS = "In progress"
LOST = "Lost (qualified)"
NO_MONEY = "Unqualified - no money"
UNQUALIFIED = "Unqualified - other"
REFERRED = "Referred out"
NOT_VALID = "Not a valid lead"
NOT_FOUND = "Not found in CRM"
UNKNOWN = "Unknown status"

GOOGLE_ADS = "Google Ads"
LSA = "Google LSA"
META = "Meta"
GBP = "Google Business Profile"
ORGANIC = "Organic search"
DIRECT = "Direct / website"
DIRECT_MAIL = "Direct mail"
MICROSOFT = "Microsoft Ads"
DIRECTORIES = "Legal directories"
SOCIAL = "Organic social"
OTHER = "Other CallRail sources"
RECRUITING = "Recruiting (not marketing)"

# Report order. Recruiting is accepted in the spend file but never reported.
CHANNELS = [GOOGLE_ADS, LSA, META, DIRECT_MAIL, MICROSOFT, GBP, ORGANIC,
            DIRECT, DIRECTORIES, SOCIAL, OTHER]
PAID_CHANNELS = [GOOGLE_ADS, LSA, META, DIRECT_MAIL, MICROSOFT]

_SOURCES = {
    GOOGLE_ADS: ["google ads", "youtube ads"],
    LSA: ["google local services ads", "google lsa", "lsa"],
    META: ["facebook ads", "instagram ads", "fbads-extension"],
    MICROSOFT: ["msads-extension", "microsoft ads", "bing ads"],
    GBP: ["landing: utm_medium=local", "google my business"],
    ORGANIC: ["google organic", "organic search", "bing organic", "yahoo organic",
              "duckduckgo organic", "ecosia organic", "www.ecosia.org"],
    DIRECT: ["direct", "armlawyers.com", "www.armlawyers.com"],
    DIRECTORIES: ["justia.com", "www.justia.com", "lawyers.justia.com",
                  "www-justia-com.cdn.ampproject.org", "www.lawinfo.com",
                  "lawyers.law.cornell.edu", "profiles.superlawyers.com",
                  "lawyers.findlaw.com", "yelp organic"],
    SOCIAL: ["facebook organic", "youtube organic", "linktr.ee", "threads_organic",
             "landing: utm_campaign=social%20stack"],
}
_CHANNEL_BY_SOURCE = {s: channel for channel, names in _SOURCES.items() for s in names}

# Order matters: GGads-LSA-* is LSA, while every other GGads-* number (including
# the GGads-Local-* call extensions) and the KW-Pool-* numbers are Google Ads.
_CHANNEL_BY_PREFIX = [
    ("ggads-lsa", LSA),
    ("lsa-", LSA),
    ("ggads-", GOOGLE_ADS),
    ("kw-pool", GOOGLE_ADS),
    ("directmail", DIRECT_MAIL),
    ("local-", GBP),
]


def channel_for(source: str, campaign: str = "") -> str:
    """Channel for a CallRail source and campaign. CallRail decides the channel."""
    source, campaign = source.strip().lower(), campaign.strip().lower()
    # LSA calls tracked through Google Ads show up as a campaign on that source.
    if source == "google ads" and campaign.startswith("ggads-lsa"):
        return LSA
    if source in _CHANNEL_BY_SOURCE:
        return _CHANNEL_BY_SOURCE[source]
    for prefix, channel in _CHANNEL_BY_PREFIX:
        if source.startswith(prefix):
            return channel
    return OTHER


def crm_only_channel(source: str) -> str | None:
    """Paid Google channel for a CosmoLex Source value, else None."""
    channel = channel_for(source)
    return channel if channel in (GOOGLE_ADS, LSA) else None


def is_job_applicant(campaign: str, landing_page: str) -> bool:
    campaign = campaign.strip().lower()
    return "/careers" in landing_page.lower() or campaign.startswith(
        ("1202471", "1202314", "attorney hiring ad", "paralegal hiring traffic campaign"))


def bucket(status: str) -> str:
    """Status bucket for a CosmoLex status, or for the lookup tool's CRM column."""
    text = status.strip().upper()
    if not text or text.startswith(("NOT FOUND", "ERROR")):
        return NOT_FOUND
    if text.startswith(("NOT A LEAD", "NOT A VALID LEAD")):
        return NOT_VALID
    match = re.match(r"(\d)\s*\)", text)
    number = match.group(1) if match else None
    if number == "2":
        if "NO MONEY" in text:
            return NO_MONEY
        return NOT_VALID if "SPAM" in text else UNQUALIFIED
    return {"1": IN_PROGRESS, "3": IN_PROGRESS, "4": LOST, "5": HIRED,
            "6": NOT_VALID, "7": REFERRED}.get(number, UNKNOWN)


def is_signed(status: str) -> bool:
    """Signed cases are hires with a case opened or signed, not consult-only."""
    text = status.upper()
    return bucket(status) == HIRED and ("CASEOPENED" in text or "SIGNED" in text)
