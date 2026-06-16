FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
# Por defecto genera histórico y luego arranca el simulador MQTT
CMD ["sh", "-c", "python historical_data_generator.py && python mqtt_simulator.py"]
