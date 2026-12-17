# Escape Crystal workspace UX audit

The main task is to find an encounter, verify when a player should receive a warning, and share a reviewable change. The highest priorities were protecting work, making the library scope clear and keeping the next action visible on phones.

| Screen | Finding | Change or decision |
| --- | --- | --- |
| Launch and recovery | A temporary session can look like an ordinary saved session once editing begins. | Preserve recovery download and retry. Show paused saving consistently and provide a workspace download in Tools. |
| Library | The initial list showed 198 core encounters under “All encounters” against a total of 1,423 in the test snapshot. | Label the core count and offer Browse all. Keep search across the full catalog by default. Remember the grid or list choice. |
| Results and empty states | Clearing text and clearing filters were easy to confuse. Missing wiki images left large, nearly empty cards. | Give both search fields separate clear controls, keep their filters and focus, and use category icons when images are missing. |
| My drafts | Sorting squeezed the search box on phones. The slash shortcut could interfere with text entry in dialogs. | Stack the controls on narrow screens, share the library shortcut and announce matching draft counts. |
| Guide, wiki import and linking | A hovered import mode looked selected. The link picker lacked the other dialogs’ focus handling. | Separate hover from selection, enlarge touch targets and return focus to the original trigger when possible. Include storage recovery guidance in the guide. |
| Workspace tools | The difference between checking and applying updates was buried in the instructions. | Explain what each action changes and how to keep a copy if saving fails. |
| Existing encounter and fresh setup | The crystal timer lost its styling in the existing editor. Applying a section could announce a successful save even when storage failed. | Share the timer palette and distinguish applying edits from saving a draft. Keep the overview and section navigation. |
| Coverage and entrance | A disabled action gave no reason to stop. Read-only entries still offered an editing path. | Prompt for a region, keep the map usable without imagery and offer a return path for linked entries. Preserve the separate approach, object and warning controls. |
| Review and export | An empty selection gave little direction. The export formats were hard to distinguish. | Explain how to enable export and when to share JSON or use a patch. |
| Pull request | Switching preview tabs on phones could put the account summary back in the way. An unavailable model lookup was reported as a service outage. | Keep preview content in view, identify model lookup failures, and label map evidence by purpose, floor and region. |

## Verification

- Checked the library, drafts, existing editor, map, entrance, review and export at 320, 390, 768 and 1,440 CSS pixels in headless Chrome. Checked guided setup, recovery, tools and import at phone and desktop widths.
- Exercised keyboard search, dialog dismissal and focus return, layout persistence, draft reload, discard and undo, and a simulated storage write failure. Confirmed a temporary session could download a workspace file.
- Used the local Worker fixture for preparation, review, confirmation and the submission receipt. The fixture substitutes GitHub responses and map tiles. No live contribution was made.
- Blocked external HTTPS during browser checks to exercise unavailable assets and wiki recovery. Live wiki import, real map imagery, production OAuth, physical touch devices and screen readers remain unverified.

## Further checks

Measure initial load on a throttled connection before changing how reference data is delivered. The production build still reports large JavaScript chunks. Check map dragging and the on-screen keyboard on physical phones, especially in landscape with an advisory visible.
