# Default Styleguide Catalog

Use this catalog during `create`. Always propose the project template's `styleguides/general.md`, then select defaults from the approved technology stack. Present every selected guide for human approval; copy a default only when the human accepts it. The human may amend a default or provide a complete replacement.

| Tech-stack evidence | Default guides to propose |
| --- | --- |
| Go | `go.md` |
| Java | `java.md`, plus `maven.md` or `gradle.md` when used |
| Kotlin | `kotlin.md`, plus `gradle.md` or `maven.md` when used |
| Maven | `maven.md` |
| Gradle | `gradle.md` |
| HTML, CSS, or HTML/CSS | `html-css.md` |
| JavaScript | `javascript.md` |
| TypeScript | `javascript.md` and `typescript.md` |
| Browser JavaScript | `html-css.md` and `javascript.md` |
| Browser TypeScript | `html-css.md`, `javascript.md`, and `typescript.md` |
| React for the web with JavaScript | `html-css.md`, `javascript.md`, and `react.md` |
| React for the web with TypeScript | `html-css.md`, `javascript.md`, `typescript.md`, and `react.md` |
| Dart | `dart.md` |
| Flutter | `dart.md` and `flutter.md` |
| Swift | `swift.md` |
| SwiftUI | `swift.md` and `swiftui.md` |
| Python | `python.md` |
| Rust or Cargo | `rust.md` |

If the stack is not represented, derive a project guide from `styleguides/language.md`, official ecosystem guidance, repository evidence, and user input. Stage each project-authored guide as a separate `styleguides/<slug>.md` file for the same setup approval.

For brownfield projects, inspect formatter/linter/build configuration and representative source before proposing defaults. Existing automated conventions win unless the human explicitly approves a change.
