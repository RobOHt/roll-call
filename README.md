# Roll Call

Who goes missing when pyethnicity estimates race for a fair lending audit, and a tested fix.

**[Open the page](https://roboht.github.io/roll-call/)** · **[The fix, ready for a pull request](https://github.com/armilla-assurance/pyethnicity/compare/master...RobOHt:pyethnicity:answer-every-row)**

![200 figures, 18 of them empty, next to the headline that one borrower in eleven got no answer](docs/uat/desk-top.png)

## What I found

Most American lenders may not ask for an applicant's race, so an audit for bias estimates it from the name and address. [pyethnicity](https://github.com/CangyuanLi/pyethnicity) is an open source package for this, and Armilla keeps [its own copy](https://github.com/armilla-assurance/pyethnicity). I ran that copy (`8b0b84f`) on 39,645 people with public PPP loans who had reported their race.

| `predict_race()` | Got an answer | Right, of those |
| --- | --- | --- |
| Armilla's copy on Polars 1.31 | 36,026 | 86.8% |
| Only its Polars 2 errors fixed, on Polars 2.2 | 39,071 | 70.8% |
| With the fix, on either | 39,601 | 86.9% |

1. **Without a block group there is no answer.** The Census Bureau's geocoder could not place 3,619 of the addresses. `predict_race()` returned null for every one of them although it had the ZIP code, and for nobody else. With the fix 44 are left, and 87.7% of the answers that came back are right. No other answer changes.
2. **Names with accents have no answer in `bisg()` and `bifsg()`.** Neither do O’Brien and D’Souza with the curly apostrophe that a phone types. The tables only hold A to Z. [surgeo](https://github.com/theonaunheim/surgeo) 1.1.2 does the same ([check](study/surgeo_check.py)).
3. **Polars 2 would mix people up.** The package does not import on it. Fix only what raises an error, and `bisg()` drops from 82.8% right to 58.7% without a warning, because it multiplies names by places row by row and [a left join no longer keeps its rows in order](https://docs.pola.rs/releases/upgrade/2/).

Nobody at Armilla wrote these bugs. The first two are also in the original author's latest release, 0.0.27, which does not import on Polars 2 either. I do not know whether Armilla uses the package in its assessments.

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

There are 49 new tests. The original fails 23 of them on Polars 1.31. With the fix all pass on Python 3.8, 3.12 and 3.14 and on nine versions of Polars from 1.8 to 2.2. The four tests that the package already had pass too, once they are given the data file that is missing from the repository.

## The page

The page runs both copies of the package in the browser with [Pyodide](https://pyodide.org) 0.27.7, which has Polars 1.18. `engine/build.py` takes the code from the two commits as it is. A browser lacks a few things, and [`engine/bridge.py`](engine/bridge.py) stands in for them. The tables come as Arrow files, because Polars has no Parquet reader there. The neural name model weighs 88 MB, so the page has its recorded output for the six sample people and says so for any other name.

```bash
npm ci && npm run dev        # the page
uv run engine/build.py       # its engine, from the two commits
```

## The study

```bash
python study/sample.py data/one 20261224                        # loans from the public file
python study/people.py data/one 20261224 FIRST_NAMES.parquet    # 20,000 people
python study/geocode.py data/one                                # their block groups
python study/run.py data/one original                           # with that copy installed
python study/score.py data/one data/two > study/results.json
```

The second sample has the seed 2. [`study/results.json`](study/results.json) has both samples and the two together, where a loan that is in both counts once. "Right" means that the group with the highest odds is the one that the person reported.

- **Who is in it.** Single owners who reported a race or Hispanic origin, and whose first name is in the package's table. That leaves out most businesses, and also people with rare first names.
- **Puerto Rico.** The geocoder failed for 60% of the people there. Elsewhere it failed for 7.5%, and for between 6.6% and 8.6% of every group, so on the mainland the gap does not single anyone out.
- **ZIP codes** stand in for Census ZCTAs, as in the package's own examples.
- **Accents are not measured.** My samples hold 808,167 loans and no accented letter, only eight names with a question mark in the middle of a word.
- **The middle row of the table** is a copy that I made to see what an upgrade would do. Nobody has published it. It gives other answers on every run, between 58.5% and 59.7% right for `bisg()` in seven runs.

No name or address from the loans is in this repository.

## Tests

`npm test` checks every number on the page and here against `study/results.json`. `tests/test_engine.py` runs the page's engine in normal Python and compares it with the recorded examples. `node tests/uat.mjs ADDRESS` walks through the page in Chrome, on a phone screen and in Safari's engine, and the pictures in [docs/uat](docs/uat) come from the published page. [GitHub Actions](https://github.com/RobOHt/roll-call/actions) runs the 49 tests of the fix on Linux as well.

## My first version was wrong

On December 22 I published a page called Armilla Eval Rail with a patch for the first problem. The patch repaired half of it. It also threw away the letter before an apostrophe, so D'Souza was looked up as Souza, and the estimate moved from Asian to white. The rest of that page was a mock-up of an insurance product, with numbers that I had made up. This repository replaces it, and the old links lead here.

## Licence

My code is under the [MIT licence](LICENSE). The files in `public/engine` come from pyethnicity by Cangyuan Li and from Armilla's copy, which are [MIT](public/engine/LICENSE-pyethnicity) as well. This is my own project, and Armilla did not commission or endorse it.
