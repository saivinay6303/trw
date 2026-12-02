
import csv
import json
import hashlib
import shutil
import urllib.request
from pathlib import Path
from datetime import datetime

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"

CSV_FILE = DATA_DIR / "synthetic_demo_crime_data.csv"

API_BASE = "https://india-lgd-index-api.vercel.app/v1"

# Match the state names already used by your Flask app.
APP_STATES = [
    "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar",
    "Chhattisgarh", "Goa", "Gujarat", "Haryana",
    "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala",
    "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya",
    "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan",
    "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
    "Uttar Pradesh", "Uttarakhand", "West Bengal",
    "Andaman and Nicobar Islands", "Chandigarh",
    "Dadra and Nagar Haveli and Daman and Diu", "Delhi",
    "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry"
]

def normalize(name):
    name = str(name).strip().casefold()

    if name.startswith("the "):
        name = name[4:]

    return name


def fetch_json(endpoint):
    url = API_BASE + endpoint

    request = urllib.request.Request(
        url,
        headers={"User-Agent": "IndiaCrimeHotspotDemo/1.0"}
    )

    with urllib.request.urlopen(request, timeout=30) as response:
        return json.loads(response.read().decode("utf-8"))


def synthetic_cases(state, district, category, year):
    """
    Deterministic demonstration numbers.
    These are NOT official crime statistics.
    """
    key = f"{state}|{district}|{category}|{year}"

    digest = hashlib.sha256(
        key.encode("utf-8")
    ).hexdigest()

    return 5 + (int(digest[:8], 16) % 146)


def main():

    if not CSV_FILE.exists():
        raise FileNotFoundError(
            f"Existing dataset not found: {CSV_FILE}"
        )

    DATA_DIR.mkdir(exist_ok=True)

    # Preserve existing years and crime categories.
    with open(CSV_FILE, "r", encoding="utf-8-sig", newline="") as f:
        old_rows = list(csv.DictReader(f))

    years = sorted({
        int(row["year"]) for row in old_rows
    })

    categories = sorted({
        row["category"].strip() for row in old_rows
    })

    if not years or not categories:
        raise ValueError(
            "Could not read existing years or crime categories."
        )

    print("Downloading state directory...")

    states_response = fetch_json("/states")

    if not states_response.get("success"):
        raise RuntimeError("State directory download failed.")

    states = states_response["data"]

    print("Downloading district directory...")

    districts_response = fetch_json("/districts")

    if not districts_response.get("success"):
        raise RuntimeError("District directory download failed.")

    districts = districts_response["data"]

    source_date = districts_response.get("meta", {}).get(
        "source_date", "Unknown"
    )

    if len(districts) < 500:
        raise RuntimeError(
            "District download appears incomplete. "
            "Original CSV has not been changed."
        )

    # Convert downloaded state names to the names used in app.py.
    app_state_lookup = {
        normalize(name): name for name in APP_STATES
    }

    state_code_lookup = {}

    for item in states:

        api_name = item["name"]
        code = str(item["code"])

        app_name = app_state_lookup.get(
            normalize(api_name)
        )

        if app_name:
            state_code_lookup[code] = app_name

    # Check that all states and UTs were recognized.
    missing_states = sorted(
        set(APP_STATES) - set(state_code_lookup.values())
    )

    if missing_states:
        raise RuntimeError(
            "Some states/UTs could not be matched: "
            + ", ".join(missing_states)
            + ". Original CSV has not been changed."
        )

    # Build rows using actual district names.
    output_rows = []
    seen = set()

    for item in districts:

        state_code = str(item["state_code"])

        if state_code not in state_code_lookup:
            continue

        state_name = state_code_lookup[state_code]
        district_name = item["name"].strip()

        if not district_name:
            continue

        identity = (state_name, district_name.casefold())

        if identity in seen:
            continue

        seen.add(identity)

        for year in years:

            for category in categories:

                cases = synthetic_cases(
                    state_name,
                    district_name,
                    category,
                    year
                )

                output_rows.append({
                    "state": state_name,
                    "year": year,
                    "category": category,
                    "cases": cases,
                    "district": district_name,

                    # No coordinates are invented.
                    "latitude": "",
                    "longitude": ""
                })

    if not output_rows:
        raise RuntimeError(
            "No district records were generated."
        )

    # Create a backup before replacing the dataset.
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

    backup_file = DATA_DIR / (
        f"synthetic_demo_crime_data_backup_{timestamp}.csv"
    )

    shutil.copy2(CSV_FILE, backup_file)

    # Write to a temporary file first.
    temporary_file = DATA_DIR / "district_dataset_temp.csv"

    columns = [
        "state", "year", "category", "cases",
        "district", "latitude", "longitude"
    ]

    with open(
        temporary_file,
        "w",
        encoding="utf-8-sig",
        newline=""
    ) as f:

        writer = csv.DictWriter(
            f,
            fieldnames=columns
        )

        writer.writeheader()
        writer.writerows(output_rows)

    # Replace the original only after successful generation.
    temporary_file.replace(CSV_FILE)

    unique_districts = {
        (row["state"], row["district"])
        for row in output_rows
    }

    print("\nSUCCESS!")
    print("--------------------------------")
    print("Source snapshot:", source_date)
    print("States and UTs:", len(state_code_lookup))
    print("Actual district names:", len(unique_districts))
    print("Years:", years)
    print("Crime categories:", categories)
    print("Generated rows:", len(output_rows))
    print("Backup:", backup_file)
    print("Updated:", CSV_FILE)
    print("--------------------------------")
    print("Crime counts are SYNTHETIC demo values.")
    print("No official crime statistics were downloaded.")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("\nERROR:", error)
        print("Your original CSV was not intentionally replaced.")
