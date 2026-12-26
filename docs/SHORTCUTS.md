# Keyboard shortcuts

Single-key shortcuts are ignored while you type in a field and while the command palette or Settings is open. <kbd>Mod</kbd> is <kbd>⌘</kbd> on macOS and <kbd>Ctrl</kbd> elsewhere. Press <kbd>?</kbd> in the app to see this list in Settings.

## Global

| Keys                         | Action                                          |
| ---------------------------- | ----------------------------------------------- |
| <kbd>Mod</kbd>+<kbd>K</kbd>  | Toggle the command palette                      |
| <kbd>Mod</kbd>+<kbd>,</kbd>  | Open Settings                                   |
| <kbd>?</kbd>                 | Settings → Keyboard shortcuts                   |
| <kbd>C</kbd>                 | Compose                                         |
| <kbd>/</kbd>                 | Focus search                                    |
| <kbd>Mod</kbd>+<kbd>\\</kbd> | Collapse / expand the sidebar                   |
| <kbd>Esc</kbd>               | Clear the selection, then close the open thread |

## Navigation

| Keys                           | Action                                      |
| ------------------------------ | ------------------------------------------- |
| <kbd>K</kbd> / <kbd>↓</kbd>    | Next thread                                 |
| <kbd>J</kbd> / <kbd>↑</kbd>    | Previous thread                             |
| <kbd>→</kbd> / <kbd>←</kbd>    | Next / previous card (Focus layout)         |
| <kbd>G</kbd> then <kbd>I</kbd> | Go to Inbox                                 |
| <kbd>G</kbd> then <kbd>U</kbd> | Go to Unread                                |
| <kbd>G</kbd> then <kbd>S</kbd> | Go to Starred                               |
| <kbd>G</kbd> then <kbd>B</kbd> | Open the Board                              |
| <kbd>V</kbd>                   | Switch between your home layout and Classic |

## Thread actions

| Keys                                                    | Action                                                       |
| ------------------------------------------------------- | ------------------------------------------------------------ |
| <kbd>E</kbd>                                            | Archive (in Trash: move to Inbox)                            |
| <kbd>#</kbd> / <kbd>Delete</kbd> / <kbd>Backspace</kbd> | Move to trash (in Trash: delete forever, after confirmation) |
| <kbd>S</kbd>                                            | Star / unstar                                                |
| <kbd>U</kbd>                                            | Mark read / unread                                           |
| <kbd>R</kbd>                                            | Reply                                                        |
| <kbd>A</kbd>                                            | Reply all                                                    |
| <kbd>F</kbd>                                            | Forward                                                      |
| <kbd>L</kbd>                                            | Label (Outlook: move to folder)                              |
| <kbd>M</kbd>                                            | Move to folder                                               |

## Selection

With several conversations selected, <kbd>E</kbd>, <kbd>#</kbd>, <kbd>S</kbd>, <kbd>U</kbd>, <kbd>L</kbd>, <kbd>M</kbd> and <kbd>1</kbd>–<kbd>5</kbd> apply to all of them.

| Keys                        | Action                       |
| --------------------------- | ---------------------------- |
| <kbd>X</kbd>                | Add / remove the open thread |
| <kbd>Mod</kbd>+click        | Add / remove a thread        |
| <kbd>Shift</kbd>+click      | Select a range               |
| <kbd>Mod</kbd>+<kbd>A</kbd> | Select all visible threads   |
| <kbd>Esc</kbd>              | Clear the selection          |

## Board lanes

| Keys         | Action                 |
| ------------ | ---------------------- |
| <kbd>1</kbd> | Move to Inbox          |
| <kbd>2</kbd> | Move to To reply       |
| <kbd>3</kbd> | Move to Waiting on     |
| <kbd>4</kbd> | Move to Read later     |
| <kbd>5</kbd> | Move to Done (archive) |

## Composer

| Keys                                                                                   | Action                                               |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| <kbd>Mod</kbd>+<kbd>Enter</kbd>                                                        | Send                                                 |
| <kbd>Esc</kbd>                                                                         | Close the composer (minimizes it if there's content) |
| <kbd>/</kbd> (in the body)                                                             | Insert block (slash menu)                            |
| <kbd>Enter</kbd> / <kbd>,</kbd> / <kbd>;</kbd> / <kbd>Tab</kbd> (in a recipient field) | Add the typed address                                |

## Chat layout

| Keys                              | Action           |
| --------------------------------- | ---------------- |
| <kbd>Enter</kbd>                  | Send quick reply |
| <kbd>Shift</kbd>+<kbd>Enter</kbd> | New line         |

Shortcuts are defined in `src/hooks/useShortcuts.ts` (global) and in the composer and chat components.
