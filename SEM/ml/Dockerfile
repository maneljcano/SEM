FROM python:3.12-slim
WORKDIR /app
RUN apt-get update && apt-get install -y gcc g++ build-essential && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
# Instalar y configurar cmdstan (requerido por Prophet)
RUN python -c "import cmdstanpy; cmdstanpy.install_cmdstan()"
COPY . .
CMD ["python", "train.py"]
