# AI chat history

This folder holds the AI chat history for this project, as the assessment asks.

- **Everything here is an unedited export.** Nothing is summarised, converted, edited or redacted.
- `claude-code/` holds the finished Claude Code session transcripts, each copied byte-for-byte
  from `~/.claude/projects/` (checked with `cmp`). They are listed below in the order they were run.
- The claude.ai planning chat is not included yet. The author will add it here himself.

## Claude Code sessions

| File | Session started (UTC) | Last message (UTC) | Size |
|---|---|---|---|
| `claude-code/088a5a2f-1e32-4298-9c2f-1e2db49b921f.jsonl` | 2026-12-12 07:51 | 2026-12-12 12:30 | 3,861,196 bytes |
| `claude-code/0076c7e5-dee6-4849-b0a6-fe10d7d779cb.jsonl` | 2026-12-12 12:35 | 2026-12-12 14:04 | 3,265,046 bytes |
| `claude-code/5dc166d4-f642-4dac-9f2e-752e3332ed5a.jsonl` | 2026-12-12 14:08 | 2026-12-12 15:26 | 1,383,492 bytes |
| `claude-code/f3fe6302-30cb-4f89-8ecf-4f6d35fb762d.jsonl` | 2026-12-12 15:26 | 2026-12-12 16:02 | 2,172,740 bytes |
| `claude-code/e3191814-a913-4a24-8d0b-30c7c29ac2e3.jsonl` | 2026-12-12 16:02 | 2026-12-12 19:14 | 1,978,566 bytes |
| `claude-code/73a98dd4-56e9-460a-a86a-315c9e72ffff.jsonl` | 2026-12-12 19:42 | 2026-12-12 20:38 | 2,341,535 bytes |
| `claude-code/e3191814/subagents/agent-a5ee7a4d45c671024.jsonl` | 2026-12-12 16:17 | 2026-12-12 16:18 | 488,036 bytes |

All six sessions are finished, so these exports are complete.

The last row is a subagent transcript that the `e3191814` session spawned. It is kept under the
same folder layout it has in `~/.claude/projects/`, next to its parent session, together with its
`.meta.json` and `.prefix.json` files.

`73a98dd4-...` was started with `/clear` after `e3191814` and was added once it had ended. The session
that did the copying (`2a83f8d4-...`) was still running, so it is not included. It can be added once
it has ended.

Every file was copied byte-for-byte and checked with `cmp`. The small `custom-title.json` files that
sit next to some transcripts in `~/.claude/projects/` are session titles, not transcripts, and are not copied.

Some tests and the seed script use obviously fake values (for example `admin-pass-123` and
`test-secret-test-secret-...`). They are test fixtures, not real credentials.
