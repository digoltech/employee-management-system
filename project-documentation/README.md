# EMS | Project documentation

Read the architecture, system overview, feature catalogue and role matrix for context. Use **05 Module flows** for the current source-based decisions, forward and backward navigation, dismissal behaviour, error recovery and saved effects.

| Document                   | Markdown                   | PDF                                | HTML                                   |
| -------------------------- | -------------------------- | ---------------------------------- | -------------------------------------- |
| Employee Management System | System architecture        | [Read](01-system-architecture.md)  | [PDF](pdf/01-system-architecture.pdf)  | [HTML](html/01-system-architecture.html)  |
| Employee Management System | System flow                | [Read](02-system-flow.md)          | [PDF](pdf/02-system-flow.pdf)          | [HTML](html/02-system-flow.html)          |
| Employee Management System | Modules and features       | [Read](03-modules-and-features.md) | [PDF](pdf/03-modules-and-features.pdf) | [HTML](html/03-modules-and-features.html) |
| Employee Management System | Roles and ownership        | [Read](04-roles-and-ownership.md)  | [PDF](pdf/04-roles-and-ownership.pdf)  | [HTML](html/04-roles-and-ownership.html)  |
| 05 Module flows            | [Read](05-module-flows.md) | [PDF](pdf/05-module-flows.pdf)     | [HTML](html/05-module-flows.html)      |

[Open the HTML library](html/index.html). Mermaid sources and rendered diagrams are in `diagrams/05-*.mmd` and `diagrams/05-*.svg`. The PDF includes the diagrams; it does not require a Mermaid viewer.

## Scope and evidence

The module guide was reviewed against the current working tree on 21 December 2026, including source changes already present before this documentation task. The previous four documents and their exports are preserved as earlier review records. Their test results are historical evidence, not tests repeated for this addition. Where current source differs, the module guide calls out the difference.

The guide documents implemented behaviour and gaps. A diagram is not a claim that a live integration, email provider, storage service or deployment has been exercised. This change adds documentation and export tooling only.

## Rebuild and validate

See [export instructions](tools/README.md) and the [generated validation record](tools/module-flow-validation.json). The exporter regenerates only document 05, its diagrams and the HTML library index. It checks local links, rendered images, horizontal overflow and PDF text bounds. Visual review checks the final PDF diagrams and tables.

When code changes, update the relevant module conditions and side effects before regenerating the PDF. Keep the Markdown, Mermaid, SVG, HTML and PDF together.
