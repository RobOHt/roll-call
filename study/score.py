"""Compares each copy's best guess with the group that the borrowers reported.

Usage: python study/score.py SAMPLE_FOLDER... > study/results.json
"""

import json
import sys
from pathlib import Path

import polars as pl

GROUPS = ["asian", "black", "hispanic", "white"]
COPIES = ["original", "made_to_run", "fixed"]
NO_PLACE = pl.col("block_group").is_null()
PUERTO_RICO = pl.col("state") == "PR"
EVERYBODY = pl.lit(True)


def best(model):
    """The group with the highest odds, or null without an answer. NaN is no answer either."""
    odds = [pl.col(f"{model}_{g}").fill_nan(None) for g in GROUPS]
    guess = pl.concat_list(odds).list.arg_max()
    guess = guess.replace_strict(dict(enumerate(GROUPS)), default=None, return_dtype=pl.String)
    return pl.when(odds[0].is_not_null()).then(guess).alias(model)


def read(folder, copy):
    return pl.read_parquet(folder / f"scored_{copy}.parquet").with_columns(best("race"), best("bisg"))


def count(loans, model):
    answered = loans.filter(pl.col(model).is_not_null())
    right = int((answered[model] == answered["reported"]).sum())
    return {"loans": loans.height, "answered": answered.height, "right": right}


def largest_change(before, after, model):
    """How far the fix moves an answer that the original already gave."""
    had = before[model].is_not_null()
    columns = [f"{model}_{g}" for g in GROUPS]
    return max((before.filter(had)[c] - after.filter(had)[c]).abs().max() for c in columns)


def compare(copies):
    def each(where, model="race", names=("original", "fixed")):
        return {c: count(copies[c].filter(where), model) for c in names}

    def before_and_after(where):
        """Split by whether the geocoder found the block group"""
        return {"found": each(where & ~NO_PLACE), "not_found": each(where & NO_PLACE)}

    original, fixed = copies["original"], copies["fixed"]
    had = original["race"].is_not_null()
    moved = copies["made_to_run"].filter(had)["race"].ne_missing(original.filter(had)["race"])
    return {
        "different_people": original.unique(["first", "last", "street", "zip"]).height,
        "predict_race": each(EVERYBODY, "race", COPIES),
        "bisg": each(EVERYBODY, "bisg", COPIES),
        "block_group": before_and_after(EVERYBODY),
        "elsewhere": before_and_after(~PUERTO_RICO),
        "puerto_rico": before_and_after(PUERTO_RICO),
        "elsewhere_by_group": {
            g: before_and_after(~PUERTO_RICO & (pl.col("reported") == g)) for g in GROUPS
        },
        "everywhere_by_group": {g: each(pl.col("reported") == g) for g in GROUPS},
        "largest_change_by_the_fix": {
            m: largest_change(original, fixed, m) for m in ("race", "bisg")
        },
        "other_guess_when_made_to_run": int(moved.sum()),
    }


def main(folders):
    out, together = {}, {c: [] for c in COPIES}
    names = {"known": dict.fromkeys(GROUPS, 0), "unknown": dict.fromkeys(GROUPS, 0)}
    for folder in folders:
        copies = {c: read(folder, c) for c in COPIES}
        out[folder.name] = compare(copies)
        for c in COPIES:
            together[c].append(copies[c])
        for kind, counts in json.loads((folder / "names.json").read_text()).items():
            for group, n in counts.items():
                names[kind][group] += n
    # a loan that both samples drew counts once
    together = {c: pl.concat(t).unique("id", keep="first").sort("id") for c, t in together.items()}
    print(json.dumps({"together": compare(together), **out, "first_names": names}, indent=1))


if __name__ == "__main__":
    main([Path(p) for p in sys.argv[1:]])
