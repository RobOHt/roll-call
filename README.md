# Roll Call

Who goes missing when pyethnicity estimates race for a fair lending audit, and a tested fix.

**[Open the page](https://roboht.github.io/roll-call/)** · **[The fix, ready for a pull request](https://github.com/armilla-assurance/pyethnicity/compare/master...RobOHt:pyethnicity:answer-every-row)**

![200 figures, 18 of them empty, next to the headline that one borrower in eleven got no answer](docs/uat/desk-top.png)

## What I found

Outside mortgages, American lenders may generally not ask for an applicant's race, so an audit for bias estimates it from the name and address. [pyethnicity](https://github.com/CangyuanLi/pyethnicity) is an open source package for this, and Armilla keeps [its own copy](https://github.com/armilla-assurance/pyethnicity). I ran that copy (`8b0b84f`) on 39,645 public PPP loans whose owners had reported their race.

Nobody at Armilla wrote these bugs. They come from the original package, whose latest release, 0.0.27, has the first two and does not import on Polars 2 either. I do not know whether Armilla uses the package in its work.

1. **An empty block group means no answer.** I gave `predict_race()` a column for the ZIP code, the tract and the block group. The Census Bureau's geocoder could not place 3,619 of the addresses, so their tract and block group were empty, and all 3,619 came back null although the ZIP code was there. With the fix 44 do. Someone who passes a ZIP code column and nothing else does not have this problem, and neither do `bisg()` and `bifsg()`.
2. **Names with accents have no answer in `bisg()` and `bifsg()`.** Neither do O’Brien and D’Souza with the curly apostrophe that a phone types. The tables only hold A to Z. [surgeo](https://github.com/theonaunheim/surgeo) 1.1.2 does the same ([check](study/surgeo_check.py)).
3. **A quick upgrade to Polars 2 would mix people up.** The package does not import on it. I made a copy with only the errors fixed ([patch](study/made_to_run.patch)), and there `bisg()` drops from 82.8% right to 58.7% without a warning. It multiplies names by places row by row, and [a left join on a lazy frame no longer keeps its rows in order](https://docs.pola.rs/releases/upgrade/2/).

| `predict_race()` on the 39,645 loans | Got an answer | Right, of those |
| --- | --- | --- |
| Armilla's copy, on Polars 1.31 | 36,024 | 86.8% |
| The copy with only the errors fixed, on Polars 2.2 | 39,069 | 70.8% |
| With the fix, on either | 39,601 | 86.9% |

### Who was missing

| Had reported | Address not placed, so no answer | Still none with the fix | Right, of those that came back | Right, of all the others |
| --- | --- | --- | --- | --- |
| Asian | 112 of 1,651 (6.8%) | 2 | 89.1% | 86.3% |
| Black | 1,147 of 17,335 (6.6%) | 9 | 76.4% | 83.8% |
| Hispanic | 339 of 4,503 (7.5%) | 1 | 79.6% | 78.4% |
| White | 1,287 of 14,927 (8.6%) | 6 | 93.5% | 92.5% |
| Anyone in Puerto Rico | 734 of 1,229 (59.7%) | 26 | 98.7% | 99.4% |

The first four rows leave out Puerto Rico. With it, 18.6% of the Hispanic borrowers had no answer, against 6.6% to 8.7% of the other groups. An answer that comes back rests on a larger area than a block group, so it is a little rougher, most of all for Black borrowers. Outside Puerto Rico 84.9% of them are right, against 86.6% of all the others.

## See it yourself

```bash
cat > ask.py <<'END'
import pyethnicity as p
print(p.bisg(["Garcia", "García"], zcta=["33130", "33130"]))
print(p.predict_race(["mark"], ["luo"], zcta=["27101"], tract=["37067000100"], block_group=[None]))
END
uv run --python 3.12 --with polars==1.31.0 --with git+https://github.com/armilla-assurance/pyethnicity ask.py
uv run --python 3.12 --with git+https://github.com/RobOHt/pyethnicity@answer-every-row ask.py
```

The first run has two rows of nulls and the second has none. Leave out `polars==1.31.0` and the first one stops on import.

## The fix

[Three commits](https://github.com/RobOHt/pyethnicity/commits/answer-every-row) on top of `8b0b84f`, each with its own tests.

- **Fall back when a geography is missing.** `_bng()` worked out the fallback from block group to tract to ZIP code and then returned the wrong variable. The final join in `predict_race()` lost the same rows again, because a join never matches a null.
- **Look up accented names by their plain letters.** It runs before anything else touches the name, and O'Hara stays O'Hara.
- **Run on Polars 2 and on Python 3.8.** Every join that the results depend on now keeps its order. pycutils is gone, since it does not import on Python 3.8 and only split a list.

There are 50 new tests. The original fails 24 of them on Polars 1.31. With the fix all pass on Python 3.8, 3.12 and 3.14 and on nine versions of Polars from 1.8 to 2.2. The four tests that the package already had pass too, once they are given the data file that is missing from the repository.

**What changes.** None of the 36,024 answers that these loans already had. Names with accents do change, also where `predict_race()` had an answer, because the name model used to read García as garca.

**What stays as it was.** `bisg()` and `bifsg()` still return each different row once and in any order. Both copies still stop on a missing name, on a pandas or Polars Series without a name, and on `predict_sex_ssa(correct_skew=False)`.

## The page

The page runs both copies of the package in the browser with [Pyodide](https://pyodide.org) 0.27.7, which has Polars 1.18. `engine/build.py` takes the code from the two commits as it is. A browser lacks a few things, and [`engine/bridge.py`](engine/bridge.py) stands in for them. The tables come as Arrow files, because Polars has no Parquet reader there. The neural name model weighs 88 MB, so the page has its recorded output for the six sample people and says so for any other name.

```bash
npm ci && npm run dev        # the page
uv run engine/build.py       # its engine, from the two commits
```

## The study

```bash
python study/sample.py data/one 20261224                        # loans from the public file
python study/people.py data/one 20261224 FIRST_NAMES.parquet    # 20,000 of them
python study/geocode.py data/one                                # their block groups
python study/run.py data/one original                           # with that copy installed
python study/run.py data/one made_to_run                        # Armilla's copy with study/made_to_run.patch
python study/run.py data/one fixed                              # the branch
python study/score.py data/one data/two > study/results.json
```

The second sample has the seed 2. [`study/results.json`](study/results.json) has both samples and the two together, where a loan that is in both counts once. "Right" means that the group with the highest odds is the one that the borrower had reported.

- **Loans and people.** The 39,645 loans went to about 39,200 people, since some had two.
- **Who I left out.** To tell people from businesses I kept names whose first word is in the package's own table of first names. It lacks the first name of 19% of Black and 20% of Asian owners, 10% of Hispanic and 6% of white ones, and some of those are businesses. `bifsg()` has no answer for them, with or without the fix.
- **ZIP codes** stand in for Census ZCTAs, as in the package's own examples.
- **Accents are not measured.** My samples hold 808,167 loans and no accented letter, only eight names with a question mark in the middle of a word.
- **The copy with only the errors fixed** gives other answers on every run, between 58.5% and 59.7% right for `bisg()` in seven runs.

No name or address from the loans is in this repository.

## Tests

`npm test` takes every number in the text of the page and of this file and looks it up in `study/results.json`, or in a short list of versions and dates. `tests/test_engine.py` runs the page's engine in normal Python and compares it with the recorded examples. `node tests/uat.mjs ADDRESS` walks through the page in Chrome, on a phone screen and in Safari's engine, and the pictures in [docs/uat](docs/uat) come from the published page. [GitHub Actions](https://github.com/RobOHt/roll-call/actions) runs the 50 tests of the fix on Linux as well.

## My first version was wrong

On December 22 I published a page called Armilla Eval Rail with a patch for the first problem. The patch repaired half of it. It also threw away the letter before an apostrophe, so D'Souza was looked up as Souza, and the estimate moved from Asian to white. The rest of that page was a mock-up of an insurance product, with numbers that I had made up. This repository replaces it, and the old links lead here.

## Licence

My code is under the [MIT licence](LICENSE). The files in `public/engine` come from pyethnicity by Cangyuan Li and from Armilla's copy, which are [MIT](public/engine/LICENSE-pyethnicity) as well. This is my own project, and Armilla did not commission or endorse it.
