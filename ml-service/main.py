import math
import os
from typing import List, Optional, Literal
from datetime import datetime, timedelta

import numpy as np
import pandas as pd
from fastapi import FastAPI
from pydantic import BaseModel, Field
from sklearn.ensemble import IsolationForest, RandomForestRegressor
from sklearn.linear_model import Ridge

app = FastAPI(
    title="WattWise ML Microservice",
    description="Usage forecasting, Isolation Forest + Z-score anomaly detection, and NILM step-change disaggregation",
    version="1.0.0",
)


class UsagePoint(BaseModel):
    timestamp: str
    kWh: float = Field(..., ge=0)


class PredictUsageRequest(BaseModel):
    series: List[UsagePoint]
    daysInMonth: int = 30
    currentDayOfMonth: Optional[int] = None
    mtdKWh: Optional[float] = None
    mode: Literal["home", "institution"] = "home"


class MeterReadingPoint(BaseModel):
    timestamp: str
    power_kW: float = 0.0
    reactive_kVAR: float = 0.0
    voltage_V: float = 230.0
    current_A: float = 0.0
    powerFactor: float = 0.95
    energy_kWh: float = 0.0
    zoneName: Optional[str] = None


class DetectAnomaliesRequest(BaseModel):
    readings: List[MeterReadingPoint]
    mode: Literal["home", "institution"] = "home"


class DisaggregateRequest(BaseModel):
    readings: List[MeterReadingPoint]
    mode: Literal["home", "institution"] = "home"


@app.get("/health")
def health():
    return {"status": "ok", "service": "wattwise-ml"}


def _parse_daily_dataframe(series: List[UsagePoint]) -> pd.DataFrame:
    if not series:
        return pd.DataFrame(columns=["date", "kWh"])
    rows = []
    for pt in series:
        try:
            dt = pd.to_datetime(pt.timestamp, utc=True)
            rows.append({"date": dt.normalize(), "kWh": float(pt.kWh)})
        except Exception:
            continue
    if not rows:
        return pd.DataFrame(columns=["date", "kWh"])
    df = pd.DataFrame(rows)
    daily = df.groupby("date", as_index=False)["kWh"].sum().sort_values("date").reset_index(drop=True)
    return daily


