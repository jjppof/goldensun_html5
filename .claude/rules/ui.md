---
paths:
  - "base/Window.ts"
  - "base/windows/**"
  - "base/main_menus/**"
  - "base/support_menus/**"
  - "base/utils/ControlManager.ts"
  - "base/utils/CursorManager.ts"
  - "base/utils/DialogManager.ts"
---

# Windows, menus and controls

- The screen is 240x160 pixels. Shared sizes, spacing and colors are in `base/magic_numbers.ts`.
- `main_menus/` has the screens a player opens, `windows/` the panels inside them, and `support_menus/` shared parts such as `HorizontalMenu`.
- A or SELECT opens the main menu. START opens the save menu.
- `control_manager.add_controls()` first removes the current controls, so one menu listens at a time. When a submenu closes, its parent has to add its own controls again.
- If a button may do nothing, check it before removing the controls. Without them, a menu that stays open doesn't answer any more.
- Lists select their first element when they open, so they fail if they're empty. Check that there's something to show before opening one, as `has_elements()` in `ItemPsynergyChooseWindow.ts` does.
- Controls added with `{persist: true}` stay until you pass the returned key to `detach_bindings()`.
- Menus open and close with an animation. Put the next step in the callback of `open()` or `close()`, not on the line after it.
- `windows/YesNoMenu.ts` is a small example. For a single dialog, use `await new DialogManager(game, data).quick_dialog(text)`.
- To see a menu, use the smoke test's `--script` option with `press("SELECT")` and `shot("menu")`.
