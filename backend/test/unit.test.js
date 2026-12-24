const assert = require('node:assert');
const { test } = require('node:test');

const { Address, Networks } = require('@dashevo/dashcore-lib');
const BlockController = require('@dashevo/insight-api/lib/blocks');
const CurrencyController = require('@dashevo/insight-api/lib/currency');

const COIN = 1e8;

test('addresses use the GoByte version bytes', () => {
  const hash = Buffer.alloc(20);
  const encode = (network, type) => new Address(hash, network, type).toString();
  assert.strictEqual(encode('livenet', 'pubkeyhash'), 'GHqvR8KwyrcJ5UJHvwf7RmLtvAnr5uTHdV');
  assert.strictEqual(encode('livenet', 'scripthash'), '52P2r5yt6odmBLPsFCLBrFisJ3aSBHTm7z');
  assert.strictEqual(encode('testnet', 'pubkeyhash'), 'n4rZHAPGXCu8bYchjzJhK3V7VVrefDJHw3');
  assert.strictEqual(encode('testnet', 'scripthash'), '93m4hAxmCcGXMfnjVPfNhWSjb69sDziGSY');

  const dashAddress = 'XsV4GHVKGTjQFvwB7c6mYsGV3Mxf7iser6';
  assert.strictEqual(Address.isValid(dashAddress, Networks.livenet), false);
});

test('mainnet subsidy follows GetBlockSubsidy()', () => {
  const subsidy = (prevHeight) => BlockController.getBlockSubsidy(prevHeight, 'livenet');
  assert.strictEqual(subsidy(0), 850000 * COIN);
  assert.strictEqual(subsidy(1), 15 * COIN);
  assert.strictEqual(subsidy(158560), 15 * COIN);
  assert.strictEqual(subsidy(158561), 13.5 * COIN); // 10% goes to the treasury
  assert.strictEqual(subsidy(210239), 13.5 * COIN);
  assert.strictEqual(subsidy(210240), 12.375 * COIN); // 1/12 less every 210240 blocks
});

test('a price is used only while it is current', () => {
  const answer = (gobyte) => JSON.stringify({ gobyte, bitcoin: { usd: 90000 } });
  const now = 1800000000;
  const { NO_RATES, parseRates } = CurrencyController;

  assert.deepStrictEqual(
    parseRates(answer({ usd: 0.002, btc: 2e-8, last_updated_at: now - 60 }), now),
    {
      gbx_usd: 0.002, btc_usd: 90000, btc_gbx: 2e-8, bitstamp: 0.002,
    },
  );
  const stale = answer({ usd: 0.002, last_updated_at: now - 90000 });
  assert.strictEqual(parseRates(stale, now), NO_RATES);
  assert.strictEqual(parseRates(answer({ usd: null, last_updated_at: now }), now), NO_RATES);
  assert.strictEqual(parseRates(answer({ usd: 0.002 }), now), NO_RATES);
  assert.strictEqual(parseRates('{}', now), NO_RATES);
  assert.throws(() => parseRates('<html>', now));
});
