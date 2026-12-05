# Predictive Maintenance Copilot

An industrial AI-powered predictive maintenance platform combining a **React + Vite + Tailwind CSS** dashboard, a **Python FastAPI + MongoDB** backend, **scikit-learn** ML models trained on the UCI **AI4I 2020 Predictive Maintenance Dataset**, and a **Groq**-powered maintenance assistant grounded in live telemetry and prediction outputs.

---

## Core Features

- **Fleet Dashboard**: Total, Healthy, Attention, and Critical machine counts, fleet health overview chart, interactive 24-hour sensor monitoring charts (Temperature, Vibration, Pressure, Rotational Speed), and recent alerts.
- **Machine Monitoring**: Searchable, filterable, sortable asset table with operating threshold bounds, trend drawer, and asset registration (`POST /api/machines`).
- **CSV & Excel Data Upload**: Drag-and-drop `.csv`, `.xlsx`, and `.xls` ingestion validated with Pandas & NumPy, row-level validation preview, and MongoDB persistence (`POST /api/upload`).
- **Machine Learning Failure Prediction & Anomaly Detection**:
  - **Random Forest Classifier** (`class_weight="balanced_subsample"`) predicting Machine Failure (`Yes`/`No`), Failure Probability, Risk (`Low`/`Medium`/`High`), and Failure Category (`TWF`, `HDF`, `PWF`, `OSF`, `General Failure`, `No Failure`).
  - **Isolation Forest** (fit on healthy training samples) detecting out-of-distribution abnormal sensor vectors.
  - Real held-out test metrics (`Accuracy`, `Precision`, `Recall`, `F1-Score`, `ROC-AUC`, `Confusion Matrix`) exposed at `GET /api/model/metrics`.
- **Root Cause Analysis**: Statistical z-score and Random Forest feature-importance attribution that explicitly distinguishes **probable (ML-inferred)** causes from **confirmed (physically inspected)** causes.
- **Maintenance Recommendations**: Prioritized corrective actions and preventive maintenance schedules tied to predicted failure modes and abnormal sensor readings.
- **Groq AI Copilot**: Context-grounded conversational assistant (`POST /api/chat`) explaining predictions, abnormal readings, probable causes, maintenance steps, and reports without inventing readings or claiming predictions are physically confirmed.
- **Downloadable PDF Reports**: Client-side configurable PDF builder (`jspdf`) and backend PDF export (`GET /api/reports?format=pdf`).

---

## Project Structure

```text
tcs/
├── backend/
│   ├── app/
│   │   ├── main.py                # FastAPI app, CORS, global exception handlers
│   │   ├── config.py              # Pydantic Settings (.env)
│   │   ├── database.py            # PyMongo connection, indexes, ML-backed seeding
│   │   ├── models/schemas.py      # Pydantic v2 validation schemas
│   │   ├── routers/               # dashboard, machines, upload, predictions, alerts, reports, chat
│   │   └── services/              # telemetry_service, ml_service, groq_service, seed_data
│   ├── ml/
│   │   ├── data/ai4i2020.csv      # UCI AI4I 2020 dataset
│   │   ├── artifacts/             # Saved .joblib pipelines + model_metrics.json
│   │   └── train_models.py        # Reproducible training & evaluation script
│   ├── tests/test_api.py          # Pytest endpoint, ML, and Groq tests
│   ├── .env.example
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/            # Layout, StatCard, StatusBadge, SensorTrendChart, TransparencyBanner
│   │   ├── context/               # ThemeContext, TelemetryContext
│   │   ├── data/sampleData.js     # Sample industrial telemetry & fallback baselines
│   │   ├── pages/                 # 8 separate page files (Dashboard..Reports + AssistantPage)
│   │   ├── services/api.js        # FastAPI HTTP client
│   │   └── utils/telemetryAnalysis.js
│   ├── .env.example
│   └── package.json
└── README.md
```

---

## Environment Variable Configuration

### Backend (`backend/.env`)
Copy `backend/.env.example` to `backend/.env` and set your credentials (never commit `.env`):

```env
MONGODB_URI=mongodb://localhost:27017
MONGODB_DB_NAME=predictive_maintenance_copilot
API_HOST=0.0.0.0
API_PORT=8000
ENVIRONMENT=production
CORS_ORIGINS=http://localhost:5173,https://your-frontend-domain.com
MAX_UPLOAD_SIZE_MB=10
SEED_DEMO_DATA_IF_EMPTY=true
GROQ_API_KEY=your_groq_api_key_here
GROQ_MODEL=llama-3.3-70b-versatile
GROQ_BASE_URL=https://api.groq.com/openai/v1
```

### Frontend (`frontend/.env`)
Copy `frontend/.env.example` to `frontend/.env`:

```env
VITE_API_BASE_URL=http://localhost:8000
```

---

## MongoDB Configuration

1. **Local MongoDB**: Install and start `mongod` on port `27017`, then keep `MONGODB_URI=mongodb://localhost:27017`.
2. **MongoDB Atlas (Cloud Deployment)**:
   - Create a cluster in MongoDB Atlas and a database user with read/write access to `predictive_maintenance_copilot`.
   - Allow your backend host's IP address in Atlas Network Access.
   - Set `MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority` in `backend/.env`.
3. Collections created and indexed automatically on startup: `machines`, `predictions`, `alerts`.

---

## Local Development & Running

### 1. Start the Backend
```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# Optional: retrain and evaluate AI4I 2020 models from scratch
.venv/bin/python3 -m ml.train_models

# Run FastAPI
.venv/bin/uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```
Interactive API docs: `http://localhost:8000/docs`

### 2. Start the Frontend
```bash
cd frontend
npm install
npm run dev
```
App URL: `http://localhost:5173`

---

## Deployment Instructions

### Backend Deployment (Render / Railway / Cloud VM / Docker)
1. Provision a Python 3.11+ environment and install dependencies:
   ```bash
   cd backend
   python3 -m venv .venv
   .venv/bin/pip install -r requirements.txt
   ```
2. Ensure model artifacts exist (or run `.venv/bin/python3 -m ml.train_models` during the build step).
3. Configure environment variables (`MONGODB_URI`, `MONGODB_DB_NAME`, `CORS_ORIGINS`, `GROQ_API_KEY`, `GROQ_MODEL`, `GROQ_BASE_URL`) in your hosting provider's secret manager.
4. Start the ASGI server:
   ```bash
   .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2
   ```

### Frontend Deployment (Vercel / Netlify / Nginx)
1. Set `VITE_API_BASE_URL` to your deployed FastAPI URL (e.g., `https://api.your-domain.com`).
2. Build static assets:
   ```bash
   cd frontend
   npm install
   npm run build
   ```
3. Serve `frontend/dist/` via Vercel, Netlify, Cloudflare Pages, or Nginx (configure SPA fallback routing `try_files $uri /index.html;` so React Router paths like `/monitoring` and `/assistant` resolve cleanly).

---

## Testing

### Backend API, ML & Groq Tests
```bash
cd backend
.venv/bin/pytest -v
```

### Frontend Production Build Check
```bash
cd frontend
npm run build
```
