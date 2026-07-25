FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

# Make sure the sqlite database folder exists in the image itself. On plans
# where no persistent disk is mounted here (e.g. Render's free plan), this
# still gives the app a writable directory to create the .db file in --
# data just won't survive a redeploy/restart, which is expected on free.
RUN mkdir -p /app/database

EXPOSE 8000

# Render (and other PaaS providers) inject a $PORT env var and expect the
# app to bind to it. Locally it just falls back to 8000.
CMD uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}
