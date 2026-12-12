# Admin & Settings — Unit and Integration Testing

## Branch & Module Scope
- **Branch:** `authentication-and-security`
- **Routes:** `src/routes/admin.ts` (`/api/admin/settings`, `/api/admin/staff*`, `/api/admin/customers*`)
- **Validators:** `src/validators/admin.ts`, `src/validators/settings.ts`
- **Services:** `src/services/admin.ts`, `src/services/settings.ts`

## Test Suites
- **Unit Tests (`tests/unit/admin-settings.unit.test.ts`)**
  - Zod schema validation for settings updates (timezone, `LKR` currency, booking hours time windows, reservation duration bounds, and no-show warning/cancel thresholds).
  - Zod schema validation for staff/customer pagination queries and update payloads (non-empty updates, `noShowCount`).
  - Service helpers (`adminStaffUser`, `adminCustomer`, `INVALID_ID` check on invalid ObjectIds, `getRestaurantSettings`, and `updateRestaurantSettings`).
- **Integration Tests (`tests/integration/admin-settings.integration.test.ts`)**
  - Express route guard checks rejecting unauthenticated requests on `/api/admin/settings`, `/api/admin/staff`, and `/api/admin/customers`.
  - Verification of service exports wired into admin/settings routes.

## How to Run
```bash
npm test
npm run typecheck