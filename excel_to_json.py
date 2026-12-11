#!/usr/bin/env python3
"""Convert the Total sheet of the library Excel workbook into ebooks.json."""
import json, sys
from pathlib import Path
import pandas as pd

REQUIRED = ["S.No.", "Title ", "Author", "Edition", "Year", "Publisher",
            "Subject ", "ISBN", "eISBN", "URL's/DOI", "Remarks"]

def value(v):
    if pd.isna(v): return None
    if isinstance(v, (int, float)) and float(v).is_integer(): return int(v)
    s = str(v).strip()
    return s or None

def main():
    if len(sys.argv) < 2:
        print('Usage: python excel_to_json.py "Updated E-Book.xlsx"')
        raise SystemExit(2)
    source = Path(sys.argv[1])
    df = pd.read_excel(source, sheet_name="Total")
    missing = [c for c in REQUIRED if c not in df.columns]
    if missing:
        raise SystemExit("Missing expected columns in Total sheet: " + ", ".join(missing))
    records = []
    for _, row in df.iterrows():
        records.append({
            "sno": value(row["S.No."]), "title": value(row["Title "]),
            "author": value(row["Author"]), "edition": value(row["Edition"]),
            "year": value(row["Year"]), "publisher": value(row["Publisher"]),
            "subject": value(row["Subject "]), "isbn": value(row["ISBN"]),
            "eisbn": value(row["eISBN"]), "doi_url": value(row["URL's/DOI"]),
            "remarks": value(row["Remarks"])
        })
    output = Path(__file__).resolve().parent / "ebooks.json"
    output.write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Updated {output.name} with {len(records):,} records from sheet 'Total'.")

if __name__ == "__main__":
    main()
