"""Shows whose place each sample person's estimate was made with.

Usage: python study/mixup.py > study/mixup.json
Run it with a copy that only had its Polars 2 errors fixed. bisg() multiplies the odds for a last
name by the odds for a place, so each answer can be traced back to the place that was used.
"""

import json
from pathlib import Path

import polars as pl

import pyethnicity

GROUPS = ["asian", "black", "hispanic", "white"]
people = json.loads((Path(__file__).parent.parent / "engine" / "people.json").read_text())
names = [p["plain"][1] for p in people]
zips = [p["zcta"] for p in people]


def odds(names, zips):
    table = pyethnicity.bisg(names, zcta=zips)
    return {(r["last_name"], r["zcta"]): [r[g] for g in GROUPS] for r in table.to_dicts()}


together = odds(names, zips)
rows = []
for name, own in zip(names, zips):
    got = together[name, own]
    alone = {z: odds([name], [z])[name, z] for z in zips}
    used = [z for z, a in alone.items() if max(abs(x - y) for x, y in zip(a, got)) < 1e-9]
    rows.append({"name": name, "zip": own, "used": used, "got": got, "should_be": alone[own]})
print(json.dumps({"polars": pl.__version__, "people": rows}, indent=1))