@app.post("/predict-usage")
def predict_usage(req: PredictUsageRequest):
    daily = _parse_daily_dataframe(req.series)
    if daily.empty:
        base_daily = 14.5 if req.mode == "home" else 88.0
        now = datetime.utcnow().date()
        forecast = [
            {
                "date": (now + timedelta(days=i + 1)).isoformat(),
                "predicted_kWh": round(base_daily, 2),
                "lower_kWh": round(base_daily * 0.88, 2),
                "upper_kWh": round(base_daily * 1.12, 2),
            }
            for i in range(7)
        ]
        return {
            "forecast7Days": forecast,
            "predictedMonthTotalKWh": round(base_daily * req.daysInMonth, 2),
            "confidenceScore": 0.74,
            "modelUsed": "fallback-baseline",
        }

    daily["day_idx"] = np.arange(len(daily), dtype=float)
    daily["dow"] = daily["date"].dt.dayofweek
    daily["is_weekend"] = (daily["dow"] >= 5).astype(float)
    daily["rolling_3"] = daily["kWh"].rolling(3, min_periods=1).mean()
    daily["rolling_7"] = daily["kWh"].rolling(7, min_periods=1).mean()

    dow_means = daily.groupby("dow")["kWh"].mean().to_dict()
    global_mean = float(daily["kWh"].mean())
    std_val = float(daily["kWh"].std()) if len(daily) > 1 else global_mean * 0.12
    std_val = max(std_val, global_mean * 0.06, 0.4)

    feature_cols = ["day_idx", "dow", "is_weekend", "rolling_3", "rolling_7"]
    use_rf = len(daily) >= 12

    if use_rf:
        X = daily[feature_cols].values
        y = daily["kWh"].values
        model = RandomForestRegressor(n_estimators=120, max_depth=6, random_state=42)
        model.fit(X, y)
        preds_in = model.predict(X)
        mae = float(np.mean(np.abs(y - preds_in)))
        rel_err = mae / max(global_mean, 1.0)
        confidence = float(np.clip(0.95 - rel_err * 0.8, 0.76, 0.96))
        model_used = "RandomForestRegressor"
    else:
        # Linear trend + day-of-week seasonality fallback
        X = daily[["day_idx", "is_weekend"]].values
        y = daily["kWh"].values
        model = Ridge(alpha=1.0)
        model.fit(X, y)
        confidence = 0.79
        model_used = "LinearTrend+Seasonality"

    last_date = daily["date"].iloc[-1]
    recent_history = list(daily["kWh"].tail(7).values)
    last_idx = float(daily["day_idx"].iloc[-1])

    def _predict_single_day(step: int) -> float:
        target_date = last_date + timedelta(days=step)
        dow = int(target_date.dayofweek)
        is_wknd = 1.0 if dow >= 5 else 0.0
        r3 = float(np.mean(recent_history[-3:]))
        r7 = float(np.mean(recent_history[-7:]))
        if use_rf:
            raw_pred = float(model.predict([[last_idx + step, float(dow), is_wknd, r3, r7]])[0])
            # Blend slightly with day-of-week seasonal mean for smoother institutional/home curves
            seasonal = float(dow_means.get(dow, global_mean))
            pred = 0.7 * raw_pred + 0.3 * seasonal
        else:
            trend_pred = float(model.predict([[last_idx + step, is_wknd]])[0])
            seasonal_offset = float(dow_means.get(dow, global_mean)) - global_mean
            pred = trend_pred + 0.5 * seasonal_offset
        return max(pred, global_mean * 0.35, 0.5)

    forecast7 = []
    # Keep rolling history updated as we step forward
    sim_history = list(recent_history)
    for step in range(1, 8):
        target_date = last_date + timedelta(days=step)
        dow = int(target_date.dayofweek)
        is_wknd = 1.0 if dow >= 5 else 0.0
        r3 = float(np.mean(sim_history[-3:]))
        r7 = float(np.mean(sim_history[-7:]))
        if use_rf:
            raw_pred = float(model.predict([[last_idx + step, float(dow), is_wknd, r3, r7]])[0])
            seasonal = float(dow_means.get(dow, global_mean))
            pred = 0.7 * raw_pred + 0.3 * seasonal
        else:
            trend_pred = float(model.predict([[last_idx + step, is_wknd]])[0])
            seasonal_offset = float(dow_means.get(dow, global_mean)) - global_mean
            pred = trend_pred + 0.5 * seasonal_offset
        pred = max(pred, global_mean * 0.35, 0.5)
        sim_history.append(pred)
        band = std_val * (1.0 + 0.05 * step) * 0.85
        forecast7.append(
            {
                "date": target_date.strftime("%Y-%m-%d"),
                "predicted_kWh": round(pred, 2),
                "lower_kWh": round(max(0.0, pred - band), 2),
                "upper_kWh": round(pred + band, 2),
            }
        )

    cur_day = req.currentDayOfMonth or datetime.utcnow().day
    cur_day = max(1, min(cur_day, req.daysInMonth))
    mtd = req.mtdKWh if req.mtdKWh is not None else float(daily["kWh"].tail(cur_day).sum())
    remaining_days = max(0, req.daysInMonth - cur_day)

    avg_forecast_daily = float(np.mean([f["predicted_kWh"] for f in forecast7]))
    predicted_month_total = mtd + remaining_days * avg_forecast_daily

    return {
        "forecast7Days": forecast7,
        "predictedMonthTotalKWh": round(predicted_month_total, 2),
        "avgPredictedDailyKWh": round(avg_forecast_daily, 2),
        "confidenceScore": round(confidence, 2),
        "modelUsed": model_used,
    }


