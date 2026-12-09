# Salon Booking (Node.js)

A booking service for barbershops and salons. Customers book online, and staff manage their day in a calendar.

## Requirements

- Docker with Docker Compose
- Node.js 22.12 or later (Node.js 24 is recommended)

## Run

```bash
cd appointments/node
make setup            # installs packages and generates the Prisma client
make seed             # starts PostgreSQL, applies the migrations, and loads the seed data
make dev              # starts the API and the UI on http://localhost:3000
make down             # stops PostgreSQL
npm test              # runs the unit tests
npm run test:int      # runs the integration tests against the database in .env
```

Open http://localhost:3000 to book an appointment and see it in the day view.

## Stack

NestJS, Prisma 7, and PostgreSQL 17.

## Structure

| Path | Contents |
|---|---|
| `prisma/schema.prisma` | The data model. |
| `prisma/migrations/` | SQL migrations. Prisma creates them, and you can edit them by hand. |
| `prisma/seed.ts` | The seed data: Corner Barbers (3 staff) and Luxe Salon (30 staff, about 14,000 appointments). |
| `src/shops/` | The shops module: shops, staff, working hours, time off, and services. |
| `src/booking/` | The booking module: availability, booking, cancellation, and the schedule of one day. |
| `src/common/time.ts` | Time zone helpers. Working hours are local wall-clock times in the shop's time zone. |
| `public/index.html` | A booking page and a staff day view. It is plain HTML with no build step. |

Each module has the same layers. A controller calls a service, and a service calls a repository.
Only repositories use Prisma. A module reads another module's data only through that module's exported service.

`.env` holds the database URL and the port.

## API

| Method and path | Purpose |
|---|---|
| `GET /shops` | All shops, with their staff and services. Each service has its steps. |
| `PUT /shops/:shopId/services/:serviceId/steps` | Replaces the steps of a service. Body: `steps`, a list of `{ kind: "busy" \| "free", durationMin }`. The first and the last step must be busy. |
| `GET /shops/:shopId/availability?serviceId=&date=&days=&staffId=` | Free start times for `days` days from `date` (`YYYY-MM-DD`, shop time). Leave out `staffId` to include all staff. |
| `POST /appointments` | Books an appointment. Body: `shopId`, `serviceId`, `staffId` (optional), `start` (ISO 8601), `customerName`, `customerPhone`. Returns `201`, or `409` when the time is not available. |
| `POST /appointments/:id/cancel` | Cancels an appointment and frees its time. |
| `GET /shops/:shopId/schedule?date=` | The staff, working hours, time off, and appointments of one day. |

The server log shows the duration of each request.

## Service steps

A service is a list of steps. A `busy` step needs the staff member. A `free` step does not: for example, the customer waits while the color sets.
The staff member can take another customer during a free step.

- Booking copies the steps of the service to `appointment_segments`, with real times. A later change to the steps does not move booked appointments.
- Availability checks the busy steps of the new service against the busy segments of booked appointments.
- The full span of the new service, free steps included, must be in the working hours and must not overlap time off.
- An exclusion constraint on `appointment_segments` stops two busy segments of one staff member from overlapping. When two requests book the same time at the same moment, one gets `409`.
- Cancellation deletes the segments of the appointment.
