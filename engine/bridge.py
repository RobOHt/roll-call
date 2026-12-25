"""Asks both copies of pyethnicity about one person.

The page loads this file into Pyodide, which is Python in the browser. engine/build.py and
tests/test_engine.py run the same file with normal Python.
"""

import importlib
import json
import sys
import types
from pathlib import Path

import polars as pl

GROUPS = ["asian", "black", "hispanic", "white"]
TABLES = [
    "prob_race_given_last_name",
    "prob_first_name_given_race",
    "prob_zcta_given_race_2020",
    "prob_tract_given_race_2020",
    "prob_block_group_given_race_2020",
]


class NotRecorded(Exception):
    """The page has the name model's output for the sample people only."""


class RecordedNameModel:
    def __init__(self, answers):
        self.answers = answers

    def get_inputs(self):
        return [types.SimpleNamespace(name="names")]

    def run(self, _, input_feed):
        said = [self.answers.get(encode(row)) for row in input_feed["names"]]
        if None in said:
            raise NotRecorded
        return [said]


def encode(row):
    return " ".join(str(int(n)) for n in row)


def stand_ins():
    """What a browser lacks. None of it decides an answer.

    onnxruntime runs the name model, which the page replaces with its recorded output.
    requests downloads missing files, tqdm draws a progress bar and cutils splits a list.
    """

    class NoBar:
        def __init__(self, **_): ...
        def __enter__(self): return self
        def __exit__(self, *_): ...
        def update(self, _): ...

    onnx = types.ModuleType("onnxruntime")
    onnx.InferenceSession = object
    onnx.get_available_providers = list
    bar = types.ModuleType("tqdm")
    bar.tqdm = NoBar
    cutils = types.ModuleType("cutils")
    cutils.chunk_seq = lambda seq, n: [seq[i : i + n] for i in range(0, len(seq), n)]
    for module in (onnx, bar, cutils, types.ModuleType("requests")):
        sys.modules[module.__name__] = module


def load(folder, tables):
    """Imports FOLDER/original and FOLDER/fixed next to each other."""
    stand_ins()
    # Polars has no Parquet reader in the browser, so the same tables come as Arrow files
    pl.scan_parquet = lambda path: pl.read_ipc(
        Path(tables) / f"{Path(path).stem}.arrow", memory_map=False
    ).lazy()
    sys.path.insert(0, str(folder))
    copies = {}
    for name in ("original", "fixed"):
        data = Path(folder) / name / "data" / "distributions"
        data.mkdir(parents=True, exist_ok=True)
        for table in TABLES:
            (data / f"{table}.parquet").touch()
        copies[name] = importlib.import_module(name)
    return copies


def ask(copy, person, model):
    """The three estimates for one person, each a list of odds, None or 'not recorded'."""
    first, last = [person["first"]], [person["last"]]
    place = {k: [person[k] or None] for k in ("zcta", "tract", "block_group")}
    calls = {
        "bisg": lambda: copy.bisg(last, **place),
        "bifsg": lambda: copy.bifsg(first, last, **place),
        "predict_race": lambda: copy.predict_race(first, last, _model=model, **place),
    }
    said = {}
    for name, call in calls.items():
        try:
            rows = call().select(GROUPS).rows()
        except NotRecorded:
            said[name] = "not recorded"
            continue
        said[name] = None if not rows or None in rows[0] else [round(p, 6) for p in rows[0]]
    return said


def ask_both(copies, person, model):
    return {name: ask(copy, person, model) for name, copy in copies.items()}


def ask_json(copies, person, model):
    return json.dumps(ask_both(copies, json.loads(person), model))
