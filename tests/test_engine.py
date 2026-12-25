"""The recorded examples still come out of the files that the page loads.

    uv run --python 3.12 --with polars==1.18.0 --with numpy==2.0.2 --with pytest pytest tests/test_engine.py
"""

import json
import sys
import zipfile
from pathlib import Path

import pytest

ROOT = Path(__file__).parent.parent
ENGINE = ROOT / "public" / "engine"
EXAMPLES = json.loads((ROOT / "src" / "examples.json").read_text())
sys.path.insert(0, str(ENGINE))
import bridge  # noqa: E402


@pytest.fixture(scope="module")
def engine(tmp_path_factory):
    folder = tmp_path_factory.mktemp("copies")
    zipfile.ZipFile(ENGINE / "copies.zip").extractall(folder)
    names = json.loads((ENGINE / "name_model.json").read_text())
    return bridge.load(folder, ENGINE / "tables"), bridge.RecordedNameModel(names)


@pytest.mark.parametrize("example", EXAMPLES, ids=lambda e: f"{e['asked']['last']}-{e['asked']['block_group'] or e['asked']['tract'] or 'zip'}")
def test_example(engine, example):
    copies, model = engine
    said = bridge.ask_both(copies, example["asked"], model)
    for copy, models in example["said"].items():
        for name, want in models.items():
            assert said[copy][name] == (want if want is None else pytest.approx(want, abs=2e-6))


def test_the_fix_leaves_nobody_without_an_answer():
    assert all(all(e["said"]["fixed"].values()) for e in EXAMPLES)


def test_a_name_that_was_not_recorded_says_so(engine):
    copies, model = engine
    person = {"first": "José", "last": "Peña", "zcta": "78702", "tract": None, "block_group": None}
    said = bridge.ask_both(copies, person, model)
    assert said["original"]["bisg"] is None
    assert said["fixed"]["bisg"][2] > 0.8
    assert said["fixed"]["predict_race"] == "not recorded"
