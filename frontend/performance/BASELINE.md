# Frontend performance baseline

Measured from the production Vite build before route splitting, with the responsive dashboard changes already present in the working tree.

| Measure                          |                                                                             Baseline |
| -------------------------------- | -----------------------------------------------------------------------------------: |
| Initial JavaScript               |                                             1,990,008 bytes raw / 492,040 bytes gzip |
| Initial CSS                      |                                                120,497 bytes raw / 25,790 bytes gzip |
| Route-specific JavaScript        |                   0 bytes additional; all route code was in the initial entry bundle |
| Largest emitted JavaScript asset |                                                                  1,990,008 bytes raw |
| Lighthouse                       | Not recorded: no authenticated browser fixture was available during baseline capture |

## Optimized baseline

Measured after route splitting from the production build on 2026-10-24:

| Measure                           |                                         Optimized |
| --------------------------------- | ------------------------------------------------: |
| Initial JavaScript                |             249,207 bytes raw / 82,500 bytes gzip |
| Initial CSS                       |              91,571 bytes raw / 16,500 bytes gzip |
| Largest dashboard route graph     | Admin home: 273,383 bytes raw / 94,072 bytes gzip |
| Salary route graph                |             146,868 bytes raw / 36,887 bytes gzip |
| Reports route graph               |             103,769 bytes raw / 28,975 bytes gzip |
| Routes analyzed by budget checker |                                                28 |

Mobile Lighthouse runs against the local production preview (no backend fixture):

| Route    | Performance |    FCP |    LCP |    TBT | CLS |
| -------- | ----------: | -----: | -----: | -----: | --: |
| `/login` |        0.91 | 2.73 s | 2.73 s |   0 ms |   0 |
| `/home`  |        0.81 | 3.17 s | 3.54 s | 196 ms |   0 |

These Lighthouse numbers are a current reference rather than a pre-change comparison; repeat them on the same device and network profile for meaningful trend comparisons. Admin and employee routes were checked with a local mock role token, but their backend requests failed because the API server was unavailable.

The budgets in `budgets.json` are based on the optimized build with room for normal small changes. The production build checks the initial transfer and every route's static chunk graph so route code cannot silently return to the startup bundle.
