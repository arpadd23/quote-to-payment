# The public demo is a static page that replays recorded model output

The demo must be something a visitor can try with no account, embedded in the owner's portfolio site, which makes no third-party requests and sets no cookies. A demo that called a model on every click would need a server, an exposed or proxied API key, a spending cap and abuse protection. So the demo ships as static files: the full quote-to-cash engine runs in the browser, and wherever the engine asks for a Reading or a Wording it gets one recorded earlier from a real model run and committed to the repo. The page says so plainly.

The engine therefore has to be pure TypeScript with no Node-only dependencies, and every outside thing (model, invoicing provider, mail) sits behind an interface with a simulated implementation. Time is not an outside thing here: the day lives in the Ledger and moves only when the engine is told to advance.

## Considered options

- **Live model behind a small server.** Rejected for the first release: cost, abuse, and a server to keep alive for a portfolio piece.
- **Video only.** Rejected: a visitor cannot poke at it, and "works on video" proves little.

## Consequences

- The demo cannot handle text a visitor types freely; it offers a fixed cast of customers and Replies.
- Recorded output goes stale when prompts change, so re-recording is part of changing a prompt.
