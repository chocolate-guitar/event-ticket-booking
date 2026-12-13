# AI chat history

This folder holds the AI chat history for this project, as the assessment asks.

- **Everything here is an unedited export.** Nothing is summarised, converted, edited or redacted.
- `claude-code/` holds the finished Claude Code session transcripts, each copied byte-for-byte
  from `~/.claude/projects/` (checked with `cmp`). They are listed below in the order they were run.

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
| `claude-code/2a83f8d4-2473-4fcb-9f26-5765cecdde98.jsonl` | 2026-12-12 20:46 | 2026-12-13 10:58 | 4,880,738 bytes |
| `claude-code/580e24f4-614f-4bf7-ab83-83620a580fb7.jsonl` | 2026-12-13 12:19 | 2026-12-13 13:30 | 1,326,962 bytes |
| `claude-code/2a83f8d4/subagents/model-calls/calls.jsonl.record` | 2026-12-13 | 2026-12-13 | 18,258 bytes |

All eight sessions are finished, so these exports are complete.

The last row is a subagent transcript that the `e3191814` session spawned. It is kept under the
same folder layout it has in `~/.claude/projects/`, next to its parent session, together with its
`.meta.json` and `.prefix.json` files.

`73a98dd4-...` was started with `/clear` after `e3191814`, and `2a83f8d4-...` was started with `/clear`
after `73a98dd4-...`. Each was added once it had ended. The `2a83f8d4` session also has a
`subagents/model-calls/calls.jsonl.record` file, copied under the same layout.

`580e24f4-...` was started with `/clear` after `2a83f8d4-...` and has ended, so it is added. The session
that made this copy (`48ffde96-...`, started with `/clear` after `580e24f4-...`) was still running, so it is
not included. It can be added once it has ended.

Every file was copied byte-for-byte and checked with `cmp`. The small `custom-title.json` files that
sit next to some transcripts in `~/.claude/projects/` are session titles, and the `tool-results/` folder
of `2a83f8d4` holds screenshots from the browser tool. Neither is a transcript, so they are not copied.

Some tests and the seed script use obviously fake values (for example `admin-pass-123` and
`test-secret-test-secret-...`). They are test fixtures, not real credentials.
