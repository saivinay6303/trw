# India Crime Trends & Hotspot Explorer

Flask web application with state/UT selection, interactive Leaflet map, filters, CSV import, and Random Forest forecasts from annual aggregate counts.

## Run locally (Windows PowerShell)
```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
python app.py
```
Open http://127.0.0.1:5000

## CSV format
Required headers: `state,year,category,cases`
Optional headers: `district,latitude,longitude`
Use `data/csv_template.csv` as a starting template. Importing a CSV switches the dashboard to that dataset; use the reset button to switch back to synthetic demo data.

## Data provenance
The included `synthetic_demo_crime_data.csv` contains clearly fabricated illustrative rows across all 28 states and 8 union territories (3 placeholder district labels per state/UT, 2018–2024); it is fabricated demo data and must not be cited as real crime statistics. The application does not bundle official NCRB records or offer a live police feed. Obtain public releases from [NCRB](https://ncrb.gov.in/) or [data.gov.in](https://data.gov.in/), check the release's definitions, year coverage, and licensing, then import a suitably aggregated CSV. Many official tables are aggregate counts rather than geocoded incidents; the map therefore uses approximate state reference coordinates when latitude/longitude are absent.

## Render
Build command: `pip install -r requirements.txt`
Start command: `gunicorn --bind 0.0.0.0:$PORT app:app`
On free hosting, local uploaded files may be lost on restart/redeploy; retain your source CSV elsewhere.

## Responsible use
Forecasts are aggregate trend estimates for areas/categories, not predictions about individuals, accusations, or evidence of crime at a particular location.

## Map troubleshooting
The map offers OpenStreetMap and CARTO base layers. If one tile provider is blocked by your network, use the layer selector in the top-right of the map to switch providers. The app also recalculates the map size after layout changes.
