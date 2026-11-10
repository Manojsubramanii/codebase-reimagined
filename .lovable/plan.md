# Bring Maayon People Pay into Lovable + apply the Maayon brand redesign

## What you get
- Your full HR & payroll app (employees, attendance, wages, advances, emergency loans, payroll, payslips, reports, settings, HR/manager/owner screens) running here.
- Your data and logins stay in your existing Firebase. Nothing about how they're saved or checked changes.
- The Maayon Groups / Krishna Traders look from your brief: maroon, cream, sand, tan, olive; Manrope, Noto Serif Tamil, El Messiri, Arima.

## Steps
1. Copy every app file from the upload into this project (leaving out the hidden version history and installed packages), and install the same packages, including Firebase.
2. Check that the app opens, the sign-in page loads, and it connects to Firebase.
3. Redesign, visual only, as your brief asks:
   - Brand colours and fonts set once in a central place; Tamil text spacing and wrapping fixed.
   - One shared Maayon / Krishna Traders logo (light, dark, print versions), used in the sidebar, header, sign-in, loading, 404 and on payslips/reports.
   - Maroon sidebar, cream background, white cards, and restyled buttons, inputs, tables (maroon header, sand stripes), tabs, badges, dialogs and alerts.
   - Payslips and reports print cleanly with the black logo.
   - New "M" monogram browser icon.
4. Re-run your existing tests (pay calculations, attendance) to confirm nothing changed in how the app works.

## Not changing
Firebase setup, sign-in, data reads and writes, pages and links, pay formulas, form rules, and the names and IDs your code uses.

## Technical notes
- Source is already TanStack Start + Tailwind v4 + shadcn, so the files map 1:1; keep this project's pinned TanStack versions.
- Tokens in `src/styles.css` (oklch versions of the brief's hex values), fonts via `<link>` in `__root.tsx`, `BrandLogo` component, new button/table variants; only className/markup wrappers touched in screens.
- Firebase web config is public by design and stays in `src/firebase/config.ts`; no secrets are needed.
- Open item from your old roadmap (three-role secure sign-in) stays as it is.
