# Claim batch measurements

Measured by `off-chain/src/lifecycle.integration.test.ts` on a Yaci devnet (devnet `just test`), on 2026-12-10.
One shard of 220 allocations, token reward, campaign script by reference. Batches run in sequence, so each one proves against a smaller trie.
Limits: 16,384 bytes per transaction, 14,000,000 memory and 10,000,000,000 steps per transaction.

| Claims (N) | Result | Tx size (bytes) | Memory | CPU steps | Fee (lovelace) | Memory per claim | Steps per claim |
|---:|---|---:|---:|---:|---:|---:|---:|
| 5 | fits | 3699 | 1,804,088 | 606,855,458 | 611,577 | 360,817 | 121,371,091 |
| 10 | fits | 6809 | 3,367,415 | 1,124,438,472 | 875,938 | 336,741 | 112,443,847 |
| 15 | fits | 10141 | 5,141,601 | 1,704,199,676 | 1,166,718 | 342,773 | 113,613,311 |
| 20 | fits | 12963 | 6,511,471 | 2,168,530,078 | 1,403,405 | 325,573 | 108,426,503 |
| 25 | fits | 15511 | 7,681,540 | 2,568,917,728 | 1,611,898 | 307,261 | 102,756,709 |
| 30 | fails: the transaction takes 19075 bytes, more than the 16384 allowed | | | | | | |

Largest batch that fit: N = 25.
