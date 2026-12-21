# The Caring Place - Open Pantry

Open Pantry is free, self-hosted software for food pantries that want more of their budget and staff time to go toward serving clients.

## Why use Open Pantry?

- **Keep more of your budget for pantry services.** Open Pantry has no subscription or per-user fees. If your organization already has hosting and someone to maintain it, switching from paid cloud software can free up money for food and supplies. Budget for hosting, updates, and backups.
- **Spend less time piecing records together.** When a household returns, staff can see the support it has already received. When a report is due, pantry leads can work from the visits, services, and volunteer hours the team has already recorded.

## What it does

- **Staff Portal:** Manage people and households, record visits and services, fill orders, track stock, review volunteer hours, run reports, and manage donations and budgets.
- **Volunteer Time Tracker:** Clock in and out at a shared kiosk without a staff account.

See the [user guide](docs/user-guide.md) for day-to-day instructions or the [deployment guide](docs/deployment.md) to see what hosting involves.

## Run locally

Requirements: Docker with Compose v2, the Node.js version in `.nvmrc`, and pnpm 11.5.2.

```sh
pnpm install
pnpm secrets:init   # creates a private .env; keep the generated credentials safe
pnpm dev
```

Open the [Portal](http://localhost:5173/) or [Time Tracker](http://localhost:5175/). `pnpm dev` runs the apps with hot reload and starts a separate development database. Use `pnpm dev:down` to stop that database. **`pnpm db:reset` deletes all data in the development database.**

## Documentation

Browse the [Open Pantry documentation site](https://thecaringplace.github.io/open-pantry/), or read the guides in this repository:

- [User guide](docs/user-guide.md)
- [Food pantry software comparison](docs/feature-comparison.md)
- [Development setup](docs/development.md)
- [Deployment options](docs/deployment.md)
- [Environment variables](docs/environment-variables.md)
- [Solution design](docs/solution-design.md)

## License

Licensed under the [Apache License 2.0](LICENSE).
