# Responsive design

The active product is a finance workspace, not the previous marketing landing page. Use the visual direction from `docs/Accounting application design.pdf`: dark navy desktop navigation, a clean light workspace, blue primary actions, compact financial summary cards, and clear charts/tables.

## Behavior

- Desktop uses a persistent navigation rail and flexible content area; narrow layouts replace it with a compact brand header and bottom navigation.
- Forms, account controls, financial tables, charts, and dialogs remain usable at phone widths, with touch-friendly targets and safe-area spacing.
- Keep keyboard focus visible, support keyboard and screen-reader navigation, respect reduced-motion preferences, and provide non-color-only status cues.
- Do not add horizontal page overflow; wide financial tables should use responsive card layouts or a contained horizontal scroller.
- Mobile web/PWA is the initial target. Native apps, biometric login, and offline draft synchronization require separate capability and security validation before implementation.

Validate changes at 320px, 360px, 390px, 768px, 1024px, and desktop widths. Check that fixed navigation does not cover focused content.
