"""Download SPL's PSU Tier List as CSV.

Uses the Google Sheets ``gviz`` CSV export endpoint rather than scraping the
``htmlview`` page. The htmlview endpoint now returns a Google Drive viewer
wrapper instead of the raw table, which silently broke the old parser. The
gviz endpoint returns clean CSV with a stable column layout and needs no
HTML parsing (and therefore no third-party dependencies).

A library for ``snapshot.py --refresh``, the only way to update sheet data.
"""

import csv
import io
import logging
import urllib.request

from parse_tier_list import validate_header

logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")

SHEET_ID = "1akCHL7Vhzk_EhrpIGkz8zTEvYfLDcaSpZRB6Xt6JWkc"
# The canonical, maintained tier-list tabs:
# 1078495601: Proper ratings
# 931697732: Full List (With Limited Confidence Ratings)
GID_PROPER = "1078495601"
GID_LIMITED = "931697732"


def get_url(gid):
    return f"https://docs.google.com/spreadsheets/d/{SHEET_ID}/gviz/tq?tqx=out:csv&gid={gid}"


def fetch(url, timeout=30):
    """Return the sheet CSV as text, raising on an obviously-wrong response."""
    logging.info("Downloading from %s ...", url)
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=timeout) as response:
        content = response.read().decode("utf-8-sig")

    # The failure mode (auth wall / Drive wrapper) returns an HTML document.
    # A valid CSV export starts with the header row containing these labels.
    head = content[:2000]
    if head.lstrip().lower().startswith("<!doctype") or "<html" in head.lower():
        raise ValueError(
            "Got an HTML page, not CSV - the sheet may be private or the endpoint changed."
        )
    if "Brand" not in head or "Tier" not in head:
        raise ValueError("CSV header is missing expected 'Brand'/'Tier' columns.")
    validate_header(next(csv.reader(io.StringIO(content)), []))
    return content
