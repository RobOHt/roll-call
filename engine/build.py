# /// script
# requires-python = "==3.12.*"
# dependencies = ["polars==1.18.0", "numpy==2.0.2", "onnxruntime==1.20.1"]
# ///
"""Writes public/engine, everything the page needs to run both copies of the package.

    uv run engine/build.py

Polars, NumPy and Python are the versions that Pyodide 0.27.7 has.
"""

import io
import json
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

import onnxruntime
import polars as pl

HERE = Path(__file__).parent
OUT = HERE.parent / "public" / "engine"
COPIES = {
    "original": ("https://github.com/armilla-assurance/pyethnicity", "8b0b84f"),
    "fixed": ("https://github.com/RobOHt/pyethnicity", "705cb7a"),
}
sys.path.insert(0, str(HERE))
import bridge  # noqa: E402


class Recorder(bridge.RecordedNameModel):
    """Runs the real name model and keeps what it says."""

    def __init__(self, file):
        super().__init__({})
        self.model = onnxruntime.InferenceSession(file, providers=["CPUExecutionProvider"])
        self.input = self.model.get_inputs()[0].name

    def run(self, _, input_feed):
        said = self.model.run(None, {self.input: input_feed["names"]})[0]
        for row, odds in zip(input_feed["names"], said):
            self.answers[bridge.encode(row)] = [float(p) for p in odds]
        return [said]


def fetch(name, folder):
    """The package's code at one commit, without its data, and the folder it came from."""
    url, commit = COPIES[name]
    clone = folder / f"{name}-clone"
    subprocess.run(["git", "clone", "-q", url, str(clone)], check=True)
    subprocess.run(["git", "-C", str(clone), "checkout", "-q", commit], check=True)
    source = clone / "src" / "pyethnicity"
    for file in source.rglob("*.py"):
        target = folder / "copies" / name / file.relative_to(source)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(file, target)
    shutil.copy(clone / "LICENSE", folder / "copies" / name / "LICENSE")
    return source


def zipped(folder):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for file in sorted(folder.rglob("*")):
            if file.suffix == ".py" or file.name == "LICENSE":
                info = zipfile.ZipInfo(str(file.relative_to(folder)), (2026, 12, 24, 0, 0, 0))
                z.writestr(info, file.read_bytes(), zipfile.ZIP_DEFLATED)
    return out.getvalue()


def main():
    people = json.loads((HERE / "people.json").read_text())
    tables = OUT / "tables"
    shutil.rmtree(OUT, ignore_errors=True)
    tables.mkdir(parents=True)

    with tempfile.TemporaryDirectory() as temporary:
        folder = Path(temporary)
        source = fetch("original", folder)
        fetch("fixed", folder)

        # The tract and block group tables only keep the counties of the sample people
        counties = [p["tract"][:5] for p in people]
        for name in bridge.TABLES:
            table = pl.read_parquet(source / "data" / "distributions" / f"{name}.parquet")
            for column in ("tract", "block_group"):
                if column in table.columns:
                    table = table.filter(pl.col(column).str.slice(0, 5).is_in(counties))
            table.write_ipc(tables / f"{name}.arrow", compression="zstd")

        (OUT / "copies.zip").write_bytes(zipped(folder / "copies"))
        copies = bridge.load(folder / "copies", tables)
        model = Recorder(source / "data" / "models" / "first_last.onnx")
        examples = []
        for person in people:
            spellings = {(person["first"], person["last"]), tuple(person["plain"])}
            for first, last in sorted(spellings):
                for found in ("block group", "tract", "zip"):
                    asked = {
                        "first": first,
                        "last": last,
                        "zcta": person["zcta"],
                        "tract": person["tract"] if found != "zip" else None,
                        "block_group": person["block_group"] if found == "block group" else None,
                    }
                    examples.append({"asked": asked, "said": bridge.ask_both(copies, asked, model)})

        shutil.copy(folder / "copies" / "original" / "LICENSE", OUT / "LICENSE-pyethnicity")

    shutil.copy(HERE / "bridge.py", OUT / "bridge.py")
    (OUT / "name_model.json").write_text(json.dumps(model.answers))
    (HERE.parent / "src" / "examples.json").write_text(json.dumps(examples, ensure_ascii=False, indent=1))
    size = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file())
    print(f"{len(examples)} examples, {len(model.answers)} recorded names, {size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
