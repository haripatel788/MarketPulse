# Contributing to MarketPulse

Thanks for your interest in contributing. MarketPulse is a free, open-source project focused on honest, calibrated volatility forecasting rather than price-direction predictions.

## Local Setup

### Backend
```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
cp .env.example .env  # fill in optional keys locally; never commit .env
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev     # local Vite dev server (proxies /api to :8000)
npm run build   # type-check and build into frontend/dist
```

## Before Opening a Pull Request

- Run backend tests: `pytest -q`
- Build the frontend cleanly: `cd frontend && npm run build`
- Keep changes focused and small.
- Never commit `.env`, API keys, tokens, or log files.
- If you touch the volatility model or band calibration, explain the out-of-sample evidence clearly.

## Reporting Bugs or Ideas

Open an issue on [GitHub](https://github.com/haripatel788/MarketPulse/issues) with steps to reproduce, expected behavior, and any relevant error output (with secrets redacted).

For security issues, see [SECURITY.md](SECURITY.md) instead of opening a public issue.
