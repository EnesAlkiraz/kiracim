---
trigger: glob
globs: '**/*.{tsx,jsx}'
description: UI, design-system and accessibility rules for Kiracım screens and components.
---

# UI rules

- Use design tokens only (color, spacing 4/8 grid, radius, typography, elevation). No raw hex values, magic numbers or one-off styles in screens.
- Build from shared components (Button, Card, ListItem, StatusBadge, MoneyInput, DateField, EmptyState, Skeleton, BottomSheet, Toast). Check the component list before creating a new one.
- Calm, clean, trustworthy look: generous whitespace, one accent color, clear hierarchy, one icon set, max two font weights per screen. Light and dark themes are both required.
- Every screen defines loading (skeleton), empty (with a clear next action), error (with retry), offline and permission-denied states.
- Motion is subtle (150–250 ms), 60 fps, and respects "reduce motion".
- Accessibility: contrast ≥ 4.5:1, touch targets ≥ 44 pt, accessibility labels, dynamic font sizes, no information by color alone.
- Turkish microcopy: short, polite, no jargon. Error messages never reveal sensitive or internal details.
- Hide or mask sensitive values by default where sensible (partial phone numbers); never show raw IDs.
