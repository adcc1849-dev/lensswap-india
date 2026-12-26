# LensSwap India — Prescription Eyeglasses Exchange

> Match buyers and sellers when eyesight prescriptions change — compare R/L `SPH`, `CYL`, `AXIS`, `PD`, and `ADD`, reuse frames cleanly, and track deals with a transparent **10% platform commission (`₹ Platform Cut`)**.

Built by **REEL2APP AUTOPILOT** (`r2a-20261226-d246b1e4`).

## Attribution

Original clean-room implementation inspired by **@uvichar_** (Utkarsh) — [source Reel](https://www.instagram.com/reel/DgXkjJYRvTI/). See [PRD.md](./PRD.md) for observations, inferences, unknowns, and optical safety disclaimers.

> **Demo & Optical Safety Notice**: Listings and deals run locally in your browser (`localStorage`) using sample demo data. Always verify prescription power, PD alignment, and fit with a licensed optometrist before wearing pre-owned lenses.

## Features

- **Prescription Matcher**: Full Right (R) & Left (L) `SPH`, `CYL`, `AXIS`, optional `PD` (mm) and `ADD` power tolerance scoring (`Exact Match` / `Close Fit` / `Frame Reuse`) with per-eye delta breakdown.
- **List Your Old Glasses**: Validated optical input form, local photo upload preview (`image/png`, `image/jpeg`, `image/webp`, ≤ 1.5 MB), condition/frame-size/style tags, retail savings calculation, and seller payout preview after **10% platform commission**.
- **Instant `MATCH FOUND` Alerts**: Save buyer prescription alerts; when a matching pair is listed, a live match notification fires immediately.
- **Deals & Commission Ledger**: Advance deal lifecycle (`Requested → Optometrist Check → Confirmed → Completed`), track total value exchanged, buyer savings, and **₹ Platform Cut**, plus validated JSON export/import backup.
- **Security & Accessibility**: Strict CSP (`default-src 'self'`, `object-src 'none'`), inline SVG favicon, zero `innerHTML`/`eval`, dark/light theme, keyboard focus rings, ARIA labels, and responsive layouts (`390px`–`1280px`).

## Commands

```bash
npm install
npm run dev
npm run typecheck
npm run lint
npm run test
npm run build
```

## License

MIT
