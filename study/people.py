"""Picks 20,000 of the loans: single owners who reported a race or Hispanic origin.

A name counts as a person's if its first word is in the package's own table of first names. That
leaves out people with rare first names, and names.json says how many of each group.

Usage: python study/people.py DATA_FOLDER SEED FIRST_NAMES.parquet
FIRST_NAMES is the package's own data/distributions/prob_first_name_given_race.parquet.
"""

import json
import re
import sys
from collections import Counter
from pathlib import Path

import polars as pl

HOW_MANY = 20_000
ONE_OWNER = ["Sole Proprietorship", "Self-Employed Individuals", "Independent Contractors"]
SUFFIXES = {"JR", "SR", "II", "III", "IV", "JR.", "SR."}
PARTICLES = set("DE LA DEL LAS LOS VAN VON DER DEN ST ST. DA DI LE EL AL MC SAN SANTA DOS DU".split())
BUSINESS = re.compile(
    r"\b(LLC|INC|CORP|CO|SERVICES?|SALON|TRUCKING|CLEANING|FARMS?|CONSTRUCTION|DBA|THE|AND|OF|TAXI|"
    r"HAIR|BEAUTY|AUTO|SHOP|STORE|REALTY|GROUP|STUDIO|DESIGNS?|CONSULTING|TRANSPORT\w*|LOGISTICS|"
    r"RESTAURANT|CAFE|NAILS?|MUSIC|ART|FITNESS|ENTERPRISES?|SOLE|PROPRIETOR)\b"
)

hispanic = pl.col("Ethnicity") == "Hispanic or Latino"
other = pl.col("Ethnicity") == "Not Hispanic or Latino"
REPORTED = (
    pl.when(hispanic)
    .then(pl.lit("hispanic"))
    .when(other & (pl.col("Race") == "White"))
    .then(pl.lit("white"))
    .when(other & (pl.col("Race") == "Black or African American"))
    .then(pl.lit("black"))
    .when(other & (pl.col("Race") == "Asian"))
    .then(pl.lit("asian"))
)


def split(name):
    """'WASHINGTON, JAMES A' -> ('JAMES', 'WASHINGTON'). None if it does not look like a person."""
    name = re.sub(r"\s+", " ", (name or "").strip().upper())
    if not re.fullmatch(r"[A-Z' .,\-]+", name) or BUSINESS.search(name):
        return None
    if name.count(",") == 1 and name.split(",")[1].strip() not in SUFFIXES:
        last, first = name.split(",")
        name = f"{first.strip()} {last.strip()}"
    parts = [p.strip(",") for p in name.split() if p.strip(",.")]
    while parts and parts[-1] in SUFFIXES:
        parts.pop()
    if not 2 <= len(parts) <= 5:
        return None
    at = len(parts) - 1
    while at > 1 and parts[at - 1] in PARTICLES:
        at -= 1
    first, last = parts[0], " ".join(parts[at:])
    if len(first.strip(".")) < 2 or len(last.replace(".", "")) < 2:
        return None
    return first, last


def main(folder, seed, first_names):
    known = set(pl.read_parquet(first_names)["name"])
    loans = pl.read_csv(folder / "loans.csv", infer_schema_length=0)
    reported = (
        loans.filter(pl.col("BusinessType").is_in(ONE_OWNER))
        .with_columns(REPORTED.alias("reported"))
        .drop_nulls("reported")
    )
    rows, names = [], {"known": Counter(), "unknown": Counter()}
    for loan in reported.iter_rows(named=True):
        name = split(loan["BorrowerName"])
        zip_code = (loan["BorrowerZip"] or "")[:5]
        street = (loan["BorrowerAddress"] or "").strip()
        usable = re.fullmatch(r"\d{5}", zip_code) and len(street) >= 4 and loan["BorrowerState"]
        if not name or not usable or street.upper() == "NONE":
            continue
        in_table = name[0].strip(".") in known
        names["known" if in_table else "unknown"][loan["reported"]] += 1
        if in_table:
            city = (loan["BorrowerCity"] or "").strip()
            rows.append((loan["LoanNumber"], *name, loan["reported"], street, city, loan["BorrowerState"], zip_code))

    columns = ["id", "first", "last", "reported", "street", "city", "state", "zip"]
    people = pl.DataFrame(rows, schema=columns, orient="row").unique("id").sort("id")
    people.sample(HOW_MANY, seed=seed, shuffle=True).write_csv(folder / "people.csv")
    (folder / "names.json").write_text(json.dumps(names))
    odd = loans.filter(pl.col("BorrowerName").str.contains(r"[A-Z]\?[A-Z]"))["BorrowerName"]
    print(f"{loans.height:,} loans, {reported.height:,} single owners who reported, {people.height:,} usable")
    print(f"names with a non-ASCII letter: {loans['BorrowerName'].str.contains('[^ -~]').sum()}, with a ? inside a word: {odd.len()}")


if __name__ == "__main__":
    main(Path(sys.argv[1]), int(sys.argv[2]), sys.argv[3])
