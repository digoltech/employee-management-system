# Module-flow exporter

`05-module-flows.md` is the editable source. This exporter extracts its Mermaid blocks, renders SVG diagrams, embeds them in offline HTML, and prints the same HTML to PDF. The original four document exports are preserved. A library index links all five documents.

## Dependencies

Install Python dependencies from `requirements.txt`. Install `@mermaid-js/mermaid-cli@12.2.0` and `puppeteer` in an external tooling directory, with `PUPPETEER_SKIP_DOWNLOAD=true` when using an existing browser. Use `python -m playwright install chromium` if needed.

## Export

From this project root:

```powershell
python project-documentation/tools/export-module-flows.py --mermaid-cli "C:/path/to/node_modules/@mermaid-js/mermaid-cli/src/cli.js" --browser "C:/path/to/chrome.exe"
```

The local browser-path configuration and temporary visual-review images are ignored by Git. Dependencies are documentation tooling, not application runtime packages. The exporter does not start the application, connect to a database, send messages or deploy anything.

## Validation

The build checks Markdown and HTML links/contents anchors, Mermaid rendering, embedded images, horizontal HTML overflow, selectable PDF text and text page boundaries. `module-flow-validation.json` records source/PDF hashes and source baseline. Inspect the latest rendered diagram/table pages before marking visual review complete. A source snapshot is not production acceptance or a claim that application tests were rerun.
