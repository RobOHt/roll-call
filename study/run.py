"""Scores the 20,000 people with whichever copy of pyethnicity is installed.

Usage: python study/run.py DATA_FOLDER NAME

The name model is slow, so its output is kept in DATA_FOLDER/name_model.npz after the first run.
Everything after the name model is the package's own code.
"""

import sys
from pathlib import Path

import numpy as np
import polars as pl

import pyethnicity
from pyethnicity._ml_models import MODEL_LOADER

GROUPS = ["asian", "black", "hispanic", "white"]
PERSON = ["last", "zip", "tract", "block_group"]


class NameModel:
    """The package's own model, remembering what it has already answered."""

    def __init__(self, file):
        self.file, self.known = file, {}
        if file.exists():
            saved = np.load(file)
            self.known = {k.tobytes(): v for k, v in zip(saved["asked"], saved["said"])}

    def get_inputs(self):
        return [type("Input", (), {"name": "names"})]

    def run(self, _, input_feed):
        asked = input_feed["names"]
        new = [i for i, row in enumerate(asked) if row.tobytes() not in self.known]
        if new:
            model = MODEL_LOADER.load("first_last")
            said = model.run(None, {model.get_inputs()[0].name: asked[new]})[0]
            self.known.update({asked[i].tobytes(): row for i, row in zip(new, said)})
        return [np.stack([self.known[row.tobytes()] for row in asked])]

    def save(self):
        asked = np.stack([np.frombuffer(k, dtype=np.float32) for k in self.known])
        np.savez_compressed(self.file, asked=asked, said=np.stack(list(self.known.values())))


def key(columns):
    text = [pl.col(c).cast(pl.String).fill_null("-") for c in columns]
    return pl.concat_str(text, separator="|").alias("key")


def main(folder, name):
    people = pl.read_parquet(folder / "placed.parquet").sort("id")
    first, last = people["first"].to_list(), people["last"].to_list()
    place = {
        "zcta": people["zip"].to_list(),
        "tract": people["tract"].to_list(),
        "block_group": people["block_group"].to_list(),
    }
    model = NameModel(folder / "name_model.npz")
    race = pyethnicity.predict_race(first, last, _model=model, **place)
    model.save()
    assert race["last_name"].to_list() == last, "rows moved"

    # bisg() returns each different row once, in any order
    bisg = pyethnicity.bisg(last, **place).with_columns(key(["last_name", *place]))
    bisg = bisg.select("key", *[pl.col(g).alias(f"bisg_{g}") for g in GROUPS])
    scored = people.with_columns(*[race[g].alias(f"race_{g}") for g in GROUPS])
    scored = scored.with_columns(key(PERSON)).join(bisg, on="key", how="left").sort("id")
    assert scored.height == people.height
    scored.write_parquet(folder / f"scored_{name}.parquet")
    empty = scored["race_asian"].null_count()
    print(f"{name}: Polars {pl.__version__}, predict_race gave no answer for {empty:,}")


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2])