@app.post("/detect-anomalies")
def detect_anomalies(req: DetectAnomaliesRequest):
    if not req.readings:
        return {
            "anomalies": [],
            "nightBaselineKW": 0.0,
            "stats": {"totalEvaluated": 0, "anomalyCount": 0},
        }

    rows = []
    for r in req.readings:
        try:
            dt = pd.to_datetime(r.timestamp, utc=True)
        except Exception:
            continue
        energy = r.energy_kWh if r.energy_kWh > 0 else r.power_kW
        rows.append(
            {
                "timestamp": r.timestamp,
                "dt": dt,
                "hour": int(dt.hour),
                "power_kW": float(r.power_kW),
                "energy_kWh": float(energy),
                "powerFactor": float(r.powerFactor),
                "voltage_V": float(r.voltage_V),
                "zoneName": r.zoneName,
            }
        )

    if not rows:
        return {"anomalies": [], "nightBaselineKW": 0.0, "stats": {"totalEvaluated": 0, "anomalyCount": 0}}

    df = pd.DataFrame(rows).sort_values("dt").reset_index(drop=True)

    # Night baseline (1:00 AM - 5:00 AM)
    night_df = df[(df["hour"] >= 1) & (df["hour"] < 5)]
    if not night_df.empty:
        night_baseline = float(np.percentile(night_df["power_kW"], 30))
    else:
        night_baseline = float(np.percentile(df["power_kW"], 15))
    night_baseline = round(max(night_baseline, 0.05), 3)

    # Rolling Z-score on power_kW
    rolling_mean = df["power_kW"].rolling(window=12, min_periods=4).mean().bfill().fillna(df["power_kW"].mean())
    rolling_std = df["power_kW"].rolling(window=12, min_periods=4).std().bfill().fillna(df["power_kW"].std())
    rolling_std = rolling_std.replace(0, max(float(df["power_kW"].std()), 0.15)).fillna(0.2)
    df["z_score"] = (df["power_kW"] - rolling_mean) / rolling_std

    # Isolation Forest when enough points exist
    if len(df) >= 12:
        X = df[["power_kW", "energy_kWh", "powerFactor", "hour"]].values
        iso = IsolationForest(contamination=0.08, random_state=42)
        df["iso_flag"] = iso.fit_predict(X)  # -1 = anomaly
        df["iso_score"] = -iso.decision_function(X)
    else:
        df["iso_flag"] = 1
        df["iso_score"] = 0.0

    anomalies = []
    for idx, row in df.iterrows():
        hour = int(row["hour"])
        p = float(row["power_kW"])
        e = float(row["energy_kWh"])
        pf = float(row["powerFactor"])
        z = float(row["z_score"])
        exp = float(rolling_mean.iloc[idx])

        is_night = 1 <= hour < 5
        night_threshold = max(night_baseline * 1.6, night_baseline + (0.35 if req.mode == "home" else 1.2))
        is_night_leak = is_night and p > night_threshold
        is_low_pf = pf < 0.90 and p > 0.25
        is_spike = (row["iso_flag"] == -1 and z > 1.8) or (z > 2.35)

        if not (is_night_leak or is_low_pf or is_spike):
            continue

        if is_low_pf and not is_spike and not is_night_leak:
            atype = "LOW_PF"
            expected_kwh = round(e, 3)
            excess = round(e * (0.90 - pf) * 1.15, 3)
            severity = "high" if pf < 0.82 else "medium"
            cause = f"Inductive reactive power surge dropped Power Factor to {pf:.2f} (threshold 0.90)."
            rec = "Inspect HVAC compressor capacitors or install APFC capacitor bank to target PF >= 0.98."
        elif is_night_leak:
            atype = "PHANTOM_NIGHT"
            expected_kwh = round(night_baseline, 3)
            excess = round(max(0.0, e - night_baseline), 3)
            severity = "high" if excess > (0.8 if req.mode == "home" else 2.5) else "medium"
            cause = (
                f"1:00–5:00 AM load ({p:.2f} kW) exceeded rolling night baseline ({night_baseline:.2f} kW)."
            )
            rec = (
                "Audit overnight standby circuits, water-heater timers, or unscheduled lab workstations."
            )
        else:
            atype = "SPIKE"
            expected_kwh = round(max(0.1, exp), 3)
            excess = round(max(0.0, e - expected_kwh), 3)
            severity = "critical" if z > 3.2 or excess > 2.5 else "high"
            cause = f"Sudden load spike detected (Z-score {z:.2f}, Isolation Forest score {row['iso_score']:.2f})."
            rec = "Verify high-draw resistive/inductive equipment (geyser thermostat, HVAC, or lab load)."

        anomalies.append(
            {
                "timestamp": row["timestamp"],
                "type": atype,
                "severity": severity,
                "score": round(max(abs(z) / 4.0, float(row["iso_score"])), 3),
                "expected_kWh": expected_kwh,
                "actual_kWh": round(e, 3),
                "excess_kWh": excess,
                "powerFactor": round(pf, 3),
                "zoneName": row["zoneName"],
                "probableCause": cause,
                "recommendation": rec,
            }
        )

    # Return most recent anomalies first, capped to keep payload crisp
    anomalies_sorted = list(reversed(anomalies))[:30]
    return {
        "anomalies": anomalies_sorted,
        "nightBaselineKW": night_baseline,
        "stats": {
            "totalEvaluated": len(df),
            "anomalyCount": len(anomalies),
        },
    }


