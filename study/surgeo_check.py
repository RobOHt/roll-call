# /// script
# requires-python = "==3.10.*"
# dependencies = ["surgeo==1.1.2", "pandas<2", "numpy<2"]
# ///
"""What surgeo, another open source package for this, says about accented names.

    uv run study/surgeo_check.py
"""

import pandas as pd
import surgeo

names = pd.Series(["Garcia", "García", "Nguyen", "Nguyễn", "O'Brien", "O’Brien"])
odds = surgeo.SurgeoModel().get_probabilities(names, pd.Series(["33130"] * len(names)))
print(pd.concat([names.rename("typed"), odds[["white", "black", "api", "hispanic"]].round(3)], axis=1))
