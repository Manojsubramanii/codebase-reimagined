<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

<!-- LOVABLE:END -->

## Architecture

- All data access goes through `src/lib/db.ts` (device-local store, no cloud by user request) so it can be swapped for a server database later without touching screens.
- Salary/eligibility math lives in `src/lib/calc.ts` with tests in `calc.test.ts`; screens must not re-implement it.
- Owner screens live under the `_app` pathless layout; future HR Staff / Manager screens get their own role-gated layouts in the same app.
- Attendance screens share `AttendanceWorkspace` so Owner and future HR access use the same records and marking behavior; the HR workspace remains Owner-accessible until secure role authentication is available.
