'use strict';

angular.module('insight.currency', ['ui.router','ui.bootstrap']).controller('CurrencyController',
  function($scope, $rootScope, Currency) {
    $rootScope.currency.symbol = defaultCurrency;

    var _roundFloat = function(x, n) {
      if(!parseInt(n, 10) || !parseFloat(x)) n = 0;

      return Math.round(x * Math.pow(10, n)) / Math.pow(10, n);
    };

    // The API answers a rate of 0 when it knows no current price.
    var _loadRate = function() {
      Currency.get({}, function(res) {
        var currency = $rootScope.currency;
        currency.bitstamp = res.data.bitstamp;
        if (currency.symbol !== 'USD') return;
        if (currency.bitstamp > 0) {
          currency.factor = currency.bitstamp;
        } else {
          currency.symbol = 'GBX';
          currency.factor = 1;
        }
      });
    };

    $rootScope.currency.getConvertion = function(value) {
      value = value * 1; // Convert to number

      if (!isNaN(value) && typeof value !== 'undefined' && value !== null) {
        // Without a price, USD amounts would be wrong
        var symbol = this.symbol === 'USD' && !(this.bitstamp > 0) ? 'GBX' : this.symbol;

        if (value === 0.00000000) return '0 ' + symbol; // fix value to show

        var response;

        if (symbol === 'USD') {
          response = _roundFloat((value * this.factor), 2);
        } else if (symbol === 'mGBX') {
          this.factor = 1000;
          response = _roundFloat((value * this.factor), 5);
        } else if (symbol === 'uGBX') {
          this.factor = 1000000;
          response = _roundFloat((value * this.factor), 2);
        } else {
          this.factor = 1;
          response = value;
        }
        // prevent sci notation
        if (response < 1e-7) response=response.toFixed(8);

        return response + ' ' + symbol;
      }

      return 'value error';
    };

    $scope.setCurrency = function(currency) {
      $rootScope.currency.symbol = currency;
      localStorage.setItem('insight-currency', currency);

      if (currency === 'USD') {
        _loadRate();
      } else if (currency === 'mGBX') {
        $rootScope.currency.factor = 1000;
      } else if (currency === 'uGBX') {
        $rootScope.currency.factor = 1000000;
      } else {
        $rootScope.currency.factor = 1;
      }
    };

    // Get initial value
    _loadRate();

  });
