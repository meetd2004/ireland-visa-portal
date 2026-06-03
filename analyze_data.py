import json
import os

filepath = os.path.join(os.path.dirname(__file__), "visa_data.json")
with open(filepath, "r", encoding="utf-8") as f:
    data = json.load(f)

print(f"Total rows: {len(data)}")

types = set()
statuses = set()
years = set()

for row in data:
    types.add(row.get("Type"))
    statuses.add(row.get("Status"))
    for k in row.keys():
        if k.isdigit():
            years.add(k)

print("\nUnique Types:")
for t in sorted(list(types)):
    print(f"- {t}")

print("\nUnique Statuses:")
for s in sorted(list(statuses)):
    print(f"- {s}")

print("\nYears covered:", sorted(list(years)))

print("\nExample rows for different combinations of Type and Status:")
combinations = {}
for row in data:
    combo = (row.get("Type"), row.get("Status"))
    if combo not in combinations:
        combinations[combo] = row

for (t, s), example in combinations.items():
    print(f"\nType: {t} | Status: {s}")
    print(f"  Nationality: {example.get('Nationality')}")
    print(f"  Data: " + ", ".join([f"{y}: {example.get(y)}" for y in sorted(list(years)) if y in example]))
