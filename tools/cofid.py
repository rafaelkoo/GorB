"""Turn the official UK food table into data/cofid.json for the Food page.

Source: McCance and Widdowson's The Composition of Foods Integrated Dataset 2021 (gov.uk),
Open Government Licence v3.0. Usage: python3 tools/cofid.py <the .xlsx file>
"""
import json, re, sys
from pathlib import Path
from openpyxl import load_workbook

def num(v):
    s = str(v if v is not None else '').strip()
    if s.lower() in ('tr', 'trace'): return 0.0          # trace amounts
    try: return float(s)
    except ValueError: return None                       # N = present but not measured, or blank

wb = load_workbook(sys.argv[1], read_only=True, data_only=True)
name = next(n for n in wb.sheetnames if 'proximate' in n.lower())
rows = wb[name].iter_rows(values_only=True)
head = [str(h or '').strip().lower() for h in next(rows)]
col = lambda *want: next(i for i, h in enumerate(head) if all(w in h for w in want))
C = dict(code=col('food code'), name=col('food name'), kcal=col('energy', 'kcal'), p=col('protein'), c=col('carbohydrate'), f=col('fat'))
foods, skipped = [], 0
for r in rows:
    code, title = str(r[C['code']] or '').strip(), str(r[C['name']] or '').strip()
    if not re.match(r'^\d', code) or not title: continue  # the unit rows under the headings
    k, p, c, f = (num(r[C[x]]) for x in ('kcal', 'p', 'c', 'f'))
    if k is None or p is None: skipped += 1; continue
    foods.append([code, title, round(k), round(p, 1), round(c or 0, 1), round(f or 0, 1)])
out = Path(__file__).resolve().parent.parent / 'data' / 'cofid.json'
out.parent.mkdir(exist_ok=True)
out.write_text(json.dumps({'source': "McCance and Widdowson's The Composition of Foods Integrated Dataset 2021, Open Government Licence v3.0", 'per': '100 g', 'foods': foods}, ensure_ascii=False, separators=(',', ':')))
print(len(foods), 'foods,', skipped, 'left out (no energy or protein value),', out.stat().st_size // 1024, 'KB')
