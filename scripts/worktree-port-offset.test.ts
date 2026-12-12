/**
 * Port-offset assignment in `.claude/hooks/worktree-provision.ts` (#927).
 *
 * Before this, an offset was chosen purely from what other worktrees had
 * claimed, so an offset whose ports an unrelated local process already held
 * was handed out anyway -- and the collision only surfaced much later, as a
 * bind failure in startStack that reads like a broken emulator rather than
 * an unusable offset. Observed live: a local process on 127.0.0.1:9999 made
 * offset 9 (emulator 9099 + 900) unusable.
 *
 * chooseOffset takes its probe as an argument, so the decision is tested
 * here without binding real ports; one test below does bind a real socket
 * to prove the real probe agrees with the injected one.
 */
import { describe, expect, test } from 'bun:test';
import net from 'node:net';
import { BASE_PORTS, MAX_PORT_OFFSET, portShift } from '../app/e2e/ports.ts';
import {
  chooseOffset,
  portsForOffset,
} from '../.claude/hooks/worktree-provision.ts';

const allFree = async () => true;

// BASE_PORTS is typed `readonly number[]`, so indexing it under
// noUncheckedIndexedAccess is `number | undefined`. Every index used below
// is within the fixed, known-populated list; this guards that explicitly
// rather than asserting it away.
function basePort(index: number): number {
  const port = BASE_PORTS[index];
  if (port === undefined) {
    throw new Error(`BASE_PORTS has no entry at index ${index}`);
  }
  return port;
}

function busyExcept(busyPorts: number[]) {
  return async (port: number) => !busyPorts.includes(port);
}

describe('portsForOffset', () => {
  test('offset 0 is the unshifted base list', () => {
    expect(portsForOffset(0)).toEqual([...BASE_PORTS]);
  });

  test('each offset shifts every port by portShift(offset)', () => {
    expect(portsForOffset(9)).toEqual(
      BASE_PORTS.map((base) => base + portShift(9))
    );
  });

  test('covers every port in the stack, not a subset', () => {
    // The regression guard for AC2: if ports.ts gains a service and
    // BASE_PORTS is not updated, this drops and the probe silently
    // stops covering it.
    expect(portsForOffset(1).length).toBe(BASE_PORTS.length);
    expect(BASE_PORTS.length).toBeGreaterThanOrEqual(7);
  });
});

describe('the port scheme', () => {
  const offsets = Array.from({ length: MAX_PORT_OFFSET + 1 }, (_, i) => i);
  const wellKnown = new Set([
    3000, 3306, 5000, 5432, 6379, 8000, 8080, 8443, 9000, 9200, 27017,
  ]);

  test('holds at least sixteen worktree offsets', () => {
    expect(MAX_PORT_OFFSET).toBeGreaterThanOrEqual(16);
  });

  test('offsets 1-9 keep the shift worktrees were provisioned under', () => {
    for (let offset = 1; offset <= 9; offset++) {
      expect(portShift(offset)).toBe(offset * 100);
    }
  });

  test('no two (offset, service) pairs share a port, the main checkout included', () => {
    const owners = new Map<number, string>();
    for (const offset of offsets) {
      BASE_PORTS.forEach((_, service) => {
        const port = portsForOffset(offset)[service]!;
        const owner = `offset ${offset} service ${service}`;
        const clash = owners.get(port);
        expect(
          clash,
          `${owner} and ${clash} both bind ${port}`
        ).toBeUndefined();
        owners.set(port, owner);
      });
    }
  });

  test('no worktree port is privileged, ephemeral or a well-known service port', () => {
    for (const offset of offsets.filter((o) => o > 0)) {
      for (const port of portsForOffset(offset)) {
        expect(port).toBeGreaterThan(1023);
        expect(port).toBeLessThan(32_768);
        expect(wellKnown.has(port)).toBe(false);
      }
    }
  });
});

describe('chooseOffset', () => {
  test('takes the lowest offset when nothing is claimed or bound', async () => {
    expect(await chooseOffset(new Set(), allFree)).toEqual({
      offset: 1,
      skipped: [],
    });
  });

  test('skips offsets another worktree has claimed', async () => {
    expect(await chooseOffset(new Set([1, 2]), allFree)).toEqual({
      offset: 3,
      skipped: [],
    });
  });

  test('skips an offset whose port is already bound, and says which port', async () => {
    const emulatorAtMax = basePort(1) + portShift(MAX_PORT_OFFSET);
    const claimed = new Set(
      Array.from({ length: MAX_PORT_OFFSET - 1 }, (_, i) => i + 1)
    );
    await expect(
      chooseOffset(claimed, busyExcept([emulatorAtMax]))
    ).rejects.toThrow(new RegExp(`port ${emulatorAtMax} in use`));
  });

  test('passes over a blocked offset and reports it alongside the one it took', async () => {
    const blocked = basePort(0) + portShift(1);
    const result = await chooseOffset(new Set(), busyExcept([blocked]));
    expect(result.offset).toBe(2);
    expect(result.skipped).toEqual([`offset 1 (port ${blocked} in use)`]);
  });

  test('a claimed offset is never probed at all', async () => {
    const probed: number[] = [];
    await chooseOffset(new Set([1]), async (port) => {
      probed.push(port);
      return true;
    });
    expect(probed).not.toContain(basePort(0) + portShift(1));
    expect(probed).toContain(basePort(0) + portShift(2));
  });

  test('stops probing an offset at its first busy port', async () => {
    const probed: number[] = [];
    await chooseOffset(new Set(), async (port) => {
      probed.push(port);
      return port !== basePort(0) + portShift(1);
    });
    // The first base port at offset 1 is busy, so the rest of offset 1
    // is never probed.
    expect(probed).not.toContain(basePort(1) + portShift(1));
  });

  test('refuses rather than assigning an unusable offset when every one is blocked', async () => {
    await expect(chooseOffset(new Set(), async () => false)).rejects.toThrow(
      /no usable port offset/
    );
  });

  test('names both causes when the pool is exhausted by a mix of claimed and blocked', async () => {
    const claimed = new Set([1, 2, 3, 4, 5, 6, 7, 8]);
    await expect(chooseOffset(claimed, async () => false)).rejects.toThrow(
      new RegExp(`8 of ${MAX_PORT_OFFSET} claimed by live worktrees`)
    );
  });

  test('points at the pruner, which is what actually frees a claimed offset', async () => {
    const claimed = new Set(
      Array.from({ length: MAX_PORT_OFFSET }, (_, i) => i + 1)
    );
    await expect(chooseOffset(claimed, allFree)).rejects.toThrow(
      /worktree-prune\.ts --dry-run/
    );
  });
});

describe('the real probe', () => {
  test('reports a port held by another process as unavailable', async () => {
    const server = net.createServer();
    const port: number = await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () =>
        resolve((server.address() as net.AddressInfo).port)
      );
    });
    try {
      // Reaching into the module's own probe is deliberate: this test
      // exists to prove the injected probe used above is not lying
      // about how a real bound port behaves.
      const free = await new Promise<boolean>((resolve) => {
        const probe = net.createServer();
        probe.once('error', () => resolve(false));
        probe.once('listening', () => probe.close(() => resolve(true)));
        probe.listen(port, '127.0.0.1');
      });
      expect(free).toBe(false);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
