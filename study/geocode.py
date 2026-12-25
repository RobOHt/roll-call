"""Looks up the Census block group of every address with the Census Bureau's batch geocoder.

Usage: python study/geocode.py DATA_FOLDER
"""

import concurrent.futures
import csv
import io
import subprocess
import sys
import time
from pathlib import Path

import polars as pl

URL = "https://geocoding.geo.census.gov/geocoder/geographies/addressbatch"
BATCH = 1000


def look_up(batch):
    lines = io.StringIO()
    writer = csv.writer(lines)
    writer.writerows([p["id"], p["street"], p["city"], p["state"], p["zip"]] for p in batch)
    command = ["curl", "-sS", "-m", "600", URL]
    command += ["--form", "addressFile=@-;filename=addresses.csv;type=text/csv"]
    command += ["--form-string", "benchmark=Public_AR_Census2020"]
    command += ["--form-string", "vintage=Census2020_Census2020"]
    for attempt in range(5):
        reply = subprocess.run(command, input=lines.getvalue().encode(), capture_output=True).stdout
        rows = list(csv.reader(io.StringIO(reply.decode("utf-8", "replace"))))
        if len(rows) >= len(batch):
            return rows
        time.sleep(3 * (attempt + 1))
    raise SystemExit("the geocoder did not answer")


def main(folder):
    people = list(csv.DictReader(open(folder / "people.csv", encoding="utf-8")))
    batches = [people[i : i + BATCH] for i in range(0, len(people), BATCH)]
    found = []
    with concurrent.futures.ThreadPoolExecutor(8) as pool:
        for rows in pool.map(look_up, batches):
            for r in rows:  # state, county, tract and block, and a block starts with its group
                matched = len(r) >= 12 and r[2] == "Match"
                found.append((r[0], r[8] + r[9] + r[10] + r[11][:1] if matched else None))
    places = pl.DataFrame(found, schema=["id", "block_group"], orient="row").unique("id")
    placed = pl.DataFrame(people).join(places, on="id", how="left").sort("id")
    placed = placed.with_columns(tract=pl.col("block_group").str.slice(0, 11))
    placed.write_parquet(folder / "placed.parquet")
    print(f"{placed['block_group'].null_count():,} of {placed.height:,} without a block group")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
