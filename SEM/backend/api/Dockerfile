FROM python:3.12-slim
WORKDIR /app
RUN apt-get update && apt-get install -y curl make g++ && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
RUN python -c "import cmdstanpy; cmdstanpy.install_cmdstan(progress=False)"
COPY . .
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]
