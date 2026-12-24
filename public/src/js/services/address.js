'use strict';

angular.module('insight.address')
  .factory('Address',
    function ($resource) {
      return $resource(window.apiPrefix + '/addr/:addrStr/?noTxList=1', {
        addrStr: '@addStr'
      }, {
        get: {
          method: 'GET',
          interceptor: {
            response: function (res) {
              return res.data;
            },
            responseError: function (res) {
              if (res.status === 404) {
                return res;
              }
            }
          }
        }
      });
    })
  .factory('AddressValidator',
    function () {
      return {
        test: function (addressStr) {
          // Mainnet: G (P2PKH) and 5 (P2SH). Testnet and regtest: n (P2PKH) and 9 (P2SH).
          return /^[G5n9][1-9A-HJ-NP-Za-km-z]{33}$/.test(addressStr);
        }
      };
    });
