from datetime import datetime, timedelta
from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def test_health():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_predict_usage():
    now = datetime.utcnow()
    series = [
        {"timestamp": (now - timedelta(days=20 - i)).isoformat(), "kWh": 14.0 + (i % 5) * 0.8}
        for i in range(20)
    ]
    res = client.post(
        "/predict-usage",
        json={"series": series, "daysInMonth": 30, "currentDayOfMonth": 15, "mtdKWh": 210.0, "mode": "home"},
    )
    assert res.status_code == 200
    data = res.json()
    assert len(data["forecast7Days"]) == 7
    assert data["predictedMonthTotalKWh"] > 210.0
    assert 0.7 <= data["confidenceScore"] <= 0.99


def test_detect_anomalies_and_disaggregate():
    now = datetime.utcnow().replace(hour=2, minute=0, second=0, microsecond=0)
    readings = []
    for i in range(24):
        ts = (now - timedelta(hours=24 - i)).isoformat()
        p = 0.15 if 1 <= (now - timedelta(hours=24 - i)).hour < 5 else 1.2
        pf = 0.94
        if i == 22:  # inject night spike + low pf
            p = 4.5
            pf = 0.78
        readings.append(
            {
                "timestamp": ts,
                "power_kW": p,
                "reactive_kVAR": round(p * 0.3, 3),
                "voltage_V": 230.0,
                "current_A": round((p * 1000) / (230 * pf), 2),
                "powerFactor": pf,
                "energy_kWh": p,
            }
        )
    res_anom = client.post("/detect-anomalies", json={"readings": readings, "mode": "home"})
    assert res_anom.status_code == 200
    assert len(res_anom.json()["anomalies"]) >= 1

    res_nilm = client.post("/disaggregate-appliances", json={"readings": readings, "mode": "home"})
    assert res_nilm.status_code == 200
    data_nilm = res_nilm.json()
    assert len(data_nilm["appliances"]) == 6
    assert abs(sum(a["sharePercent"] for a in data_nilm["appliances"]) - 100.0) <= 1.0
