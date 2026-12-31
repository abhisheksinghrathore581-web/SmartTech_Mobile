# SmartTech Mobile ERP — Backend

Single-tenant, single-store mobile retail ERP backend built with Node.js, Express.js, MongoDB, and Mongoose (CommonJS, MVC + Service/Validator architecture).

## Prerequisites

- Node.js v18+ (tested on Node.js v26.15.0)
- MongoDB 6+ running locally or accessible via `MONGO_URI`

## Environment Configuration

The backend uses a single environment file at `backend/.env`:

```env
NODE_ENV=development
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/smarttech_erp
JWT_SECRET=<secure-random-secret>
JWT_EXPIRES_IN=1d
CORS_ORIGIN=https://smart-tech-mobile.vercel.app
```

- `backend/.env` is excluded from Git via the root `.gitignore` (`.env` and `**/.env`).
- Startup validation in `src/config/environment.config.js` verifies `MONGO_URI`, `JWT_SECRET`, and `PORT` before the server starts and fails fast if any required variable is missing or invalid.

## Installation & Running

```bash
cd backend
npm install
```

### Seed Initial Configuration & RBAC Data

```bash
npm run seed
```

To also bootstrap an initial `Owner` user account during seeding without storing plain-text credentials in source files, pass `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in the environment when running `npm run seed`.

### Start the Server

```bash
# Development
npm run dev

# Production
npm start
```

Health check endpoint:

```http
GET /api/health
```

## Architecture Overview

- `src/config/`: Environment validation, MongoDB connection/transaction helper, Express app settings.
- `src/models/`: All 29 Mongoose schemas matching the SmartTech Mobile ERD.
- `src/validators/`: `express-validator` schemas for request validation.
- `src/middlewares/`: JWT authentication, database-backed RBAC authorization, strict single-tenant isolation, validation formatting, 404 & centralized error handling.
- `src/services/`: Transactional business logic for purchases, IMEI lifecycle, stock adjustments & movements, sales, returns, payments & allocations, RBAC, and audit logs.
- `src/controllers/` & `src/routes/`: Thin MVC request handlers and REST endpoints under `/api/*`.
- `src/seeds/`: Idempotent upsert seeds for Tenant, TenantSetting, Roles, Permissions, and RolePermission mappings.
