# Insight UI GoByte

A GoByte blockchain explorer: the Insight web interface, plus the API and node service it needs, set up for GoByte Core. It is a port of Dash's [Insight UI](https://github.com/dashpay/insight-ui).

## Versions

One set of versions fits both GoByte Core 0.16.2.x and 0.17.x:

| Part | Version | Where |
| --- | --- | --- |
| Interface | 4.0.11 | this directory |
| Insight API | 3.1.2, patched | [`backend/`](backend) |
| dashcore-node | 6.2.3, patched | [`backend/`](backend) |
| dashcore-lib | 0.19.26, patched | [`backend/`](backend) |

The API and node service are the last releases made for Dash Core 0.17 (2021). Do not update them on their own: from Insight API 3.2.0 and dashcore-node 6.3.0 on they expect Dash Core 18, whose `sendrawtransaction` takes a fee limit where GoByte Core takes `allowhighfees`, so broadcasting a transaction fails.

`backend/patches/` holds every change made to those packages for GoByte:

- **dashcore-lib**: address prefixes, network magic, ports and seeds.
- **insight-api**: the block hash comes from the node, because GoByte hashes blocks with NeoScrypt and the library only knows X11. The block reward follows `GetBlockSubsidy()` in GoByte Core. The price comes from CoinGecko and is shown only if it is less than a day old.
- **dashcore-node**: a ZeroMQ version that runs on current Node.js, fee estimates through `estimatesmartfee`, and a block or transaction it cannot parse no longer stops the service.

The explorer only reads from the node and broadcasts transactions that users submit. It takes no part in consensus.

## Setup

GoByte Core needs these lines in `gobyte.conf`. On a node that ran without the indexes, start it once with `-reindex`.

```
server=1
txindex=1
addressindex=1
spentindex=1
timestampindex=1
zmqpubhashblock=tcp://127.0.0.1:28332
zmqpubrawtx=tcp://127.0.0.1:28332
zmqpubrawtxlock=tcp://127.0.0.1:28332
rpcuser=gobyterpc
rpcpassword=<a long random password>
```

Then, with Node.js 20 or later:

```bash
npm ci
npm run build
cd backend
npm ci
```

Put the RPC user and password in `backend/dashcore-node.json` and start the explorer:

```bash
npm start
```

Open `http://localhost:3001/`. The API is under `/insight-api-gobyte/`, as in the earlier GoByte Insight.

### Docker

```bash
docker build -f docker/Dockerfile -t insight-gobyte .
docker run --network host \
  -v "$PWD/backend/dashcore-node.json:/insight/backend/dashcore-node.json:ro" insight-gobyte
```

## Tests

`backend/test/regtest.sh` starts a GoByte Core regtest node with 1,010 blocks and the explorer on top of it, then runs a command. It needs Python 3 with [gobyte_hash](https://github.com/d0wn3d/gobyte_hash).

```bash
export GOBYTED=/path/to/gobyted
backend/test/regtest.sh npm test --prefix backend # API answers against the node's own
backend/test/regtest.sh npm test                  # pages, in Chrome
```

## Development

Install dependencies:

```
$ npm install
```

To download bower dependencies, compile and minify the web application's assets:

```
$ npm run build
```

There is a convenient Gruntfile.js for automation during editing the code

```
$ npm run watch
```

## Multilanguage support

Insight UI uses [angular-gettext](http://angular-gettext.rocketeer.be) for multilanguage support.

To enable a text to be translated, add the ***translate*** directive to html tags. See more details [here](http://angular-gettext.rocketeer.be/dev-guide/annotate/). Then, run:

```
npm run build
```

This action will create a template.pot file in ***po/*** folder. You can open it with some PO editor ([Poedit](http://poedit.net)). Read this [guide](http://angular-gettext.rocketeer.be/dev-guide/translate/) to learn how to edit/update/import PO files from a generated POT file. PO file will be generated inside po/ folder.

If you make new changes, simply run **grunt compile** again to generate a new .pot template and the angular javascript ***js/translations.js***. Then (if use Poedit), open .po file and choose ***update from POT File*** from **Catalog** menu.

Finally changes your default language from ***public/src/js/config***

```
gettextCatalog.currentLanguage = 'es';
```

This line will take a look at any *.po files inside ***po/*** folder, e.g.
**po/es.po**, **po/nl.po**. After any change do not forget to run ***grunt
compile***.


## Note

For the configuration and end-points of the API, see the [Insight API repository](https://github.com/dashpay/insight-api/tree/v3.1.2).

## Contribute

Contributions and suggestions are welcome at the [GitHub repository](https://github.com/d0wn3d/insight-ui).


## License
(The MIT License)

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
'Software'), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED 'AS IS', WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
