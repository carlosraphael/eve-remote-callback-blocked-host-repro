# Remote agent call hangs when the callback hostname resolves to a blocked address

Minimal reproduction for eve 1.6.0. Two agents created with `npx eve@1.6.0 init --agents parent,child`
and trimmed to what the repro needs: `parent` calls `child` as a remote agent, both under `eve start`
on 127.0.0.1. The models are `mockModel`, so no provider credentials are needed.

The parent's callback origin is `WORKFLOW_LOCAL_BASE_URL`. The script runs the same call twice:

1. with a callback hostname that resolves to 127.0.0.1 (`127.0.0.1.nip.io`, a public wildcard DNS
   name). If your resolver refuses public names that resolve to 127.0.0.1 (DNS-rebind protection),
   add `127.0.0.1 callback.test` to `/etc/hosts` and set `CALLBACK_HOST=callback.test`;
2. with the literal `127.0.0.1`.

The callback host must resolve to 127.0.0.1, not a LAN address: `WORKFLOW_LOCAL_BASE_URL` also
carries the parent's own queue deliveries, so it has to reach the parent.

Outside `eve dev`, the child refuses both callback destinations. With the literal, it rejects the
session at start and the parent's call fails. With the hostname, it accepts the session, refuses
the callback when it tries to send it, and the parent's call never settles.

```bash
# Linux or macOS
npm install
npm run build
npm run repro   # about 45 s; WAIT_MS (default 30000) bounds run 1
```

Output on eve 1.6.0:

```text
1. callback host 127.0.0.1.nip.io (resolves to 127.0.0.1)
  parent events: turn.started call.requested task.started call.started child.opened child.sent
  child log: Callback delivery refused: URL must not target localhost, private, link-local, or reserved IP addresses.
  parent turn still open after 30.0s (no call.settled)

2. callback host 127.0.0.1 (literal)
  parent events: turn.started call.requested task.started call.started call.settled task.ended turn.settled
  call.settled: failed (Step "step//eve@1.6.0//openAgentSessionStep" failed after 3 retries: Remote agent "child" create-session request failed with HTTP 400.)
  child log: no refused callback
  parent turn ended after 3.9s

expected: 1 fails at session start, like 2.
current:  1 waits forever. The child accepted the session, then refused the callback.
```

Files that matter:

- `agents/parent/agent/subagents/child.ts`: `defineRemoteAgent` with `url: () => process.env.CHILD_URL`.
- `agents/child/agent/channels/eve.ts`: admits the parent with a fixed bearer (remote dispatch needs
  an authenticated caller).
- `agents/*/agent/agent.ts`: `mockModel`s; the parent calls `child` once.
- `repro.mjs`: starts both apps, opens a parent session, prints the parent's events and the child's
  refusal, stops both.