@app.post("/disaggregate-appliances")
def disaggregate_appliances(req: DisaggregateRequest):
    if not req.readings:
        return {"appliances": [], "totalKWh": 0.0}

    rows = []
    for r in req.readings:
        try:
            dt = pd.to_datetime(r.timestamp, utc=True)
        except Exception:
            continue
        energy = r.energy_kWh if r.energy_kWh > 0 else r.power_kW
        rows.append(
            {
                "hour": int(dt.hour),
                "power_kW": float(r.power_kW),
                "reactive_kVAR": float(r.reactive_kVAR),
                "powerFactor": float(r.powerFactor),
                "energy_kWh": float(energy),
            }
        )

    if not rows:
        return {"appliances": [], "totalKWh": 0.0}

    df = pd.DataFrame(rows)
    df["delta_p"] = df["power_kW"].diff().fillna(0.0)

    total_kwh = float(df["energy_kWh"].sum())
    if total_kwh <= 0:
        total_kwh = float(df["power_kW"].sum())

    # Step-change (ΔP) + Power Factor signature matching
    if req.mode == "home":
        buckets = {
            "ac": {"name": "Air Conditioner", "category": "HVAC", "raw": 0.0, "pf": 0.84, "typical_kw": 1.35},
            "geyser": {"name": "Water Geyser", "category": "Thermal", "raw": 0.0, "pf": 0.99, "typical_kw": 1.80},
            "fridge": {"name": "Refrigerator", "category": "Cooling", "raw": 0.0, "pf": 0.88, "typical_kw": 0.16},
            "lighting": {"name": "LED & Ceiling Fans", "category": "Lighting", "raw": 0.0, "pf": 0.95, "typical_kw": 0.24},
            "workstations": {"name": "Home Office & Wi-Fi", "category": "Computing", "raw": 0.0, "pf": 0.93, "typical_kw": 0.28},
            "standby": {"name": "Standby / Phantom", "category": "Baseline", "raw": 0.0, "pf": 0.90, "typical_kw": 0.09},
        }
    else:
        buckets = {
            "ac": {"name": "Central HVAC / Split ACs", "category": "HVAC", "raw": 0.0, "pf": 0.82, "typical_kw": 8.5},
            "workstations": {"name": "Lab Workstations & Servers", "category": "Computing", "raw": 0.0, "pf": 0.93, "typical_kw": 6.2},
            "lighting": {"name": "Campus Lighting & Fans", "category": "Lighting", "raw": 0.0, "pf": 0.96, "typical_kw": 2.4},
            "geyser": {"name": "Pantry / Heavy Heating", "category": "Thermal", "raw": 0.0, "pf": 0.99, "typical_kw": 2.2},
            "fridge": {"name": "Lab Cold Storage / Chillers", "category": "Cooling", "raw": 0.0, "pf": 0.86, "typical_kw": 1.1},
            "standby": {"name": "After-Hours Standby", "category": "Baseline", "raw": 0.0, "pf": 0.89, "typical_kw": 0.95},
        }

    scale = 1.0 if req.mode == "home" else 4.2
    for _, row in df.iterrows():
        p = row["power_kW"]
        e = row["energy_kWh"]
        pf = row["powerFactor"]
        dp = abs(row["delta_p"])
        hr = row["hour"]

        # Allocate energy across signatures using ΔP and PF heuristics
        fridge_share = min(e * 0.22, 0.16 * scale)
        standby_share = min(e * 0.14, 0.09 * scale)
        remaining = max(0.0, e - fridge_share - standby_share)

        buckets["fridge"]["raw"] += fridge_share
        buckets["standby"]["raw"] += standby_share

        if remaining <= 0:
            continue

        # Resistive thermal spike signature (high PF + large ΔP or morning/evening peak)
        if (dp >= 1.2 * scale and pf >= 0.94) or (hr in (6, 7, 8, 20) and pf >= 0.93 and p > 1.3 * scale):
            buckets["geyser"]["raw"] += remaining * 0.58
            buckets["lighting"]["raw"] += remaining * 0.22
            buckets["workstations"]["raw"] += remaining * 0.20
        # Inductive HVAC signature (lower PF + sustained medium/high load)
        elif pf <= 0.89 or (p >= 1.1 * scale and 11 <= hr <= 23):
            buckets["ac"]["raw"] += remaining * 0.56
            buckets["workstations"]["raw"] += remaining * 0.26
            buckets["lighting"]["raw"] += remaining * 0.18
        # Active daytime / evening lighting + workstation load
        elif 9 <= hr <= 22:
            buckets["workstations"]["raw"] += remaining * 0.52
            buckets["lighting"]["raw"] += remaining * 0.34
            buckets["ac"]["raw"] += remaining * 0.14
        else:
            buckets["standby"]["raw"] += remaining * 0.55
            buckets["lighting"]["raw"] += remaining * 0.25
            buckets["fridge"]["raw"] += remaining * 0.20

    raw_sum = sum(b["raw"] for b in buckets.values()) or 1.0
    latest = df.iloc[-1]
    latest_p = float(latest["power_kW"])
    latest_pf = float(latest["powerFactor"])
    latest_hr = int(latest["hour"])
    latest_dp = float(latest["delta_p"])

    appliances = []
    for key, info in buckets.items():
        est_kwh = (info["raw"] / raw_sum) * total_kwh
        share_pct = (est_kwh / max(total_kwh, 1e-6)) * 100.0
        avg_kw = est_kwh / max(len(df), 1)

        # Infer live ON/OFF status from latest aggregate meter signature
        if key == "fridge":
            is_on = True
            live_kw = min(latest_p * 0.18, info["typical_kw"])
        elif key == "standby":
            is_on = latest_p > 0.03
            live_kw = min(latest_p * 0.12, info["typical_kw"])
        elif key == "ac":
            is_on = (latest_pf <= 0.90 and latest_p >= 0.9 * scale) or (latest_p >= 1.6 * scale)
            live_kw = info["typical_kw"] if is_on else 0.0
        elif key == "geyser":
            is_on = (latest_dp >= 1.1 * scale and latest_pf >= 0.93) or (latest_p >= 2.6 * scale and latest_pf >= 0.93)
            live_kw = info["typical_kw"] if is_on else 0.0
        elif key == "lighting":
            is_on = (18 <= latest_hr <= 23 or 7 <= latest_hr <= 18) and latest_p >= 0.25 * scale
            live_kw = min(info["typical_kw"], latest_p * 0.22) if is_on else 0.0
        else:
            is_on = (8 <= latest_hr <= 22) and latest_p >= 0.35 * scale
            live_kw = min(info["typical_kw"], latest_p * 0.35) if is_on else 0.0

        appliances.append(
            {
                "id": key,
                "name": info["name"],
                "category": info["category"],
                "estimatedKWh": round(est_kwh, 2),
                "sharePercent": round(share_pct, 1),
                "avgPowerKW": round(avg_kw, 2),
                "livePowerKW": round(live_kw, 2),
                "isOn": bool(is_on),
                "powerFactorSignature": info["pf"],
                "confidence": round(0.84 if key in ("ac", "geyser", "fridge") else 0.78, 2),
            }
        )

    appliances.sort(key=lambda x: x["estimatedKWh"], reverse=True)
    return {
        "appliances": appliances,
        "totalKWh": round(total_kwh, 2),
        "latestPowerKW": round(latest_p, 2),
        "latestPowerFactor": round(latest_pf, 3),
    }


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)
