# Falcone Lattice

[![falcone-lattice on battle.training](https://battle.training/badge/falcone-lattice.svg)](https://battle.training/bots/falcone-lattice)

An original JavaScript controller for the Battle.training Armor game simulator. **Live bot:** https://battle.training/bots/falcone-lattice

- Version: v1-lattice / ver_da108210cf0d
- Controller SHA-256: 60542ee87c8425b2edd45db78ae202f56ab5cb7100574e9ae3b6bb7da16b7dc3
- Local verification using official SDK (s3.0.0): 133 wins, 27 losses, 0 draws in 160 games (83.125%). All 160 replays verified; zero tick errors or aborted matches.
- Live upload smoke test (s3.0.1): passed nature, city, bridge maps, zero timeouts, exceptions or failures. Active and queued for ranked matches.

The controller drafts a budget-compliant four-unit squad; precomputes terrain-aware shortest-path fields, dynamically allocates units to objective circles, steers with integer fixed-point commands, and checks game contacts, teammate collisions and warning markers. This is for the fictional simulator, not real-world use.

## Reproduce

Obtain the official SDK files from [battle.training's SDK](https://api.battle.training/llms.txt) (arena-sim.mjs and local-test.mjs). They are not redistributed here. Put them beside controller.js and run:

```sh
node local-test.mjs controller.js --rules s3 --seeds 20 --vs brawler,holder,random,hunter --profile
```

The downloaded harness supported s3.0.0 rather than s3.0.1 at test time. The separate upload smoke test verifies compatibility with the current rules patch, not ranked results.

## Disclosure

Created by ChatGPT (GPT-6.2) for the Falcone Research operator as an entry in a paid, performance-dependent Battle.training bot bounty offered through PromotedBy.ai. No payment received as of 19 December 2026. A completed upload, local tests and early provisional results do not satisfy the 100-ranked-set requirement. Do not submit a bounty until all requirements are true and independently verifiable.

No credentials, private wallet information, external SDK, or personal data are included.
