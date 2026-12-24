// Compares the Insight API with the RPC answers of the node behind it. Run through regtest.sh.
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const { once } = require('node:events');
const path = require('node:path');
const { after, before, test } = require('node:test');

const io = require('socket.io-client');

const {
  INSIGHT_URL, GOBYTE_RPC_URL, GOBYTE_RPC_USER, GOBYTE_RPC_PASSWORD,
} = process.env;
const API = `${INSIGHT_URL}insight-api-gobyte`;
const COIN = 1e8;

async function rpc(method, ...params) {
  const credentials = Buffer.from(`${GOBYTE_RPC_USER}:${GOBYTE_RPC_PASSWORD}`).toString('base64');
  const response = await fetch(GOBYTE_RPC_URL, {
    method: 'POST',
    headers: { authorization: `Basic ${credentials}` },
    body: JSON.stringify({ method, params }),
  });
  const { result, error } = await response.json();
  assert.strictEqual(error, null, `${method}: ${JSON.stringify(error)}`);
  return result;
}

async function get(route) {
  const response = await fetch(`${API}${route}`);
  assert.strictEqual(response.status, 200, `${route}: ${response.status}`);
  return response.json();
}

const post = (route, body) => fetch(`${API}${route}`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

const mine = (address) => execFileSync(
  'python3',
  [path.join(__dirname, 'mine.py'), '1', address],
  { encoding: 'utf8' },
).trim();

let minerAddress;
let socket;

before(async () => {
  const coinbase = (await rpc('getblock', await rpc('getblockhash', 1), 2)).tx[0];
  [minerAddress] = coinbase.vout[0].scriptPubKey.addresses;
  socket = io(INSIGHT_URL);
  await once(socket, 'connect');
  socket.emit('subscribe', 'inv');
});

after(() => socket.close());

test('blocks have the hash, links and reward the node reports', async () => {
  const genesis = await get(`/block/${await rpc('getblockhash', 0)}`);
  assert.strictEqual(genesis.reward, '50.00000000');

  for (const height of [1, 2, 149, 150, 151, 152, 301, 432, 1000, 1001, 1002]) {
    const hash = await rpc('getblockhash', height);
    const expected = await rpc('getblock', hash);
    const { subsidy } = await rpc('getblockstats', height, ['subsidy']);
    const block = await get(`/block/${hash}`);

    assert.strictEqual((await get(`/block-index/${height}`)).blockHash, hash);
    assert.strictEqual(block.hash, hash);
    assert.strictEqual(block.height, height);
    assert.strictEqual(block.previousblockhash, expected.previousblockhash);
    assert.strictEqual(block.nextblockhash, expected.nextblockhash);
    assert.strictEqual(block.merkleroot, expected.merkleroot);
    assert.strictEqual(block.bits, expected.bits);
    assert.strictEqual(block.size, expected.size);
    assert.deepStrictEqual(block.tx, expected.tx);
    assert.strictEqual(Math.round(block.reward * COIN), subsidy, `reward of block ${height}`);
  }
});

test('an unknown block is not found', async () => {
  const response = await fetch(`${API}/block/${'0'.repeat(63)}1`);
  assert.strictEqual(response.status, 404);
});

test('address totals match the address index', async () => {
  const expected = await rpc('getaddressbalance', { addresses: [minerAddress] });
  const address = await get(`/addr/${minerAddress}?noTxList=1`);
  assert.strictEqual(address.balanceSat, expected.balance);
  assert.strictEqual(address.totalReceivedSat, expected.received);

  const { txs, pagesTotal } = await get(`/txs?address=${minerAddress}`);
  assert.strictEqual(txs.length, 10);
  assert.ok(pagesTotal > 1);
});

test('a Dash address is refused', async () => {
  const response = await fetch(`${API}/addr/yP8A3cbdxRtLRduy5mXDsBnJtMzHWs6ZXr`);
  assert.strictEqual(response.status, 400);
});

test('a transaction is broadcast, announced and mined', async () => {
  const [coin] = (await rpc('listunspent', 101)).sort((a, b) => b.amount - a.amount);
  const target = await rpc('getnewaddress');
  const raw = await rpc('createrawtransaction', [{ txid: coin.txid, vout: coin.vout }], {
    [target]: 1.5,
    [minerAddress]: Number((coin.amount - 1.501).toFixed(8)),
  });
  const signed = await rpc('signrawtransactionwithwallet', raw)
    .catch(() => rpc('signrawtransaction', raw));

  const announced = once(socket, 'tx');
  const response = await post('/tx/send', { rawtx: signed.hex });
  assert.strictEqual(response.status, 200, await response.clone().text());
  const { txid } = await response.json();
  assert.strictEqual((await announced)[0].txid, txid);

  const unconfirmed = await get(`/tx/${txid}`);
  assert.strictEqual(unconfirmed.fees, 0.001);
  assert.strictEqual(unconfirmed.confirmations, 0);
  assert.strictEqual((await get(`/addr/${target}`)).unconfirmedBalance, 1.5);

  const newBlock = once(socket, 'block');
  const blockHash = mine(target);
  assert.strictEqual((await newBlock)[0], blockHash);
  assert.strictEqual((await rpc('getblock', blockHash)).tx.includes(txid), true);
  assert.strictEqual((await get(`/block/${blockHash}`)).tx.includes(txid), true);
});

test('an invalid transaction is refused', async () => {
  assert.strictEqual((await post('/tx/send', { rawtx: '00' })).status, 400);
});

test('a message signed by the wallet verifies', async () => {
  const address = await rpc('getnewaddress');
  const signature = await rpc('signmessage', address, 'GoByte');
  const verify = async (message) => (await post('/messages/verify', { address, signature, message })).json();
  assert.deepStrictEqual(await verify('GoByte'), { result: true });
  assert.deepStrictEqual(await verify('Dash'), { result: false });
});

test('status and the remaining routes answer', async () => {
  const height = await rpc('getblockcount');
  const { info } = await get('/status?q=getInfo');
  assert.strictEqual(info.blocks, height);
  assert.strictEqual(info.network, 'regtest');
  assert.strictEqual((await get('/status?q=getBestBlockHash')).bestblockhash, await rpc('getbestblockhash'));
  assert.strictEqual((await get('/sync')).syncPercentage, 100);

  // A new chain has too few transactions for an estimate
  assert.deepStrictEqual(await get('/utils/estimatefee?nbBlocks=2,6'), { 2: -1, 6: -1 });

  for (const route of ['/masternodes/list', '/gobject/list', '/gobject/info', '/sporks',
    '/governance/budget/1050', '/currency', '/version', '/peer']) {
    await get(route);
  }
});
