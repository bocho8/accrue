// Browser globals the off-chain library's dependencies expect from Node.
// Imported first in main.tsx, before any module that reads them.

import { Buffer } from "buffer"
import process from "process"

const g = globalThis as Record<string, unknown>
g.Buffer ??= Buffer
g.process ??= process
g.global ??= globalThis
