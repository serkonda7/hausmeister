# Frontend UI

Run `bun run dev` from the repository root and open [the UI showcase](http://127.0.0.1:3000/dev/ui).
It uses local state and needs no session. Add interactive examples in [src/routes/-ui.tsx](src/routes/-ui.tsx).
The leading dash excludes it from TanStack Router. Only the development entry point loads it.

Check [components/ui](src/components/ui/) before building a new pattern.

- Use `PageHeader` for the page title and optional description. Pass actions as children.
- Put `FormRow` inside an `inline-fields` container. Spread the callback attributes onto the control to connect its label, required state, hint and error.
- Place `QueryStatus` beside list content. Pass a translated error on failure and an empty message only when the list is empty. This keeps cached rows visible during refresh failures.
