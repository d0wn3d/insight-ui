#!/usr/bin/env python3
"""Mine regtest blocks through getblocktemplate and submitblock.

The generatetoaddress RPC of GoByte Core 0.16.2.x cannot be used: CBlockHeader keeps the hash of the
first nonce it tried, so the resulting blocks are missing or carry a wrong hash.

Needs the gobyte_hash module (https://github.com/d0wn3d/gobyte_hash).
"""
import argparse
import base64
import hashlib
import json
import os
import struct
import time
import urllib.error
import urllib.request

import gobyte_hash


# Regtest allows this target only for a block more than two target spacings (300 s) after its parent.
MIN_DIFFICULTY_BITS = 0x207fffff
MIN_DIFFICULTY_TARGET = 0x7fffff << (8 * (0x20 - 3))
BLOCK_SPACING = 301


class Rpc:
    def __init__(self, url, user, password):
        self.url = url
        token = base64.b64encode(f"{user}:{password}".encode()).decode()
        self.headers = {"Authorization": f"Basic {token}"}

    def call(self, method, *params):
        body = json.dumps({"method": method, "params": params}).encode()
        request = urllib.request.Request(self.url, body, self.headers)
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return json.load(response)["result"]
        except urllib.error.HTTPError as error:
            raise RuntimeError(f"{method}: {error.read().decode()}") from error


def sha256d(data):
    return hashlib.sha256(hashlib.sha256(data).digest()).digest()


def compact_size(n):
    if n < 0xfd:
        return struct.pack("<B", n)
    if n <= 0xffff:
        return b"\xfd" + struct.pack("<H", n)
    return b"\xfe" + struct.pack("<I", n)


def push_height(height):
    """Serialize the block height the way CScript() << nHeight does."""
    if height <= 16:
        return bytes([0x50 + height])
    data = height.to_bytes(height.bit_length() // 8 + 1, "little")
    return bytes([len(data)]) + data


def make_coinbase(template, script_pub_key):
    payload = bytes.fromhex(template["coinbase_payload"])
    version = 3 | (5 << 16) if payload else 2  # DIP2 version and CbTx type
    script_sig = push_height(template["height"]) + b"\x00"
    tx = struct.pack("<I", version)
    tx += b"\x01" + bytes(32) + b"\xff" * 4
    tx += compact_size(len(script_sig)) + script_sig + b"\xff" * 4
    tx += b"\x01" + struct.pack("<q", template["coinbasevalue"])
    tx += compact_size(len(script_pub_key)) + script_pub_key
    tx += struct.pack("<I", 0)
    if payload:
        tx += compact_size(len(payload)) + payload
    return tx


def merkle_root(hashes):
    while len(hashes) > 1:
        if len(hashes) % 2:
            hashes.append(hashes[-1])
        hashes = [sha256d(hashes[i] + hashes[i + 1]) for i in range(0, len(hashes), 2)]
    return hashes[0]


def mine_block(rpc, script_pub_key, first_time):
    template = rpc.call("getblocktemplate")
    txs = [make_coinbase(template, script_pub_key)]
    txs += [bytes.fromhex(tx["data"]) for tx in template["transactions"]]
    parent = rpc.call("getblockheader", template["previousblockhash"])
    block_time = max(parent["time"] + BLOCK_SPACING, first_time)

    prefix = struct.pack("<i", template["version"])
    prefix += bytes.fromhex(template["previousblockhash"])[::-1]
    prefix += merkle_root([sha256d(tx) for tx in txs])
    prefix += struct.pack("<II", block_time, MIN_DIFFICULTY_BITS)

    nonce = 0
    while True:
        header = prefix + struct.pack("<I", nonce)
        block_hash = gobyte_hash.getPoWHash(header)
        if int.from_bytes(block_hash, "little") <= MIN_DIFFICULTY_TARGET:
            break
        nonce += 1

    block = header + compact_size(len(txs)) + b"".join(txs)
    error = rpc.call("submitblock", block.hex())
    if error is not None:
        raise RuntimeError(f"Block {template['height']} rejected: {error}")
    return block_hash[::-1].hex()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("count", type=int)
    parser.add_argument("address")
    args = parser.parse_args()

    rpc = Rpc(os.environ["GOBYTE_RPC_URL"], os.environ["GOBYTE_RPC_USER"],
              os.environ["GOBYTE_RPC_PASSWORD"])
    script_pub_key = bytes.fromhex(rpc.call("validateaddress", args.address)["scriptPubKey"])
    # The history ends about now. A node calls itself synced only when its tip is recent.
    first_time = int(time.time()) - args.count * BLOCK_SPACING
    for _ in range(args.count):
        block_hash = mine_block(rpc, script_pub_key, first_time)
    print(block_hash)


if __name__ == "__main__":
    main()
