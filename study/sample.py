"""Draws a random national sample of PPP loans from the Small Business Administration's public files.

The twelve files hold 4.8 GB, so this reads random 256 KB pieces of them instead.
Usage: python study/sample.py DATA_FOLDER SEED
"""

import concurrent.futures
import csv
import io
import random
import sys
import time
import urllib.request
from pathlib import Path

URL = (
    "https://data.sba.gov/sites/default/files/distribution/"
    "SBA-OCA-2022-07-001/public_up_to_150k_{}_240930.csv"
)
FILES = range(1, 13)
PIECES = 720
PIECE = 256 * 1024


def fetch(url, first=None, last=None, method="GET"):
    headers = {"User-Agent": "Mozilla/5.0"}
    if first is not None:
        headers["Range"] = f"bytes={first}-{last}"
    for attempt in range(4):
        try:
            request = urllib.request.Request(url, headers=headers, method=method)
            with urllib.request.urlopen(request, timeout=60) as reply:
                return reply.headers, reply.read()
        except OSError:
            if attempt == 3:
                raise
            time.sleep(1 + attempt)


def rows_in(piece):
    """The whole lines of one piece. A few files are not in UTF-8."""
    number, start = piece
    raw = fetch(URL.format(number), start, start + PIECE - 1)[1]
    raw = raw[raw.find(b"\n") + 1 : raw.rfind(b"\n")]
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        text = raw.decode("cp1252", "replace")
    return list(csv.reader(io.StringIO(text)))


def main(folder, seed):
    sizes = {
        n: int(fetch(URL.format(n), method="HEAD")[0]["Content-Length"]) for n in FILES
    }
    first_line = fetch(URL.format(1), 0, 4000)[1].decode("utf-8").splitlines()[0]
    header = next(csv.reader([first_line]))

    rng = random.Random(seed)
    pieces = []
    for _ in range(PIECES):  # a larger file is picked more often
        at = rng.randrange(sum(sizes.values()))
        for number, size in sizes.items():
            if at < size:
                break
            at -= size
        pieces.append((number, min(at, size - PIECE)))

    loans = {}
    with concurrent.futures.ThreadPoolExecutor(24) as pool:
        for rows in pool.map(rows_in, pieces):
            loans.update({r[0]: r for r in rows if len(r) == len(header)})

    folder.mkdir(parents=True, exist_ok=True)
    with open(folder / "loans.csv", "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(header)
        writer.writerows(loans.values())
    print(f"{len(loans):,} loans")


if __name__ == "__main__":
    main(Path(sys.argv[1]), int(sys.argv[2]))
