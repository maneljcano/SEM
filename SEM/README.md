# SEM · Smart Energy Manager

Plataforma de gestión inteligente del consumo eléctrico en establecimientos.

## Stack
| Capa | Tecnología |
|------|-----------|
| Hardware | Shelly (MQTT nativo) |
| Mensajería | Eclipse Mosquitto |
| Backend | Python + FastAPI |
| Base de datos | PostgreSQL + TimescaleDB |
| ML | scikit-learn + Prophet |
| Automatización | n8n (self-hosted) |
| Frontend | React + Recharts |
| Infraestructura | Docker Compose |

## Estructura
```
SEM/
├── backend/
│   ├── api/                  # FastAPI · endpoints REST
│   └── mqtt-consumer/        # Consumer MQTT → TimescaleDB
├── simulator/            # Simulador de dispositivos Shelly
├── db/init/              # Schema SQL (se ejecuta al crear la BD)
├── mosquitto/config/     # Configuración del broker MQTT
├── frontend/             # React app (se crea con Vite)
├── docker-compose.yml
├── .env                  # Variables de entorno (no subir a git)
└── .gitignore
```

## Levantar el entorno

### 1. Requisitos
- Docker Desktop instalado y corriendo
- Git

### 2. Clonar e iniciar
```bash
git clone <repo>
cd SEM
cp .env .env.local   # opcional: personalizar variables

# Levantar servicios principales
docker compose up -d

# Levantar también el simulador (solo desarrollo)
docker compose --profile dev up -d
```

### 3. Accesos
| Servicio | URL |
|---------|-----|
| API (Swagger) | http://localhost:8000/docs |
| Frontend | http://localhost:3000 |
| n8n | http://localhost:5678 |
| MQTT (WS) | ws://localhost:9001 |

### 4. Inicializar el frontend (primera vez)
```bash
cd frontend
npm create vite@latest . -- --template react
npm install recharts axios
```

## Comandos útiles
```bash
# Ver logs de un servicio
docker compose logs -f api

# Entrar a la BD
docker compose exec postgres psql -U sem_user -d sem

# Parar todo
docker compose down

# Parar y borrar volúmenes (reset completo)
docker compose down -v
```
