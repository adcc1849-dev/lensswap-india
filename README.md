# LensSwap India — Prescription Eyeglasses Exchange

> Complete peer-to-peer prescription eyeglasses exchange & frame-reuse marketplace: match R/L `SPH`, `CYL`, `AXIS`, `PD`, and `ADD`, inspect per-eye diopter deltas, verify via partner optometrists, coordinate in-deal messages, print receipts, and export CSV/JSON — with a transparent **10% platform commission (`₹ Platform Cut`)**.

Built by **REEL2APP AUTOPILOT** (`r2a-20261226-d246b1e4`).

## Attribution

Original clean-room implementation inspired by **@uvichar_** (Utkarsh) — [source Reel](https://www.instagram.com/reel/DgXkjJYRvTI/). See [PRD.md](./PRD.md) for verified observations, inferences, unknowns, and optical safety notices.

> **Local Demo Workspace Notice**: Listings, chats, checklists, deals, and optometrist partner records persist locally in your browser (`localStorage`). Real cross-device accounts, escrow payments, shipping labels, and live clinic bookings require connecting a backend (e.g., Firebase Auth + Firestore). Always verify final lens power & PD with a licensed optometrist before wearing pre-owned lenses.

## Complete Feature Set

- **3-Step Guided Hero** — Enter Rx or Frame Needs → List & Trigger Alerts → Optometrist Verify & Swap
- **Smart Prescription Matcher** — Full R/L `SPH`/`CYL`/`AXIS`, optional `PD` & `ADD`, tolerance scoring (`Exact Match` / `Close Fit` / `Frame Reuse`), **Frame-Reuse Mode**, **Search**, **City / Condition / Style / Tier filters**, **Sort** (`Best Match`, `Lowest Price`, `Highest Savings`, `Newest`), **Wishlist/Saved filter**, and **Rx Reading Guide modal**
- **Listing Detail Modal & Deep-Links** — Per-eye diopter deltas (`ΔSPH`, `ΔCYL`, `ΔAXIS`, `ΔPD`), handover/shipping selector (`Local Optometrist Pickup ₹0` / `Hard-Case Insured Courier ₹99`), shareable `#listing=<ID>` links, **Edit**, **Mark Sold/Relist**, and **Delete**
- **List / Edit Your Old Glasses** — Safe local photo upload (`PNG`/`JPEG`/`WebP` ≤ 1.5 MB) with remove button, optical validation, notes, retail savings & **10% Platform Cut** live payout preview, and instant **`MATCH FOUND`** buyer alert banner
- **Deals & `₹ Platform Cut` Workspace** — 5-step lifecycle (`Requested → Optometrist Check → Confirmed → Ready / Shipped → Completed`), **Optometrist Verification Checklist**, **Buyer–Seller Message Thread**, **Downloadable / Printable Receipt**, **CSV Export**, **JSON Backup Export/Import**, and **confirmed Reset Demo Data**
- **Saved Match Alerts** — Live match counts and one-click jump to matching listings
- **Partner Optometrists Directory** — Sample directory across 6 Indian cities with city filter and copyable verification checklist
- **PWA & Hardening** — `manifest.webmanifest`, OpenGraph metadata, strict CSP (`default-src 'self'`, `object-src 'none'`), inline SVG favicon, zero `innerHTML`/`eval`, print stylesheet, dark/light theme, keyboard & ARIA accessibility, and responsive layouts (`390px`–`1280px`)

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
