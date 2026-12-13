# KΛRNO Plasmic Studio (English / 日本語)

## Development startup

This customization is in `platform/wab`, the Studio application in the Plasmic monorepo. Follow the upstream [development guide](https://github.com/plasmicapp/plasmic/blob/master/platform/wab/README.md) and root README. The upstream application requires Node.js 22.12 or newer, pnpm 11, its monorepo setup/build, and the local development database and services. After setup, run `pnpm dev` from the repository root (or `pnpm dev` from `platform/wab`). The development server uses the upstream local environment and is not a hosted deployment.

## Language preference

Studio has an **English / 日本語** selector in the editor toolbar. Japanese is the first-run default; the preference is stored in browser local storage under `plasmic-studio-language` and updates the top document's `lang` attribute. Translation resources are JSON files in `platform/wab/src/wab/client/locales/` and are keyed by meaning (`editor.insert.title`, `editor.layers.title`, etc.). Add each key to both `en.json` and `ja.json`; missing Japanese entries fall back to English. Use `{{name}}` placeholders for variables, with sentence order defined independently in each locale. For plurals, add `_one` and `_other` variants (Japanese normally only needs `_other`); pass `count` to `t()`. Keep user-authored canvas text, project names, component identifiers, persisted project data, and generated code outside these UI resources.

## Japanese UI coverage

The language selector, insert panel and search prompt, common insert categories and insertion actions, layer/outline navigation and search, left navigation groups and labels, right-pane tabs, shared sidebar property labels and sections, common style-control terminology, dashboard navigation, project and branch menus, component actions, arena context menus, preview controls, zoom menu, shared input placeholders and icon-button tooltips, save-in-progress tooltip, project rename/duplicate/move prompts, component create/wrap dialogs, host-load warning, publish and GitHub controls, keyboard shortcut dialog, Figma import instructions, image selection, transform controls, responsive canvas actions, CMS and team menu labels, login/password-reset forms, email-verification flow, and Ant Design controls use the English/Japanese resources. Japanese is the first-run default; English remains available through the language selector. The locale files currently contain 1,319 matched English/Japanese keys.

The migration remains incomplete. Less common dashboard/project and page actions, several top-bar menus and tooltips, some responsive device controls, style/property controls outside shared controls, publish setup wizard details, many settings and data-source dialogs, notifications and errors, tutorial copy, and descriptions supplied by installable packages or custom templates still need migration. Translate only UI-owned strings; keep user/project data and generated code unchanged.

## License

Keep the upstream `LICENSE.md` (MIT) and `LICENSE.platform.md` notices with redistributed builds. This change modifies the Studio UI only. See upstream licensing files for covered platform components and conditions.
