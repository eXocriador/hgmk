# UI parts

The app's base controls and its token sheet, on Tailwind 4. Take one of these before writing a control inside a
screen; a missing part is added here. Import each part by its file (`./ui/button`), since `src/ui.tsx` (page-level
helpers: headers, empty states, session context) sits beside this folder and owns the bare `./ui` path.

| part | exports | what |
|---|---|---|
| `cn.ts` | `cn` | `clsx` + `tailwind-merge`, taught the `rounded-control/surface` and `shadow-raised/float/modal` scales |
| `button.tsx` | `Button`, `buttonVariants` | primary, secondary (default), ghost, danger, link; sm, md, icon; `asChild` dresses a link |
| `card.tsx` | `Card`, `cardVariants` | a surface: raised (default, with shadow), flat, sunken; padding none, md, lg |
| `tag.tsx` | `Tag`, `tagVariants` | status pill: neutral, accent, ok, caution, critical; optional `dot` |
| `field.tsx` | `Input`, `Field` | text input in a well; `Field` hands `id`, `aria-describedby` and `aria-invalid` to its control |
| `dialog.tsx` | `ConfirmDialog` | "are you sure?" over Radix Dialog: focus trap, Escape and click outside cancel |
| `menu.tsx` | `Menu`, `MenuTrigger`, `MenuPortal`, `MenuContent`, `MenuItem` | dropdown menu over Radix Dropdown Menu |
| `sign-in.tsx` | `SignInScreen`, `TokenForm`, `ProviderDoor` | the sign-in page (card over a backdrop, notice, loading, footer), the admin token form, one OIDC provider button; words come in as `SignInStrings` |
| `tokens.css` | — | the base palette by role (light and dark via `light-dark()`), radii and shadows as Tailwind theme keys |

`src/styles.css` imports `tokens.css` right after Tailwind and overrides most of its `:root` colours with the
product palette. `src/tokens.test.ts` reads both sheets in that order and checks the contrast of every text and
surface pair in both themes: change a colour, run the test.

Third-party dependencies of these parts: `@radix-ui/react-dialog`, `@radix-ui/react-dropdown-menu`,
`@radix-ui/react-slot`, `class-variance-authority`, `clsx`, `tailwind-merge`.
