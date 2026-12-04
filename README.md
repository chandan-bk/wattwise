# WattWise – Smart Electricity Consumption, Power-Quality & Wastage Intelligence Platform

A full-stack monorepo combining **React 18 (Vite + Tailwind CSS + Recharts)**, **Node.js + Express + Socket.IO**, **MongoDB Time-Series**, and a **Python FastAPI + Scikit-Learn** ML microservice.

## Architecture

```text
wattwise/
├── frontend/     # React 18, Vite, Tailwind CSS, Recharts, Socket.IO Client, jsPDF
├── backend/      # Node.js, Express, Mongoose (Time-Series), Socket.IO, JWT, Meter Simulator
├── ml-service/   # Python 3, FastAPI, Scikit-Learn, Pandas, NumPy
└── README.md
```

## Key Features

1. **Command Overview Dashboard**: Real-time kW, Voltage (V), Current (A), Power Factor (PF), Month-to-Date kWh, Projected Monthly Bill (₹), **Tariff Slab Cliff Countdown**, WattWise Efficiency Score (0–100), and interactive Actual vs. Predicted Load Curve.
2. **Appliance & Load Intelligence (NILM)**: Step-change power delta ($\Delta P$) & Power Factor signature disaggregation into AC, Geyser, Refrigerator, Lighting, Lab Workstations, and Standby with live ON/OFF status.
3. **Anomaly & Phantom Load Detective**: Python `IsolationForest` + rolling Z-score + 1:00 AM–5:00 AM Night-Baseline leak detection, PF penalty warnings (`PF < 0.90`), probable causes, ₹ wastage, and Mark Resolved workflow.
4. **Home / Institution Mode Switcher & Campus Auditor**: Toggle between Household and Institutional modes with Building → Zone hierarchy (e.g., Block A → Computer Lab 1, Electronics Lab, Library, Seminar Hall), configurable operating hours, and automatic After-Hours Ghost Load flagging.
5. **What-If Simulator & Audit Reports**: Interactive sliders (AC hours, AC setpoint 21°C→24°C, peak load shifting 6–10 PM, capacitor bank PF correction to 0.98, 3 kW rooftop solar) recalculating kWh, ₹, and kg CO₂ avoided (`0.82 kg CO₂/kWh`), plus one-click **Export Energy Audit PDF**.
6. **Live Demo Control Drawer**: Pinned presentation drawer to start/pause the 3-second Smart Meter Simulator, inject a 4.8 kW spike/fault, drop Power Factor to 0.78 (triggering kVAh penalty alert), or reset to baseline.

---

## Prerequisites

- **Node.js** 18+ (tested with v24)
- **Python** 3.10+ (tested with 3.12)
- **MongoDB** 6.0+ / 7.0+ (local `mongod` or MongoDB Atlas URI — required for Time-Series collection support)

---

## Quick Start

### 1. Configure Environment Variables

Copy the `.env.example` files in each service:

```bash
cp backend/.env.example backend/.env
cp ml-service/.env.example ml-service/.env
cp frontend/.env.example frontend/.env
```

Update `backend/.env` with your `MONGODB_URI` (e.g., `mongodb://127.0.0.1:27017/wattwise` or MongoDB Atlas connection string).

### 2. Start the Python ML Microservice (`ml-service/`)

```bash
cd wattwise/ml-service
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

### 3. Seed MongoDB & Start the Backend (`backend/`)

```bash
cd wattwise/backend
npm install
npm run seed
npm run dev
```

`npm run seed` populates:
- Indian tiered tariffs (Karnataka BESCOM Domestic & BESCOM LT-3 Institutional)
- Demo user (`demo@wattwise.in` / `wattwise123`)
- Home & Institution zones (`Block A` labs, library, seminar hall, home circuits)
- 30 days of hourly Time-Series meter readings for both modes, including historical night-time phantom leaks and anomaly events

### 4. Start the Frontend (`frontend/`)

```bash
cd wattwise/frontend
npm install
npm run dev
```

### One-Command Windows Launcher

Once dependencies are installed and `.env` files are configured, launch all three services together from `wattwise/`:

```powershell
.\start-wattwise.ps1
```

Open `http://localhost:5173` in your browser and sign in with the pre-filled demo credentials (`demo@wattwise.in` / `wattwise123`) or register a new account.

---

## CSV Upload Format

In the Overview or Simulator drawer, you can upload CSV meter logs (`POST /api/readings/upload-csv`) with columns:
`timestamp,power_kW,voltage_V,current_A,powerFactor,reactive_kVAR,energy_kWh`
(compatible with UCI Household Electric Power Consumption mappings as well as standard WattWise exports).
