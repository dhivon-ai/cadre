# Rust Styleguide

Apply `general.md` first. Follow the workspace’s Rust edition, minimum supported Rust version, formatter settings, and lint policy.

## Types and ownership

- Wrap identifiers in distinct newtypes when mixing them up would be a bug. For example, a function taking a `RequestId` should reject an `AgentId` at compile time.
- Borrow values for inspection and take ownership when the callee stores or consumes them. Make the owner of each file, child process, or terminal handle responsible for its lifetime and cleanup.
- Model mutually exclusive states with enums. Use exhaustive matches where a new variant requires a deliberate response.

## Errors and interfaces

- Return `Result` for recoverable failures. Propagate errors with `?` and preserve the cause when adding context. Give callers typed error variants when they need to choose a recovery action.
- Reserve panics for broken invariants. Report malformed input, failed I/O, and disconnected peers through the normal error path.
- Keep library interfaces focused on domain types. Convert terminal, network, or storage representations at the boundary that owns them.

## Verification

- Use the workspace’s established Cargo checks. Typical commands are `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets`, and `cargo test --workspace`.
- Exercise recovery and cleanup as well as success. Use unit tests for state transitions and integration tests for public crate behavior.

## Sources

- [Rust API Guidelines on type safety](https://rust-lang.github.io/api-guidelines/type-safety.html)
- [The Rust Book on ownership](https://doc.rust-lang.org/book/ch04-00-understanding-ownership.html)
- [The Rust Book on recoverable errors](https://doc.rust-lang.org/book/ch09-02-recoverable-errors-with-result.html)
- [The Cargo Book on workspaces](https://doc.rust-lang.org/cargo/reference/workspaces.html)
