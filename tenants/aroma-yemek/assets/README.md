# Aroma Yemek brand assets

| File | Use |
|---|---|
| `logo-dark.svg` | Dark background (the apps' default): orange ring, light steam, "Aroma" orange / "Yemek" light |
| `logo.svg` | Light background (print, email, A4 QR poster): single dark color |
| `symbol-dark.svg` / `symbol.svg` | Symbol only: QR center, sidebar, badge |
| `app-icon.svg` | PWA icon: dark symbol on an orange gradient |
| `app-icon-maskable.svg` | Same drawing on a full-bleed square without rounded corners (Android maskable); the symbol sits inside the safe zone (central 80% circle) |
| `app-icon-192.png`, `app-icon-512.png`, `app-icon-maskable-512.png` | Manifest icons (`brand.appIcons`, #24), rendered from the SVGs with `rsvg-convert` |
| `favicon.svg`, `favicon.png` (512) | Browser tab |
| `apple-touch-icon.png` (180) | iOS home screen: the `favicon.svg` drawing, square and opaque (iOS rounds the corners itself and renders transparent pixels black) |

- Colors: orange `#FF9F0A`, dark `#1C1100`, light `#F5F5F7` (same as docs/design.md).
- The symbol was vectorized (potrace) from an image generated with Gemini. The lettering was built from the glyph outlines of Nunito (ExtraBold 800 / SemiBold 600); the SVGs have no font dependency. Nunito is licensed under the SIL Open Font License.
- The symbol loses detail at 16 px; prefer `favicon.svg` (32 px and up) for the tab icon.
