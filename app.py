
from flask import Flask, render_template, request, jsonify
import pandas as pd
import numpy as np
from pathlib import Path

from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    r2_score
)

app = Flask(__name__)

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"

SAMPLE_FILE = DATA_DIR / "synthetic_demo_crime_data.csv"
IMPORTED_FILE = DATA_DIR / "imported_public_data.csv"

app.config["MAX_CONTENT_LENGTH"] = 20 * 1024 * 1024

STATES = [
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

CATEGORIES = [
    "Murder", "Rape", "Kidnapping", "Robbery",
    "Burglary", "Theft", "Cyber Crime", "Other"
]

REQUIRED_COLUMNS = {"state", "year", "category", "cases"}


# =====================================================
# LOAD CRIME DATA
# =====================================================

def load_data():

    DATA_DIR.mkdir(exist_ok=True)

    if IMPORTED_FILE.exists():
        file_path = IMPORTED_FILE
        source = "Imported public dataset"
    else:
        file_path = SAMPLE_FILE
        source = "Synthetic demo data"

    if not file_path.exists():
        raise FileNotFoundError(
            f"Dataset not found: {file_path}"
        )

    df = pd.read_csv(file_path)

    missing = REQUIRED_COLUMNS - set(df.columns)

    if missing:
        raise ValueError(
            "Missing CSV columns: "
            + ", ".join(sorted(missing))
        )

    df["state"] = df["state"].astype(str).str.strip()
    df["category"] = df["category"].astype(str).str.strip()

    df["year"] = pd.to_numeric(
        df["year"], errors="coerce"
    )

    df["cases"] = pd.to_numeric(
        df["cases"], errors="coerce"
    )

    df = df.dropna(
        subset=["year", "cases"]
    )

    df["year"] = df["year"].astype(int)

    df["cases"] = df["cases"].clip(lower=0)

    if "district" not in df.columns:
        df["district"] = "Not specified"

    df["district"] = (
        df["district"]
        .fillna("Not specified")
        .astype(str)
        .str.strip()
    )

    for column in ["latitude", "longitude"]:

        if column not in df.columns:
            df[column] = np.nan

        df[column] = pd.to_numeric(
            df[column], errors="coerce"
        )

    invalid = (
        ~df["latitude"].between(-90, 90)
        | ~df["longitude"].between(-180, 180)
    )

    df.loc[
        invalid,
        ["latitude", "longitude"]
    ] = np.nan

    return df, source


# =====================================================
# COMMON FILTERS
# =====================================================

def apply_common_filters(
    df,
    state="All",
    district="All",
    category="All"
):

    if state != "All":
        df = df[df["state"] == state]

    if district != "All":
        df = df[df["district"] == district]

    if category != "All":
        df = df[df["category"] == category]

    return df


# =====================================================
# HOME PAGE
# =====================================================

@app.route("/")
def index():

    return render_template(
        "index.html",
        states=STATES,
        categories=CATEGORIES
    )


# =====================================================
# DASHBOARD DATA API
# =====================================================

@app.get("/api/data")
def api_data():

    try:

        df, source = load_data()

        selected_state = request.args.get(
            "state", "All"
        )

        selected_district = request.args.get(
            "district", "All"
        )

        selected_category = request.args.get(
            "category", "All"
        )

        selected_year = request.args.get(
            "year", "All"
        )

        district_df = df.copy()

        if selected_state != "All":

            district_df = district_df[
                district_df["state"] == selected_state
            ]

        districts = sorted(
            district_df["district"]
            .dropna()
            .unique()
            .tolist()
        )

        df = apply_common_filters(
            df,
            selected_state,
            selected_district,
            selected_category
        )

        available_years = sorted(
            df["year"].unique().tolist()
        )

        if selected_year != "All":

            df = df[
                df["year"] == int(selected_year)
            ]

        records = df.fillna("").to_dict(
            orient="records"
        )

        return jsonify({

            "source": source,
            "records": records,
            "count": len(records),
            "districts": districts,
            "years": available_years

        })

    except Exception as e:

        return jsonify({
            "error": str(e)
        }), 400


# =====================================================
# ANALYTICS API
# =====================================================

@app.get("/api/analytics")
def api_analytics():

    try:

        df, source = load_data()

        selected_state = request.args.get(
            "state", "All"
        )

        selected_district = request.args.get(
            "district", "All"
        )

        selected_category = request.args.get(
            "category", "All"
        )

        df = apply_common_filters(
            df,
            selected_state,
            selected_district,
            selected_category
        )

        if df.empty:

            return jsonify({

                "source": source,
                "trend": [],
                "categories": [],
                "top_districts": [],
                "states": [],
                "total_cases": 0

            })

        trend = (
            df.groupby("year", as_index=False)["cases"]
            .sum()
            .sort_values("year")
        )

        category_data = (
            df.groupby("category", as_index=False)["cases"]
            .sum()
            .sort_values(
                "cases",
                ascending=False
            )
        )

        district_data = (
            df.groupby(
                ["state", "district"],
                as_index=False
            )["cases"]
            .sum()
            .sort_values(
                "cases",
                ascending=False
            )
            .head(10)
        )

        district_data["label"] = (
            district_data["district"]
            + " ("
            + district_data["state"]
            + ")"
        )

        state_data = (
            df.groupby("state", as_index=False)["cases"]
            .sum()
            .sort_values(
                "cases",
                ascending=False
            )
            .head(10)
        )

        return jsonify({

            "source": source,

            "total_cases": int(
                df["cases"].sum()
            ),

            "trend": trend.to_dict(
                orient="records"
            ),

            "categories": category_data.to_dict(
                orient="records"
            ),

            "top_districts": district_data[
                ["label", "cases"]
            ].to_dict(
                orient="records"
            ),

            "states": state_data.to_dict(
                orient="records"
            )

        })

    except Exception as e:

        return jsonify({
            "error": str(e)
        }), 400


# =====================================================
# CRIME PREDICTION + MODEL EVALUATION
# =====================================================

@app.post("/api/predict")
def predict():

    try:

        df, source = load_data()

        payload = request.get_json(
            silent=True
        ) or {}

        df = apply_common_filters(
            df,
            payload.get("state", "All"),
            payload.get("district", "All"),
            payload.get("category", "All")
        )

        if df.empty:

            return jsonify({
                "error": "No data available for these filters."
            }), 400

        grouped = (
            df.groupby("year", as_index=False)["cases"]
            .sum()
            .sort_values("year")
        )

        if len(grouped) < 4:

            return jsonify({

                "error": (
                    "At least four years of historical "
                    "data are required for model evaluation."
                )

            }), 400

        X = grouped[["year"]]
        y = grouped["cases"]

        # Chronological train/test split
        split_index = max(
            2,
            int(len(grouped) * 0.8)
        )

        X_train = X.iloc[:split_index]
        X_test = X.iloc[split_index:]

        y_train = y.iloc[:split_index]
        y_test = y.iloc[split_index:]

        # Evaluation model
        evaluation_model = RandomForestRegressor(
            n_estimators=150,
            random_state=42
        )

        evaluation_model.fit(
            X_train,
            y_train
        )

        y_pred = evaluation_model.predict(
            X_test
        )

        # Evaluation metrics
        mae = mean_absolute_error(
            y_test,
            y_pred
        )

        mse = mean_squared_error(
            y_test,
            y_pred
        )

        rmse = np.sqrt(mse)

        if len(y_test) >= 2:

            r2 = r2_score(
                y_test,
                y_pred
            )

            r2_value = round(
                float(r2), 4
            )

            r2_percentage = round(
                float(r2) * 100, 2
            )

        else:

            r2_value = None
            r2_percentage = None

        # Final model trained on all historical data
        model = RandomForestRegressor(
            n_estimators=150,
            random_state=42
        )

        model.fit(
            X,
            y
        )

        # Predict next available year
        next_year = int(
            grouped["year"].max()
        ) + 1

        prediction = model.predict(
            pd.DataFrame({
                "year": [next_year]
            })
        )[0]

        return jsonify({

            "year": next_year,

            "predicted_cases": round(
                max(0, float(prediction)), 1
            ),

            "source": source,

            "evaluation": {

                "mae": round(
                    float(mae), 2
                ),

                "mse": round(
                    float(mse), 2
                ),

                "rmse": round(
                    float(rmse), 2
                ),

                "r2_score": r2_value,

                "r2_percentage": r2_percentage,

                "test_years": (
                    X_test["year"].tolist()
                )

            },

            "note": (
                "Model evaluation uses a chronological "
                "historical holdout. The prediction is an "
                "aggregate historical estimate, not an "
                "individual crime risk score. Evaluation "
                "results depend on the dataset used."
            )

        })

    except Exception as e:

        return jsonify({
            "error": str(e)
        }), 400


# =====================================================
# IMPORT PUBLIC CRIME DATA CSV
# =====================================================

@app.post("/api/import")
def import_csv():

    if "file" not in request.files:

        return jsonify({
            "error": "Please select a CSV file."
        }), 400

    file = request.files["file"]

    if not file.filename.lower().endswith(".csv"):

        return jsonify({
            "error": "Only CSV files are supported."
        }), 400

    try:

        df = pd.read_csv(file)

        missing = REQUIRED_COLUMNS - set(df.columns)

        if missing:

            return jsonify({

                "error": (
                    "Required columns missing: "
                    + ", ".join(sorted(missing))
                )

            }), 400

        df["year"] = pd.to_numeric(
            df["year"],
            errors="raise"
        )

        df["cases"] = pd.to_numeric(
            df["cases"],
            errors="raise"
        )

        if (df["cases"] < 0).any():

            return jsonify({
                "error": "Case counts cannot be negative."
            }), 400

        DATA_DIR.mkdir(exist_ok=True)

        df.to_csv(
            IMPORTED_FILE,
            index=False
        )

        return jsonify({

            "message": "Dataset imported successfully.",

            "rows": len(df)

        })

    except Exception as e:

        return jsonify({
            "error": str(e)
        }), 400


# =====================================================
# RESET DATA
# =====================================================

@app.post("/api/reset")
def reset_data():

    if IMPORTED_FILE.exists():

        IMPORTED_FILE.unlink()

    return jsonify({

        "message": (
            "Switched back to synthetic demo data."
        )

    })


# =====================================================
# RUN FLASK APPLICATION
# =====================================================

if __name__ == "__main__":

    app.run(
        host="127.0.0.1",
        port=5000,
        debug=True
    )
