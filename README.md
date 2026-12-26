# Dellivery NDR Rescue

A runnable pilot for a last-mile operations desk. It opens a multilingual web chat for each failed COD delivery, asks the customer to confirm a fix, and tracks the resulting TMS request. The desk can review, take over and release a conversation.

**Start with Node.js 24** from the directory containing this README.

```sh
npm start
```

Open [the desk](http://127.0.0.1:3030). The compiled React UI is included. The server and tests use only built-in Node modules. No account, paid API, package installation or network is necessary for replay. Keep the process running for reminders and retries.

## Two-minute demo

1. Open **Customer chat**, keep English, then select **Open customer chat**. Use **Reschedule**, choose a valid date and slot, then confirm. Close the chat to see the desk record. Open **Write-back** to inspect its simulated payload.
2. Start an address case. Send `Flat 302, Lake Road, near SBI ATM, pincode 50003`. Send `500032` and confirm. The agent retains the street and landmark while checking the corrected PIN.
3. Try `Parso shaam ko bhej do` or `நாளை காலை வாருங்கள்`. A Sunday request prompts for another day. Confirm only after checking the date.
4. To test takeover, open **Conversations**, select an in-progress case, and open **Customer chat** in a second tab using the button inside the case. On the desk select **Take over**, reply, and release. Customer messages remain visible during takeover.
5. Use **Simulate reminder** and then **Simulate handoff** on an open replay case. Try `STOP` in a different chat. Opt-out prevents subsequent automated or desk replies.

Choose **TMS integration** to switch data sources. **Analytics** explains the rescue metric. **Settings** changes cost assumptions. Export respects the current filters and omits chat text, names, phone numbers and street addresses.

## Put this app on GitHub

Create an **empty, private repository** at [github.com/new](https://github.com/new) and leave README creation unchecked. From the extracted project directory run the following after replacing YOUR-USERNAME and the repository name with yours.

```sh
git init -b main
git add .
git commit -m "Build Dellivery NDR rescue pilot"
git remote add origin https://github.com/YOUR-USERNAME/dellivery-ndr.git
git push -u origin main
```

The included workflow runs on pushes and pull requests. GitHub Pages cannot run the Node worker or SQLite. Use a Node or Docker host with a persistent volume for the running app. Keep the repository private unless the pilot data is cleared for publication. The sample transcripts include illustrative addresses. Never commit actual customer conversations or credentials.

## Sandbox setup

The app defaults to offline replay. The sandbox documentation was accessible during development. Tenant creation repeatedly returned HTTP 500, so live response shapes and write acknowledgements still need verification. Start with an isolated test tenant.

If you already have a sandbox key, copy .env.example to .env and set TMS_KEY. Otherwise this optional one-time command calls the supplied tenant endpoint and saves its key to an ignored file. It refuses to overwrite an existing file.

```sh
node provision.mjs
node --env-file=.env server.mjs
```

Select **TMS integration → Switch to sandbox** and look for a successful poll timestamp. Use **All time** to include older attempts. Each new open NDR creates a private chat with an initial message. Open a sandbox conversation, use the private chat link, and verify the response in **Timeline** and **Write-back**. Inspect the corresponding shipment in the sandbox before expanding the pilot. No outbound WhatsApp, SMS or real payment provider is connected. The TMS is responsible for sending prepaid links.

| Setting | Default | Purpose |
| --- | --- | --- |
| HOST | 127.0.0.1 | Local access |
| PORT | 3030 | HTTP port |
| TMS_KEY | Empty | Enables real sandbox polling and writes for sandbox cases only |
| OPS_TOKEN | Empty | Shared desk access token. Required outside loopback, minimum 16 characters |

### Docker

Set a strong random OPS_TOKEN in .env before running. Enter the same token at the desk sign-in prompt.

```sh
docker build -t dellivery-ndr .
docker run --rm --env-file .env -e HOST=0.0.0.0 -p 127.0.0.1:3030:3030 -v dellivery-store:/app/runtime dellivery-ndr
```

## Architecture

```mermaid
flowchart TD
  A[Paginated TMS feed] --> B[Deduplicate and save in SQLite]
  B --> C[Local intent classifier and dialogue state]
  C <--> D[Customer web chat]
  C --> E{Customer confirms?}
  E -->|Yes| F[Durable write queue]
  E -->|No| C
  F --> G[TMS acknowledgement or retry]
  G --> H[Ops console]
  C -->|Escalate| H
  H -->|Take over| D
```

- **Language and decision-making.** A local character-trigram nearest-neighbour classifier handles intent similarity. Deterministic language, slot, PIN, consent and safety checks constrain actions. No customer text goes to an external AI. The four supported modes are English, Hindi, Hinglish and Tamil. Missing language starts in English and adapts on reply. There is no generative model or LLM API requirement.
- **Recovery.** Reattempts allow today through three days ahead in IST except Sundays. The available slots are morning, afternoon and evening. Account for courier cutoffs before production. Address changes need a numbered line, a landmark and a serviceable PIN. City is inherited. Timing and payment changes, returns and address updates require explicit confirmation. Requests for refunds, discounts or free delivery trigger a policy response.
- **Reliability.** The worker polls up to 50 open NDRs at a time. A persisted 2.15-second gate caps requests below 30/minute. The cursor is saved after ingestion. Duplicate NDR IDs and AWBs are ignored. A complete sweep pauses four minutes. Jobs are committed before external calls, leased for 30 seconds and retried using the same Idempotency-Key. Timeouts, 5xx and 429 use backoff with jitter and Retry-After. After six failed attempts, review the error and retry from the desk. A rejected write never generates a success message.
- **Consent.** STOP has priority, including during takeover. It records one acknowledgement and suppresses future messages locally by a salted contact fingerprint before the TMS call. Never reset a live database without preserving suppression records. Silence triggers one reminder at 45 minutes, then desk handoff after another 75 minutes. These intervals are pilot choices.
- **Storage.** The runtime directory holds SQLite state, including chat messages and corrected addresses. The original phone and original street line are discarded. Customer chat URLs are bearer capabilities. Keep them private. The local server binds to loopback by default. For deployment use TLS, protect server logs from query-string capture, restrict access, add expiring customer links, individual staff identities and a retention policy. Use one persistent worker and one tenant per database.
- **Measurement.** A rescue means an acknowledged reattempt, address update or switch to prepaid. It does not establish delivery or payment. Cost per rescue divides estimated outbound message and desk intervention costs by rescues. Defaults of ₹0.50/message and ₹5/review are illustrative. The pilot targets are below 24% RTO, over 70% reattempt success and median resolution under two hours. Reconcile actual delivered/returned scans with a comparison cohort before claiming savings. The 30-minute KPI measures availability in web chat, without proof that the customer opened it.

## Tests and development

```sh
npm test
npm run eval
# Optional, only when changing React source or rebuilding the browser bundle
npm ci
npm run rebuild
```

The benchmark in evaluation.json passed 300/300 supplied cases at a fixed Wednesday clock with simulated serviceability and writes. The checks cover intent, confirmation outcome, exact address fields and rejected PINs, slot/date, no reply, opt-out and language. This is a regression suite on known examples. It provides no estimate of accuracy on unseen messages. Additional tests exercise Sunday boundaries, overlapping leases, backoff, STOP across shipments and 2,000-event ingestion over 40 mocked pages.

| Path | Contents |
| --- | --- |
| core/agent.js, copy.js, nlu.js | Conversation state, local language templates and classifier |
| core/db.js, tms.js, api.js | Storage, sandbox transport, queue, polling and HTTP API |
| server.mjs, sqlite.mjs, schema.sql | Node HTTP service and SQLite adapter |
| ui/App.jsx, public/ | React source and prebuilt client |
| fixtures/ | 2,000 sanitized sample events and 300 labelled pilot dialogues |
| prepare.mjs, core/replay.js | Phone-free sample catalogue and reproducible simulated history |
| tests/, evaluate.mjs | Automated integration tests and benchmark runner |

The initial dashboard pairs the 300 dialogues with sample shipment details and distributes them across seven simulated days. Sunday rules apply, so its rescue count varies with the calendar. Replay uses a local PIN-prefix approximation. Historical timers pause at the final sample turn. New practice cases use real timers. For the live sandbox, the worker consults the PIN endpoint. To regenerate the catalogue after editing fixtures, run `node prepare.mjs`. The expected answers are excluded from the runtime catalogue.
