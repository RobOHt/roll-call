"""Compares each copy's best guess with the group that people reported.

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


def best(model):
    """The group with the highest odds, or null without an answer."""
    guess = pl.concat_list([f"{model}_{g}" for g in GROUPS]).list.arg_max()
    guess = guess.replace_strict(dict(enumerate(GROUPS)), default=None, return_dtype=pl.String)
    return pl.when(pl.col(f"{model}_asian").is_not_null()).then(guess).alias(model)


def read(folder, copy):
    scored = pl.read_parquet(folder / f"scored_{copy}.parquet")
    return scored.with_columns(best("race"), best("bisg"), sample=pl.lit(folder.name))


def count(people, model):
    answered = people.filter(pl.col(model).is_not_null())
    right = int((answered[model] == answered["reported"]).sum())
    return {"people": people.height, "answered": answered.height, "right": right}


def largest_change(before, after, model):
    """How far the fix moves an answer that the original already gave."""
    had = before[model].is_not_null()
    columns = [f"{model}_{g}" for g in GROUPS]
    return max((before.filter(had)[c] - after.filter(had)[c]).abs().max() for c in columns)


def compare(copies):
    def each(where, model="race", names=("original", "fixed")):
        return {c: count(copies[c].filter(where), model) for c in names}

    original, fixed = copies["original"], copies["fixed"]
    had = original["race"].is_not_null()
    moved = copies["made_to_run"].filter(had)["race"].ne_missing(original.filter(had)["race"])
    return {
        "predict_race": each(True, "race", COPIES),
        "bisg": each(True, "bisg", COPIES),
        "without_block_group": each(NO_PLACE),
        "with_block_group": each(~NO_PLACE),
        "puerto_rico": each(PUERTO_RICO),
        "elsewhere": {g: each(~PUERTO_RICO & (pl.col("reported") == g)) for g in GROUPS},
        "largest_change_by_the_fix": {
            m: largest_change(original, fixed, m) for m in ("race", "bisg")
        },
        "other_guess_when_made_to_run": int(moved.sum()),
    }


def main(folders):
    out, together = {}, {c: [] for c in COPIES}
    for folder in folders:
        copies = {c: read(folder, c) for c in COPIES}
        out[folder.name] = compare(copies)
        for c in COPIES:
            together[c].append(copies[c])
    # a loan that both samples drew counts once
    together = {c: pl.concat(t).unique("id", keep="first").sort("id") for c, t in together.items()}
    print(json.dumps({"together": compare(together), **out}, indent=1))


if __name__ == "__main__":
    main([Path(p) for p in sys.argv[1:]])
