/* WrtMax API client. Talks to the httpd handler registered as wrtmax.cgi.
   GET  wrtmax.cgi?a=<action>&...        (status, clients, survey, syslog)
   POST wrtmax.cgi  a=<action>&...       (save_*, ssh, password, restore, reboot, factory_reset)
   Every response is JSON: {"ok":true,...} or {"ok":false,"error":"code"}. */
(function () {
  'use strict';

  var ENDPOINT = 'wrtmax.cgi';

  function ApiError(code, status) {
    this.name = 'ApiError';
    this.code = code;
    this.status = status || 0;
    this.message = code;
  }
  ApiError.prototype = Object.create(Error.prototype);
  ApiError.prototype.constructor = ApiError;

  function toForm(params) {
    var body = new URLSearchParams();
    Object.keys(params || {}).forEach(function (k) {
      body.set(k, params[k] == null ? '' : String(params[k]));
    });
    return body;
  }

  function request(method, action, params) {
    var url = ENDPOINT;
    var init = { method: method, credentials: 'same-origin', cache: 'no-store' };

    if (method === 'GET') {
      var query = toForm(Object.assign({ a: action }, params || {}));
      url += '?' + query.toString();
    } else {
      init.body = toForm(Object.assign({ a: action }, params || {}));
      init.headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
    }

    return fetch(url, init).then(function (res) {
      if (res.status === 401) {
        throw new ApiError('unauthorized', 401);
      }
      return res.text().then(function (text) {
        var data;
        try {
          data = JSON.parse(text);
        } catch (e) {
          throw new ApiError('bad_response', res.status);
        }
        if (!data.ok) {
          throw new ApiError(data.error || 'failed', res.status);
        }
        return data;
      });
    }, function () {
      throw new ApiError('network', 0);
    });
  }

  window.WrtApi = {
    ApiError: ApiError,
    get: function (action, params) { return request('GET', action, params); },
    post: function (action, params) { return request('POST', action, params); }
  };
})();
