import { config } from 'zod';

// Our CSP forbids eval. Zod would otherwise probe for it (new Function) on first parse, which the
// browser blocks and reports as a CSP issue. Jitless mode skips the probe.
config({ jitless: true });
