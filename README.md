# The Caring Place - Open Pantry

Open Pantry is a self-hosted pantry management application. Staff use the **Portal** to manage people and households, record visits and services, fill orders and track stock, review volunteer hours, and manage reports, donations, and budgets.

Volunteers use the **Time Tracker** to clock in and out. See the [user guide](docs/user-guide.md) for instructions.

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
- [Development setup](docs/development.md)
- [Deployment options](docs/deployment.md)
- [Environment variables](docs/environment-variables.md)
- [Solution design](docs/solution-design.md)

## License

Licensed under the [Apache License 2.0](LICENSE).
