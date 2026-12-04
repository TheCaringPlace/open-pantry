# The Caring Place - Open Pantry

Self-hosted pantry management application with a staff Portal, volunteer Time Tracker, API, and PostgreSQL database. The Portal supports:

- managing client and household records
- recording visits and services
- volunteer time tracking and account administration
- service and financial reports

See [`docs/solution-design.md`](docs/solution-design.md) for the current feature and security overview.

## Run locally

Requirements: Docker with Compose v2, the Node.js version in `.nvmrc`, and pnpm 11.5.2.

```sh
pnpm install
pnpm secrets:init   # creates a private .env; keep the generated credentials safe
pnpm dev
```

Open the Portal at <http://localhost:5173/portal/> and Time Tracker at <http://localhost:5175/time-tracker/>. `pnpm dev` runs the apps with hot reload and starts a separate development database. Use `pnpm dev:down` to stop that database. **`pnpm db:reset` deletes all data in the development database.**

## Documentation

- [Quick user guide](docs/user-guide.md)
- [Development setup](docs/development.md)
- [Deployment options](docs/deployment.md)
- [Environment variables](docs/environment-variables.md)
- [Solution design](docs/solution-design.md)

## License

Licensed under the [Apache License 2.0](LICENSE).
