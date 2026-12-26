# Product Requirements Document — LensSwap India

- **Project ID**: `r2a-20261226-d246b1e4`
- **Slug**: `lensswap-india`
- **Source Reel URL**: https://www.instagram.com/reel/DgXkjJYRvTI/
- **Creator Attribution**: `@uvichar_` (Utkarsh, verified creator, published `2026-11-30T14:01:19.000Z`, caption `"🥸"`)
- **Licensing Notice**: Original clean-room implementation inspired by the peer-to-peer prescription eyeglasses exchange concept presented by `@uvichar_`. All code, copy, sample listings, and SVG assets are independently authored and MIT-licensed.

## Observations (Verified From Reel)

- **Host-verified screenshot (`final_step_103.png`)**:
  - Verified account `@uvichar_`, caption `"🥸"`, `8.1K likes`, `154 comments`, date `November 30`.
  - Video overlay displays `"Someone PLEASE build this In India 🇮🇳"`.
  - Comment highlights real user feedback: frames remain reusable even when prescriptions differ (`"We can change the lens"`, `"why can't they just sell the old frame"`).
- **Sequential frame inspection (full ~60s read-only playback)**:
  - Problem setup: prescription changes from `-1.25` to `-1.50` after `+1 YEAR`, leaving `₹3,000` glasses unused.
  - UI mockup header: **`LIST YOUR OLD GLASSES`** with disclaimer: *"Example values only · a full prescription also includes PD and any add power"*.
  - Listing inputs: `+ UPLOAD A PIC`, Right (`R`) & Left (`L`) eye `SPH`, `CYL`, `AXIS`, `CONDITION: LIKE NEW`, `FRAME: MEDIUM`.
  - Match card: **`MATCH FOUND / SOMEONE NEEDS THIS PAIR`**.
  - Business model: **`THE PLATFORM TAKES A SMALL COMMISSION ON EVERY SUCCESSFUL DEAL` (`₹ PLATFORM CUT`)**.
  - Optometrist note: verify prescription suitability before wearing pre-owned lenses.

## Inferences (Product & Architecture Decisions)

- Supporting **both** prescription-lens matching (`SPH`/`CYL`/`AXIS`/`PD`/`ADD`) AND **Frame-Only Reuse** directly solves the commenter concern about mismatched left/right eye powers.
- Modeling an explicit **10% Platform Commission (`₹ Platform Cut`)** gives sellers transparent net payout and buyers clear savings vs original retail.
- Using local browser storage (`localStorage`) + client-side photo preview (`FileReader` data URL with strict MIME/size bounds) keeps this MVP private, free, and fast with zero backend hosting costs.

## Unknowns & Safety Limitations

- Spoken audio narration was not automatically transcribed (`Kanye West • Runaway` audio label shown).
- Real peer-to-peer checkout, escrow payments, shipping labels, user accounts, and verified optometrist partner booking require a backend database, Auth, payment gateway, and partner onboarding.
- **Health/Optical Safety Notice**: All match scores are informational only. Users should always have a licensed optometrist verify lens power, pupillary distance (`PD`), and optical alignment before daily use.

## Screens & Navigation

1. **Find Match** — Enter R/L `SPH`, `CYL`, `AXIS`, optional `PD` & `ADD`, Frame Size, and max budget (₹) to rank listings (`Exact Match` / `Close Fit` / `Frame Reuse`), inspect per-eye deltas, and request a deal.
2. **List Glasses** — Upload a photo preview, enter prescription values, condition, frame size/style, retail & asking prices (₹), and see instant **Match Found** alerts against buyer wishlists plus transparent **10% Platform Cut** payout.
3. **Deals & Cut** — Manage active deals (`Requested → Optometrist Check → Confirmed → Completed` / `Cancelled`), buyer savings, total platform cut metrics, and validated JSON backup export/import.
4. **Alerts** — Create/manage buyer prescription alerts so newly listed pairs immediately surface **Match Found** notifications.
